import prompts from "./prompts.json" with { type: "json" };
import { formatTime } from "./captions.js";

/** The messages for one request. Kept in step with backend/prompting.py. */
export function buildMessages({ passages, whole, question, kind = "", history = [], language = "" }) {
  const system = [
    prompts.system,
    whole ? "" : prompts.partial,
    language ? prompts.language.replace("{language}", language) : prompts.sameLanguage,
  ]
    .filter(Boolean)
    .join("\n\n");

  // A caption that contains a closing tag must not be able to end the block.
  const transcript = passages
    .map((p) => `[${formatTime(p.t)}] ${p.text.replace(/<\/?transcript>/gi, "")}`)
    .join("\n");

  const messages = [
    { role: "system", content: `${system}\n\n<transcript>\n${transcript}\n</transcript>` },
  ];
  for (const turn of history.slice(-3)) {
    messages.push({ role: "user", content: turn.q }, { role: "assistant", content: turn.a });
  }
  messages.push({ role: "user", content: prompts.kinds[kind] ?? question });
  return messages;
}

/** Models wrap JSON in all sorts of things. Returns valid questions or []. */
export function parseQuiz(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) return [];
  let data;
  try {
    data = JSON.parse(text.slice(start, end + 1));
  } catch {
    return [];
  }
  return (Array.isArray(data.questions) ? data.questions : [])
    .filter(
      (q) =>
        typeof q?.q === "string" &&
        Array.isArray(q.options) &&
        q.options.length >= 2 &&
        q.options.every((o) => typeof o === "string") &&
        Number.isInteger(q.answer) &&
        q.answer >= 0 &&
        q.answer < q.options.length,
    )
    .map((q) => ({
      q: q.q,
      options: q.options,
      answer: q.answer,
      why: typeof q.why === "string" ? q.why : "",
      time: /^(\d{1,2}:)?\d{1,3}:\d{2}$/.test(q.time) ? q.time : "",
    }));
}
