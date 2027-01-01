import assert from "node:assert/strict";
import { test } from "node:test";

import { HOLD_MS, whenHeld } from "../phone/hold.mjs";

const APP_HOLD_MS = 350;

function stage({ find = (target) => target } = {}) {
  const heard = {};
  const worn = new Set();
  const told = [];
  const did = [];
  let clock = null;
  const host = {
    Event: class { constructor(type) { this.type = type; } },
    document: { documentElement: { classList: { toggle: (name, on) => (on ? worn.add(name) : worn.delete(name)) } } },
    dispatchEvent: (event) => told.push(event.type),
    setTimeout: (run, ms) => { clock = { run, ms }; return clock; },
    clearTimeout: (one) => { if (one && one === clock) clock = null; }
  };
  const root = { addEventListener: (type, run) => { heard[type] = run; } };
  whenHeld(root, { find, host, start: (on, at) => did.push(["start", on, at]), move: (on, at, from) => did.push(["move", at, from]), end: (on, at, how) => did.push(["end", at, how.lost]) });
  const finger = (x, y) => ({ clientX: x, clientY: y });
  const fire = (type, { x = 0, y = 0, target = "message", fingers = 1, ...rest } = {}) => {
    const event = { type, target, touches: Array(fingers).fill(finger(x, y)), changedTouches: [finger(x, y)], clientX: x, clientY: y, cancelable: true, stopped: false, preventDefault() { this.stopped = true; }, ...rest };
    heard[type](event);
    return event;
  };
  return { did, told, worn, fire, get wait() { return clock?.ms; }, pass: () => { const { run } = clock; clock = null; run(); } };
}

test("the page takes the hold before the app around it opens a menu of its own", () => {
  const { fire, told } = stage();
  assert.ok(HOLD_MS < APP_HOLD_MS);
  fire("touchstart", { x: 10, y: 20 });
  assert.deepEqual(told, ["itemhold"], "the app hears it as the finger lands, not when the hold is done");
});

test("a finger that lands on something that is not held leaves the hold to the app", () => {
  const all = stage({ find: () => null });
  all.fire("touchstart");
  assert.equal(all.wait, undefined);
  assert.deepEqual(all.told, []);
});

test("a finger that moves before the time is scrolling, and nothing is lifted", () => {
  const all = stage();
  all.fire("touchstart", { x: 10, y: 20 });
  all.fire("touchmove", { x: 12, y: 24 });
  assert.equal(all.wait, HOLD_MS, "a small tremble is still a hold");
  const scroll = all.fire("touchmove", { x: 12, y: 40 });
  assert.equal(all.wait, undefined);
  assert.equal(scroll.stopped, false, "the page scrolls");
  all.fire("touchend", { x: 12, y: 40 });
  assert.deepEqual(all.did, []);
});

test("while it is held the page stays still, the text cannot be selected, and the drag reaches the caller", () => {
  const all = stage();
  all.fire("touchstart", { x: 10, y: 20 });
  all.pass();
  assert.ok(all.worn.has("holding"));
  assert.equal(all.fire("touchmove", { x: 60, y: 90 }).stopped, true);
  assert.equal(all.fire("touchend", { x: 70, y: 95 }).stopped, true, "letting go is not a tap");
  assert.ok(!all.worn.has("holding"));
  assert.deepEqual(all.did, [["start", "message", { x: 10, y: 20 }], ["move", { x: 60, y: 90 }, { x: 10, y: 20 }], ["end", { x: 70, y: 95 }, false]]);
});

test("a hold the system interrupts says so", () => {
  const all = stage();
  all.fire("touchstart");
  all.pass();
  all.fire("touchcancel", { x: 5, y: 5 });
  assert.deepEqual(all.did.at(-1), ["end", { x: 5, y: 5 }, true]);
});

test("two fingers are not a hold", () => {
  const all = stage();
  all.fire("touchstart", { fingers: 2 });
  assert.equal(all.wait, undefined);
});

test("with a mouse, the right button does what the hold does", () => {
  const all = stage();
  assert.equal(all.fire("contextmenu", { x: 3, y: 4, pointerType: "mouse" }).stopped, true);
  assert.deepEqual(all.did, [["start", "message", { x: 3, y: 4 }], ["end", { x: 3, y: 4 }, false]]);
  all.fire("contextmenu", { pointerType: "touch" });
  assert.equal(all.did.length, 2, "on touch the hold already did it");
});
