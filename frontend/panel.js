import { mount } from "./ui/app.js";
import { extensionPlatform } from "./platform/extension.js";

mount(document.getElementById("app"), extensionPlatform());
