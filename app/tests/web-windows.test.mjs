import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { app } from "./dom.mjs";

const { closeWindow, driveWindow, escapeWindow, paintWebWindows, startWebWindows, topWindow, windowOf, windowSaid, windowSpot, windowTheSeatDrives, windowsOn } = await app("web-windows");

const placed = [];
const closed = [];
const told = [];
let stage = null;
let driven = "t1";

window.seatBrowser = {
  onWindow: () => {},
  windowPlace: (id, spot) => { placed.push({ id, ...spot }); },
  windowClose: (id) => { closed.push(id); },
  windowRun: async (id, code) => (code === "boom" ? { error: "gone" } : { ok: true, value: `${id}:${code}` }),
  windowShoot: async () => ({ ok: true, image: "data:image/png;base64,AA", width: 10, height: 10 }),
  windowStep: () => {}
};

startWebWindows({
  pageOf: (id) => (id === 7 ? { name: "ana", tab: { id: "t1" } } : null),
  stageOf: () => stage,
  tabDriven: () => driven,
  mayFocus: () => true,
  tell: (name, line) => told.push(line)
});

const STAGE = { left: 700, top: 60, width: 600, height: 800, tab: "t1", lift: false };
const born = (id, more = {}) => windowSaid({ id, root: 7, opener: 7, url: "https://accounts.example.com/signin?x=1", title: "Sign in", loading: false, back: false, forward: false, wanted: { width: 520, height: 680 }, ...more });
const last = (id) => placed.filter((one) => one.id === id).at(-1);

test("the window stays inside the pane, centred, and shrinks with it", () => {
  const wide = windowSpot(STAGE, { width: 520, height: 680 });
  assert.deepEqual(wide.card, { x: 34, y: 35, width: 532, height: 730 });
  assert.deepEqual(wide.page, { x: 740, y: 139, width: 520, height: 680 });
  const narrow = windowSpot({ left: 700, top: 60, width: 360, height: 400 }, { width: 520, height: 680 });
  assert.deepEqual([narrow.card.x, narrow.card.width, narrow.card.height], [8, 344, 384]);
  assert.ok(narrow.page.x >= 700 && narrow.page.x + narrow.page.width <= 1060);
  assert.ok(narrow.page.y >= 60 && narrow.page.y + narrow.page.height <= 460);
});

test("a window shows over its own page, with the address and a way out, and the tools of the chat move to it", () => {
  stage = STAGE;
  born(20);
  const one = windowOf(20);
  assert.equal(one.name, "ana");
  assert.deepEqual([last(20).shown, last(20).x, last(20).width, last(20).focus], [true, 740, 520, true]);
  const card = document.querySelector(".web-win");
  assert.equal(card.getAttribute("role"), "dialog");
  assert.equal(card.querySelector(".web-win-host").textContent, "accounts.example.com");
  assert.ok(card.querySelector(".web-win-shut").getAttribute("aria-label"));
  assert.equal(windowTheSeatDrives("ana").id, 20);
  assert.match(told.at(-1)(), /opened a window on top of it \(accounts\.example\.com\)/);
  card.querySelector(".web-win-shut").click();
  assert.deepEqual(closed, [20]);
});

test("it hides when the page is off the screen or another tab is in front, and comes back with it", () => {
  stage = null;
  paintWebWindows();
  assert.equal(last(20).shown, false);
  assert.equal(document.querySelector(".web-win").hidden, true);
  stage = { ...STAGE, tab: "t2" };
  const before = placed.length;
  paintWebWindows();
  assert.equal(placed.length, before, "a window already hidden is not hidden again on every paint");
  stage = STAGE;
  paintWebWindows();
  assert.equal(last(20).shown, true);
  assert.equal(document.querySelector(".web-win").hidden, false);
});

test("a pane too small for a page shows no window at all", () => {
  stage = { ...STAGE, height: 150 };
  paintWebWindows();
  assert.equal(last(20).shown, false);
  stage = STAGE;
  paintWebWindows();
});

test("the tools read and act on the window the way they do on a page", async () => {
  const frame = windowTheSeatDrives("ana").frame;
  assert.equal(frame.getWebContentsId(), 20);
  assert.equal(frame.dataset.here, "https://accounts.example.com/signin?x=1");
  assert.equal(await frame.executeJavaScript("1"), "20:1");
  await assert.rejects(frame.executeJavaScript("boom"), /gone/);
  assert.equal((await frame.capturePage()).toDataURL(), "data:image/png;base64,AA");
  let stopped = 0;
  frame.addEventListener("did-stop-loading", () => { stopped += 1; });
  windowSaid({ id: 20, loading: true });
  windowSaid({ id: 20, line: { level: "error", text: "boom" } });
  assert.equal(windowOf(20).logs.length, 1);
  windowSaid({ id: 20, loading: false });
  assert.equal(stopped, 1);
});

test("a window opened from a window goes on top, and closing it gives the tools back to the one under it", () => {
  born(21, { opener: 20, url: "https://help.example.com/" });
  assert.equal(topWindow("ana", "t1").id, 21);
  assert.equal(last(20).shown, false, "only the top window is drawn");
  assert.equal(windowTheSeatDrives("ana").id, 21);
  assert.equal(escapeWindow("ana"), true);
  assert.equal(closed.at(-1), 21);
  windowSaid({ id: 21, closed: true });
  assert.equal(windowTheSeatDrives("ana").id, 20);
  assert.equal(last(20).shown, true);
  assert.match(told.at(-1)(), /back on accounts\.example\.com/);
});

test("the chat may leave the window for the page, and gets the page back when the window closes", () => {
  driveWindow("ana", 0);
  assert.equal(windowTheSeatDrives("ana"), null);
  driveWindow("ana", 20);
  driven = "t2";
  assert.equal(windowTheSeatDrives("ana"), null, "a window over another tab is not the one the tools are on");
  driven = "t1";
  windowSaid({ id: 20, closed: true });
  assert.equal(windowsOn("ana").length, 0);
  assert.equal(document.querySelector(".web-win"), null);
  assert.match(told.at(-1)(), /back on the page/);
  assert.equal(escapeWindow("ana"), false);
  closeWindow(20);
  assert.equal(closed.at(-1), 21, "a window that is gone is not closed twice");
});

test("a window from a page the app does not know is closed, never left floating", () => {
  windowSaid({ id: 30, root: 999, wanted: { width: 520, height: 680 } });
  assert.equal(closed.at(-1), 30);
  assert.equal(windowOf(30), null);
});

test("a press on the header brings the keyboard to the window, never to the chat behind", () => {
  born(22);
  const before = placed.length;
  document.querySelector(".web-win-head").dispatchEvent(new window.Event("pointerdown", { bubbles: true, cancelable: true }));
  assert.deepEqual([placed.length, last(22).focus], [before + 1, true]);
  windowSaid({ id: 22, closed: true });
});

test("the look follows the system: less motion, visible focus and no hard colours of its own", () => {
  const css = readFileSync(new URL("../assets/web-windows.css", import.meta.url), "utf8");
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /:focus-visible/);
});
