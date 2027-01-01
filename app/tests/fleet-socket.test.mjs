import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { FLEET_PATH, FLEET_RETRY_CEILING, FLEET_RETRY_FIRST, HIVE_BEAT, HIVE_BEAT_PUSHED, askHive, driveHive, hiveBeatFor, isFleetMoved, keepFleetSocket, oneAtATime } from "../src/app/fleet-socket.js";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const NUDGE = JSON.stringify({ type: "fleet-moved", at: 1 });

function gate() {
  let open;
  const shut = new Promise((done) => { open = done; });
  return { shut, open };
}

function manualClock() {
  const armed = [];
  const wait = (fn, ms) => {
    const timer = { fn, ms, done: false };
    armed.push(timer);
    return timer;
  };
  const fireNext = () => {
    const timer = armed.find((one) => !one.done);
    assert.ok(timer, "a retry was expected");
    timer.done = true;
    timer.fn();
    return timer.ms;
  };
  return { armed, wait, fireNext, waiting: () => armed.filter((one) => !one.done) };
}

function fakeSockets() {
  const made = [];
  const open = (path) => {
    const link = { path, closed: false, onopen: null, onmessage: null, onclose: null, onerror: null, close() { this.closed = true; } };
    made.push(link);
    return link;
  };
  return { made, open, last: () => made.at(-1) };
}

test("pulls run one at a time: nudges during a pull ask for exactly one more after it", async () => {
  const gates = [];
  let inFlight = 0;
  let most = 0;
  let calls = 0;
  const pull = oneAtATime(async () => {
    calls += 1;
    inFlight += 1;
    most = Math.max(most, inFlight);
    const one = gate();
    gates.push(one);
    await one.shut;
    inFlight -= 1;
  });
  const first = pull();
  pull();
  pull();
  const third = pull();
  assert.equal(first, third, "a nudge during a pull rides on the pull already running");
  assert.equal(calls, 1);
  gates[0].open();
  for (let i = 0; i < 100 && gates.length < 2; i++) await null;
  assert.equal(calls, 2, "the trailing pull starts once the first is done");
  gates[1].open();
  await first;
  assert.equal(calls, 2, "three nudges in one pull make one trailing pull, not three");
  assert.equal(most, 1, "never two pulls in flight");
  const later = pull();
  assert.notEqual(later, first, "a nudge after things settled starts a fresh pull");
  gates[2].open();
  await later;
  assert.equal(calls, 3);
});

test("a pull that throws does not wedge the queue", async () => {
  let calls = 0;
  const pull = oneAtATime(async () => {
    calls += 1;
    throw new Error("the server is not answering");
  });
  await pull();
  await pull();
  assert.equal(calls, 2);
});

test("an answer that never comes is given up on, and the next pull asks again", async () => {
  const asked = [];
  const silent = (path, { signal }) => new Promise((_, fail) => {
    asked.push(path);
    signal.addEventListener("abort", () => fail(signal.reason));
  });
  const keepAlive = setInterval(() => {}, 50);
  try {
    const pull = oneAtATime(() => askHive(silent, 10));
    await pull();
    await pull();
  } finally {
    clearInterval(keepAlive);
  }
  assert.deepEqual(asked, ["/api/hive", "/api/hive"]);
});

test("the window never asks for the fleet without a limit on the wait", () => {
  const source = readFileSync(join(HERE, "src/app/focus-navigation.js"), "utf8");
  assert.match(source, /askHive\(apiGet\)/);
  assert.doesNotMatch(source, /apiGet\("\/api\/hive"\)/, "a request with no limit holds every later one behind it");
});

test("only a fleet-moved message counts as a nudge", () => {
  assert.equal(isFleetMoved(NUDGE), true);
  assert.equal(isFleetMoved(JSON.stringify({ type: "something-else" })), false);
  assert.equal(isFleetMoved("not json"), false);
  assert.equal(isFleetMoved(new ArrayBuffer(4)), false);
});

test("the socket pulls when it opens and on every nudge, and says when it is live", () => {
  const sockets = fakeSockets();
  const clock = manualClock();
  const live = [];
  let pulls = 0;
  keepFleetSocket({ open: sockets.open, moved: () => { pulls += 1; }, live: (on) => live.push(on), wait: clock.wait });
  const link = sockets.last();
  assert.equal(link.path, FLEET_PATH);
  link.onopen();
  assert.deepEqual(live, [true]);
  assert.equal(pulls, 1, "what moved while it was away is read at once");
  link.onmessage({ data: NUDGE });
  link.onmessage({ data: JSON.stringify({ type: "hello" }) });
  assert.equal(pulls, 2);
});

