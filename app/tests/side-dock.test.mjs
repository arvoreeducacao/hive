import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dockPath, meets, orbitFrames } from "../assets/side-dock-shape.mjs";

const require = createRequire(import.meta.url);
const { boundsOn, createSideDock, displayFor, freeSide, macDockOf, placeOn, readPlaces, sideUnder } = require("../main/side-dock.js");

const HOME = { id: 1, workArea: { x: 0, y: 25, width: 1440, height: 800 } };
const WALL = { id: 7, workArea: { x: 1440, y: 0, width: 1920, height: 1040 } };

const plist = (inside) => `<?xml version="1.0"?><plist version="1.0"><dict>${inside}</dict></plist>`;

const pointsOf = (path) => [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)]);
const boxOf = (path) => {
  const points = pointsOf(path);
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};

test("the dock is glued to each of the four edges, and the shape is the same one turned", () => {
  const shape = { deep: 52, long: 300, flare: 25, round: 22 };
  const at = (side) => dockPath({ ...shape, side });
  assert.deepEqual(["right", "left", "bottom", "top"].map((side) => pointsOf(at(side))[0]), [[52, 0], [0, 0], [0, 52], [0, 0]]);
  assert.deepEqual(boxOf(at("right")), [0, 0, 52, 350], "the curve comes back to the edge past the dock");
  assert.deepEqual(boxOf(at("top")), [0, 0, 350, 52]);
  assert.deepEqual(pointsOf(at("bottom")), pointsOf(at("right")).map(([x, y]) => [y, x]));
});

test("a thin tongue keeps the curves of the dock, only smaller", () => {
  const tongue = dockPath({ deep: 8, long: 64, flare: 25, round: 22 });
  const [left, top, right, bottom] = boxOf(tongue);
  assert.deepEqual([left, top, right], [0, 0, 8]);
  assert.ok(bottom > 64 && bottom < 74);
});

test("two boxes meet only when they share some area", () => {
  const bar = { x: 348, y: 200, width: 52, height: 300 };
  assert.equal(meets(bar, { x: -900, y: 0, width: 1300, height: 800 }), true);
  assert.equal(meets(bar, { x: -900, y: 0, width: 1248, height: 800 }), false);
  assert.equal(meets(bar, null), false);
});

test("the dot that says working goes around once and lands where it started", () => {
  const frames = orbitFrames(24, 12);
  assert.equal(frames.length, 13);
  assert.equal(frames[0].transform, frames.at(-1).transform);
});

test("the place of the dock is kept for each display, and a broken file means the right edge", () => {
  const kept = readPlaces(JSON.stringify({ display: 7, places: { 7: { side: "left", share: 0.2 }, 1: { side: "middle", share: "x" } } }));
  assert.equal(displayFor(kept, [HOME, WALL], HOME), WALL);
  assert.deepEqual(placeOn(WALL, kept, null), { spot: "7", side: "left", share: 0.2, foot: 0 });
  assert.deepEqual(placeOn(HOME, kept, null), { spot: "1", side: "right", share: 0.5, foot: 0 });
  assert.equal(displayFor(kept, [HOME], HOME), HOME, "a display that is gone gives the dock back to the main one");
  assert.deepEqual(readPlaces("{"), { display: "", places: {} });
});

test("the window hugs the edge inside the area the Mac Dock and the menu bar leave free", () => {
  assert.deepEqual(boundsOn(WALL, "right"), { x: 2960, y: 0, width: 400, height: 1040 });
  assert.deepEqual(boundsOn(HOME, "left"), { x: 0, y: 25, width: 400, height: 800 });
  assert.deepEqual(boundsOn(HOME, "top"), { x: 0, y: 25, width: 1440, height: 640 });
  assert.deepEqual(boundsOn(HOME, "bottom"), { x: 0, y: 185, width: 1440, height: 640 });
  assert.deepEqual(boundsOn({ workArea: { x: 0, y: 0, width: 1000, height: 500 } }, "bottom"), { x: 0, y: 0, width: 1000, height: 500 });
});

test("on the top edge the window covers the menu bar, except on the built-in display with a notch", () => {
  const full = { x: 0, y: 0, width: 1920, height: 1080 };
  const outside = { id: 3, workArea: { x: 0, y: 30, width: 1920, height: 1050 }, bounds: full };
  assert.deepEqual(boundsOn(outside, "top"), { x: 0, y: 0, width: 1920, height: 640 });
  assert.deepEqual(boundsOn(outside, "bottom"), { x: 0, y: 440, width: 1920, height: 640 });
  assert.deepEqual(boundsOn(outside, "left"), { x: 0, y: 30, width: 400, height: 1050 });
  assert.equal(boundsOn({ ...outside, internal: true }, "top").y, 0);
  assert.equal(boundsOn({ id: 4, internal: true, workArea: { x: 0, y: 38, width: 1512, height: 944 }, bounds: { x: 0, y: 0, width: 1512, height: 982 } }, "top").y, 38);
});

