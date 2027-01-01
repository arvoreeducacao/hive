import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { EVERY_MS, LONGEST_MS, windowHold } = createRequire(import.meta.url)("../main/window-hold.js");

function windowAt(x, y) {
  const win = { at: [x, y], did: [], full: false, big: false, gone: false };
  return Object.assign(win, {
    isDestroyed: () => win.gone,
    isFullScreen: () => win.full,
    isMaximized: () => win.big,
    getPosition: () => win.at,
    setPosition: (...at) => { win.at = at; win.did.push("move"); },
    minimize: () => win.did.push("minimize"),
    maximize: () => win.did.push("maximize"),
    unmaximize: () => win.did.push("unmaximize")
  });
}

const pointer = { x: 500, y: 40 };

const screen = { getCursorScreenPoint: () => ({ ...pointer }) };

test("the window goes with the pointer until it is let go", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  Object.assign(pointer, { x: 500, y: 40 });
  const hold = windowHold({ screen });
  const win = windowAt(100, 20);
  assert.equal(hold.take(win, { x: 5, y: 0 }), true);
  assert.deepEqual(win.at, [105, 20], "the distance already walked counts, so the title stays under the pointer");
  Object.assign(pointer, { x: 560, y: 70 });
  t.mock.timers.tick(EVERY_MS);
  assert.deepEqual(win.at, [165, 50]);
  const moves = win.did.length;
  t.mock.timers.tick(EVERY_MS * 5);
  assert.equal(win.did.length, moves, "a pointer that rests does not move the window again");
  hold.drop();
  Object.assign(pointer, { x: 900, y: 300 });
  t.mock.timers.tick(EVERY_MS * 5);
  assert.deepEqual(win.at, [165, 50]);
});

test("a hold nobody lets go of ends on its own, and a window that closes ends it too", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  Object.assign(pointer, { x: 0, y: 0 });
  const hold = windowHold({ screen });
  const [first, second] = [windowAt(0, 0), windowAt(0, 0)];
  hold.take(first);
  t.mock.timers.tick(LONGEST_MS);
  Object.assign(pointer, { x: 40, y: 40 });
  t.mock.timers.tick(EVERY_MS);
  assert.deepEqual(first.at, [0, 0]);
  hold.take(second);
  second.gone = true;
  Object.assign(pointer, { x: 80, y: 80 });
  t.mock.timers.tick(EVERY_MS * 3);
  assert.deepEqual(second.at, [0, 0]);
});

test("one window cannot let go of what another one holds", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  Object.assign(pointer, { x: 0, y: 0 });
  const hold = windowHold({ screen });
  const win = windowAt(0, 0);
  hold.take(win);
  hold.drop(windowAt(0, 0));
  Object.assign(pointer, { x: 30, y: 10 });
  t.mock.timers.tick(EVERY_MS);
  assert.deepEqual(win.at, [30, 10]);
  hold.drop(win);
  Object.assign(pointer, { x: 90, y: 90 });
  t.mock.timers.tick(EVERY_MS);
  assert.deepEqual(win.at, [30, 10]);
});

test("a window in full screen does not move", () => {
  const hold = windowHold({ screen });
  const win = Object.assign(windowAt(0, 0), { full: true });
  assert.equal(hold.take(win), false);
  hold.twice(win);
  assert.deepEqual(win.did, []);
});

test("a double click does what the Mac is set to do with a title bar", () => {
  let asked = "";
  const hold = windowHold({ screen, onDoubleClick: () => asked });
  const win = windowAt(0, 0);
  hold.twice(win);
  win.big = true;
  hold.twice(win);
  asked = "Minimize";
  hold.twice(win);
  asked = "None";
  hold.twice(win);
  assert.deepEqual(win.did, ["maximize", "unmaximize", "minimize"]);
});
