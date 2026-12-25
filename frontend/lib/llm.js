// The three places an answer can come from. All of them take the same request
// and call onText(fullTextSoFar) as words arrive.

import { buildMessages } from "./prompt.js";

export const OPENROUTER = "https://openrouter.ai/api/v1";

// Free models come and go, so a request names several and OpenRouter moves on
// when one is down. The last entry is OpenRouter's own "any free model" router.
export const DEFAULT_MODEL = "nvidia/nemotron-3.5-lightning:free";
export const FALLBACK_MODELS = ["nvidia/nemotron-3-ultra-550b-a55b:free", "openrouter/free"];

export class AskError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

/** Reads a server-sent event stream and yields the JSON in each data line. */
export async function* readEvents(body) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += value ?? "";
      const lines = buffer.split("\n");
      buffer = done ? "" : lines.pop();
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") return;
        try {
          yield JSON.parse(data);
        } catch {
          // A comment or a half line. The next one carries on.
        }
      }
      if (done) return;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

export function explainStatus(status, detail = "") {
  if (status === 401) return new AskError("OpenRouter didn't accept your key. Check it in Settings.", "key");
  if (status === 402) return new AskError("Your OpenRouter balance is below zero, which blocks free models too.", "key");
  if (status === 404 && /data policy|privacy/i.test(detail)) {
    return new AskError(
      "Your OpenRouter privacy settings block free models. Allow them on OpenRouter, then ask again.",
      "key",
    );
  }
  if (status === 404) return new AskError("That model is no longer available. Pick another in Settings.", "model");
  if (status === 429 && /per-day|daily/i.test(detail)) {
    return new AskError("You've used today's free questions. They reset at midnight UTC.", "quota");
  }
  if (status === 429) return new AskError("The free models are busy. Wait a minute, then ask again.", "busy");
  if (status >= 500) return new AskError("The model stopped responding. Ask again in a moment.", "busy");
  return new AskError(`The request failed with error ${status}.`, "other");
}

async function readError(response) {
  try {
    const data = await response.json();
    const error = data.error ?? data.detail;
    return typeof error === "string" ? error : (error?.message ?? "");
  } catch {
    return "";
  }
}

async function send(url, options) {
  try {
    return await fetch(url, options);
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new AskError("Can't connect. Check your internet connection, then ask again.", "network");
  }
}

export async function askOpenRouter({ key, model = DEFAULT_MODEL, signal, onText, ...request }) {
  const models = [...new Set([model, ...FALLBACK_MODELS])];
  const response = await send(`${OPENROUTER}/chat/completions`, {
    method: "POST",
    signal,
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "X-Title": "uChat",
    },
    body: JSON.stringify({
      models,
      messages: buildMessages(request),
      stream: true,
      temperature: 0.2,
      max_tokens: 4000,
      reasoning: { effort: "low", exclude: true },
    }),
  });
  if (!response.ok) throw explainStatus(response.status, await readError(response));

  let text = "";
  let used = model;
  for await (const event of readEvents(response.body)) {
    if (event.error) throw explainStatus(Number(event.error.code) || 500, event.error.message);
    used = event.model ?? used;
    const piece = event.choices?.[0]?.delta?.content;
    if (!piece) continue;
    text += piece;
    onText?.(text);
  }
  if (!text.trim()) throw new AskError("The model sent an empty answer. Ask again.", "busy");
  return { text, model: used };
}

/** A uChat server holds the key and builds the prompt itself. */
export async function askServer({ base, code = "", videoId, signal, onText, ...request }) {
  const response = await send(`${base.replace(/\/+$/, "")}/ask`, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", ...(code ? { "X-Access-Code": code } : {}) },
    body: JSON.stringify({
      video_id: videoId,
      question: request.question || request.kind,
      kind: request.kind ?? "",
      language: request.language ?? "",
      whole: request.whole,
      passages: request.passages.map((p) => ({ t: p.t, text: p.text })),
      history: (request.history ?? []).slice(-3),
      stream: true,
    }),
  });
  if (!response.ok) {
    const detail = await readError(response);
    const code = response.status === 401 ? "access" : response.status === 429 ? "quota" : "other";
    throw new AskError(detail || `The server failed with error ${response.status}.`, code);
  }

  let text = "";
  let used = "";
  for await (const event of readEvents(response.body)) {
    if (event.error) throw new AskError(event.error, "other");
    used = event.model ?? used;
    if (!event.delta) continue;
    text += event.delta;
    onText?.(text);
  }
  if (!text.trim()) throw new AskError("The model sent an empty answer. Ask again.", "busy");
  return { text, model: used };
}

