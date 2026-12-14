import { test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, views } from "./dom.mjs";

const st = await state();
await views();
const { closeArrange, dressDrag, openArrange, paintArrange } = await app("arrange");
const { $ } = await app("core");

const host = $("arrange");
const floor = () => host.querySelector(".floor");
const cardOf = (i) => host.querySelector(`.a-card[data-i="${i}"]`);
const chipOf = (key) => host.querySelector(`.a-chip[data-key="${key}"]`);
const blockOf = (key) => st.blocks.find((b) => b.keys.includes(key));
const keysOf = (i) => [...st.blocks[i].keys];

function lay(shape) {
  st.blocks = shape.map((b, i) => ({ id: `b${i}`, label: "", manual: true, keys: [...b.keys] }));
  st.block = 0;
  st.arrangeHeld = null;
  st.arrangeDragging = false;
  st.arrangeOver = -1;
  st.arrangeCursor = { i: 0, j: 0 };
}

function fresh(shape) {
  closeArrange();
  st.LIMIT = 4;
  st.focus = 0;
  st.calmOn = false;
  st.mirrorDev = "";
  st.seatsKnown = true;
  const keys = (shape || []).flatMap((b) => b.keys);
  st.data = { sessions: keys.map((name) => ({ name, state: "idle" })), spawning: [], archived: [], pod: { up: false, name: "" } };
  lay(shape || []);
  openArrange();
}

/* happy-dom has no drag payload of its own, so the event carries the same shape the browser gives */
function drag(el, type, extra = {}) {
  const ev = new dom.Event(type, { bubbles: true, cancelable: true });
  ev.dataTransfer = { effectAllowed: "", dropEffect: "", setData() {}, getData: () => "" };
  Object.assign(ev, extra);
  el.dispatchEvent(ev);
  return ev;
}

const click = (el) => el.dispatchEvent(new dom.Event("click", { bubbles: true, cancelable: true }));

const FOUR = [
  { keys: ["a1", "a2", "a3", "a4"] },
  { keys: ["b1", "b2", "b3", "b4"] },
  { keys: ["c1"] },
  { keys: ["d1"] }
];

test("the card you grabbed is still on the page, which is what keeps the gesture alive", () => {
  fresh(FOUR);
  const chip = chipOf("a1");
  const surface = floor().querySelector(".surface");
  drag(chip, "dragstart");
  assert.ok(host.contains(chip), "the very element under the pointer survived the start of the drag");
  assert.equal(floor().querySelector(".surface"), surface, "and the floor around it was not rebuilt");
  assert.ok(chip.classList.contains("lifting"));
  assert.equal(st.arrangeHeld, "a1");
});

test("a repaint arriving mid-gesture leaves the deck alone", () => {
  fresh(FOUR);
  const chip = chipOf("a1");
  drag(chip, "dragstart");
  paintArrange();
  assert.ok(host.contains(chip), "the seat in the hand is not swept away by a repaint");
});

test("the pointer over a lane lights the whole lane, not only the seats in it", () => {
  fresh(FOUR);
  drag(chipOf("a1"), "dragstart");
  const ev = drag(cardOf(2), "dragover");
  assert.ok(ev.defaultPrevented, "the lane took the drop");
  assert.ok(cardOf(2).classList.contains("taking"));
  assert.equal(st.arrangeOver, 2);
  drag(cardOf(2), "dragleave", { relatedTarget: cardOf(1) });
  assert.equal(st.arrangeOver, -1);
  assert.ok(!cardOf(2).classList.contains("taking"));
});

test("the lane a seat came from refuses it back", () => {
  fresh(FOUR);
  drag(chipOf("a1"), "dragstart");
  const ev = drag(cardOf(0), "dragover");
  assert.ok(!ev.defaultPrevented, "its own lane is not a destination");
});

test("let go anywhere on a full lane, and the last seat is the one that leaves", () => {
  fresh(FOUR);
  drag(chipOf("a1"), "dragstart");
  drag(cardOf(1).querySelector(".a-note"), "drop");
  assert.deepEqual([...blockOf("a1").keys], ["b1", "b2", "b3", "a1"]);
  assert.deepEqual(keysOf(0), ["b4", "a2", "a3", "a4"], "the last one walked to where the seat came from");
});

test("let go on a name, and that name is the one that leaves", () => {
  fresh(FOUR);
  drag(chipOf("a1"), "dragstart");
  drag(chipOf("b2"), "drop");
  assert.ok(st.blocks[1].keys.includes("a1"));
  assert.ok(st.blocks[0].keys.includes("b2"), "the seat you dropped on took the free place");
  assert.ok(!st.blocks[1].keys.includes("b2"));
});

test("a lane with room takes the seat without anyone leaving", () => {
  fresh(FOUR);
  drag(chipOf("a1"), "dragstart");
  drag(cardOf(2), "drop");
  assert.deepEqual(keysOf(2), ["c1", "a1"]);
  assert.deepEqual(keysOf(0), ["a2", "a3", "a4"]);
});

test("let go on the floor outside any lane, the seat stays where it was", () => {
  fresh(FOUR);
  st.arrangeHeld = "a1";
  click(floor());
  assert.deepEqual(keysOf(0), ["a1", "a2", "a3", "a4"]);
  assert.equal(st.arrangeHeld, null);
});

test("the floor has no door to rename or close anything", () => {
  fresh(FOUR);
  assert.equal(floor().querySelector(".tag, .fl-more-btn, .fl-name"), null);
});

test("a full lane says what happens when you let go anywhere on it", () => {
  fresh(FOUR);
  st.arrangeHeld = "a1";
  st.arrangeOver = 1;
  dressDrag();
  assert.match(cardOf(1).querySelector(".a-note").textContent, /last one leaves|sai o último/);
});

test("the floor shell is bound once, however many times the deck is painted", () => {
  fresh(FOUR);
  const was = floor();
  paintArrange();
  paintArrange();
  assert.equal(floor(), was, "the same section, so its listeners were not stacked");
  st.arrangeHeld = "a1";
  click(was);
  assert.equal(st.arrangeHeld, null, "one click let go of the seat");
  assert.equal(st.blocks.filter((b) => b.keys.includes("a1")).length, 1, "and it is still in one block");
  assert.ok(!host.hidden, "a click that puts a seat down does not close the pile");
});
