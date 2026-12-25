// These functions run inside the YouTube tab, injected only when the panel
// asks for something. Each must stand alone: Chrome copies its source into the
// page, so it cannot use anything defined outside itself.

/**
 * Reads the current video's captions with the person's own YouTube page, so no
 * server is involved and nothing gets blocked. YouTube only hands captions to
 * its own player, so this reuses the player's request instead of making up one:
 *
 *   1. a request the player already made for captions,
 *   2. otherwise captions are switched on for a moment and then put back,
 *   3. otherwise the "Show transcript" list on the page is read.
 *
 * Returns { ok, title, author, duration, language, auto, json3 | lines } or
 * { ok: false, reason }.
 */
export async function readCaptions(videoId, preferred) {
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const base = (code) => String(code || "").toLowerCase().split("-")[0];

  const player = document.querySelector("#movie_player, #shorts-player");
  let info = null;
  for (let i = 0; i < 20; i++) {
    info = player?.getPlayerResponse?.();
    if (info?.videoDetails?.videoId === videoId) break;
    info = null;
    await wait(250);
  }
  if (!info) return { ok: false, reason: "loading" };

  const details = info.videoDetails;
  const meta = {
    title: details.title || document.title.replace(/ - YouTube$/, ""),
    author: details.author || "",
    duration: Number(details.lengthSeconds) || 0,
  };
  const tracks = info.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
  if (!tracks.length) {
    return { ok: false, reason: details.isLive ? "live" : "none", ...meta };
  }

  // Same order as pickTrack in lib/captions.js.
  const auto = tracks.find((track) => track.kind === "asr");
  const spoken = base(auto?.languageCode);
  const score = (track) => {
    const lang = base(track.languageCode);
    return (
      (track.kind === "asr" ? 0 : 1) +
      (preferred && lang === base(preferred) ? 8 : 0) +
      (spoken && lang === spoken ? 4 : 0) +
      (!spoken && lang === "en" ? 2 : 0)
    );
  };
  const track = [...tracks].sort((a, b) => score(b) - score(a))[0];
  const found = {
    ok: true,
    ...meta,
    language: track.languageCode,
    auto: track.kind === "asr",
  };

  const isCaptionRequest = (address) => {
    try {
      const url = new URL(address, location.href);
      return (
        url.protocol === "https:" &&
        /^(www|m)\.youtube\.com$/.test(url.hostname) &&
        url.pathname === "/api/timedtext" &&
        url.searchParams.get("v") === videoId
      );
    } catch {
      return false;
    }
  };

  const download = async (address) => {
    const url = new URL(address, location.href);
    url.searchParams.set("fmt", "json3");
    url.searchParams.delete("tlang");
    if (url.searchParams.get("lang") !== track.languageCode || (track.kind || "") !== (url.searchParams.get("kind") || "")) {
      url.searchParams.set("lang", track.languageCode);
      if (track.kind) url.searchParams.set("kind", track.kind);
      else url.searchParams.delete("kind");
      if (track.name?.simpleText) url.searchParams.set("name", track.name.simpleText);
      else url.searchParams.delete("name");
    }
    try {
      const response = await fetch(url);
      const body = await response.text();
      const data = body && JSON.parse(body);
      return data?.events?.some((event) => event.segs) ? data : null;
    } catch {
      return null;
    }
  };

  // An observer also hears requests that no longer fit in the page's own list.
  const seen = [];
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) if (isCaptionRequest(entry.name)) seen.push(entry.name);
  });
  observer.observe({ type: "resource", buffered: true });

  const trySeen = async () => {
    while (seen.length) {
      const json3 = await download(seen.pop());
      if (json3) return json3;
    }
    return null;
  };

  try {
    await wait(50);
    let json3 = await trySeen();

    if (!json3 && player.setOption) {
      const before = player.getOption?.("captions", "track");
      const wasOn = Boolean(before && before.languageCode);
      player.loadModule?.("captions");
      // Six seconds is plenty, but an advert hides the captions until it ends,
      // so time spent on adverts doesn't count, up to 45 seconds.
      const started = Date.now();
      for (let i = 0; i < 24 && !json3 && Date.now() - started < 45000; ) {
        if (!player.classList.contains("ad-showing")) {
          if (i % 6 === 0) player.setOption("captions", "track", { languageCode: track.languageCode });
          i++;
        }
        await wait(250);
        json3 = await trySeen();
      }
      if (wasOn) player.setOption("captions", "track", before);
      else {
        player.setOption("captions", "track", {});
        player.unloadModule?.("captions");
      }
    }
    if (json3) return { ...found, json3 };
  } finally {
    observer.disconnect();
  }

  // Last resort: the transcript list YouTube shows under the description.
  const rows = () =>
    [...document.querySelectorAll("ytd-transcript-segment-renderer, transcript-segment-view-model")].filter(
      (row) => row.offsetParent !== null || row.closest("[target-id*='transcript']"),
    );
  if (!rows().length) {
    document.querySelector("ytd-video-description-transcript-section-renderer button")?.click();
    for (let i = 0; i < 24 && !rows().length; i++) await wait(250);
  }
  const lines = rows()
    .map((row) => row.textContent.replace(/\s+/g, " ").trim())
    .filter((line) => /^\d/.test(line))
    // The time is there twice, the second time spelled out for screen readers.
    .map((line) => line.replace(/^([\d:]+)\s*(?:\d+ (?:hour|minute|second)s?,?\s*)+/, "$1 "));
  if (lines.length) return { ...found, lines };

  return { ok: false, reason: "blocked", ...meta };
}

export function seekTo(seconds) {
  const player = document.querySelector("#movie_player, #shorts-player");
  if (player?.seekTo) {
    player.seekTo(seconds, true);
    player.playVideo?.();
    return true;
  }
  const video = document.querySelector("video");
  if (!video) return false;
  video.currentTime = seconds;
  video.play?.().catch(() => {});
  return true;
}

export function playerTime() {
  const player = document.querySelector("#movie_player, #shorts-player");
  if (player?.classList.contains("ad-showing")) return null;
  return player?.getCurrentTime?.() ?? document.querySelector("video")?.currentTime ?? null;
}
