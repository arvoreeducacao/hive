import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { closeArrange, openArrange, paintArrange } = await app("arrange");
const { $ } = await app("core");

const host = $("arrange");
const floors = () => [...host.querySelectorAll(".floor")];
const deck = () => host.querySelector(".deck");
const innerOf = (el) => el.querySelector(".surface");

function lay(shape, at = 0) {
  st.blocks = shape.map((b, i) => ({ id: `b${i}`, label: "", manual: true, keys: [...b.keys] }));
  st.block = at;
  st.arrangeHeld = null;
  st.arrangeDragging = false;
  st.arrangeCursor = { i: 0, j: 0 };
}

function fresh() {
  closeArrange();
  st.LIMIT = 4;
  st.focus = 0;
  st.calmOn = false;
  st.mirrorDev = "";
  st.seatsKnown = true;
  st.data = { sessions: ["a1", "a2", "b1", "c1"].map((name) => ({ name, state: "idle" })), spawning: [], archived: [], pod: { up: false, name: "" } };
  lay([{ keys: ["a1", "a2"] }, { keys: ["b1"] }, { keys: ["c1"] }]);
}

test("the pile is one floor with every block on it, and no floor to open another", () => {
  fresh();
  paintArrange();
  assert.equal(floors().length, 1);
  assert.ok(floors()[0].classList.contains("here"));
  assert.deepEqual([...host.querySelectorAll(".a-card")].map((el) => el.dataset.i), ["0", "1", "2"]);
  assert.equal(host.querySelector(".fl-name, .fl-more-btn, .fl-empty"), null, "no name to type, no door to close, no floor to open");
});

test("a repaint brings what is inside the floor up to date and keeps the floor itself", () => {
  fresh();
  paintArrange();
  const [was] = floors();
  assert.ok(innerOf(was), "the floor had contents to begin with");
  st.blocks[0].label = "the mirror";
  st.blocks[1].keys.push("b2");
  st.data.sessions.push({ name: "b2", state: "needs" });
  paintArrange();
  assert.equal(floors()[0], was, "the section survived");
  assert.equal(was.querySelector('.a-card[data-i="0"] .name').textContent, "the mirror", "a block renamed shows its new name");
  assert.deepEqual([...was.querySelectorAll('.a-card[data-i="1"] .a-chip')].map((el) => el.dataset.key), ["b1", "b2"], "a seat that joined shows in its lane");
  assert.equal(was.querySelector('.a-chip[data-key="b2"]').dataset.state, "needs");
  assert.equal(was.querySelectorAll('.a-card[data-i="1"] .a-slot').length, 2, "and the free slots shrank");
});

test("the pile only rises once it is on screen, so the entrance is a transition", () => {
  fresh();
  openArrange();
  assert.equal(host.hidden, false);
  assert.ok(host.classList.contains("up"));
  assert.ok(deck(), "and the deck it rises with was built");
});
