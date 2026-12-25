import { h, download, fileName } from "./dom.js";
import { createTape } from "./tape.js";
import { renderAnswer, renderQuiz, timeButton } from "./answer.js";
import { keyForm, renderSettings } from "./settings.js";
import { formatTime, lineAt, parsePasted, toSrt, toText } from "../lib/captions.js";
import { selectContext, toPassages } from "../lib/retrieve.js";
import { citedTimes } from "../lib/markup.js";
import { parseQuiz } from "../lib/prompt.js";
import { watchUrl } from "../lib/video.js";
import { askDevice, askOpenRouter, askServer, deviceStatus, toMarkdown } from "../lib/llm.js";
import { createStore } from "../lib/store.js";

const PRESETS = [
  ["summary", "Summary"],
  ["chapters", "Chapters"],
  ["notes", "Study notes"],
  ["quiz", "Quiz me"],
];

const WHY_NOT = {
  none: ["This video has no captions", "uChat reads captions, so there is nothing to ask about yet. If you have the transcript, paste it below."],
  live: ["This video is live", "YouTube adds captions after the stream ends."],
  loading: ["The video hasn't finished loading", "Wait for it to start playing, then try again."],
  blocked: ["YouTube didn't hand over the captions", "Turn on captions in the player, wait a second, then try again. You can also paste the transcript below."],
};

const sameQuestion = (a, b) => a.trim().toLowerCase().replace(/[?.!\s]+$/, "") === b.trim().toLowerCase().replace(/[?.!\s]+$/, "");

