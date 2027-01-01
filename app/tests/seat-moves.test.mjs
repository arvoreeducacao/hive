import test from "node:test";
import assert from "node:assert/strict";
import { createSeatMoves, createSeatOrders } from "../lib/seat-moves.mjs";

const pass = (ms = 0) => new Promise((done) => setTimeout(done, ms));

function moving(options = {}) {
  let nudges = 0;
  let minted = 0;
  const moves = createSeatMoves({ moved: () => { nudges += 1; }, mint: () => `m${minted += 1}`, ...options });
  return { moves, get nudges() { return nudges; } };
}

test("a move waits for the window, and is done when the window says the chat is there", async () => {
  const one = moving();
  const said = one.moves.move("cedro", "off");
  assert.deepEqual(one.moves.pending(), [{ id: "m1", name: "cedro", to: "off" }]);
  assert.equal(one.nudges, 1, "the window is called, not waited for");
  one.moves.told({ on: ["cedro"], off: ["ipe"] });
  assert.equal(one.moves.pending().length, 1);
  one.moves.told({ on: [], off: ["cedro", "ipe"] });
  assert.deepEqual(await said, { ok: true });
  assert.deepEqual(one.moves.pending(), []);
});

test("a chat that is already there does not call the window", async () => {
  const one = moving();
  one.moves.told({ on: ["cedro"], off: [] });
  assert.deepEqual(await one.moves.move("cedro", "on"), { ok: true });
  assert.equal(one.nudges, 0);
});

test("a window that never answers ends the wait with the reason, and the newest order wins", async () => {
  const one = moving({ waitMs: 20 });
  const first = one.moves.move("cedro", "off");
  const second = one.moves.move("cedro", "on");
  assert.match((await first).error, /another order/);
  assert.deepEqual(one.moves.pending(), [{ id: "m2", name: "cedro", to: "on" }]);
  assert.match((await second).error, /window is not open/);
  await pass();
  assert.deepEqual(one.moves.pending(), []);
});

test("the phone moves, archives and closes by name, here or in the cloud, and nothing else", async () => {
  const did = [];
  const order = createSeatOrders({
    isSeatName: (name) => /^[a-z]+$/.test(name),
    moves: { move: async (...args) => { did.push(["move", ...args]); return { ok: true }; } },
    archive: async (...args) => { did.push(["archive", ...args]); return { ok: true, name: args[0] }; },
    close: async (...args) => { did.push(["close", ...args]); return { ok: true }; }
  });
  assert.deepEqual(await order({ seat: "cedro", act: "hide" }), { ok: true });
  assert.deepEqual(await order({ seat: "cedro", act: "show" }), { ok: true });
  assert.deepEqual(await order({ seat: "cedro", act: "archive" }), { ok: true });
  assert.deepEqual(await order({ seat: "x9", name: "ipe", where: "cloud", act: "close" }), { ok: true });
  assert.deepEqual(did, [["move", "cedro", "off"], ["move", "cedro", "on"], ["archive", "cedro", "local"], ["close", "ipe", "cloud"]]);
  assert.match((await order({ seat: "../etc", act: "close" })).error, /not a seat name/);
  assert.match((await order({ seat: "cedro", act: "erase" })).error, /not something to do/);
  assert.match((await order({ seat: "cedro", act: "constructor" })).error, /not something to do/);
  assert.match((await order()).error, /not a seat name/);
  assert.equal(did.length, 4);
});
