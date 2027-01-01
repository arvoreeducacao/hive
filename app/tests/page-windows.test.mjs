import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";

const { boundsAt, createPageWindows, wantedSize } = createRequire(import.meta.url)("../main/page-windows.js");

let seq = 100;

function contents(url = "") {
  const wc = new EventEmitter();
  let gone = false;
  return Object.assign(wc, {
    id: ++seq, focused: 0, zoom: 1, went: [],
    getURL: () => url, getTitle: () => "", isLoading: () => false, isDestroyed: () => gone,
    navigationHistory: { canGoBack: () => false, canGoForward: () => true, goBack: () => wc.went.push("back"), goForward: () => wc.went.push("forward") },
    reload: () => wc.went.push("reload"),
    getZoomFactor: () => wc.zoom, setZoomFactor: (zoom) => { wc.zoom = zoom; },
    focus: () => { wc.focused += 1; },
    executeJavaScript: async (code) => code,
    close: () => { gone = true; wc.emit("destroyed"); }
  });
}

function desk({ zoom = 1 } = {}) {
  const told = [];
  const stacked = [];
  const host = { isDestroyed: () => false, webContents: { getZoomFactor: () => zoom, focus: () => { host.focused += 1; } }, focused: 0, contentView: { addChildView: (view) => stacked.push(view), removeChildView: (view) => stacked.splice(stacked.indexOf(view), 1) } };
  const makeView = () => {
    const view = { webContents: contents("https://accounts.example.com/signin"), setVisible: (shown) => { view.shown = shown; }, setBounds: (at) => { view.at = at; }, setBorderRadius: (radius) => { view.radius = radius; } };
    return view;
  };
  const windows = createPageWindows({ host: () => host, makeView, tell: (said) => told.push(said) });
  const opener = contents("https://app.example.com/");
  const open = (options = {}) => { const wc = windows.open({ opener, root: opener.id, url: "https://accounts.example.com/signin", options }); return { wc, view: stacked.at(-1) }; };
  return { ...windows, open, opener, host, stacked, told };
}

test("a window asks for its size and gets one a page can use", () => {
  assert.deepEqual(wantedSize({}), { width: 520, height: 680 });
  assert.deepEqual(wantedSize({ width: 40, height: 5000 }), { width: 320, height: 900 });
});

test("the place the app paints is turned into the window's own pixels, with no gap at the edges", () => {
  assert.deepEqual(boundsAt({ x: 10, y: 20, width: 100, height: 50 }, 1.25), { x: 13, y: 25, width: 125, height: 63 });
});

test("a window is born out of sight and only shows where the browser pane says", () => {
  const { open, place, told, opener } = desk({ zoom: 1.5 });
  const { wc, view } = open({ width: 500, height: 600 });
  assert.equal(view.shown, false);
  assert.deepEqual([told[0].id, told[0].root, told[0].opener, told[0].url, told[0].wanted], [wc.id, opener.id, opener.id, "https://accounts.example.com/signin", { width: 500, height: 600 }]);
  place(wc.id, { x: 10, y: 10, width: 200, height: 100, radius: 10, shown: true, focus: true });
  assert.equal(view.shown, true);
  assert.deepEqual(view.at, { x: 15, y: 15, width: 300, height: 150 });
  assert.equal(view.radius, 15);
  assert.equal(wc.zoom, 1.5, "the page inside follows the zoom of the app");
  assert.equal(wc.focused, 1);
  place(wc.id, { shown: false });
  assert.equal(view.shown, false);
});

test("Esc closes the window, the page is told, and the app gets the keyboard back", () => {
  const { open, place, told, host, stacked, has } = desk();
  const { wc } = open();
  place(wc.id, { x: 0, y: 0, width: 10, height: 10, shown: true });
  let stopped = false;
  wc.emit("before-input-event", { preventDefault: () => { stopped = true; } }, { type: "keyDown", key: "Escape" });
  assert.equal(stopped, true);
  assert.equal(has(wc.id), false);
  assert.equal(stacked.length, 0);
  assert.equal(told.at(-1).closed, true);
  assert.equal(host.focused, 1);
});

test("a window goes with the page that opened it, and one opened from a window belongs to the page under both", () => {
  const { open, opener, has, rootOf, stacked } = desk();
  const { wc } = open();
  assert.equal(rootOf(wc.id), opener.id);
  assert.equal(rootOf(999), 999);
  opener.close();
  assert.equal(has(wc.id), false);
  assert.equal(stacked.length, 0);
});

test("a page that keeps opening windows stops at five, and only that page", () => {
  const { open, full, opener } = desk();
  const windows = Array.from({ length: 5 }, () => { assert.equal(full(opener.id), false); return open().wc; });
  assert.equal(full(opener.id), true);
  assert.equal(full(windows[0].id), true, "a window opened by a window counts for the same page");
  assert.equal(full(999), false);
  windows[4].close();
  assert.equal(full(opener.id), false);
});

test("a window that is gone answers with a reason, never with an exception", async () => {
  const { place, close, step, run, shoot } = desk();
  for (const done of [place(1, { shown: true }), close(1), step(1, "back"), await run(1, "1"), await shoot(1)]) assert.match(done.error, /already closed/);
});

test("back and forward only go where there is a page", () => {
  const { open, step } = desk();
  const { wc } = open();
  assert.match(step(wc.id, "back").error, /nothing behind/);
  assert.deepEqual(step(wc.id, "forward"), { ok: true });
  assert.deepEqual(step(wc.id, "reload"), { ok: true });
  assert.deepEqual(wc.went, ["forward", "reload"]);
});
