import test from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, views } from "./dom.mjs";

dom.happyDOM.setURL("http://localhost/?seat=ana");

const st = await state();
await views();
const { soloSeat, tidy } = await app("blocks");

const live = (names) => {
  st.data = { sessions: names.map((name) => ({ name, where: "local", state: "idle" })), spawning: [], archived: [], pod: { up: false, name: "" } };
  st.seatsKnown = true;
};

const keysOf = () => st.blocks.map((b) => [...b.keys]);

test("a chat in its own window keeps the same block while nothing changes, so a paint never asks for another", () => {
  assert.equal(soloSeat, "ana");
  live(["ana", "rute"]);
  tidy();
  assert.deepEqual(keysOf(), [["ana"]]);
  const held = st.blocks;
  tidy();
  tidy();
  assert.ok(st.blocks === held);
});

test("the block of that window still follows the chat when it leaves and comes back", () => {
  live(["rute"]);
  tidy();
  assert.deepEqual(keysOf(), [[]]);
  live(["ana"]);
  tidy();
  assert.deepEqual(keysOf(), [["ana"]]);
});