test("the dock stands over the menu bar only while it is on the top edge", () => {
  const { dock, windows, said } = stage();
  dock.wear(true);
  assert.equal(windows[0].level, "floating");
  said("ready");
  dock.moveTo("top");
  assert.equal(windows[0].level, "status");
  dock.moveTo("left");
  assert.equal(windows[0].level, "floating");
});

test("a drag takes the edge that is nearest, and a corner does not make it jump back and forth", () => {
  assert.equal(sideUnder({ x: 100, y: 425 }, HOME), "left");
  assert.equal(sideUnder({ x: 3300, y: 500 }, WALL), "right");
  assert.equal(sideUnder({ x: 700, y: 60 }, HOME), "top");
  assert.equal(sideUnder({ x: 700, y: 800 }, HOME), "bottom");
  assert.equal(sideUnder({ x: 1410, y: 800 }, HOME, "right"), "right");
  assert.equal(sideUnder({ x: 1410, y: 800 }, HOME, "bottom"), "bottom");
  assert.equal(sideUnder({ x: 1200, y: 820 }, HOME, "right"), "bottom");
});

test("a Mac Dock that hides keeps its edge for itself", () => {
  const hidden = macDockOf(plist("<key>autohide</key><true/><key>orientation</key><string>right</string><key>tilesize</key><real>48</real>"));
  assert.equal(freeSide("right", hidden), "left");
  assert.equal(freeSide("left", hidden), "left");
  const shown = macDockOf(plist("<key>autohide</key><false/><key>orientation</key><string>right</string>"));
  assert.equal(freeSide("right", shown), "right", "a Dock that stays on the screen is already out of the work area");
  const foot = macDockOf(plist("<key>autohide</key><true/><key>magnification</key><true/><key>largesize</key><integer>100</integer><key>tilesize</key><integer>40</integer>"));
  assert.equal(placeOn(HOME, readPlaces(""), foot).foot, 126);
  assert.equal(freeSide("bottom", foot), "top");
  assert.equal(freeSide("left", foot), "left");
  assert.deepEqual(macDockOf(""), { hides: false, edge: "bottom", size: 90 });
});

function stage() {
  const log = [];
  const heard = new Map();
  const windows = [];
  const pageOf = (heardAs) => {
    const events = new Map();
    return { fall: () => events.get("render-process-gone")(), send: (...said) => log.push([heardAs, ...said]), setWindowOpenHandler() {}, on: (name, fn) => events.set(name, fn) };
  };
  const page = pageOf("send");
  class BrowserWindow {
    constructor(options) { this.options = options; this.bounds = { x: options.x, y: options.y, width: options.width, height: options.height }; this.webContents = windows.length ? pageOf("send to the next") : page; windows.push(this); }
    isDestroyed() { return !!this.gone; }
    destroy() { this.gone = true; log.push(["destroy"]); }
    getBounds() { return this.bounds; }
    setBounds(next) { this.bounds = next; log.push(["bounds", next]); }
    setIgnoreMouseEvents(on) { log.push(["ignore", on]); }
    setFocusable(on) { log.push(["focusable", on]); }
    focus() { log.push(["focus"]); }
    showInactive() { log.push(["show"]); }
    setAlwaysOnTop(on, level) { this.level = level; }
    setVisibleOnAllWorkspaces(on, how) { log.push(["spaces", how.visibleOnFullScreen]); }
    loadFile(file) { this.file = file; }
    setContentProtection(on) { this.outOfCaptures = on; }
    on() {}
  }
  const files = { text: "", page: "x", read: () => files.text, write: (text) => { files.text = text; } };
  const dock = createSideDock({
    BrowserWindow, files, page: () => files.page, preload: "y", keepAppBehind: () => log.push(["behind"]), macDockSaid: async () => "", act: (what) => what, menu: () => [],
    Menu: {}, systemPreferences: { subscribeNotification: () => 3, unsubscribeNotification: () => log.push(["unsubscribed"]) },
    screen: { on: (name, fn) => heard.set(name, fn), off: (name) => heard.delete(name), getAllDisplays: () => [HOME, WALL], getPrimaryDisplay: () => HOME, getDisplayNearestPoint: ({ x }) => (x < 1440 ? HOME : WALL) }
  });
  return { dock, log, page, files, heard, windows, said: (what, more) => dock.said(page, what, more) };
}

