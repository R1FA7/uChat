import { h } from "./dom.js";
import { checkKey, deviceStatus, listFreeModels } from "../lib/llm.js";

export const LANGUAGES = [
  ["", "Same as my question"],
  ["English", "English"],
  ["Bangla", "বাংলা"],
  ["Hindi", "हिन्दी"],
  ["Urdu", "اردو"],
  ["Arabic", "العربية"],
  ["Spanish", "Español"],
  ["Portuguese", "Português"],
  ["French", "Français"],
  ["German", "Deutsch"],
  ["Indonesian", "Bahasa Indonesia"],
  ["Turkish", "Türkçe"],
  ["Japanese", "日本語"],
  ["Korean", "한국어"],
  ["Chinese", "中文"],
];

const CAPTIONS = [
  ["", "The language spoken"],
  ["en", "English"],
  ["bn", "বাংলা"],
  ["hi", "हिन्दी"],
  ["ur", "اردو"],
  ["ar", "العربية"],
  ["es", "Español"],
  ["pt", "Português"],
  ["fr", "Français"],
  ["de", "Deutsch"],
];

const options = (rows, current) =>
  rows.map(([value, label]) => h("option", { value, selected: value === current }, label));

/** The key form, used on first run and in Settings. */
export function keyForm({ store, onSaved, submit = "Save key" }) {
  const input = h("input", {
    type: "password",
    id: "key",
    autocomplete: "off",
    spellcheck: "false",
    placeholder: "sk-or-…",
    required: true,
  });
  const status = h("p", { class: "field-note", role: "status" });
  const button = h("button", { class: "strong" }, submit);
  return h(
    "form",
    {
      class: "row-form",
      onsubmit: async (event) => {
        event.preventDefault();
        const key = input.value.trim();
        button.disabled = true;
        status.className = "field-note";
        status.textContent = "Checking the key…";
        try {
          const { dailyLimit } = await checkKey(key);
          await store.saveSettings({ key, dailyLimit, engine: "openrouter" });
          input.value = "";
          status.textContent = `Key saved. You get ${dailyLimit.toLocaleString("en")} free questions a day.`;
          onSaved?.();
        } catch (error) {
          status.className = "field-note bad";
          status.textContent = error.message;
        } finally {
          button.disabled = false;
        }
      },
    },
    h("label", { for: "key" }, "OpenRouter key"),
    h("div", { class: "joined" }, input, button),
    status,
  );
}

