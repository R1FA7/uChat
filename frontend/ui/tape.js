// The strip at the top is the whole video laid out left to right. Bar height
// is how much is said at that point, so silence and dense stretches show. The
// yellow marks are the moments the latest answer, or a search, points to.
import { h } from "./dom.js";
import { formatTime } from "../lib/captions.js";

const NS = "http://www.w3.org/2000/svg";
const BARS = 96;

export function createTape(onSeek) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${BARS} 30`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  const speech = document.createElementNS(NS, "g");
  svg.append(speech);

  const marks = h("div", { class: "tape-marks", "aria-hidden": "true" });
  const head = h("div", { class: "tape-head", hidden: true });
  const hint = h("output", { class: "tape-hint", hidden: true });
  const range = h("input", {
    type: "range",
    min: 0,
    max: 1,
    step: 1,
    value: 0,
    "aria-label": "Jump to a moment in the video",
  });
  const root = h("div", { class: "tape" }, svg, marks, head, range, hint);
  let duration = 1;

  const place = (node, t) => node.style.setProperty("left", `${Math.min(100, (t / duration) * 100)}%`);
  const showHint = (t) => {
    hint.hidden = false;
    hint.textContent = formatTime(t);
    place(hint, Math.min(Math.max(t, duration * 0.06), duration * 0.94));
  };

  range.addEventListener("input", () => {
    range.setAttribute("aria-valuetext", formatTime(range.value));
    showHint(Number(range.value));
  });
  range.addEventListener("change", () => onSeek(Number(range.value)));
  range.addEventListener("pointermove", (event) => {
    const box = range.getBoundingClientRect();
    showHint(Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * duration);
  });
  for (const type of ["pointerleave", "blur"]) range.addEventListener(type, () => (hint.hidden = true));

  return {
    root,
    load(segments, length) {
      const last = segments.at(-1);
      duration = Math.max(1, length || (last ? last.t + last.d : 1));
      range.max = String(Math.floor(duration));
      const sums = new Array(BARS).fill(0);
      for (const seg of segments) {
        const from = Math.min(BARS - 1, Math.floor((seg.t / duration) * BARS));
        const to = Math.min(BARS - 1, Math.max(from, Math.ceil(((seg.t + seg.d) / duration) * BARS) - 1));
        for (let i = from; i <= to; i++) sums[i] += seg.text.length / (to - from + 1);
      }
      const top = Math.max(...sums, 1);
      speech.replaceChildren(
        ...sums.map((sum, i) => {
          const bar = document.createElementNS(NS, "rect");
          const height = sum ? 3 + (sum / top) * 21 : 1;
          bar.setAttribute("x", String(i + 0.14));
          bar.setAttribute("y", String(15 - height / 2));
          bar.setAttribute("width", "0.72");
          bar.setAttribute("height", String(height));
          return bar;
        }),
      );
      this.mark([]);
      this.time(null);
    },
    mark(times) {
      marks.replaceChildren(
        ...times
          .filter((t) => t <= duration)
          .slice(0, 80)
          .map((t) => {
            const mark = h("i");
            place(mark, t);
            return mark;
          }),
      );
    },
    time(t) {
      head.hidden = t === null || t === undefined;
      if (head.hidden) return;
      place(head, t);
      if (document.activeElement !== range) range.value = String(Math.floor(t));
    },
  };
}