test("the dock opens without the keyboard, lets clicks through, and says its place and its chats when the page is ready", () => {
  const { dock, log, page, said } = stage();
  dock.show({ chats: [] });
  dock.wear(true);
  assert.ok(log.some(([what]) => what === "behind"));
  assert.deepEqual(log.find(([what]) => what === "spaces"), ["spaces", false]);
  assert.deepEqual(log.filter(([what]) => what === "ignore"), [["ignore", true]]);
  assert.equal(log.some(([what]) => what === "send"), false, "nothing is said to a page that is not there yet");
  said("ready");
  assert.deepEqual(log.filter(([what]) => what === "send").map(([, channel]) => channel), ["side-dock:place", "hive:away", "side-dock:model"]);
  assert.equal(log.some(([what]) => what === "focus"), false);
  assert.equal(dock.said({}, "act", { do: "open" }), undefined, "another page cannot speak for the dock");
  assert.equal(dock.said(page, "constructor"), undefined);
});

test("nothing the page of the dock says takes the keyboard from the app in front", () => {
  const { dock, log, said } = stage();
  dock.wear(true);
  said("ready");
  log.length = 0;
  for (const what of ["typing", "over", "act"]) said(what, true);
  assert.deepEqual(log, [["ignore", false]]);
});

test("dragging past the middle moves the dock to the other edge, to another display too, and the drop is kept", () => {
  const { dock, log, files, said } = stage();
  dock.wear(true);
  said("ready");
  log.length = 0;
  said("drag", { x: 1000, y: 425 });
  assert.equal(log.length, 0, "the same side is not a move");
  said("drag", { x: 200, y: 425 });
  assert.deepEqual(log[0], ["bounds", { x: 0, y: 25, width: 400, height: 800 }]);
  assert.deepEqual(log[1], ["send", "side-dock:place", { spot: "1", side: "left", share: 0.5, foot: 0 }]);
  said("drag", { x: 3000, y: 520 });
  assert.equal(log.at(-1)[2].spot, "7");
  said("drop", { share: 0.3 });
  assert.deepEqual(JSON.parse(files.text), { display: "7", places: { 1: { side: "left", share: 0.5 }, 7: { side: "right", share: 0.3 } } });
  said("drag", { x: 1920, y: 1030 });
  assert.deepEqual(log.at(-1)[2], { spot: "7", side: "bottom", share: 0.25, foot: 0 });
  assert.deepEqual(log.at(-2), ["bounds", { x: 1440, y: 400, width: 1920, height: 640 }]);
});

test("the page hears where the window of the Hive is, seen from its own corner, and hears it again when the dock moves", () => {
  const { dock, log, said } = stage();
  const heard = () => log.filter(([what, channel]) => what === "send" && channel === "side-dock:front").map(([, , bounds]) => bounds);
  dock.wear(true);
  said("ready");
  assert.deepEqual(heard(), [], "with the Hive behind, nothing is said");
  dock.front({ x: 40, y: 25, width: 1400, height: 800 });
  dock.moveTo("top");
  dock.front(null);
  assert.deepEqual(heard(), [{ x: -1000, y: 0, width: 1400, height: 800 }, { x: 40, y: 0, width: 1400, height: 800 }, null]);
});

test("the dock stays out of screenshots until the person asks for it, and the next page is born the same way", () => {
  const { dock, files, windows, said } = stage();
  dock.wear(true);
  said("ready");
  assert.equal(windows[0].outOfCaptures, true);
  dock.captures(true);
  assert.equal(windows[0].outOfCaptures, false);
  files.page = "z";
  dock.turnPage();
  assert.equal(windows[1].outOfCaptures, false);
  dock.captures(false);
  assert.deepEqual(windows.map((one) => one.outOfCaptures), [true, true]);
  dock.close();
});

test("turning the dock off leaves nothing listening", () => {
  const { dock, log, heard } = stage();
  dock.wear(true);
  assert.equal(heard.size, 3);
  dock.wear(false);
  assert.equal(heard.size, 0);
  assert.ok(log.some(([what]) => what === "unsubscribed"));
  assert.ok(log.some(([what]) => what === "destroy"));
});

