// The model's reply becomes a small tree of known pieces, and the panel turns
// that tree into elements with textContent. No HTML from the model, or from a
// caption, is ever parsed as HTML.

import { parseTime } from "./captions.js";

const TIME = "(?:\\d{1,2}:)?\\d{1,3}:\\d{2}";
const RANGE = `${TIME}(?:\\s*[-\\u2013]\\s*${TIME})?`;
const INLINE = new RegExp(
  // [3:12] or [3:12, 4:05] or [3:12-4:05], then **bold**, then `code`
  `[\\[(](${RANGE}(?:\\s*[,;]\\s*${RANGE})*)[\\])]|\\*\\*([^*\\n]+)\\*\\*|\`([^\`\\n]+)\``,
  "g",
);

export function parseInline(text) {
  const out = [];
  let at = 0;
  for (const match of text.matchAll(INLINE)) {
    if (match.index > at) out.push({ type: "text", text: text.slice(at, match.index) });
    if (match[1]) {
      for (const stamp of match[1].split(/\s*[,;]\s*/)) {
        const label = stamp.split(/\s*[-\u2013]\s*/)[0];
        out.push({ type: "time", text: label, t: parseTime(label) });
      }
    } else if (match[2]) {
      out.push({ type: "bold", children: parseInline(match[2]) });
    } else {
      out.push({ type: "code", text: match[3] });
    }
    at = match.index + match[0].length;
  }
  if (at < text.length) out.push({ type: "text", text: text.slice(at) });
  return out;
}

export function parseBlocks(text) {
  const blocks = [];
  for (const raw of String(text).split("\n")) {
    const line = raw.trim();
    const last = blocks.at(-1);
    if (!line) {
      if (last) last.closed = true;
      continue;
    }
    const bullet = line.match(/^[-*\u2022]\s+(.*)/);
    const numbered = line.match(/^\d{1,2}[.)]\s+(.*)/);
    if (bullet || numbered) {
      const type = bullet ? "ul" : "ol";
      const item = parseInline((bullet ?? numbered)[1]);
      if (last?.type === type) last.items.push(item);
      else blocks.push({ type, items: [item] });
      continue;
    }
    const heading = line.match(/^#{1,6}\s+(.*)/);
    if (heading) {
      blocks.push({ type: "p", items: [{ type: "bold", children: parseInline(heading[1]) }], closed: true });
    } else if (last?.type === "p" && !last.closed) {
      last.items.push({ type: "text", text: " " }, ...parseInline(line));
    } else {
      blocks.push({ type: "p", items: parseInline(line) });
    }
  }
  return blocks;
}

/** Every moment an answer points to, in order and without repeats. */
export function citedTimes(text) {
  const times = new Set();
  for (const match of String(text).matchAll(INLINE)) {
    if (!match[1]) continue;
    for (const stamp of match[1].split(/\s*[,;]\s*/)) {
      times.add(parseTime(stamp.split(/\s*[-\u2013]\s*/)[0]));
    }
  }
  return [...times].sort((a, b) => a - b);
}
