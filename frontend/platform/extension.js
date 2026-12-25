// The panel inside Chrome's side panel, next to a YouTube tab.

import { getVideoId, watchUrl } from "../lib/video.js";
import { parseJson3, parsePasted } from "../lib/captions.js";
import { readCaptions, seekTo, playerTime } from "../page/probe.js";

const area = {
  get: async (key) => (await chrome.storage.local.get(key))[key],
  set: (key, value) => chrome.storage.local.set({ [key]: value }),
  remove: (keys) => chrome.storage.local.remove(keys),
  keys: async () => Object.keys(await chrome.storage.local.get(null)),
};

export function extensionPlatform() {
  let tabId = null;

  const run = async (func, ...args) => {
    if (tabId === null) return null;
    const [result] = await chrome.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      func,
      args,
    });
    return result?.result ?? null;
  };

  const activeVideo = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    // Chrome only shares the address of tabs on sites the extension asked for.
    const videoId = getVideoId(tab?.url ?? "");
    tabId = videoId ? tab.id : null;
    return videoId;
  };

  return {
    name: "extension",
    area,
    engines: ["openrouter", "device", "server"],

    /** Calls back with the video id of the tab in view, now and on change. */
    async watch(onVideo) {
      const check = async () => onVideo(await activeVideo());
      chrome.tabs.onActivated.addListener(check);
      chrome.tabs.onUpdated.addListener((id, change, tab) => {
        if (tab.active && (change.url || change.status === "complete")) check();
      });
      chrome.windows.onFocusChanged.addListener((id) => {
        if (id !== chrome.windows.WINDOW_ID_NONE) check();
      });
      await check();
    },

    async captions(videoId, language) {
      let result;
      try {
        result = await run(readCaptions, videoId, language);
      } catch {
        result = null;
      }
      if (!result?.ok) return { reason: result?.reason ?? "loading", ...result, segments: [] };
      const segments = result.json3
        ? parseJson3(result.json3)
        : parsePasted(result.lines.join("\n"));
      const { json3, lines, ...meta } = result;
      return { ...meta, segments };
    },

    seek: (videoId, seconds) => run(seekTo, seconds).catch(() => {}),
    time: () => run(playerTime).catch(() => null),
    open: (videoId, seconds) => chrome.tabs.create({ url: watchUrl(videoId, seconds) }),

    /** Asks Chrome for access to the one server address the person typed. */
    allowServer: (base) => chrome.permissions.request({ origins: [`${new URL(base).origin}/*`] }),
  };
}
