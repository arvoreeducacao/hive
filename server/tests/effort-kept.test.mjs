import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const driver = readFileSync(new URL("../engine/driver.mjs", import.meta.url), "utf8");

function cut(from) {
  const at = driver.indexOf(from);
  assert.ok(at >= 0, `could not find ${from}`);
  return driver.slice(at, driver.indexOf("\n}", at) + 2);
}

function bench() {
  const asked = [];
  const emitted = [];
  const query = () => ({
    applyFlagSettings: (flags) => new Promise((resolve, reject) => asked.push({ flags, resolve, reject })),
  });
  const seat = new Function("query", "emit", `
    let effortLevel = "xhigh", effortRestored = false, routedEffort = "", generation = 0;
    let sleeping = false, leaving = false, midTurn = false, turnRuns = false, suspect = false, agentsHeld = null;
    let session = null, sessionId = "one", input = null;
    const options = { settings: { effortLevel: "low" } };
    const backgroundTasks = new Map();
    const costs = { restart() {} };
    const channel = () => ({});
    const persistSession = () => {};
    const sessionArrived = () => {};
    ${cut("function restoreEffort() {")}
    ${cut("function openSession(")}
    return { openSession, restoreEffort, sleep: () => { sleeping = true; }, leave: () => { leaving = true; } };
  `)(query, (event) => emitted.push(event));
  return { ...seat, asked, emitted };
}

const settled = () => new Promise((resolve) => setImmediate(resolve));
const closed = () => new Error("Query closed before response received");

test("a session replaced before it answered says nothing about the effort, and the next one gets it", async () => {
  const seat = bench();
  seat.openSession();
  seat.restoreEffort();
  seat.openSession();
  seat.asked[0].reject(closed());
  await settled();
  assert.deepEqual(seat.emitted, [], "the chat showed an error about a session it had already left");
  seat.restoreEffort();
  assert.deepEqual(seat.asked[1].flags, { effortLevel: "xhigh" });
});

test("a chat that went to sleep or is closing says nothing either", async () => {
  for (const way of ["sleep", "leave"]) {
    const seat = bench();
    seat.openSession();
    seat.restoreEffort();
    seat[way]();
    seat.asked[0].reject(closed());
    await settled();
    assert.deepEqual(seat.emitted, [], way);
  }
});

test("a session still in use that refuses the effort is told to the person", async () => {
  const seat = bench();
  seat.openSession();
  seat.restoreEffort();
  seat.asked[0].reject(new Error("unknown level"));
  await settled();
  assert.equal(seat.emitted.length, 1);
  assert.match(seat.emitted[0].message, /could not put this seat back on xhigh effort: unknown level/);
});

test("the effort is asked once for each session, however many turns it runs", () => {
  const seat = bench();
  seat.openSession();
  seat.restoreEffort();
  seat.restoreEffort();
  assert.equal(seat.asked.length, 1);
  seat.openSession(true);
  seat.restoreEffort();
  assert.equal(seat.asked.length, 2, "a chat that woke up went back to the effort it was born on");
});