export async function renderSettings({ platform, store, onChange }) {
  let settings = await store.settings();
  const save = async (changes) => {
    settings = await store.saveSettings(changes);
    onChange(settings);
  };
  const device = platform.engines.includes("device") ? await deviceStatus() : "unavailable";

  const panes = {};
  const showPane = (engine) => {
    for (const [name, pane] of Object.entries(panes)) pane.hidden = name !== engine;
  };

  const engineChoice = (value, label, note, disabled = false) =>
    platform.engines.includes(value) &&
    h(
      "label",
      { class: "choice" },
      h("input", {
        type: "radio",
        name: "engine",
        value,
        checked: settings.engine === value,
        disabled,
        onchange: async () => {
          showPane(value);
          await save({ engine: value });
        },
      }),
      h("span", {}, h("b", {}, label), note),
    );

  const modelSelect = h(
    "select",
    { id: "model", onchange: () => save({ model: modelSelect.value }) },
    options([["", "Best available"]], ""),
    settings.model && h("option", { value: settings.model, selected: true }, settings.model),
  );
  if (platform.engines.includes("openrouter")) {
    listFreeModels()
      .then((models) =>
        modelSelect.replaceChildren(
          ...options([["", "Best available"], ...models.map((m) => [m.id, m.name])], settings.model),
        ),
      )
      .catch(() => {});
  }

  panes.openrouter = h(
    "div",
    { class: "pane" },
    settings.key && h("p", { class: "field-note" }, `A key ending in ${settings.key.slice(-4)} is saved in this browser. `,
      h("button", { type: "button", class: "link", onclick: async (e) => { await save({ key: "" }); e.target.parentElement.remove(); } }, "Remove it")),
    keyForm({ store, submit: settings.key ? "Replace key" : "Save key", onSaved: async () => onChange(await store.settings()) }),
    h("label", { for: "model" }, "Model"),
    modelSelect,
    h("p", { class: "field-note" }, "If a model is down, uChat moves on to another free one. Free models may log what you send, so keep private things out of your questions."),
  );

  panes.device = h("div", { class: "pane" }, h("p", { class: "field-note" }, "Works best in English and on shorter videos. Chrome downloads the model once, the first time you ask."));

  const url = h("input", { type: "url", id: "server", value: settings.serverUrl, placeholder: "http://localhost:5000", required: true });
  const code = h("input", { type: "password", id: "code", value: settings.accessCode, autocomplete: "off" });
  const serverNote = h("p", { class: "field-note", role: "status" }, "Run the server in this project once, and people you share it with don't need their own key.");
  panes.server = h(
    "form",
    {
      class: "pane",
      onsubmit: async (event) => {
        event.preventDefault();
        try {
          const allowed = platform.allowServer ? await platform.allowServer(url.value) : true;
          if (!allowed) throw new Error("Chrome needs your OK before uChat can talk to that address.");
          await save({ serverUrl: url.value.trim(), accessCode: code.value.trim(), engine: "server" });
          const response = await fetch(`${url.value.trim().replace(/\/+$/, "")}/health`);
          if (!response.ok) throw new Error();
          serverNote.className = "field-note";
          serverNote.textContent = "Connected.";
        } catch (error) {
          serverNote.className = "field-note bad";
          serverNote.textContent = error.message || "No uChat server answered at that address.";
        }
      },
    },
    h("label", { for: "server" }, "Server address"),
    url,
    h("label", { for: "code" }, "Access code, if the server has one"),
    code,
    h("button", { class: "strong" }, "Connect"),
    serverNote,
  );

  const languageSelect = h("select", { id: "answer-language", onchange: () => save({ answerLanguage: languageSelect.value }) }, options(LANGUAGES, settings.answerLanguage));
  const captionSelect = h("select", { id: "caption-language", onchange: () => save({ captionLanguage: captionSelect.value }) }, options(CAPTIONS, settings.captionLanguage));

  const cleared = h("p", { class: "field-note", role: "status" });
  const several = platform.engines.length > 1;

  const root = h(
    "div",
    { class: "settings" },
    platform.name === "web" &&
      h(
        "fieldset",
        {},
        h("legend", {}, "Access"),
        h("label", { for: "code" }, "Access code, if this server has one"),
        code,
        h("button", { type: "button", class: "plain", onclick: async (event) => { await save({ accessCode: code.value.trim() }); event.target.textContent = "Saved"; } }, "Save code"),
      ),
    several &&
      h(
        "fieldset",
        {},
        h("legend", {}, "Where answers come from"),
        engineChoice("openrouter", "OpenRouter's free models", "Any language, any length. Needs a free key."),
        engineChoice(
          "device",
          "The model built into Chrome",
          device === "unavailable" ? "Not available on this computer. It needs 22 GB of free disk space and a recent graphics card or 16 GB of memory." : "Private, no daily limit, no key.",
          device === "unavailable",
        ),
        engineChoice("server", "A uChat server", "One you or a friend runs."),
        panes.openrouter,
        panes.device,
        panes.server,
      ),
    h(
      "fieldset",
      {},
      h("legend", {}, "Languages"),
      h("label", { for: "answer-language" }, "Answer in"),
      languageSelect,
      h("label", { for: "caption-language" }, "Read captions in"),
      captionSelect,
    ),
    h(
      "fieldset",
      {},
      h("legend", {}, "Saved chats"),
      h("p", { class: "field-note" }, "Chats, transcripts and your settings stay in this browser. The 40 latest videos are kept."),
      h("button", { type: "button", class: "plain", onclick: async () => { await store.clearChats(); cleared.textContent = "All saved chats deleted."; onChange(settings, true); } }, "Delete all chats"),
      cleared,
    ),
  );
  showPane(settings.engine);
  return root;
}
