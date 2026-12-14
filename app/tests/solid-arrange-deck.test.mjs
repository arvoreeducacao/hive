import { test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, views } from "./dom.mjs";

const st = await state();
await views();
const arrange = await app("arrange");
const { $ } = await app("core");

const host = $("arrange");
const floor = () => host.querySelector(".floor");
const chipOf = (key) => host.querySelector(`.a-chip[data-key="${key}"]`);

function drag(el, type, extra = {}) {
  const ev = new dom.Event(type, { bubbles: true, cancelable: true });
  ev.dataTransfer = { effectAllowed: "", dropEffect: "", setData() {}, getData: () => "" };
  Object.assign(ev, extra);
  el.dispatchEvent(ev);
  return ev;
}

function fresh(blocks) {
  arrange.closeArrange();
  st.LIMIT = 4;
  st.focus = 0;
  st.calmOn = false;
  st.mirrorDev = "";
  st.seatsKnown = true;
  const shape = blocks || [{ keys: ["a1", "a2"] }, { keys: ["b1"] }];
  const keys = shape.flatMap((b) => b.keys);
  st.data = { sessions: keys.map((name) => ({ name, title: `title ${name}`, state: name === "a2" ? "needs" : "idle", errand: name === "a1" ? "the mirror" : "" })), spawning: [], archived: [], pod: { up: false, name: "" } };
  st.blocks = shape.map((b, i) => ({ id: `b${i}`, label: "", manual: true, keys: [...b.keys] }));
  st.block = 0;
  arrange.openArrange();
}

test("the deck is drawn by its Solid view, on the same host, with the same pieces", () => {
  fresh();
  assert.equal(host.dataset.view, "solid");
  assert.deepEqual([...host.children].map((el) => el.className), ["glow", "scene", "fl-foot"]);
  assert.equal(host.querySelector(".scene > .deck").children.length, 1, "one floor, every block on it");
  const keys = host.querySelector(".fl-foot .keys");
  assert.deepEqual([...keys.children].map((el) => el.textContent), ["←→ seat", "space pick up", "esc close"]);
  assert.deepEqual([...keys.children].map((el) => [el.lastChild.nodeType, el.lastChild.nodeValue]), [[3, " seat"], [3, " pick up"], [3, " close"]], "each hint is one text node, shaped as one run like before");
});

test("the floor is the one on screen, with nothing to name or close", () => {
  fresh();
  assert.ok(floor().classList.contains("floor") && floor().classList.contains("here"));
  assert.equal(floor().querySelector(".tag, .fl-name, .fl-more-btn"), null);
  assert.deepEqual([...floor().querySelectorAll(".a-card")].map((el) => el.dataset.i), ["0", "1"]);
});

test("a lane shows its number, name, count, seats and free slots", () => {
  fresh();
  const card = floor().querySelector('.a-card[data-i="0"]');
  assert.ok(card.classList.contains("here"));
  assert.equal(card.querySelector(".a-top i").textContent, "1");
  assert.equal(card.querySelector(".a-top em").textContent, "2/4");
  const chip = chipOf("a1");
  assert.equal(chip.getAttribute("type"), "button");
  assert.equal(chip.getAttribute("draggable"), "true");
  assert.deepEqual([chip.dataset.i, chip.dataset.j, chip.dataset.state], ["0", "0", "idle"]);
  assert.equal(chip.title, "title a1");
  assert.equal(chip.querySelector(".nm").textContent, "title a1");
  assert.equal(chip.querySelector(".er").textContent, "the mirror");
  assert.ok(chip.querySelector(".st i").style.background);
  assert.ok(chip.classList.contains("at"), "the cursor starts on the first seat");
  assert.equal(chipOf("a2").dataset.state, "needs");
  assert.equal(chipOf("a2").querySelector(".er"), null, "a seat with no errand has no errand line");
  const slots = [...card.querySelectorAll(".a-slot")];
  assert.deepEqual(slots.map((el) => [el.dataset.i, el.dataset.j, el.textContent]), [["0", "2", "free"], ["0", "3", "free"]]);
  assert.equal(card.querySelector(".a-note").textContent, "where you are");
  const room = floor().querySelector(".a-new");
  assert.equal(room.querySelector(".t").textContent, "new block");
});

test("the foot says where you are, and what you carry once a seat is picked up", () => {
  fresh();
  const say = host.querySelector(".fl-foot .say");
  assert.equal(say.textContent, "2 blocks · 3 seats");
  chipOf("a2").click();
  assert.equal(st.arrangeHeld, "a2");
  assert.equal(say.querySelector("em").textContent, "title a2");
  assert.match(say.textContent, /^moving title a2 — 2 blocks take it$/);
  assert.ok(chipOf("a2").classList.contains("lifting"));
  assert.ok(floor().querySelector(".a-new").classList.contains("hot"));
});

test("opening lifts the pile in, closing hides it and empties it", () => {
  fresh();
  assert.equal(host.hidden, false);
  assert.ok(host.classList.contains("up"));
  assert.equal(arrange.arrangeOn(), true);
  arrange.closeArrange();
  assert.equal(host.hidden, true);
  assert.ok(!host.classList.contains("up"));
  assert.equal(host.children.length, 0, "nothing is left drawn behind the closed pile");
  assert.equal(arrange.arrangeOn(), false);
});

test("a press on the dark around the pile closes it, a press on a floor does not", () => {
  fresh();
  floor().dispatchEvent(new dom.MouseEvent("mousedown", { bubbles: true }));
  assert.equal(arrange.arrangeOn(), true);
  host.dispatchEvent(new dom.MouseEvent("mousedown", { bubbles: true }));
  assert.equal(arrange.arrangeOn(), false);
});

test("a drag over a lane lights it and the drop lands the seat there", () => {
  fresh([{ keys: ["a1", "a2"] }, { keys: ["c1"] }, { keys: ["b1"] }]);
  const chip = chipOf("a1");
  drag(chip, "dragstart");
  const lane = floor().querySelector('.a-card[data-i="1"]');
  assert.ok(drag(lane, "dragover").defaultPrevented);
  assert.ok(lane.classList.contains("taking"));
  assert.equal(lane.querySelector(".a-slot").textContent, "drop here");
  assert.ok(host.contains(chip), "the seat in the hand is still on the page");
  drag(lane, "drop");
  drag(chip, "dragend");
  assert.deepEqual([...st.blocks[1].keys], ["c1", "a1"]);
  assert.equal(st.arrangeHeld, null);
  assert.ok(chipOf("a1").closest('.a-card[data-i="1"]'), "after the drop the seat is drawn in its new lane");
});