test("a dock that fell comes back, but not after it was turned off, and not for ever", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const { dock, log, windows } = stage();
  const opened = () => log.filter(([what]) => what === "behind").length;
  dock.wear(true);
  windows.at(-1).webContents.fall();
  assert.equal(opened(), 1);
  t.mock.timers.tick(2000);
  assert.equal(opened(), 2);
  windows.at(-1).webContents.fall();
  dock.wear(false);
  t.mock.timers.tick(60_000);
  assert.equal(opened(), 2);
  dock.wear(true);
  for (let fall = 0; fall < 6; fall += 1) {
    windows.at(-1).webContents.fall();
    t.mock.timers.tick(20_000);
  }
  assert.equal(opened(), 5, "four falls in ten minutes and it stays down");
});

function turned(t) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const on = stage();
  on.dock.show({ chats: ["old"] });
  on.dock.wear(true);
  on.said("ready");
  on.said("drop", { share: 0.3 });
  on.dock.turnPage();
  assert.equal(on.windows.length, 1, "the same version is not opened twice");
  on.files.page = "y";
  on.log.length = 0;
  on.dock.turnPage();
  on.dock.turnPage();
  assert.equal(on.windows.length, 2);
  assert.equal(on.windows[1].file, "y");
  return on;
}

test("a new version of the page opens behind the old one and takes its place and its chats only when it is drawn", (t) => {
  const { dock, log, windows, page } = turned(t);
  dock.show({ chats: ["new"] });
  assert.deepEqual(log.filter(([what]) => what === "send"), [], "the old page never hears the words of the new version");
  dock.said(windows[1].webContents, "ready");
  assert.deepEqual(log.filter(([what]) => what === "send to the next").map(([, channel, said]) => [channel, said]), [
    ["side-dock:place", { spot: "1", side: "right", share: 0.3, foot: 0 }], ["hive:away", false], ["side-dock:model", { chats: ["new"] }]
  ]);
  assert.equal(log.some(([what]) => what === "show" || what === "destroy"), false);
  assert.equal(dock.owns(windows[1]), true);
  t.mock.timers.tick(700);
  assert.ok(log.some(([what]) => what === "show"));
  assert.equal(windows[0].isDestroyed(), false, "both are on the screen for a moment, so nothing blinks");
  assert.equal(dock.said(page, "act", { do: "open" }), undefined, "the old page does not speak any more");
  t.mock.timers.tick(150);
  assert.equal(windows[0].isDestroyed(), true);
  assert.equal(windows[1].isDestroyed(), false);
  windows[1].webContents.fall();
  t.mock.timers.tick(2000);
  assert.equal(windows.length, 3, "the new one comes back from a fall like the first");
  assert.equal(windows[2].file, "y");
});

test("a page in use is not changed under the pointer", (t) => {
  const { dock, log, windows, said } = turned(t);
  dock.said(windows[1].webContents, "ready");
  said("over", true);
  t.mock.timers.tick(700);
  assert.equal(windows[0].isDestroyed(), false);
  assert.equal(windows[1].isDestroyed(), true);
  dock.turnPage();
  assert.equal(windows.length, 2);
  log.length = 0;
  said("over", false);
  t.mock.timers.tick(799);
  assert.equal(windows.length, 2);
  t.mock.timers.tick(1);
  assert.equal(windows.length, 3);
  dock.said(windows[2].webContents, "ready");
  t.mock.timers.tick(700);
  t.mock.timers.tick(150);
  assert.equal(windows[0].isDestroyed(), true);
});

test("a new page that does not open leaves the old one, and is not tried again", (t) => {
  const { dock, log, windows, files } = turned(t);
  dock.show({ chats: ["new"] });
  t.mock.timers.tick(10_000);
  assert.equal(windows[1].isDestroyed(), true);
  assert.equal(windows[0].isDestroyed(), false);
  assert.deepEqual(log.filter(([what]) => what === "send").at(-1), ["send", "side-dock:model", { chats: ["new"] }]);
  dock.turnPage();
  assert.equal(windows.length, 2);
  files.page = "z";
  dock.turnPage();
  assert.equal(windows.length, 3);
  dock.wear(false);
  assert.equal(windows.every((one) => one.isDestroyed()), true, "turning the dock off closes the one that was coming");
  t.mock.timers.tick(20_000);
  assert.equal(windows.length, 3);
});

test("the page of the dock ships beside its style and its script", () => {
  const html = readFileSync(new URL("../assets/side-dock.html", import.meta.url), "utf8");
  for (const file of ["side-dock.css", "side-dock.mjs"]) assert.ok(html.includes(`"${file}"`));
});
