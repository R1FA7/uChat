// Caption parsing and formatting. A transcript is an array of
// { t: start in seconds, d: duration in seconds, text } in time order.

const clean = (text) => text.replace(/\s+/g, " ").trim();

/** YouTube's json3 caption format. */
export function parseJson3(data) {
  const out = [];
  for (const event of data?.events ?? []) {
    if (!event.segs || event.aAppend) continue;
    const text = clean(event.segs.map((seg) => seg.utf8 ?? "").join(""));
    if (!text) continue;
    out.push({
      t: (event.tStartMs ?? 0) / 1000,
      d: (event.dDurationMs ?? 0) / 1000,
      text,
    });
  }
  return out;
}

const STAMP = /^\[?((?:\d{1,2}:)?\d{1,3}:\d{2})(?:[.,]\d{1,3})?\]?/;

export function parseTime(stamp) {
  return stamp.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

/**
 * Transcript text a person pasted. Understands YouTube's own transcript panel
 * (a time, then the line), "0:12 some words", and .srt/.vtt files. Text with
 * no times still works, it just cannot link back to a moment.
 */
export function parsePasted(raw) {
  const out = [];
  let current = null;
  const lines = String(raw ?? "").replace(/^\uFEFF/, "").split(/\r?\n/);

  lines.forEach((source, i) => {
    const line = source.trim();
    if (!line || line === "WEBVTT") return;
    // The counter above each block of an .srt file.
    if (/^\d+$/.test(line) && lines[i + 1]?.includes("-->")) return;

    const match = line.match(STAMP);
    if (match) {
      const rest = line.includes("-->") ? "" : line.slice(match[0].length);
      current = { t: parseTime(match[1]), d: 0, text: clean(rest.replace(/^[\s\-:|]+/, "")) };
      out.push(current);
    } else if (current) {
      current.text = clean(`${current.text} ${line}`);
    } else {
      out.push({ t: 0, d: 0, text: clean(line), untimed: true });
    }
  });

  const rows = out.filter((row) => row.text);
  rows.forEach((row, i) => {
    const next = rows[i + 1];
    row.d = next ? Math.max(0, next.t - row.t) : 5;
  });
  return rows;
}

/**
 * Which caption track to read. People's own captions beat automatic ones, and
 * a preferred language beats both when the video has it.
 */
export function pickTrack(tracks, preferred = "") {
  if (!tracks?.length) return null;
  const base = (code) => String(code ?? "").toLowerCase().split("-")[0];
  const auto = tracks.find((track) => track.kind === "asr");
  const spoken = base(auto?.languageCode);
  const wanted = base(preferred);

  const score = (track) => {
    const lang = base(track.languageCode);
    let points = track.kind === "asr" ? 0 : 1;
    if (wanted && lang === wanted) points += 8;
    if (spoken && lang === spoken) points += 4;
    if (!spoken && lang === "en") points += 2;
    return points;
  };
  return [...tracks].sort((a, b) => score(b) - score(a))[0];
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

const srtTime = (seconds) => {
  const ms = Math.round(seconds * 1000);
  const pad = (n, width = 2) => String(n).padStart(width, "0");
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(
    Math.floor(ms / 1000) % 60,
  )},${pad(ms % 1000, 3)}`;
};

export const toText = (segments) =>
  segments.map((s) => `${formatTime(s.t)} ${s.text}`).join("\n");

export const toSrt = (segments) =>
  segments
    .map((s, i) => `${i + 1}\n${srtTime(s.t)} --> ${srtTime(s.t + (s.d || 2))}\n${s.text}\n`)
    .join("\n");

/** Index of the line being spoken at `time`, or -1 before the first one. */
export function lineAt(segments, time) {
  let low = 0;
  let high = segments.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (segments[mid].t <= time + 0.05) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}
