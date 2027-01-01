import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

await state();
const { onUnread, unreadBelow, unreadPainted, withUnread } = await app("cell-unread");

const kept = {};
const repainted = [];
const due = [];
let seq = 0;

beforeEach(() => {
  document.body.classList.add("look-cell");
  kept.now = Date.now;
  kept.focus = document.hasFocus;
  kept.timeout = globalThis.setTimeout;
  kept.observer = globalThis.IntersectionObserver;
  globalThis.IntersectionObserver = undefined;
  globalThis.setTimeout = (run) => due.push(run);
  due.length = 0;
  repainted.length = 0;
  onUnread((e) => repainted.push(e.name));
});

afterEach(() => {
  document.body.classList.remove("look-cell");
  Date.now = kept.now;
  document.hasFocus = kept.focus;
  globalThis.setTimeout = kept.timeout;
  globalThis.IntersectionObserver = kept.observer;
});

const turnClock = (at) => { Date.now = () => at; };

const lookAway = (away) => {
  document.hasFocus = () => !away;
  window.dispatchEvent(new window.Event(away ? "blur" : "focus"));
};

const said = (key, at) => ({ kind: "block", key, block: { kind: "said", key, at: String(at) } });

const mine = (key, at) => ({ kind: "block", key, block: { kind: "bubble", key, at: String(at), text: "ok" } });

function chat() {
  const scroll = document.createElement("div");
  Object.defineProperty(scroll, "clientHeight", { get: () => 500 });
  scroll.getBoundingClientRect = () => ({ top: 0, bottom: 500, height: 500 });
  const host = document.createElement("div");
  host.append(scroll);
  document.body.append(host);
  return { name: `unread-${++seq}`, host, scroll, atBottom: true, places: new Map() };
}

function paint(e, rows) {
  e.convRows = withUnread(e, rows);
  e.scroll.replaceChildren(...e.convRows.map((row) => {
    const el = document.createElement("div");
    el.getBoundingClientRect = () => {
      const top = e.places.get(row.key) ?? 100;
      return { top, bottom: top + 60, height: 60 };
    };
    return el;
  }));
  return e.convRows.map((row) => (row.kind === "unread" ? row.label : row.key));
}

function readNow(e, at) {
  turnClock(at);
  unreadPainted(e);
  for (const run of due.splice(0)) run();
}

test("what was already there the first time a chat opens is not new", () => {
  turnClock(1000);
  lookAway(true);
  assert.deepEqual(paint(chat(), [said("a", 500), said("b", 900)]), ["a", "b"]);
});

test("what comes while the person is away starts below a line that counts it, and the line stays put while they read", () => {
  const e = chat();
  turnClock(1000);
  lookAway(true);
  paint(e, [said("a", 500)]);
  assert.deepEqual(paint(e, [said("a", 500), said("b", 2000)]), ["a", "1 new message", "b"]);
  const all = [said("a", 500), said("b", 2000), said("c", 3000)];
  assert.deepEqual(paint(e, all), ["a", "2 new messages", "b", "c"]);
  turnClock(4000);
  lookAway(false);
  assert.deepEqual(paint(e, all), ["a", "2 new messages", "b", "c"]);
  readNow(e, 6000);
  assert.deepEqual(paint(e, [...all, said("d", 7000)]), ["a", "2 new messages", "b", "c", "d"], "a message that comes while they look is not new");
});

test("what the person read has no line when they come back, and what they did not reach still has it", () => {
  const e = chat();
  turnClock(1000);
  lookAway(true);
  paint(e, [said("a", 500)]);
  const all = [said("a", 500), said("b", 2000), said("c", 3000)];
  e.places.set("c", 900);
  paint(e, all);
  turnClock(4000);
  lookAway(false);
  paint(e, all);
  readNow(e, 6000);
  lookAway(true);
  assert.deepEqual(paint(e, all), ["a", "b", "1 new message", "c"]);
  e.places.set("c", 200);
  turnClock(8000);
  lookAway(false);
  paint(e, all);
  readNow(e, 9000);
  lookAway(true);
  assert.deepEqual(paint(e, all), ["a", "b", "c"]);
  assert.ok(repainted.includes(e.name));
});

test("whoever answers has read what came before", () => {
  const e = chat();
  turnClock(1000);
  lookAway(true);
  paint(e, [said("a", 500)]);
  paint(e, [said("a", 500), said("b", 2000)]);
  assert.deepEqual(paint(e, [said("a", 500), said("b", 2000), mine("m", 2500)]), ["a", "b", "m"]);
});

test("a message rewritten while the person was away is new again", () => {
  const e = chat();
  turnClock(1000);
  lookAway(true);
  paint(e, [said("a", 500)]);
  paint(e, [said("a", 500), said("b", 2000)]);
  turnClock(3000);
  lookAway(false);
  paint(e, [said("a", 500), said("b", 2000)]);
  readNow(e, 5000);
  lookAway(true);
  assert.deepEqual(paint(e, [said("a", 500), said("b", 6000)]), ["a", "1 new message", "b"]);
});

test("the way back up shows while the line is above the view, and goes once the person got there", () => {
  const e = chat();
  turnClock(1000);
  lookAway(true);
  paint(e, [said("a", 500)]);
  const all = [said("a", 500), said("b", 2000), said("c", 3000)];
  e.places.set("unread", -900).set("b", -800);
  paint(e, all);
  turnClock(4000);
  lookAway(false);
  paint(e, all);
  readNow(e, 6000);
  const up = e.host.querySelector(".cell-unread-up");
  assert.equal(up.hidden, false);
  assert.equal(up.textContent, "↑ 2 new messages");
  e.places.set("unread", 40).set("b", 90);
  readNow(e, 8000);
  assert.equal(up.hidden, true);
});

test("while they read above, the button to the end counts what came below", () => {
  const e = chat();
  turnClock(1000);
  lookAway(false);
  paint(e, [said("a", 500)]);
  e.atBottom = false;
  e.places.set("b", 900);
  paint(e, [said("a", 500), said("b", 2000)]);
  assert.equal(unreadBelow(e), 1);
});