// Chrome's own model. Free, private and offline once downloaded, but it only
// runs on stronger computers and only handles these languages.
const DEVICE = {
  expectedInputs: [{ type: "text", languages: ["en"] }],
  expectedOutputs: [{ type: "text", languages: ["en"] }],
};

export async function deviceStatus() {
  if (!("LanguageModel" in globalThis)) return "unavailable";
  try {
    return await globalThis.LanguageModel.availability(DEVICE);
  } catch {
    return "unavailable";
  }
}

export async function askDevice({ signal, onText, onDownload, ...request }) {
  const messages = buildMessages(request);
  let session;
  try {
    session = await globalThis.LanguageModel.create({
      ...DEVICE,
      signal,
      initialPrompts: messages.slice(0, -1),
      monitor: (m) => m.addEventListener("downloadprogress", (e) => onDownload?.(e.loaded)),
    });
    let text = "";
    for await (const piece of session.promptStreaming(messages.at(-1).content, { signal })) {
      text += piece;
      onText?.(text);
    }
    if (!text.trim()) throw new AskError("The model sent an empty answer. Ask again.", "busy");
    return { text, model: "On this computer" };
  } catch (error) {
    if (error.name === "AbortError" || error instanceof AskError) throw error;
    if (error.name === "QuotaExceededError") {
      throw new AskError("This video is too long for the on-computer model. Use OpenRouter for it.", "other");
    }
    throw new AskError("Chrome's on-computer model couldn't answer. Switch to OpenRouter in Settings.", "other");
  } finally {
    session?.destroy();
  }
}

/** Checks a key and says whether it is on the 50 or the 1,000 a day limit. */
export async function checkKey(key) {
  const response = await send(`${OPENROUTER}/key`, { headers: { Authorization: `Bearer ${key}` } });
  if (!response.ok) throw explainStatus(response.status);
  const { data } = await response.json();
  return { dailyLimit: data?.is_free_tier === false ? 1000 : 50 };
}

const NOT_CHAT = /embed|rerank|guard|safety|decider|toolcall|classif|moderat/i;

/** Free text models that can hold a transcript, from OpenRouter's live list. */
export async function listFreeModels() {
  const response = await send(`${OPENROUTER}/models`);
  if (!response.ok) throw explainStatus(response.status);
  const { data } = await response.json();
  return data
    .filter(
      (m) =>
        m.id.endsWith(":free") &&
        m.context_length >= 32000 &&
        (m.architecture?.output_modalities ?? ["text"]).includes("text") &&
        !NOT_CHAT.test(m.id),
    )
    .map((m) => ({ id: m.id, name: m.name.replace(/\s*\(free\)$/i, "") }));
}

/** "Copy" and "Save" share this: one question and answer as Markdown. */
export function toMarkdown({ title, url, turns }) {
  const body = turns
    .filter((turn) => turn.a)
    .map((turn) => {
      if (!turn.quiz) return `## ${turn.q}\n\n${turn.a}\n`;
      const list = turn.quiz.map((q, i) => {
        const options = q.options.map((o, n) => `   - ${n === q.answer ? "**" + o + "**" : o}`);
        return `${i + 1}. ${q.q}${q.time ? ` [${q.time}]` : ""}\n${options.join("\n")}`;
      });
      return `## ${turn.q}\n\n${list.join("\n")}\n`;
    });
  return `# ${title}\n\n${url}\n\n${body.join("\n")}`;
}

