import { mount } from "../frontend/ui/app.js";
import { demoPlatform } from "../frontend/platform/demo.js";
import { DEMO_VIDEO } from "../frontend/platform/demo-video.js";
import { lineAt } from "../frontend/lib/captions.js";

const { segments } = DEMO_VIDEO;
const [before, now, after] = ["before", "now", "after"].map((name) => document.querySelector(`.screen .${name}`));
const button = document.querySelector(".play");
let shown = -1;

const platform = demoPlatform({
  onTime(at, playing) {
    button.textContent = playing ? "Pause" : at > 0 ? "Keep playing" : "Play the talk";
    const index = Math.max(0, lineAt(segments, at));
    if (index === shown) return;
    shown = index;
    before.textContent = segments[index - 1]?.text ?? "";
    now.firstElementChild.textContent = segments[index].text;
    after.textContent = segments[index + 1]?.text ?? "";
  },
});
button.addEventListener("click", () => platform.toggle());

mount(document.getElementById("app"), platform);
