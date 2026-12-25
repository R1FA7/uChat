// Saved data. `area` is anything with async get, set, remove and keys, so the
// same code runs on chrome.storage and on localStorage.

const KEEP_VIDEOS = 40;

export const DEFAULTS = {
  engine: "openrouter", // openrouter, device or server
  key: "",
  model: "",
  dailyLimit: 50,
  serverUrl: "http://localhost:5000",
  accessCode: "",
  captionLanguage: "",
  answerLanguage: "",
};

export const today = (now = new Date()) => now.toISOString().slice(0, 10);

export function createStore(area, defaults = {}) {
  return {
    async settings() {
      return { ...DEFAULTS, ...defaults, ...(await area.get("settings")) };
    },
    async saveSettings(changes) {
      const next = { ...(await this.settings()), ...changes };
      await area.set("settings", next);
      return next;
    },

    /** Questions sent since midnight UTC, when OpenRouter's count resets. */
    async usedToday() {
      const row = await area.get("usage");
      return row?.day === today() ? row.count : 0;
    },
    async countOne() {
      const count = (await this.usedToday()) + 1;
      await area.set("usage", { day: today(), count });
      return count;
    },
    /** OpenRouter says today's questions are gone, whatever this browser counted. */
    async usedUp(limit) {
      await area.set("usage", { day: today(), count: limit });
      return limit;
    },

    async chat(videoId) {
      return (await area.get(`chat:${videoId}`)) ?? { videoId, title: "", turns: [], at: 0 };
    },
    async saveChat(chat) {
      await area.set(`chat:${chat.videoId}`, { ...chat, at: Date.now() });
      await this.prune();
    },
    async forget(videoId) {
      await area.remove([`chat:${videoId}`, `captions:${videoId}`]);
    },
    async recent() {
      const keys = (await area.keys()).filter((key) => key.startsWith("chat:"));
      const chats = await Promise.all(keys.map((key) => area.get(key)));
      return chats.filter((chat) => chat?.turns?.length).sort((a, b) => b.at - a.at);
    },
    async clearChats() {
      const keys = (await area.keys()).filter((key) => /^(chat|captions):/.test(key));
      await area.remove(keys);
    },

    async captions(videoId) {
      return (await area.get(`captions:${videoId}`)) ?? null;
    },
    async saveCaptions(videoId, value) {
      try {
        await area.set(`captions:${videoId}`, { ...value, at: Date.now() });
      } catch {
        // Storage is full. Captions can always be read again.
        const keys = (await area.keys()).filter((key) => key.startsWith("captions:"));
        await area.remove(keys);
      }
    },

    async prune() {
      for (const prefix of ["chat:", "captions:"]) {
        const keys = (await area.keys()).filter((key) => key.startsWith(prefix));
        if (keys.length <= KEEP_VIDEOS) continue;
        const rows = await Promise.all(keys.map(async (key) => ({ key, at: (await area.get(key))?.at ?? 0 })));
        rows.sort((a, b) => b.at - a.at);
        await area.remove(rows.slice(KEEP_VIDEOS).map((row) => row.key));
      }
    },
  };
}

export function localArea(storage = globalThis.localStorage) {
  const prefix = "uchat:";
  return {
    get: async (key) => {
      try {
        return JSON.parse(storage.getItem(prefix + key)) ?? undefined;
      } catch {
        return undefined;
      }
    },
    set: async (key, value) => storage.setItem(prefix + key, JSON.stringify(value)),
    remove: async (keys) => keys.forEach((key) => storage.removeItem(prefix + key)),
    keys: async () =>
      Array.from({ length: storage.length }, (_, i) => storage.key(i))
        .filter((key) => key.startsWith(prefix))
        .map((key) => key.slice(prefix.length)),
  };
}

export function memoryArea() {
  const map = new Map();
  return {
    get: async (key) => structuredClone(map.get(key)),
    set: async (key, value) => void map.set(key, structuredClone(value)),
    remove: async (keys) => keys.forEach((key) => map.delete(key)),
    keys: async () => [...map.keys()],
  };
}
