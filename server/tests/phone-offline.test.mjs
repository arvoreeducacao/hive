import test from "node:test";
import assert from "node:assert/strict";
import { BACK_FOR_MS, LOST_AFTER_MS, STUCK_FOR_MS, SURE_AFTER_MS, alreadyArrived, createNet, stuckWithoutComputer } from "../phone/offline.mjs";
import { SEEK_FROM, dropOf, fallFilm, homeFilm, snapFilm } from "../phone/offline-flight.mjs";
import { createUnsent } from "../phone/unsent.mjs";

function stage({ seen = true, online = true } = {}) {
  const page = { seen, online };
  const moves = [];
  const timers = new Map();
  let next = 0;
  const net = createNet({
    moved: (how) => moves.push(how),
    seen: () => page.seen,
    online: () => page.online,
    later: (run, ms) => { timers.set(next += 1, { run, ms }); return next; },
    drop: (id) => timers.delete(id)
  });
  const ring = () => { const [[id, one]] = timers; timers.delete(id); one.run(); return one.ms; };
  return { page, moves, timers, net, ring };
}

test("a line that drops and comes back at once says nothing", () => {
  const it = stage();
  it.net.stream(true);
  it.net.stream(false);
  it.net.stream(true);
  assert.deepEqual([it.moves, it.timers.size, it.net.says], [[], 0, ""]);
});

test("a line that stays down is told once, and coming back is told for a moment", () => {
  const it = stage();
  it.net.stream(true);
  it.net.stream(false);
  it.net.stream(false);
  assert.equal(it.timers.size, 1);
  assert.equal(it.ring(), LOST_AFTER_MS);
  assert.deepEqual([it.moves, it.net.lost, it.net.says], [[{ lost: true, first: false }], true, "no connection"]);
  it.net.stream(false);
  assert.equal(it.timers.size, 0, "it is already told");
  it.net.stream(true);
  assert.deepEqual([it.net.lost, it.net.says, it.moves.at(-1)], [false, "back online", { lost: false }]);
  assert.equal(it.ring(), BACK_FOR_MS);
  assert.deepEqual([it.net.says, it.moves.at(-1)], ["", { lost: false, settled: true }]);
});

test("a phone that knows it has no network says it sooner, and by its name", () => {
  const it = stage({ online: false });
  it.net.stream(false);
  assert.equal(it.ring(), SURE_AFTER_MS);
  assert.deepEqual([it.net.says, it.moves], ["no internet", [{ lost: true, first: true }]]);
});

test("a page nobody looks at loses the line in silence, and starts counting when it is seen again", () => {
  const it = stage();
  it.net.stream(true);
  it.net.stream(false);
  it.page.seen = false;
  it.ring();
  assert.deepEqual(it.moves, []);
  it.page.seen = true;
  it.net.woke();
  assert.equal(it.timers.size, 1);
  it.net.stream(true);
  assert.deepEqual([it.moves, it.timers.size], [[], 0], "opening the page again is no return");
});

test("only a chat of this computer cut in the middle, and not long ago, waits for the computer", () => {
  const now = 1e12;
  const seat = { runnerKind: "mac", online: false, closedAt: 0 };
  const ask = (over = {}, more = {}) => stuckWithoutComputer({ seat: { ...seat, ...over }, midway: () => true, at: now - 1000, now, ...more });
  assert.equal(ask(), true);
  assert.equal(ask({ online: true }), false);
  assert.equal(ask({ runnerKind: "pod" }), false);
  assert.equal(ask({ closedAt: 5 }), false);
  assert.equal(ask({}, { midway: () => false }), false);
  assert.equal(ask({}, { at: now - STUCK_FOR_MS }), false);
});

