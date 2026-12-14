import test from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { stepBlock } = await app("focus-navigation");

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
