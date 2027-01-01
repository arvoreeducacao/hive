import test from "node:test";
import assert from "node:assert/strict";
import { SETTLES_MS, createKeyboard, createPlace } from "../phone/keyboard.mjs";

function desk() {
  const view = { full: 800, height: 800, top: 0, scale: 1 };
  const rooms = [];
  const tall = {};
  let at = 0;
  const keyboard = createKeyboard({ measure: () => view, onRoom: (room) => rooms.push(room), recall: (full) => tall[full], remember: (full, value) => { tall[full] = value; }, now: () => at });
  return { view, rooms, tall, keyboard, later: (ms) => { at += ms; } };
}

test("the page gives the keyboard its room, and takes it back as soon as the field is left", () => {
  const { view, rooms, keyboard, later } = desk();
  keyboard.fit();
  assert.deepEqual(rooms, [], "nothing changed");
  view.height = 468.4;
  keyboard.fit();
  assert.deepEqual(rooms.at(-1), { typing: true, height: 468, top: 0 });
  assert.equal(keyboard.up, true);
  assert.equal(keyboard.leaves(), true);
  assert.deepEqual(rooms.at(-1), { typing: false, height: 0, top: 0 });
  later(80);
  keyboard.fit();
  assert.equal(rooms.length, 2, "the screen still measures small while the keyboard slides out");
  view.height = 800;
  keyboard.fit();
  assert.equal(rooms.length, 2);
  assert.equal(keyboard.leaves(), false);
});

test("a keyboard that stays gets its room back: at once when another field takes it, or after the wait", () => {
  const { view, rooms, keyboard, later } = desk();
  view.height = 468;
  keyboard.fit();
  keyboard.leaves();
  assert.equal(keyboard.comes(), false);
  assert.equal(rooms.at(-1).typing, true);
  keyboard.leaves();
  later(SETTLES_MS);
  keyboard.fit();
  assert.equal(rooms.at(-1).typing, true);
});

test("the composer rises with a keyboard the page has seen before, without waiting to measure it", () => {
  const { view, rooms, tall, keyboard, later } = desk();
  assert.equal(keyboard.comes(), false, "the first time there is nothing to go by");
  view.height = 468;
  keyboard.fit();
  assert.equal(tall[800], 332);
  keyboard.leaves();
  view.height = 800;
  keyboard.fit();
  assert.equal(keyboard.comes(), true);
  assert.deepEqual(rooms.at(-1), { typing: true, height: 468, top: 0 });
  const told = rooms.length;
  later(60);
  keyboard.fit();
  assert.equal(rooms.length, told, "the screen still measures whole while the keyboard slides in");
  view.height = 440;
  keyboard.fit();
  assert.deepEqual(rooms.at(-1), { typing: true, height: 440, top: 0 });
  assert.equal(tall[800], 360);
});

test("a keyboard that never shows gives the room back, and the page stops expecting it", () => {
  const { rooms, tall, keyboard, later } = desk();
  tall[800] = 332;
  assert.equal(keyboard.comes(), true);
  later(SETTLES_MS);
  keyboard.fit();
  assert.deepEqual(rooms.at(-1), { typing: false, height: 0, top: 0 });
  assert.equal(keyboard.comes(), false);
});

test("a zoomed page is not a keyboard", () => {
  const { view, rooms, keyboard } = desk();
  Object.assign(view, { height: 400, scale: 2 });
  keyboard.fit();
  assert.deepEqual(rooms, []);
});

function screen({ stick = false } = {}) {
  const thread = { clientHeight: 700, scrollHeight: 2000, scrollTop: 900 };
  const box = { foot: 60 };
  const toTheEnd = () => { thread.scrollTop = thread.scrollHeight - thread.clientHeight; };
  return { thread, box, place: createPlace({ thread, foot: () => box.foot, sticks: () => stick, toTheEnd }) };
}

test("the words above the composer stay above it when the keyboard comes and when it goes", () => {
  const { thread, box, place } = screen();
  place.scrolled("a");
  thread.clientHeight = 400;
  box.foot = 110;
  assert.equal(place.moved(), true, "a scroll heard now is the keyboard, not the hand");
  place.resized("a");
  assert.equal(thread.scrollTop, 900 + 300 + 50);
  assert.equal(place.moved(), false);
  thread.clientHeight = 700;
  box.foot = 60;
  place.resized("a");
  assert.equal(thread.scrollTop, 900);
});

test("a chat at its end stays at its end, and another chat does not inherit the place of the last one", () => {
  const end = screen({ stick: true });
  end.place.scrolled("a");
  end.thread.clientHeight = 400;
  end.place.resized("a");
  assert.equal(end.thread.scrollTop, 1600);
  const other = screen();
  other.place.scrolled("a");
  other.thread.clientHeight = 400;
  other.thread.scrollTop = 120;
  other.place.resized("b");
  assert.equal(other.thread.scrollTop, 120);
});
