// Decides which parts of a transcript go to the model.
//
// Free AI plans count requests, not words, so a video that fits is sent whole:
// one request, nothing missed. Only long videos are searched, with BM25, which
// runs in a few milliseconds and needs no model download.
// backend/retrieval.py does the same thing; tests/fixtures keeps them in step.

const STOP = new Set(
  ("a an and are as at be but by can did do does for from had has have he her his how i if in " +
    "is it its me my of on or our she so that the their them then there these they this to was " +
    "we were what when where which who why will with you your about say says said video").split(" "),
);

export function tokenize(text) {
  const words = text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const out = [];
  for (const word of words) {
    // Chinese, Japanese and Thai do not put spaces between words.
    if (/[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f]/.test(word)) {
      const chars = [...word];
      if (chars.length === 1) out.push(word);
      for (let i = 0; i < chars.length - 1; i++) out.push(chars[i] + chars[i + 1]);
    } else if (!STOP.has(word)) {
      out.push(stem(word));
    }
  }
  return out;
}

function stem(word) {
  if (!/^[a-z]{4,}$/.test(word)) return word;
  for (const ending of ["ing", "ed", "es", "s"]) {
    if (word.endsWith(ending) && word.length - ending.length >= 3 && !word.endsWith("ss")) {
      return word.slice(0, -ending.length);
    }
  }
  return word;
}

/** Groups caption lines into passages of roughly `size` characters. */
export function toPassages(segments, size = 700) {
  const out = [];
  let current = null;
  for (const seg of segments) {
    if (current && current.text.length + seg.text.length + 1 > size) {
      out.push(current);
      current = null;
    }
    if (!current) current = { t: seg.t, end: seg.t + seg.d, text: seg.text };
    else {
      current.text += ` ${seg.text}`;
      current.end = seg.t + seg.d;
    }
  }
  if (current) out.push(current);
  return out;
}

/** Passage indexes, best match first. Passages that share no word are left out. */
export function rank(passages, query) {
  const terms = [...new Set(tokenize(query))];
  const docs = passages.map((p) => tokenize(p.text));
  const average = docs.reduce((n, d) => n + d.length, 0) / (docs.length || 1) || 1;
  const scores = docs.map(() => 0);

  for (const term of terms) {
    const counts = docs.map((d) => d.reduce((n, w) => n + (w === term ? 1 : 0), 0));
    const seen = counts.filter(Boolean).length;
    if (!seen) continue;
    const idf = Math.log(1 + (docs.length - seen + 0.5) / (seen + 0.5));
    counts.forEach((tf, i) => {
      if (tf) scores[i] += (idf * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * docs[i].length) / average));
    });
  }
  return scores
    .map((score, i) => ({ score, i }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((row) => row.i);
}

const cost = (passage) => passage.text.length + 12;

/** Spreads the picks over the whole video, for summaries and for no match. */
function spread(passages, budget) {
  const total = passages.reduce((n, p) => n + cost(p), 0);
  const step = Math.max(1, total / budget);
  const picked = [];
  let used = 0;
  for (let at = 0; Math.floor(at) < passages.length; at += step) {
    const i = Math.floor(at);
    if (used + cost(passages[i]) > budget) break;
    used += cost(passages[i]);
    picked.push(i);
  }
  return picked;
}

/**
 * Returns { passages, whole }. `whole` says whether the model sees everything,
 * so the panel can be honest about it.
 */
export function selectContext(segments, question, { budget = 48000, overview = false } = {}) {
  const passages = toPassages(segments);
  if (passages.reduce((n, p) => n + cost(p), 0) <= budget) return { passages, whole: true };

  const ranked = overview ? [] : rank(passages, question);
  if (!ranked.length) {
    return { passages: spread(passages, budget).map((i) => passages[i]), whole: false };
  }

  // Half the room is plenty for a question, and the neighbours of a good match
  // usually hold the rest of the thought.
  const limit = budget / 2;
  const chosen = new Set();
  let used = 0;
  const add = (i) => {
    if (i < 0 || i >= passages.length || chosen.has(i) || used + cost(passages[i]) > limit) return;
    chosen.add(i);
    used += cost(passages[i]);
  };
  add(0);
  for (const i of ranked) {
    add(i);
    add(i + 1);
    add(i - 1);
  }
  return { passages: [...chosen].sort((a, b) => a - b).map((i) => passages[i]), whole: false };
}
