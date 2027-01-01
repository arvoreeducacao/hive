import test from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { hidden } = await app("blocks");
const { takeSeatMoves } = await app("seat-moves");
const { isShelved, settleSeats } = await app("seat-marks");

st.LIMIT = 4;

const told = [];
const was = globalThis.fetch;
globalThis.fetch = async (path, options) => {
  if (String(path) === "/api/on-screen") told.push(JSON.parse(options.body));
  return new Response("{}", { headers: { "content-type": "application/json" } });
};
test.after(() => { globalThis.fetch = was; });

const onGrid = () => st.blocks.flatMap((one) => one.keys);

function lay(names) {
  hidden.clear();
  st.blocks = [{ id: "b0", label: "", manual: false, keys: [...names] }];
  st.block = 0;
  st.focus = 0;
  st.data = { sessions: names.map((name) => ({ name, where: "local", state: "idle", raw: "idle" })), spawning: [], archived: [], pod: { up: false, name: "" } };
  st.seatsKnown = true;
}

test("a chat the phone takes off the screen leaves the grid, and the window says so at once", () => {
  lay(["a", "b"]);
  takeSeatMoves([{ id: "1", name: "b", to: "off" }]);
  assert.deepEqual(onGrid(), ["a"]);
  assert.deepEqual(told.at(-1), { on: ["a"], off: ["b"], archived: [] });
});

test("the same order read twice is done once, so the chat you brought back by hand stays", () => {
  lay(["a", "b"]);
  takeSeatMoves([{ id: "2", name: "b", to: "off" }]);
  hidden.clear();
  st.blocks[0].keys.push("b");
  takeSeatMoves([{ id: "2", name: "b", to: "off" }]);
  assert.deepEqual(onGrid(), ["a", "b"]);
  takeSeatMoves();
  assert.deepEqual(onGrid(), ["a", "b"]);
});

test("a chat the phone brings back takes a place again, even one you had settled", () => {
  lay(["a", "b"]);
  takeSeatMoves([{ id: "3", name: "b", to: "off" }, { id: "4", name: "b", to: "on" }]);
  assert.deepEqual(onGrid(), ["a", "b"]);
  settleSeats(["b"], { undo: false });
  st.blocks[0].keys = ["a"];
  assert.equal(isShelved("b"), true);
  takeSeatMoves([{ id: "5", name: "b", to: "on" }]);
  assert.equal(isShelved("b"), false);
  assert.deepEqual(onGrid(), ["a", "b"]);
});