export async function mount(root, platform) {
  const store = createStore(platform.area, platform.defaults);
  const state = {
    view: "ask", // ask, transcript, videos, settings
    videoId: null,
    video: null, // { title, author, duration, segments, ... }
    problem: null,
    loading: false,
    chat: null,
    settings: await store.settings(),
    used: await store.usedToday(),
    device: "unavailable",
    busy: null, // AbortController of the running request
    query: "",
    follow: true,
  };
  // Some places the demo runs in don't allow downloads.
  const canSave = platform.downloads !== false;

  if (platform.engines.includes("device")) {
    deviceStatus().then((status) => {
      state.device = status;
      if (status !== "unavailable") drawAsk();
    });
  }

  // ---- frame -----------------------------------------------------------

  const seek = (t) => {
    if (!state.videoId) return;
    platform.seek(state.videoId, t);
    tape.time(t);
  };
  const tape = createTape(seek);

  const title = h("h1", { class: "title" });
  const byline = h("p", { class: "byline" });
  const about = h("div", { class: "about", hidden: true }, title, byline, tape.root);

  const tab = (view, label) =>
    h("button", { type: "button", class: "tab", "data-view": view, onclick: () => show(view) }, label);
  const tabs = h("nav", { class: "tabs", "aria-label": "Video" }, tab("ask", "Ask"), tab("transcript", "Transcript"));
  const links = h(
    "nav",
    { class: "links", "aria-label": "uChat" },
    tab("videos", "Videos"),
    platform.engines.includes("demo") ? null : tab("settings", "Settings"),
  );

  const notice = h("div", { class: "notice" });
  const askView = h("section", { class: "view ask", "aria-label": "Ask" });
  const transcriptView = h("section", { class: "view transcript", "aria-label": "Transcript" });
  const videosView = h("section", { class: "view videos", "aria-label": "Videos" });
  const settingsView = h("section", { class: "view settings-view", "aria-label": "Settings" });

  const thread = h("div", { class: "thread" });
  const presets = h("div", { class: "presets", role: "group", "aria-label": "Ready-made questions" });
  const input = h("textarea", {
    id: "question",
    rows: 1,
    maxlength: 1000,
    placeholder: "Ask about this video",
    "aria-label": "Your question",
    enterkeyhint: "send",
  });
  const askButton = h("button", { class: "strong", type: "submit" }, "Ask");
  const stopButton = h("button", { class: "strong", type: "button", hidden: true, onclick: () => state.busy?.abort() }, "Stop");
  const quota = h("p", { class: "quota" });
  const composer = h(
    "form",
    {
      class: "composer",
      onsubmit: (event) => {
        event.preventDefault();
        ask({ question: input.value });
      },
    },
    presets,
    h("div", { class: "joined" }, input, askButton, stopButton),
    quota,
  );
  const live = h("p", { class: "sr", role: "status" });
  askView.append(thread, composer);

  root.classList.add("uchat", `on-${platform.name}`);
  root.replaceChildren(
    h("header", { class: "top" }, h("div", { class: "bar" }, h("span", { class: "wordmark" }, "uChat"), links), platform.header?.({ openVideo: load, state }) ?? null, about, tabs),
    h("main", { class: "body" }, notice, askView, transcriptView, videosView, settingsView),
    live,
  );

  input.addEventListener("input", grow);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      composer.requestSubmit();
    }
  });
  function grow() {
    input.style.setProperty("height", "auto");
    input.style.setProperty("height", `${Math.min(input.scrollHeight + 2, 140)}px`);
  }

  // ---- views -----------------------------------------------------------

  function show(view) {
    // Pressing Videos or Settings a second time goes back.
    state.view = view === state.view && (view === "videos" || view === "settings") ? "ask" : view;
    draw();
    if (state.view === "transcript") followNow(true);
  }

  function draw() {
    const { view, video, problem, loading } = state;
    root.dataset.view = view;
    for (const button of root.querySelectorAll(".tab")) {
      if (button.dataset.view === view) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
    const inVideo = view === "ask" || view === "transcript";
    const ready = Boolean(video?.segments.length);
    about.hidden = !video?.title;
    tape.root.hidden = !ready;
    tabs.hidden = !ready;
    askView.hidden = !ready || !inVideo;
    transcriptView.hidden = !ready || !inVideo;
    videosView.hidden = view !== "videos" && !(inVideo && !state.videoId && !loading);
    settingsView.hidden = view !== "settings";
    notice.hidden = !inVideo || ready;
    if (video) {
      title.textContent = video.title;
      byline.textContent = [video.author, video.duration ? formatTime(video.duration) : ""].filter(Boolean).join(", ");
    }
    if (!notice.hidden) drawNotice(problem, loading);
    if (!askView.hidden) drawAsk();
    if (!videosView.hidden) drawVideos();
    if (view === "settings") drawSettings();
    else settingsView.replaceChildren();
  }

  function drawNotice(problem, loading) {
    if (loading) return notice.replaceChildren(h("p", { class: "reading", role: "status" }, "Reading the captions…"));
    if (!state.videoId) {
      return notice.replaceChildren(
        h("h2", {}, platform.emptyTitle ?? "Open a YouTube video"),
        h("p", {}, platform.emptyText ?? "uChat reads its captions, then answers questions about it and shows you where each answer is."),
      );
    }
    const [heading, text] = problem?.message ? ["Couldn't read this video", problem.message] : (platform.whyNot?.[problem?.reason] ?? WHY_NOT[problem?.reason] ?? WHY_NOT.blocked);
    const paste = h("textarea", { id: "paste", rows: 6, placeholder: "0:00 First line\n0:04 Second line" });
    notice.replaceChildren(
      h("h2", {}, heading),
      h("p", {}, text),
      problem?.reason !== "none" && h("button", { type: "button", class: "strong", onclick: () => load(state.videoId, { fresh: true }) }, "Try again"),
      h(
        "form",
        {
          class: "paste",
          onsubmit: (event) => {
            event.preventDefault();
            const segments = parsePasted(paste.value);
            if (!segments.length) return paste.focus();
            useVideo(state.videoId, { title: state.video?.title || "Pasted transcript", author: state.video?.author, duration: state.video?.duration, segments });
          },
        },
        h("label", { for: "paste" }, "Paste a transcript"),
        paste,
        h("p", { class: "field-note" }, "On YouTube, open the description, press Show transcript, then copy the list. Subtitle files (.srt, .vtt) work too."),
        h("button", { class: "plain" }, "Use this transcript"),
      ),
    );
  }

  // ---- ask -------------------------------------------------------------

  const needsKey = () => state.settings.engine === "openrouter" && !state.settings.key && platform.engines.includes("openrouter");

  function drawAsk() {
    if (askView.hidden) return;
    const turns = state.chat?.turns ?? [];
    const ctx = answerContext();
    thread.replaceChildren(...turns.map((turn) => drawTurn(turn, ctx)));

    if (!turns.length) {
      thread.append(
        needsKey()
          ? h(
              "div",
              { class: "setup" },
              h("h2", {}, "Add a free key to start asking"),
              h("p", {}, "Answers come from free models on OpenRouter. A key costs nothing and needs no card. The Transcript tab works without one."),
              h(
                "ol",
                {},
                h("li", {}, h("a", { href: "https://openrouter.ai/settings/keys", target: "_blank", rel: "noreferrer" }, "Create a key on OpenRouter")),
                h("li", {}, "Copy it and paste it here"),
              ),
              keyForm({ store, onSaved: async () => { state.settings = await store.settings(); drawAsk(); input.focus(); } }),
              state.device !== "unavailable" &&
                h("button", { type: "button", class: "plain", onclick: async () => { state.settings = await store.saveSettings({ engine: "device" }); drawAsk(); } }, "Use the model built into Chrome instead"),
            )
          : h("p", { class: "hint" }, "Ask anything the video talks about. Each answer shows the time it came from, and pressing a time plays that moment."),
      );
    } else {
      thread.append(
        h(
          "div",
          { class: "thread-actions" },
          canSave && h("button", { type: "button", class: "link", onclick: saveChatFile }, "Save chat as a file"),
          h("button", { type: "button", class: "link", onclick: clearChat }, "Clear chat"),
        ),
      );
    }

    presets.replaceChildren(
      ...PRESETS.map(([kind, label]) => h("button", { type: "button", class: "plain", disabled: needsKey() || Boolean(state.busy), onclick: () => ask({ kind, question: label }) }, label)),
    );
    input.disabled = needsKey();
    askButton.disabled = needsKey();
    askButton.hidden = Boolean(state.busy);
    stopButton.hidden = !state.busy;
    drawQuota();
  }

  function drawQuota() {
    const { engine, dailyLimit } = state.settings;
    const left = Math.max(0, dailyLimit - state.used);
    quota.classList.toggle("low", engine === "openrouter" && left <= 5);
    if (needsKey()) quota.textContent = "";
    else if (platform.quotaText) quota.textContent = platform.quotaText;
    else if (engine === "openrouter") quota.textContent = `${left.toLocaleString("en")} of ${dailyLimit.toLocaleString("en")} free questions left today`;
    else if (engine === "device") quota.textContent = "Answered on this computer, no daily limit";
    else quota.textContent = "Answered by your uChat server";
  }

  const answerContext = () => ({ duration: state.video?.duration || state.video?.segments.at(-1)?.t || 0, onSeek: seek });

  function drawTurn(turn, ctx) {
    const node = h("article", { class: "turn" }, h("h2", { class: "caption" }, h("span", {}, turn.q)));
    if (turn.error) {
      node.append(
        h("p", { class: "problem", role: "alert" }, turn.error.message),
        h(
          "div",
          { class: "turn-actions" },
          h("button", { type: "button", class: "link", onclick: () => ask({ kind: turn.kind, question: turn.q, replace: turn }) }, "Ask again"),
          ["key", "model", "access"].includes(turn.error.code) && h("button", { type: "button", class: "link", onclick: () => show("settings") }, "Open settings"),
        ),
      );
      return node;
    }
    if (turn.quiz) node.append(renderQuiz(turn, { onSeek: seek, onChange: () => store.saveChat(keepable(state.chat)) }));
    else if (turn.a) node.append(h("div", { class: "answer" }, renderAnswer(turn.a, ctx)));
    if (turn.pending) {
      node.append(h("p", { class: "reading" }, turn.pending));
      return node;
    }
    node.append(
      turn.partial ? h("p", { class: "field-note" }, "This is a long video, so uChat sent the parts closest to your question.") : "",
      h(
        "div",
        { class: "turn-actions" },
        !turn.quiz && h("button", { type: "button", class: "link", onclick: (event) => copy(turn.a, event.currentTarget) }, "Copy"),
        h("button", { type: "button", class: "link", disabled: Boolean(state.busy), onclick: () => ask({ kind: turn.kind, question: turn.q, replace: turn }) }, turn.quiz ? "New quiz" : "Ask again"),
      ),
    );
    return node;
  }

  /** What is worth saving: finished turns only. */
  const keepable = (chat) => ({ ...chat, turns: chat.turns.filter((turn) => !turn.pending && !turn.error) });

  async function ask({ question, kind = "", replace = null }) {
    question = question.trim();
    if (!question || state.busy || needsKey() || !state.video) return;
    if (state.view !== "ask") show("ask");
    const { chat, video, videoId } = state;

    // The same question twice should not cost a second request.
    const before = !replace && chat.turns.find((turn) => !turn.error && sameQuestion(turn.q, question));
    if (before) {
      input.value = "";
      grow();
      reveal(before);
      tape.mark(citedTimes(before.a));
      live.textContent = "You asked this before. Showing the saved answer.";
      return;
    }

    const turn = { q: question, kind, a: "", pending: "Finding it in the video…" };
    if (replace) chat.turns[chat.turns.indexOf(replace)] = turn;
    else chat.turns.push(turn);
    const history = kind ? [] : chat.turns.filter((t) => t !== turn && t.a && !t.quiz).slice(-3).map((t) => ({ q: t.q, a: t.a.slice(0, 1500) }));
    input.value = "";
    grow();

    const settings = state.settings;
    const engine = platform.ask ? "own" : settings.engine;
    const { passages, whole } = selectContext(video.segments, question, {
      budget: engine === "device" ? 14000 : 48000,
      overview: Boolean(kind),
    });
    turn.partial = !whole;
    const abort = (state.busy = new AbortController());
    drawAsk();
    reveal(turn);

    // Words arrive faster than the screen refreshes, so draw once a frame.
    let frame = 0;
    const visible = () => state.chat === chat;
    const redraw = () => {
      frame = 0;
      const node = visible() && thread.children[chat.turns.indexOf(turn)];
      if (!node) return;
      const atEnd = root.querySelector(".thread").scrollHeight - thread.scrollTop - thread.clientHeight < 80;
      node.replaceWith(drawTurn(turn, answerContext()));
      if (atEnd) thread.scrollTop = thread.scrollHeight;
    };
    const request = {
      passages, whole, question, kind, history, videoId, video,
      language: settings.answerLanguage,
      signal: abort.signal,
      onText: (text) => {
        if (kind !== "quiz") turn.a = text;
        turn.pending = kind === "quiz" ? "Writing questions…" : "Writing…";
        frame ||= requestAnimationFrame(redraw);
      },
      onDownload: (part) => {
        turn.pending = `Chrome is downloading its model, ${Math.round(part * 100)}% done…`;
        frame ||= requestAnimationFrame(redraw);
      },
    };

    try {
      if (engine === "openrouter") {
        state.used = await store.countOne();
      }
      const reply = await (engine === "own"
        ? platform.ask(request)
        : engine === "device"
          ? askDevice(request)
          : engine === "server"
            ? askServer({ ...request, base: settings.serverUrl, code: settings.accessCode })
            : askOpenRouter({ ...request, key: settings.key, model: settings.model || undefined }));
      turn.a = reply.text;
      turn.model = reply.model;
      if (kind === "quiz") {
        turn.quiz = parseQuiz(reply.text);
        if (!turn.quiz.length) {
          delete turn.quiz;
          turn.a = "";
          turn.error = { message: "The model didn't return a usable quiz. Ask again." };
        }
      }
      live.textContent = "Answer ready.";
    } catch (error) {
      if (error.name === "AbortError") {
        if (turn.a) turn.a += "\n\n(Stopped)";
        else turn.error = { message: "Stopped." };
      } else {
        turn.error = { message: error.message || "Something failed. Ask again.", code: error.code };
        if (engine === "openrouter" && error.code === "quota") state.used = await store.usedUp(settings.dailyLimit);
      }
    } finally {
      delete turn.pending;
      cancelAnimationFrame(frame);
      if (state.busy === abort) state.busy = null;
      await store.saveChat(keepable(chat)).catch(() => {});
      if (visible()) {
        const position = thread.scrollTop;
        drawAsk();
        thread.scrollTop = position;
        tape.mark(turn.quiz ? turn.quiz.flatMap((q) => citedTimes(`[${q.time}]`)) : citedTimes(turn.a));
      } else drawAsk();
    }
  }

  function reveal(turn) {
    const node = thread.children[state.chat.turns.indexOf(turn)];
    if (node) thread.scrollTop = node.offsetTop - thread.offsetTop - 12;
  }

  async function copy(text, button) {
    try {
      await navigator.clipboard.writeText(text);
      const label = button.textContent;
      button.textContent = "Copied";
      setTimeout(() => (button.textContent = label), 1500);
    } catch {
      live.textContent = "Your browser blocked copying.";
    }
  }

  function saveChatFile() {
    const { chat, videoId, video } = state;
    download(fileName(video.title, "-chat.md"), toMarkdown({ title: video.title, url: watchUrl(videoId), turns: chat.turns }), "text/markdown");
  }

  async function clearChat() {
    if (state.busy) state.busy.abort();
    await store.forget(state.videoId);
    state.chat = await store.chat(state.videoId);
    state.chat.title = state.video.title;
    tape.mark([]);
    drawAsk();
    input.focus();
  }

  // ---- transcript ------------------------------------------------------

  let lines = [];
  let current = -1;
  const list = h("ol", { class: "lines" });
  const count = h("p", { class: "field-note", role: "status" });
  const search = h("input", { type: "search", placeholder: "Search the transcript", "aria-label": "Search the transcript", oninput: () => { state.query = search.value; drawLines(); } });
  const followBox = h("input", { type: "checkbox", checked: true, onchange: () => { state.follow = followBox.checked; followNow(true); } });
  transcriptView.append(
    h("div", { class: "tools" }, search, h("label", { class: "check" }, followBox, "Follow the video")),
    count,
    list,
    h(
      "div",
      { class: "exports" },
      h("button", { type: "button", class: "link", onclick: (event) => copy(toText(state.video.segments), event.currentTarget) }, "Copy all"),
      canSave && h("button", { type: "button", class: "link", onclick: () => download(fileName(state.video.title, ".txt"), toText(state.video.segments)) }, "Save as text"),
      canSave && h("button", { type: "button", class: "link", onclick: () => download(fileName(state.video.title, ".srt"), toSrt(state.video.segments)) }, "Save as subtitles"),
    ),
  );

  function highlighted(text, query) {
    if (!query) return [text];
    const parts = [];
    const lower = text.toLowerCase();
    let at = 0;
    for (let hit = lower.indexOf(query); hit >= 0; hit = lower.indexOf(query, at)) {
      parts.push(text.slice(at, hit), h("mark", {}, text.slice(hit, hit + query.length)));
      at = hit + query.length;
    }
    return [...parts, text.slice(at)];
  }

  function drawLines() {
    const query = state.query.trim().toLowerCase();
    const shown = query ? lines.filter((line) => line.text.toLowerCase().includes(query)) : lines;
    current = -1;
    list.replaceChildren(
      ...shown.map((line) =>
        h("li", { "data-t": line.t }, timeButton(formatTime(line.t), line.t, seek), h("span", {}, highlighted(line.text, query))),
      ),
    );
    count.textContent = query ? (shown.length ? `${shown.length} ${shown.length === 1 ? "match" : "matches"}` : "No matches. Try fewer letters.") : "";
    count.hidden = !query;
    if (query) tape.mark(shown.map((line) => line.t));
    else tape.mark(citedTimes(state.chat?.turns.at(-1)?.a ?? ""));
  }

  async function followNow(force = false) {
    if (!state.video?.segments.length || document.hidden) return;
    const t = await platform.time(state.videoId);
    if (t === null || t === undefined) return;
    tape.time(t);
    if (state.query || transcriptView.offsetParent === null) return;
    const index = lineAt(lines, t);
    if (index === current && !force) return;
    list.children[current]?.classList.remove("now");
    current = index;
    const row = list.children[index];
    if (!row) return;
    row.classList.add("now");
    if (state.follow) list.scrollTop = row.offsetTop - list.offsetTop - list.clientHeight / 3;
  }
  setInterval(followNow, 1000);

  // ---- other videos, settings ------------------------------------------

  async function drawVideos() {
    const chats = await store.recent();
    videosView.replaceChildren(
      h("h2", {}, chats.length ? "Videos you've asked about" : state.view === "videos" ? "No videos yet" : ""),
      chats.length || state.view !== "videos" ? "" : h("p", {}, "Once you ask about a video, it shows up here with its answers."),
      h(
        "ul",
        { class: "video-list" },
        chats.map((chat) =>
          h(
            "li",
            {},
            h("button", { type: "button", class: "video", onclick: () => { state.view = "ask"; platform.open(chat.videoId, 0, load); draw(); } },
              h("b", {}, chat.title || "Untitled video"),
              h("span", {}, `${chat.turns.length} ${chat.turns.length === 1 ? "answer" : "answers"}, last on ${new Date(chat.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`)),
            h("button", { type: "button", class: "link", "aria-label": `Delete the chat about ${chat.title}`, onclick: async () => {
              await store.forget(chat.videoId);
              if (chat.videoId === state.videoId) state.chat = await store.chat(chat.videoId);
              drawVideos();
            } }, "Delete"),
          ),
        ),
      ),
    );
  }

  async function drawSettings() {
    const node = await renderSettings({
      platform,
      store,
      onChange: async (settings, wiped) => {
        const reread = settings.captionLanguage !== state.settings.captionLanguage;
        state.settings = settings;
        if (wiped && state.videoId) state.chat = await store.chat(state.videoId);
        if (reread && state.videoId) load(state.videoId, { fresh: true });
      },
    });
    if (state.view === "settings") settingsView.replaceChildren(node);
  }

  // ---- loading a video -------------------------------------------------

  async function useVideo(videoId, video) {
    const chat = await store.chat(videoId);
    if (state.videoId !== videoId) return;
    chat.title = video.title;
    state.video = video;
    state.chat = chat;
    state.problem = null;
    state.loading = false;
    state.query = search.value = "";
    lines = toPassages(video.segments, 150);
    tape.load(video.segments, video.duration);
    store.saveCaptions(videoId, video);
    draw();
    drawLines();
    followNow(true);
  }

  async function load(videoId, { fresh = false } = {}) {
    if (videoId === state.videoId && !fresh) return;
    state.videoId = videoId;
    state.video = null;
    state.chat = null;
    state.problem = null;
    state.loading = Boolean(videoId);
    if (state.view === "videos") state.view = "ask";
    draw();
    if (!videoId) return;

    if (!fresh) {
      const saved = await store.captions(videoId);
      if (state.videoId !== videoId) return;
      if (saved?.segments?.length) return useVideo(videoId, saved);
    }
    let video;
    try {
      video = await platform.captions(videoId, state.settings.captionLanguage);
    } catch (error) {
      video = { segments: [], message: error.message };
    }
    // The person may have moved on while this was loading.
    if (state.videoId !== videoId) return;
    if (video.segments.length) return useVideo(videoId, video);
    state.video = video.title ? video : null;
    state.problem = video;
    state.loading = false;
    draw();
  }

  draw();
  await platform.watch?.(load);
  return { load, show, ask, state };
}