test("a dropped socket comes back with a growing wait, and a good connection resets it", () => {
  const sockets = fakeSockets();
  const clock = manualClock();
  const live = [];
  keepFleetSocket({ open: sockets.open, moved: () => {}, live: (on) => live.push(on), wait: clock.wait });
  sockets.last().onopen();
  sockets.last().onclose();
  assert.deepEqual(live, [true, false]);
  const waits = [];
  for (let i = 0; i < 7; i++) {
    waits.push(clock.fireNext());
    sockets.last().onerror();
    sockets.last().onclose();
    assert.equal(clock.waiting().length, 1, "an error and a close of one socket arm one retry");
  }
  assert.deepEqual(waits, [1000, 2000, 4000, 8000, 16000, 30000, 30000]);
  assert.equal(FLEET_RETRY_FIRST, 1000);
  assert.equal(FLEET_RETRY_CEILING, 30000);
  clock.fireNext();
  sockets.last().onopen();
  assert.deepEqual(live, [true, false, true], "live is said once per change, not once per failed try");
  sockets.last().onclose();
  assert.equal(clock.fireNext(), 1000, "after a good connection the wait starts small again");
});

test("an address that cannot even be opened is tried again later", () => {
  const clock = manualClock();
  let tries = 0;
  keepFleetSocket({ open: () => { tries += 1; throw new Error("no bridge"); }, moved: () => {}, wait: clock.wait });
  assert.equal(tries, 1);
  assert.equal(clock.fireNext(), 1000);
  assert.equal(tries, 2);
  assert.equal(clock.waiting()[0].ms, 2000);
});

test("events from a socket that was already replaced are ignored", () => {
  const sockets = fakeSockets();
  const clock = manualClock();
  let pulls = 0;
  keepFleetSocket({ open: sockets.open, moved: () => { pulls += 1; }, wait: clock.wait });
  const old = sockets.last();
  old.onclose();
  clock.fireNext();
  old.onopen();
  old.onmessage({ data: NUDGE });
  assert.equal(pulls, 0);
  assert.equal(clock.waiting().length, 0);
});

test("only local chats that push their changes let the poll slow down", () => {
  const local = { where: "local", structured: true };
  const shell = { where: "local", kind: "shell" };
  assert.equal(hiveBeatFor({ live: false, sessions: [local] }), HIVE_BEAT);
  assert.equal(hiveBeatFor({ live: true, sessions: [] }), HIVE_BEAT_PUSHED);
  assert.equal(hiveBeatFor({ live: true, sessions: [local, shell] }), HIVE_BEAT, "a shell that ends on its own is only noticed by the poll, so it keeps the poll quick");
  assert.equal(hiveBeatFor({ live: true, sessions: [local, { where: "cloud", structured: true }] }), HIVE_BEAT, "a chat on a remote server only moves on the poll");
  assert.equal(hiveBeatFor({ live: true, sessions: [local, { where: "local", kind: "chat" }] }), HIVE_BEAT, "a chat read off a terminal screen only moves on the poll");
  assert.equal(HIVE_BEAT, 2500);
  assert.equal(HIVE_BEAT_PUSHED, 15000);
});

test("the poll slows while the socket is live and goes back to 2.5 s when it drops", async () => {
  const sockets = fakeSockets();
  const clock = manualClock();
  const beats = [];
  const sessions = [{ name: "demo-chat", where: "local", structured: true }];
  let pulls = 0;
  const hive = driveHive({
    pull: async () => { pulls += 1; },
    every: (name, ms, fn, options) => beats.push({ name, ms, fn, options }),
    open: sockets.open,
    sessions: () => sessions,
    wait: clock.wait
  });
  assert.deepEqual(beats.map((one) => [one.name, one.ms, one.options]), [["hive", 2500, { background: true }]]);
  assert.equal(beats[0].fn, hive.pull, "the poll goes through the same one-at-a-time queue as the nudges");
  sockets.last().onopen();
  await hive.pull();
  assert.equal(hive.beat, 15000);
  assert.deepEqual(beats.at(-1).ms, 15000);
  const pulled = pulls;
  sockets.last().onmessage({ data: NUDGE });
  await hive.pull();
  assert.ok(pulls > pulled, "a nudge pulls");
  sockets.last().onclose();
  assert.equal(hive.beat, 2500);
  assert.deepEqual(beats.at(-1).ms, 2500);
  sessions.push({ name: "pod-chat", where: "cloud", structured: true });
  clock.fireNext();
  sockets.last().onopen();
  await hive.pull();
  assert.equal(hive.beat, 2500, "a chat the push cannot see keeps the fast poll");
  const armed = beats.length;
  await hive.pull();
  assert.equal(beats.length, armed, "the beat is only re-armed when it changes");
});

test("the boot drives the fleet through the socket, with the poll as a safety net", () => {
  const boot = readFileSync(join(HERE, "src/app/boot.js"), "utf8");
  assert.match(boot, /const hive = driveHive\(\{ pull, every, open: openFleetSocket, sessions: \(\) => st\.data\?\.sessions \|\| \[\] \}\);/);
  assert.match(boot, /hive\.pull\(\)\.then\(\(\) => arriveOnADraft\(\)\);/);
  assert.match(boot, /window\.hiveLink \? new HiveSocket\(path\)/, "inside the app the socket rides the same Electron bridge as /events");
  assert.doesNotMatch(boot, /every\("hive"/, "the beat belongs to driveHive alone");
});
