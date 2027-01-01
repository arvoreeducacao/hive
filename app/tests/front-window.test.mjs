import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";

const { SETTLES_AFTER, followFront } = createRequire(import.meta.url)("../main/front-window.js");

function windowAt(x) {
  const win = new EventEmitter();
  return Object.assign(win, { x, shown: true, isDestroyed: () => false, isVisible: () => win.shown, isMinimized: () => false, getBounds: () => ({ x: win.x, y: 0, width: 900, height: 700 }) });
}

test("the dock hears which window of the Hive is in front, once it settles", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const app = new EventEmitter();
  const told = [];
  const [hive, solo, dock] = [windowAt(100), windowAt(300), windowAt(0)];
  let focused = null;
  const front = followFront({ app, BrowserWindow: { getFocusedWindow: () => focused }, mine: (win) => win === dock, tell: (bounds) => told.push(bounds?.x ?? null) });
  const focus = (win) => {
    focused = win;
    app.emit(win ? "browser-window-focus" : "browser-window-blur", {}, win);
  };
  const settle = () => t.mock.timers.tick(SETTLES_AFTER);
  focus(hive);
  assert.deepEqual(told, []);
  settle();
  focus(null);
  focus(solo);
  settle();
  assert.deepEqual(told, [100, 300], "going from one window to the other does not say that nobody is in front");
  solo.x = 500;
  solo.emit("move");
  solo.emit("move");
  settle();
  assert.deepEqual(told, [100, 300, 500]);
  focus(dock);
  settle();
  assert.deepEqual(told.at(-1), null);
  focus(null);
  settle();
  assert.equal(told.length, 4, "the same answer is not said twice");
  focus(hive);
  settle();
  hive.shown = false;
  hive.emit("hide");
  settle();
  assert.deepEqual(told.slice(4), [100, null]);
  front.stop();
  focus(hive);
  settle();
  assert.equal(told.length, 6);
  assert.equal(hive.listenerCount("move"), 1);
});

test("the field of the new chat does not change what is in front", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const app = new EventEmitter();
  const told = [];
  const [hive, field] = [windowAt(100), windowAt(400)];
  let focused = hive;
  const front = followFront({ app, BrowserWindow: { getFocusedWindow: () => focused }, mine: () => false, over: (win) => win === field, tell: (bounds) => told.push(bounds?.x ?? null) });
  app.emit("browser-window-focus", {}, hive);
  t.mock.timers.tick(SETTLES_AFTER);
  focused = field;
  app.emit("browser-window-focus", {}, field);
  t.mock.timers.tick(SETTLES_AFTER);
  assert.deepEqual(told, [100]);
  assert.equal(field.listenerCount("move"), 0);
  front.stop();
});
