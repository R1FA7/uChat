import { mount } from "./ui/app.js";
import { webPlatform } from "./platform/web.js";

mount(document.getElementById("app"), webPlatform());
