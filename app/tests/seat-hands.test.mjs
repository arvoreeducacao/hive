import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { NAMED_KEYS, createSeatHands, editOf, keyOfLetter, modifiersOf, strokeOf } = createRequire(import.meta.url)("../main/seat-hands.js");

function page({ on = {}, id = 7 } = {}) {
  const sent = [];
  const typed = [];
  const link = new EventEmitter();
  let gone = false;
  const wc = {
    id, sent, typed, link, edits: [],
    end: () => { gone = true; },
    isDestroyed: () => gone,
    sendInputEvent: (event) => typed.push(event),
    selectAll: () => wc.edits.push("selectAll"),
    undo: () => wc.edits.push("undo"),
    redo: () => wc.edits.push("redo")
  };
  link.sendCommand = async (method, params) => {
    if (gone) throw new Error("Object has been destroyed");
    sent.push({ method, params });
    return on[method]?.(params, wc);
  };
  return wc;
}

const handsOn = (options = {}) => createSeatHands({ debuggerOf: (wc) => wc.link, mac: true, ...options });
const mouse = (wc) => wc.sent.filter((one) => one.method === "Input.dispatchMouseEvent").map(({ params }) => params);
const said = (wc, method) => wc.sent.filter((one) => one.method === method).map(({ params }) => params);

test("a key is a letter or a name, with the modifiers it knows, and anything else says what is allowed", () => {
  assert.deepEqual(strokeOf("Enter"), { keyCode: "Enter", text: "\r", key: "Enter", modifiers: [] });
  assert.deepEqual(strokeOf("Meta+Shift+k"), { keyCode: "k", text: "k", key: "k", modifiers: ["meta", "shift"] });
  assert.equal(strokeOf("+").key, "+");
  assert.deepEqual(strokeOf("Control++"), { keyCode: "+", text: "+", key: "+", modifiers: ["control"] });
  assert.equal(strokeOf("F12").keyCode, "F12");
  assert.match(strokeOf("Hyper+k").error, /a modifier this browser does not know/);
  assert.match(strokeOf("Return").error, /Return is not a key this browser sends — a single character, Enter, Tab/);
  for (const key of ["Enter", "Tab", "Escape", "Backspace", "Delete", "Space", "ArrowUp", "ArrowDown", "Home", "End", "F1"]) assert.ok(NAMED_KEYS[key], `${key} is missing`);
  assert.deepEqual(modifiersOf(["Cmd", "Ctrl", "Command", "nope"]), ["meta", "control"]);
});

