// Everything about turning a web address into a YouTube video id.

const ID = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);

export const isVideoId = (value) => typeof value === "string" && ID.test(value);

/** Returns the 11 character id, or null when the address is not a video. */
export function getVideoId(input) {
  const raw = String(input ?? "").trim();
  if (isVideoId(raw)) return raw;

  let url;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  const parts = url.pathname.split("/").filter(Boolean);
  let id = null;

  if (host === "youtu.be") {
    id = parts[0];
  } else if (HOSTS.has(host)) {
    if (parts[0] === "watch") id = url.searchParams.get("v");
    else if (["shorts", "embed", "live", "v"].includes(parts[0])) id = parts[1];
  }
  return isVideoId(id) ? id : null;
}

export function watchUrl(id, seconds = 0) {
  const at = Math.floor(seconds);
  return `https://www.youtube.com/watch?v=${id}${at > 0 ? `&t=${at}s` : ""}`;
}
