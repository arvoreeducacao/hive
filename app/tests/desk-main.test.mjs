import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { LOST_AFTER, createDesk } = createRequire(import.meta.url)("../main/desk.js");

function stage() {
  const sent = [];
  const told = [];
  const trays = [];
  const page = { send: (...said) => sent.push(said), setWindowOpenHandler() {}, on() {} };
  const state = { open: 0, page: true, file: "x" };
  class BrowserWindow {
    constructor() { this.webContents = page; state.open += 1; }
    isDestroyed() { return !!this.gone; }
    destroy() { this.gone = true; state.open -= 1; }
    getBounds() { return { x: 0, y: 0, width: 400, height: 800 }; }
    setBounds() {} setIgnoreMouseEvents() {} showInactive() {} setAlwaysOnTop() {} setVisibleOnAllWorkspaces() {} setContentProtection() {} loadFile() {} on() {}
    getNativeWindowHandle() { throw new Error("no window here"); }
  }
  class Tray { constructor() { trays.push(this); } setToolTip() {} setTitle() {} setContextMenu() {} on() {} destroy() {} popUpContextMenu() {} }
  const HOME = { id: 1, workArea: { x: 0, y: 25, width: 1440, height: 800 }, bounds: { x: 0, y: 0, width: 1440, height: 900 } };
  const desk = createDesk({
    electron: { BrowserWindow, Menu: { buildFromTemplate: () => ({ on() {}, popup() {} }) }, Tray, systemPreferences: { subscribeNotification: () => 1, unsubscribeNotification() {} }, screen: { on() {}, off() {}, getAllDisplays: () => [HOME], getPrimaryDisplay: () => HOME, getDisplayNearestPoint: () => HOME } },
    files: { read: () => "", write() {} }, macDockSaid: async () => "", page: () => state.file, preload: "y", picture: () => ({}), headers: true, openHive() {},
    tellPage: (what) => { told.push(what); return state.page; }
  });
  const ready = () => desk.said(page, "ready");
  const model = () => sent.filter(([channel]) => channel === "side-dock:model").at(-1)?.[1];
  return { desk, state, told, page, ready, model };
}

const wearing = (over = {}) => ({ menuBar: false, dock: true, model: { words: {}, menu: {}, chats: [{ name: "plan", title: "Plan", state: "working", kids: 0 }], rest: [], plans: null }, ...over });

test("a page that goes away and does not return takes its chats with it, and a reload does not blink", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { desk, ready, model } = stage();
  desk.take(wearing());
  ready();
  assert.equal(model().chats.length, 1);
  desk.lost();
  t.mock.timers.tick(LOST_AFTER - 1);
  desk.take(wearing());
  t.mock.timers.tick(LOST_AFTER);
  assert.equal(model().chats.length, 1);
  desk.lost();
  t.mock.timers.tick(LOST_AFTER);
  assert.deepEqual(model().chats, []);
  desk.take(wearing());
  assert.equal(model().chats.length, 1, "the same words are said again after that");
  desk.stop();
});

test("the menu hides the dock even with no page to hear it, and the page keeps the choice when it returns", async () => {
  const { desk, page, state, told } = stage();
  desk.take(wearing());
  assert.equal(state.open, 1);
  desk.said(page, "act", { do: "dock", on: false });
  assert.deepEqual(told, [{ do: "dock", on: false }]);
  assert.equal(state.open, 1, "a page that listens decides");
  desk.lost();
  desk.said(page, "act", { do: "dock", on: false });
  assert.equal(state.open, 0);
  assert.equal(told.length, 1);
  desk.take(wearing());
  assert.equal(state.open, 0);
  assert.deepEqual(told.at(-1), { do: "dock", on: false });
  desk.take(wearing({ dock: false, model: null }));
  desk.take(wearing());
  assert.equal(state.open, 1);
  desk.stop();
});

test("the dock changes its page when the window of the new version speaks, even with the same words", () => {
  const { desk, state, ready } = stage();
  desk.take(wearing());
  ready();
  state.file = "y";
  assert.equal(state.open, 1);
  desk.take(wearing());
  assert.equal(state.open, 2);
  desk.stop();
  assert.equal(state.open, 0);
});
