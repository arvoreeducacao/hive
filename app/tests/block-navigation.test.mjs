import test from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { stepBlock } = await app("focus-navigation");
const { render } = await app("arrange");

const seat = (name) => ({ name, title: name, where: "local", state: "idle", kind: "chat" });

const BLOCKS = () => [
  { id: "a1", label: "", manual: true, keys: ["s1"] },
  { id: "a2", label: "", manual: true, keys: ["s2"] },
  { id: "b1", label: "", manual: true, keys: ["s3"] },
  { id: "b2", label: "", manual: true, keys: ["s4"] }
];

function hive({ block, only }) {
  const blocks = only ? BLOCKS().slice(0, only) : BLOCKS();
  st.LIMIT = 4;
  st.data = { sessions: blocks.flatMap((one) => one.keys).map(seat), spawning: [], archived: [], pod: { up: false, name: "" } };
  st.blocks = blocks;
  st.block = block;
  st.focus = 0;
  st.open = null;
  st.seatsKnown = true;
}

test("the next and previous block are the ones beside it", () => {
  hive({ block: 1 });
  stepBlock(1);
  assert.equal(st.blocks[st.block].id, "b1");
  stepBlock(-1);
  assert.equal(st.blocks[st.block].id, "a2");
});

test("past the last block it goes round to the first, and back from the first to the last", () => {
  hive({ block: 3 });
  stepBlock(1);
  assert.equal(st.blocks[st.block].id, "a1");
  stepBlock(-1);
  assert.equal(st.blocks[st.block].id, "b2");
});

test("a single block has nowhere to go", () => {
  hive({ block: 0, only: 1 });
  stepBlock(1);
  assert.equal(st.block, 0);
});

test("in the conversation look another block is there at once, and a chat that is new in the block still comes in", () => {
  const kept = { animate: Element.prototype.animate, box: Element.prototype.getBoundingClientRect };
  let moves = 0;
  Element.prototype.animate = () => { moves += 1; return { finished: Promise.resolve(), cancel() {} }; };
  Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, right: 400, bottom: 500, width: 400, height: 500 });
  document.body.classList.add("look-cell");
  const canvas = document.getElementById("canvas");
  try {
    hive({ block: 0 });
    render();
    moves = 0;
    stepBlock(1);
    assert.deepEqual([...canvas.querySelectorAll(".tile")].map((el) => el.dataset.key), ["s2"]);
    assert.equal(moves, 0);
    assert.equal(canvas.querySelector(".tile.born"), null);
    assert.equal(canvas.classList.contains("slid"), false);
    st.data = { ...st.data, sessions: [...st.data.sessions, seat("s5")] };
    st.blocks[1].keys.push("s5");
    render();
    assert.ok(moves > 0);
  } finally {
    document.body.classList.remove("look-cell");
    Object.assign(Element.prototype, { animate: kept.animate, getBoundingClientRect: kept.box });
  }
});
