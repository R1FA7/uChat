// The same panel as a web page, served by the uChat server. This is the way in
// from a phone, where Chrome has no extensions.

import { getVideoId } from "../lib/video.js";
import { localArea } from "../lib/store.js";
import { h } from "../ui/dom.js";

const PLAYER = "https://www.youtube-nocookie.com";

export function webPlatform() {
  const frame = h("iframe", {
    title: "YouTube player",
    allow: "autoplay; encrypted-media; picture-in-picture; fullscreen",
    referrerpolicy: "strict-origin-when-cross-origin",
  });
  const player = h("div", { class: "player", hidden: true }, frame);
  let now = null;
  let shown = null;

  // YouTube's embed protocol. Speaking it directly saves loading their script.
  const tell = (message) => frame.contentWindow?.postMessage(JSON.stringify({ id: 1, channel: "widget", ...message }), PLAYER);
  frame.addEventListener("load", () => shown && tell({ event: "listening" }));
  addEventListener("message", (event) => {
    if (event.origin !== PLAYER || event.source !== frame.contentWindow) return;
    try {
      const { info } = JSON.parse(event.data);
      if (typeof info?.currentTime === "number") now = info.currentTime;
    } catch {
      // Not one of the player's messages.
    }
  });

  const showPlayer = (videoId) => {
    player.hidden = !videoId;
    now = null;
    if (videoId && shown !== videoId) {
      const params = new URLSearchParams({ enablejsapi: "1", playsinline: "1", rel: "0", origin: location.origin });
      frame.src = `${PLAYER}/embed/${videoId}?${params}`;
    }
    shown = videoId;
  };

  const go = (videoId, onVideo, push = true) => {
    if (push) history.pushState({}, "", videoId ? `?v=${videoId}` : location.pathname);
    showPlayer(videoId);
    onVideo(videoId);
  };

  return {
    name: "web",
    area: localArea(),
    engines: ["server"],
    defaults: { engine: "server", serverUrl: "" },
    emptyTitle: "Paste a YouTube link to start",
    emptyText: "uChat reads the video's captions, answers questions about it, and shows you where each answer is.",
    whyNot: {
      blocked: ["YouTube didn't give this server the captions", "It often turns away servers on hosting services. Paste the transcript below, or run uChat on your own computer."],
    },

    header({ openVideo }) {
      const input = h("input", { type: "url", id: "link", inputmode: "url", placeholder: "youtube.com/watch?v=…", "aria-label": "YouTube link", autocomplete: "off" });
      const note = h("p", { class: "field-note bad", role: "alert", hidden: true }, "That isn't a link to a YouTube video.");
      return h(
        "div",
        {},
        h(
          "form",
          {
            class: "open-link",
            novalidate: true,
            onsubmit: (event) => {
              event.preventDefault();
              const videoId = getVideoId(input.value);
              note.hidden = Boolean(videoId);
              if (!videoId) return input.focus();
              input.value = "";
              input.blur();
              go(videoId, openVideo);
            },
          },
          h("div", { class: "joined" }, input, h("button", { class: "strong" }, "Open")),
          note,
        ),
        player,
      );
    },

    async watch(onVideo) {
      // "url" and "text" arrive when someone shares a video to the installed app.
      const read = () => {
        const params = new URLSearchParams(location.search);
        const shared = [params.get("v"), params.get("url"), ...(params.get("text") ?? "").split(/\s+/)];
        return shared.map((value) => value && getVideoId(value)).find(Boolean) ?? null;
      };
      addEventListener("popstate", () => go(read(), onVideo, false));
      go(read(), onVideo, false);
    },

    async captions(videoId, language) {
      let settings = {};
      try {
        settings = JSON.parse(localStorage.getItem("uchat:settings")) ?? {};
      } catch {
        // Nothing saved yet.
      }
      const response = await fetch(`transcript/${videoId}?lang=${encodeURIComponent(language)}`, {
        headers: settings.accessCode ? { "X-Access-Code": settings.accessCode } : {},
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) return data;
      return { segments: [], reason: data.reason, message: data.reason ? "" : data.error || "The server didn't answer. Try again." };
    },

    seek: (videoId, seconds) => {
      tell({ event: "command", func: "seekTo", args: [seconds, true] });
      tell({ event: "command", func: "playVideo", args: [] });
      now = seconds;
    },
    time: async () => now,
    open: (videoId, seconds, openVideo) => go(videoId, openVideo),
  };
}
