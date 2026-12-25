// The real panel on a made-up video, for the website. Example answers are
// written in advance; any other question runs the real transcript search.

import { formatTime } from "../lib/captions.js";
import { rank, toPassages } from "../lib/retrieve.js";
import { memoryArea } from "../lib/store.js";
import { DEMO_ANSWERS, DEMO_ID, DEMO_KINDS, DEMO_VIDEO } from "./demo-video.js";

const pause = (ms, signal) =>
  new Promise((done, stop) => {
    const timer = setTimeout(done, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      stop(new DOMException("Stopped", "AbortError"));
    });
  });

function searchAnswer(question) {
  const passages = toPassages(DEMO_VIDEO.segments, 160);
  const hits = rank(passages, question).slice(0, 3).sort((a, b) => a - b);
  if (!hits.length) return "The video doesn't cover that. Try asking about the fridge, the freezer, or saving a stale loaf.";
  return `This demo has no AI model behind it, so here is where the talk comes closest:\n\n${hits
    .map((i) => `- [${formatTime(passages[i].t)}] ${passages[i].text}`)
    .join("\n")}`;
}

export function demoPlatform({ onTime, downloads = true } = {}) {
  let at = 0;
  let playing = false;
  let last = performance.now();
  const tick = () => {
    const now = performance.now();
    if (playing) at = Math.min(DEMO_VIDEO.duration, at + (now - last) / 1000);
    if (at >= DEMO_VIDEO.duration) playing = false;
    last = now;
    onTime?.(at, playing);
  };
  setInterval(tick, 200);

  return {
    name: "demo",
    area: memoryArea(),
    engines: ["demo"],
    downloads,
    quotaText: "Demo with example answers. The real one answers anything.",
    watch: (onVideo) => onVideo(DEMO_ID),
    captions: async () => DEMO_VIDEO,
    seek(videoId, seconds) {
      at = seconds;
      playing = true;
      last = performance.now();
      tick();
    },
    toggle() {
      if (at >= DEMO_VIDEO.duration) at = 0;
      playing = !playing;
      last = performance.now();
      tick();
      return playing;
    },
    time: async () => at,
    open: (videoId, seconds, openVideo) => openVideo(videoId),
    async ask({ question, kind, signal, onText }) {
      const text = DEMO_KINDS[kind] ?? DEMO_ANSWERS.find((row) => row.match.test(question))?.text ?? searchAnswer(question);
      await pause(500, signal);
      if (kind === "quiz") return { text, model: "Example" };
      const words = text.split(/(?<=\s)/);
      for (let i = 0; i < words.length; i += 3) {
        onText(words.slice(0, i + 3).join(""));
        await pause(40, signal);
      }
      return { text, model: "Example" };
    },
  };
}
