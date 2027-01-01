import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { app, dom } from "./dom.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const browserRoutes = readFileSync(join(here, "..", "routes", "browser.mjs"), "utf8");
const preload = readFileSync(join(here, "..", "main", "preload.js"), "utf8");
const picker = readFileSync(join(here, "..", "main", "seat-preload.js"), "utf8");
const panesSource = readFileSync(join(here, "..", "src", "app", "chat-and-panes.js"), "utf8");
const cut = (t, a, b, w) => { const i = t.indexOf(a); assert.ok(i >= 0, `${w}: ${a}`); const j = t.indexOf(b, i); assert.ok(j > i, `${w}: ${b}`); return t.slice(i, j); };

const { bornWebFrame, sendPickReference, webPaneOf } = await app("chat-and-panes");

function dialled(run) {
  const was = globalThis.fetch;
  const calls = [];
  globalThis.fetch = (url, init) => { calls.push({ url, body: init && init.body ? JSON.parse(init.body) : null }); return Promise.resolve({ ok: true, json: async () => ({}) }); };
  return Promise.resolve(run()).then(() => calls).finally(() => { globalThis.fetch = was; });
}

test("the picker preload only talks to the host, and is inert until toggled", () => {
  assert.match(picker, /ipcRenderer\.sendToHost\("hive-ask"/);
  assert.match(picker, /ipcRenderer\.on\("hive-pick-mode"/);
  const click = cut(picker, "function onClick", "function setPicking", "seat-preload");
  assert.match(click, /if \(!picking\) return;/);
  assert.match(click, /ev\.preventDefault\(\)/);
  assert.match(picker, /addEventListener\("keydown"/);
});

test("main sets the picker preload only for seat browser tabs", () => {
  const main = readFileSync(join(here, "..", "main.js"), "utf8");
  assert.match(main, /on\("will-attach-webview"/);
  const attach = cut(main, 'on("will-attach-webview"', "});", "main.js");
  assert.match(attach, /if \(!String\(params\.partition \|\| ""\)\.includes\("seat-browser"\)\) return;/);
  assert.match(attach, /webPreferences\.preload = join\(HERE, "main", "seat-preload\.js"\)/);
  assert.ok(!preload.includes("pickerPreload"), "preload.js must not build paths (it is sandboxed)");
});

test("a browser tab keeps its own zoom, so zooming one tab of a site leaves the other tabs of that site alone", () => {
  const main = readFileSync(join(here, "..", "main.js"), "utf8");
  const attach = cut(main, 'on("will-attach-webview"', "});", "main.js");
  assert.match(attach, /webPreferences\.zoomMode = "isolated";/, "the default zoom mode keys the zoom by host across the whole seat-browser partition");
});

test("a page that paints no background stands on the browser's own, not on the dark panel behind it", () => {
  const frame = bornWebFrame(document.createElement("div"), "picker-seat", { id: "t0", url: "https://acme.example/" });
  assert.equal(frame.getAttribute("webpreferences"), "transparent=no", "a guest is transparent by default, and black text on the panel cannot be read");
});

test("a pick coming up from the page's own preload becomes a reference the seat can read", async () => {
  const yard = document.createElement("div");
  const frame = bornWebFrame(yard, "picker-seat", { id: "t1", url: "https://example.com/" });
  const calls = await dialled(() => {
    const ev = new dom.Event("ipc-message");
    ev.channel = "hive-ask";
    ev.args = [{ selector: "main > h1", tag: "h1", text: "Olá", said: "", url: "https://example.com/" }];
    frame.dispatchEvent(ev);
  });
  assert.equal(calls.length, 1, "the webview heard nothing coming up from the page");
  assert.equal(calls[0].url, "/api/browser/reference");
  assert.equal(calls[0].body.selector, "main > h1");
  assert.equal(calls[0].body.name, "picker-seat");
});

test("the picker crop is captured to the element rect and posted", async () => {
  const rects = [];
  const frame = { capturePage: async (r) => { rects.push(r); return { toDataURL: () => "data:image/png;base64,ok" }; } };
  const rect = { x: 4, y: 8, width: 120, height: 40 };
  const calls = await dialled(() => sendPickReference("a", frame, { selector: ".card", rect, url: "https://example.com/" }));
  assert.deepEqual(rects, [rect], "the crop must follow the element, not the whole page");
  assert.equal(calls[0].url, "/api/browser/reference");
  assert.equal(calls[0].body.crop, "data:image/png;base64,ok");
});

test("a pick with no selector never reaches the server", async () => {
  const frame = { capturePage: async () => ({ toDataURL: () => "data:image/png;base64,ok" }) };
  assert.deepEqual(await dialled(() => sendPickReference("a", frame, { rect: { width: 10, height: 10 } })), []);
  assert.deepEqual(await dialled(() => sendPickReference("a", frame, null)), []);
});

test("a capture that throws still sends the reference, crop-less", async () => {
  const frame = { capturePage: async () => { throw new Error("no frame"); } };
  const calls = await dialled(() => sendPickReference("a", frame, { selector: ".card", rect: { width: 10, height: 10 } }));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.crop, "");
});

test("the reference route sanitizes untrusted page text before it becomes a turn", () => {
  const r = cut(browserRoutes, '"/api/browser/reference"', '"/api/browser/profile"', "routes/browser.mjs");
  assert.ok(browserRoutes.includes("u0000") && browserRoutes.includes("u001f"), "strips control chars");
  assert.match(browserRoutes, /const clean = /, "has a clean() sanitizer");
  assert.match(r, /if \(!selector\) return json/);
  assert.match(r, /referência do navegador:/);
  assert.match(r, /const said = clean\(asked\.said, 2000\)/, "the words the person typed are sanitised too");
});

test("the reference does not press enter when the seat is waiting on the person", () => {
  const r = cut(browserRoutes, '"/api/browser/reference"', '"/api/browser/profile"', "routes/browser.mjs");
  assert.match(r, /const submit = seat && seat\.state !== "needs"/);
});


test("the click on an element opens the box instead of firing a line at the chat", () => {
  const click = cut(picker, "function onClick", "function setPicking", "seat-preload");
  assert.ok(!click.includes("sendToHost"), "the click must not send anything on its own any more");
  assert.match(click, /openAsk\(pickedFrom\(el\)\)/);
  assert.match(picker, /ipcRenderer\.sendToHost\("hive-ask"/);
});

test("a click on the hive's own furniture never becomes a reference", () => {
  const click = cut(picker, "function onClick", "function setPicking", "seat-preload");
  for (const mark of ["__hive_ask", "__hive_quote"]) {
    assert.match(click, new RegExp(mark), `${mark} has to stay out of the target`);
  }
});

test("the pointing mode goes off once a pick comes in", () => {
  const pick = cut(panesSource, "async function sendPickReference(name, frame, pick)", "async function sendScreenPrint", "chat-and-panes.js");
  assert.match(pick, /setWebPick\(name, false\)/, "otherwise the button stays lit and the next click only turns it off");
});

test("the picker tells the server which seat it came from", () => {
  const born = cut(panesSource, "function bornWebFrame(yard, name, t) {", "\n}\n", "chat-and-panes.js");
  assert.match(born, /ev\.channel === "hive-ask"\) sendPickReference\(name, frame/);
  assert.match(born, /ev\.channel === "hive-pick-cancel"\) setWebPick\(name, false\)/);
  assert.match(panesSource, /function bornWebFrame\(yard, name, t\) \{/, "name is an argument here — a bare name in any other scope is window.name, and the server refuses it");
});

test("a stretch of the page can be quoted into the chat, like a stretch of an answer", () => {
  assert.match(picker, /ipcRenderer\.sendToHost\("hive-quote"/);
  const read = cut(picker, "function readSelection() {", "\n}\n", "seat-preload");
  assert.match(read, /sel\.isCollapsed/, "an empty selection is not a quote");
  assert.match(read, /quoteBtn\.contains\(sel\.anchorNode\)/, "selecting the button itself is not a quote");
  assert.match(read, /slice\(0, QUOTE_CEILING\)/, "a page cannot push an unbounded string into the chat");
  const offer = cut(picker, "function offerQuote() {", "\n}\n", "seat-preload");
  assert.match(offer, /if \(picking\) return dropQuote\(\);/, "the picker and the quote never fight over one click");

  const born = cut(panesSource, "function bornWebFrame(yard, name, t) {", "\n}\n", "chat-and-panes.js");
  assert.match(born, /ev\.channel === "hive-quote"\) sendPageQuote\(name, ev\.args\[0\]\)/);
  const land = cut(panesSource, "function sendPageQuote(name, quote) {", "\n}\n", "chat-and-panes.js");
  assert.match(land, /e\.quotes\.add\(said, /, "it lands in the same tray the chat quote uses");
});

test("esc in the address bar puts the address back and lets go of the keyboard", () => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const pane = webPaneOf(host, { name: "esc-bar" });
  const input = pane.querySelector(".web-url input");
  input.dataset.h = "https://example.com/";
  input.value = "half typed";
  input.focus();
  const press = new dom.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  input.dispatchEvent(press);
  assert.equal(press.defaultPrevented, true);
  assert.equal(input.value, "https://example.com/");
  assert.notEqual(document.activeElement, input, "the next esc reaches the chat and minimizes it");
  host.remove();
});