test("the clipboard is the person's: copy, cut and paste are refused", () => {
  for (const key of ["Meta+c", "Control+x", "Meta+v"]) assert.match(editOf(strokeOf(key)).error, /the clipboard is the person's/);
  assert.deepEqual(editOf(strokeOf("Meta+a")), { act: "selectAll" });
  assert.deepEqual(editOf(strokeOf("Meta+Shift+z")), { act: "redo" });
  assert.equal(editOf(strokeOf("a")), null);
  assert.equal(editOf(strokeOf("Meta+Alt+a")), null);
});

test("each typed letter is a press, the letter and a release, and a letter with no key of its own still arrives", async () => {
  assert.equal(keyOfLetter("Z"), "Z");
  assert.equal(keyOfLetter(" "), "Space");
  assert.equal(keyOfLetter("\u00e1"), "");
  assert.equal(keyOfLetter("@"), "");
  const wc = page();
  await handsOn().act(wc, { kind: "text", text: "a@" });
  assert.deepEqual(wc.typed, [
    { type: "keyDown", keyCode: "a" },
    { type: "char", keyCode: "a" },
    { type: "keyUp", keyCode: "a" },
    { type: "char", keyCode: "@" }
  ]);
});

test("a shortcut goes with its modifiers and writes no letter, and the mac edits are carried out", async () => {
  const wc = page();
  const hands = handsOn();
  assert.deepEqual(await hands.act(wc, { kind: "key", key: "Meta+a" }), { ok: true });
  assert.deepEqual(wc.typed, [{ type: "keyDown", keyCode: "a", modifiers: ["meta"] }, { type: "keyUp", keyCode: "a", modifiers: ["meta"] }]);
  assert.deepEqual(wc.edits, ["selectAll"]);
  assert.match((await hands.act(wc, { kind: "key", key: "Meta+v" })).error, /clipboard/);
  assert.equal(wc.typed.length, 2, "a refused key never reaches the page");
});

test("a click is a real press and release at the point, once or twice, with the button and the keys held", async () => {
  const wc = page();
  await handsOn().act(wc, { kind: "click", x: 10.4, y: 20.6, double: true, modifiers: ["Shift"] });
  assert.deepEqual(mouse(wc).map(({ type, x, y, clickCount = 0, modifiers }) => [type, x, y, clickCount, modifiers]), [
    ["mouseMoved", 10, 21, 0, 8],
    ["mousePressed", 10, 21, 1, 8],
    ["mouseReleased", 10, 21, 1, 8],
    ["mousePressed", 10, 21, 2, 8],
    ["mouseReleased", 10, 21, 2, 8]
  ]);
});

test("a right click of the seat reaches the page and keeps the app's own menu down", async () => {
  const wc = page();
  const hands = handsOn();
  assert.equal(hands.menuStaysQuiet(wc.id), false);
  await hands.act(wc, { kind: "click", x: 1, y: 1, button: "right" });
  assert.equal(mouse(wc).find((one) => one.type === "mousePressed").button, "right");
  assert.equal(hands.menuStaysQuiet(wc.id), true);
  assert.equal(hands.menuStaysQuiet(wc.id, Date.now() + 5000), false, "the person's own right click opens the menu again");
});

test("a click that opens the file chooser keeps it closed and says so", async () => {
  const wc = page({ on: { "Input.dispatchMouseEvent": ({ type }, one) => { if (type === "mouseReleased") one.link.emit("message", {}, "Page.fileChooserOpened", { mode: "selectMultiple", backendNodeId: 3 }); } } });
  assert.deepEqual(await handsOn().act(wc, { kind: "click", x: 1, y: 1 }), { ok: true, chooser: "several" });
  assert.deepEqual(said(wc, "Page.setInterceptFileChooserDialog"), [{ enabled: true }, { enabled: false }], "the person's own clicks open the chooser again");
  assert.equal(wc.link.listenerCount("message"), 0);
});

test("a click that closes its own window is a click that worked", async () => {
  const wc = page({ on: { "Input.dispatchMouseEvent": ({ type }, one) => { if (type === "mouseReleased") one.end(); } } });
  assert.deepEqual(await handsOn().act(wc, { kind: "click", x: 1, y: 1 }), { ok: true, gone: true });
});

test("a click the page could not take says why", async () => {
  const wc = page({ on: { "Input.dispatchMouseEvent": () => { throw new Error("Target crashed"); } } });
  assert.deepEqual(await handsOn().act(wc, { kind: "click", x: 1, y: 1 }), { error: "Target crashed" });
});

test("a drag the page carries as data is dropped as data, and one it does not is a mouse that moved", async () => {
  const carried = { items: [{ mimeType: "text/plain", data: "card" }], dragOperationsMask: 1 };
  let moves = 0;
  const html = page({ on: { "Input.dispatchMouseEvent": ({ type, buttons }, one) => { if (type === "mouseMoved" && buttons && ++moves === 2) one.link.emit("message", {}, "Input.dragIntercepted", { data: carried }); } } });
  assert.deepEqual(await handsOn().act(html, { kind: "drag", from: { x: 0, y: 0 }, to: { x: 100, y: 50 } }), { ok: true, carried: true });
  const steps = said(html, "Input.dispatchDragEvent");
  assert.equal(steps[0].type, "dragEnter");
  assert.deepEqual(steps.at(-1), { type: "drop", x: 100, y: 50, data: carried });
  assert.equal(steps.filter((one) => one.type === "drop").length, 1);

  const plain = page();
  assert.deepEqual(await handsOn().act(plain, { kind: "drag", from: { x: 0, y: 0 }, to: { x: 100, y: 50 } }), { ok: true, carried: false });
  assert.equal(said(plain, "Input.dispatchDragEvent").length, 0);
  const path = mouse(plain);
  assert.equal(path.at(-1).type, "mouseReleased");
  assert.deepEqual([path.at(-1).x, path.at(-1).y], [100, 50]);
  assert.deepEqual(said(plain, "Input.setInterceptDrags").at(-1), { enabled: false });
});

test("files go to the marked field by its handle, wherever it lives", async () => {
  const wc = page({ on: { "Runtime.evaluate": () => ({ result: { objectId: "field-1" } }) } });
  assert.deepEqual(await handsOn().upload(wc, ["/tmp/a.png"], null), { ok: true, how: "field" });
  assert.deepEqual(said(wc, "DOM.setFileInputFiles"), [{ objectId: "field-1", files: ["/tmp/a.png"] }]);
  assert.equal(said(wc, "Runtime.releaseObjectGroup").length, 1);
  const empty = page({ on: { "Runtime.evaluate": () => ({ result: {} }) } });
  assert.match((await handsOn().upload(empty, ["/tmp/a.png"], null)).error, /the field went away/);
});

test("files go through the chooser a button opens by script, and never more than it takes", async () => {
  const opens = (mode) => page({ on: { "Input.dispatchMouseEvent": ({ type }, one) => { if (type === "mouseReleased") one.link.emit("message", {}, "Page.fileChooserOpened", { mode, backendNodeId: 9 }); } } });
  const one = opens("selectSingle");
  assert.deepEqual(await handsOn().upload(one, ["/tmp/a.png"], { x: 5, y: 5, how: "click" }), { ok: true, how: "chooser" });
  assert.deepEqual(said(one, "DOM.setFileInputFiles"), [{ backendNodeId: 9, files: ["/tmp/a.png"] }]);
  const few = opens("selectSingle");
  assert.match((await handsOn().upload(few, ["/tmp/a.png", "/tmp/b.png"], { x: 5, y: 5, how: "click" })).error, /one file at a time/);
  assert.equal(said(few, "DOM.setFileInputFiles").length, 0);
});

test("files are dropped on the area when that is what was asked", async () => {
  const wc = page();
  assert.deepEqual(await handsOn().upload(wc, ["/tmp/a.png"], { x: 5, y: 6, how: "drop" }), { ok: true, how: "drop" });
  assert.deepEqual(said(wc, "Input.dispatchDragEvent").map((one) => one.type), ["dragEnter", "dragOver", "drop"]);
  assert.deepEqual(said(wc, "Input.dispatchDragEvent")[2].data.files, ["/tmp/a.png"]);
});

test("the whole page is one picture with a ceiling, at one pixel of the page for one of the picture", async () => {
  const wc = page({ on: {
    "Page.getLayoutMetrics": () => ({ cssContentSize: { width: 800, height: 20000 } }),
    "Runtime.evaluate": () => ({ result: { value: 2 } }),
    "Page.captureScreenshot": () => ({ data: "AAAA" })
  } });
  const whole = await handsOn().picture(wc, { full: true });
  assert.deepEqual([whole.image, whole.cut], ["data:image/jpeg;base64,AAAA", 20000]);
  assert.deepEqual(said(wc, "Page.captureScreenshot")[0].clip, { x: 0, y: 0, width: 800, height: 7800, scale: .5 });
  const part = await handsOn().picture(wc, { box: { x: -4, y: 30, w: 90.2, h: 40 } });
  assert.deepEqual([part.image, part.cut], ["data:image/png;base64,AAAA", 0]);
  assert.deepEqual(said(wc, "Page.captureScreenshot")[1].clip, { x: 0, y: 30, width: 91, height: 40, scale: .5 });
});

test("a page is saved as the pdf the browser prints", async () => {
  const path = join(mkdtempSync(join(tmpdir(), "hands-")), "page.pdf");
  assert.deepEqual(await handsOn().pdf({ printToPDF: async () => Buffer.from("%PDF-1.7") }, path), { ok: true, path });
  assert.equal(readFileSync(path, "utf8"), "%PDF-1.7");
});