test("a message that reached the chat before the line fell is not sent twice", () => {
  const one = { text: "print it", at: 50000 };
  const held = (over) => ({ intents: [{ mine: true, at: 49000, intent: { type: "say", text: "print it" }, ...over }] });
  assert.equal(alreadyArrived(held(), one), true);
  assert.equal(alreadyArrived(held({ at: 1000 }), one), false);
  assert.equal(alreadyArrived(held({ mine: false }), one), false);
  assert.equal(alreadyArrived(held({ intent: { type: "say", text: "another" } }), one), false);
  const withPlan = held({ intent: { type: "say", text: "print it", files: [{ name: "plan.pdf", size: 9, pieces: ["a1"] }] } });
  assert.equal(alreadyArrived(held(), { ...one, files: [{ name: "plan.pdf", size: 9 }] }), false, "the same words with no file are another message");
  assert.equal(alreadyArrived(withPlan, { ...one, files: [{ name: "menu.pdf", size: 9 }] }), false, "the same words with another file are another message");
  assert.equal(alreadyArrived(withPlan, { ...one, files: [new File(["nine byte"], "plan.pdf")] }), true);
  assert.equal(alreadyArrived(null, one), false);
});

test("what was typed with no internet waits its turn, across chats, in the order it was typed", async () => {
  const kept = new Map();
  const unsent = createUnsent({ get: async (key) => kept.get(key), set: async (key, value) => { kept.set(key, structuredClone(value)); } });
  await unsent.add("fair", { id: "b", text: "second", at: 2, waits: true });
  await unsent.add("panel", { id: "a", text: "first", at: 1, waits: true });
  await unsent.add("panel", { id: "c", text: "refused", at: 3, error: "no" });
  assert.deepEqual(unsent.waiting().map(({ seat, one }) => [seat, one.id]), [["panel", "a"], ["fair", "b"]]);
  await unsent.again("panel", "a", async () => { throw new Error("Load failed"); });
  assert.equal(unsent.waiting().length, 2, "still with no internet, it keeps waiting");
  await unsent.again("panel", "a", async () => { throw new Error("that chat is closed"); });
  assert.deepEqual(unsent.waiting().map(({ one }) => one.id), ["b"], "a refusal goes back to the person");
  await unsent.again("fair", "b", async () => {});
  assert.deepEqual([unsent.waiting(), unsent.of("fair")], [[], []]);
});

test("the ball falls to the floor, bounces lower each time and ends where the search starts", () => {
  const floor = { x: 90, y: 200 };
  const { at, lasts } = dropOf({ x: 100, y: 20 }, floor, [0.5, 0.4]);
  assert.deepEqual(at(0), { x: 100, y: 20 });
  assert.ok(Math.abs(at(lasts).x - floor.x) < 0.01 && Math.abs(at(lasts).y - floor.y) < 0.01);
  for (let step = 0; step <= 60; step += 1) assert.ok(at((lasts * step) / 60).y <= floor.y + 0.01, "it never goes under the floor");
  const placed = (frame) => frame.transform.match(/-?[\d.]+/g).map(Number);
  const fall = fallFilm({ home: { x: 100, y: 20 }, floor, start: { x: 60, y: 180 }, small: 0.4, size: 1, leap: 20 });
  assert.deepEqual([placed(fall.frames[0]), placed(fall.frames.at(-1))], [[100, 20, 0.4], [60, 180, 1]]);
  assert.deepEqual([fall.frames[0].offset, fall.frames.at(-1).offset], [0, 1]);
  const home = homeFilm({ gap: { x: 60, y: 180 }, home: { x: 100, y: 20 }, small: 0.4, size: 1 });
  assert.deepEqual(placed(home.frames.at(-1)), [100, 20, 0.4]);
  const snap = snapFilm({ from: { x: 10, y: 10 }, gap: { x: 60, y: 180 }, size: 1 });
  const [x, y] = placed(snap.frames.at(-1));
  assert.ok(Math.abs(x - 60) < 1 && Math.abs(y - 180) < 1);
  assert.ok(SEEK_FROM > 0 && SEEK_FROM < 1);
});
