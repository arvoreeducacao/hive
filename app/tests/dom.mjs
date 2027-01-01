import assert, { AssertionError } from "node:assert";
import { registerHooks } from "node:module";
import { after } from "node:test";
import * as hooks from "./hooks.mjs";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { Window } from "happy-dom";

registerHooks(hooks);

const nodeSetInterval = globalThis.setInterval;
globalThis.setInterval = (...args) => {
  const timer = nodeSetInterval(...args);
  timer?.unref?.();
  return timer;
};

const APP = fileURLToPath(new URL("..", import.meta.url));
const window = new Window({ url: "http://localhost/", settings: { disableJavaScriptFileLoading: true, disableJavaScriptEvaluation: true, disableCSSFileLoading: true } });
const markup = readFileSync(join(APP, "app.html"), "utf8").replace(/<script[^>]*src="\/assets\/dist\/hive\.mjs"[^>]*><\/script>/, "");
window.document.write(markup);
if (!window.document.fonts) Object.defineProperty(window.document, "fonts", { value: { load: async () => [], check: () => true, ready: Promise.resolve() }, configurable: true });

const SHARED = ["document", "navigator", "location", "localStorage", "sessionStorage", "HTMLElement", "Element", "Node", "Event", "CustomEvent", "KeyboardEvent", "PointerEvent", "MouseEvent", "MutationObserver", "ResizeObserver", "IntersectionObserver", "DOMParser", "Image", "getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame", "matchMedia", "CSS", "Range", "Selection", "NodeFilter", "FileReader", "Blob", "File", "FormData", "AbortController", "Audio", "HTMLInputElement", "HTMLTextAreaElement", "HTMLSelectElement", "SVGElement", "Text", "DocumentFragment", "history", "screen", "innerWidth", "innerHeight", "devicePixelRatio"];
globalThis.window = window;
const FORCED = new Set(["document", "navigator", "location", "localStorage", "sessionStorage", "history", "Event", "CustomEvent", "KeyboardEvent", "MouseEvent", "PointerEvent", "InputEvent", "FocusEvent", "DragEvent", "WheelEvent"]);
const seen = new Set();
for (let proto = window; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
  for (const name of Object.getOwnPropertyNames(proto)) {
    if (seen.has(name) || name === "window" || name === "globalThis" || name === "self" || name === "constructor") continue;
    seen.add(name);
    if (name in globalThis && !FORCED.has(name)) continue;
    let value;
    try { value = window[name]; } catch { continue; }
    if (typeof value === "function" && !/^[A-Z]/.test(name)) value = value.bind(window);
    try { Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); } catch {}
  }
}
for (const name of SHARED) if (!(name in globalThis)) try { Object.defineProperty(globalThis, name, { value: window[name], configurable: true, writable: true }); } catch {}
if (!globalThis.requestAnimationFrame) globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(performance.now()), 16);
if (!globalThis.cancelAnimationFrame) globalThis.cancelAnimationFrame = (id) => clearTimeout(id);
if (!globalThis.matchMedia) globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
if (!globalThis.WebSocket) globalThis.WebSocket = class { constructor() { this.readyState = 3; } send() {} close() {} };
if (!globalThis.Option) globalThis.Option = function (text = "", value = "") { const option = window.document.createElement("option"); option.text = text; option.value = value; return option; };
globalThis.__hiveTestWindow = window;
after(() => window.happyDOM.abort());

const holdsNode = (value) => value instanceof window.Node || (Array.isArray(value) && value.some(holdsNode));
const named = (value) => {
  if (Array.isArray(value)) return value.map(named);
  if (!(value instanceof window.Node)) return value;
  const id = value.id ? ` id="${value.id}"` : "";
  const look = typeof value.className === "string" && value.className ? ` class="${value.className}"` : "";
  return `<${String(value.nodeName).toLowerCase()}${id}${look}>`;
};
for (const kit of [assert, assert.strict]) {
  for (const [name, same] of [["equal", Object.is], ["strictEqual", Object.is], ["deepEqual", isDeepStrictEqual], ["deepStrictEqual", isDeepStrictEqual]]) {
    const check = kit[name];
    kit[name] = function compare(actual, expected, message) {
      if (!holdsNode(actual) && !holdsNode(expected)) return check(...arguments);
      if (same(actual, expected)) return undefined;
      if (message instanceof Error) throw message;
      const [was, wanted] = [named(actual), named(expected)];
      throw new AssertionError({ message: message || `got ${JSON.stringify(was)}, expected ${JSON.stringify(wanted)}`, actual: was, expected: wanted, operator: name, stackStartFn: compare });
    };
  }
}

export const until = async (holds, patience = 10000) => {
  for (const end = Date.now() + patience; !holds() && Date.now() < end;) await new Promise((done) => setTimeout(done, 10));
};
export const dom = window;
export const app = (module) => import(new URL(`../src/app/${module}.js`, import.meta.url).href);
export const state = () => import(new URL("../src/state.js", import.meta.url).href).then((m) => m.st);
let mounted = null;
export const views = () => mounted ||= app("shared").then((shared) => { shared.bootSolid(); return shared; });
