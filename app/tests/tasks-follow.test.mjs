import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";
import { FOLLOW_EVERY, FOLLOW_FOR, createRefreshFollower } from "../src/app/tasks-follow.js";

const st = await state();
await views();
const tasksApi = await app("tasks");

function clockwork() {
  const timers = new Map();
  const time = { at: 0 };
  let made = 0;
  return {
    time,
    schedule: (fn, ms) => {
      made += 1;
      timers.set(made, { fn, due: time.at + ms });
      return made;
    },
    cancel: (timer) => { timers.delete(timer); },
    pending: () => timers.size,
    advance(ms) {
      time.at += ms;
      for (const [key, one] of [...timers]) {
        if (one.due > time.at) continue;
        timers.delete(key);
        one.fn();
      }
    }
  };
}

function follower({ open = true, answer = null } = {}) {
  const clock = clockwork();
  const panel = { open };
  const pulls = [];
  const made = createRefreshFollower({
    pull: () => {
      pulls.push(clock.time.at);
      if (answer) made.heard(answer(pulls.length));
    },
    isOpen: () => panel.open,
    now: () => clock.time.at,
    schedule: clock.schedule,
    cancel: clock.cancel
  });
  return { made, clock, panel, pulls };
}

test("an answer that says the team's fetch is still running brings another pull a second later", () => {
  const h = follower();
  h.made.heard({ refreshing: true, pulledAt: 100 });
  assert.equal(h.made.active(), true);
  h.clock.advance(FOLLOW_EVERY - 1);
  assert.deepEqual(h.pulls, []);
  h.clock.advance(1);
  assert.deepEqual(h.pulls, [FOLLOW_EVERY]);
});

test("the follow-up stops as soon as an answer carries a newer fetch", () => {
  const h = follower({ answer: () => ({ refreshing: true, pulledAt: 200 }) });
  h.made.heard({ refreshing: true, pulledAt: 100 });
  h.clock.advance(FOLLOW_EVERY);
  assert.equal(h.pulls.length, 1);
  assert.equal(h.made.active(), false);
  assert.equal(h.clock.pending(), 0);
});

test("the follow-up stops when the answer says the refresh ended", () => {
  const h = follower({ answer: () => ({ refreshing: false, pulledAt: 100 }) });
  h.made.heard({ refreshing: true, pulledAt: 100 });
  h.clock.advance(FOLLOW_EVERY);
  assert.equal(h.made.active(), false);
  h.clock.advance(FOLLOW_EVERY * 5);
  assert.equal(h.pulls.length, 1);
});

test("while the same fetch keeps running the follow-up pulls once a second and gives up at its limit", () => {
  const h = follower({ answer: () => ({ refreshing: true, pulledAt: 100 }) });
  h.made.heard({ refreshing: true, pulledAt: 100 });
  for (let at = 0; at < FOLLOW_FOR * 2; at += FOLLOW_EVERY) h.clock.advance(FOLLOW_EVERY);
  assert.equal(h.pulls.length, FOLLOW_FOR / FOLLOW_EVERY - 1);
  assert.ok(h.pulls.every((at) => at < FOLLOW_FOR));
  assert.equal(h.made.active(), false);
  assert.equal(h.clock.pending(), 0);
});

test("closing the panel stops the follow-up, whether it is told or finds out at the next beat", () => {
  const told = follower();
  told.made.heard({ refreshing: true, pulledAt: 100 });
  told.made.stop();
  assert.equal(told.clock.pending(), 0);
  told.clock.advance(FOLLOW_EVERY * 3);
  assert.deepEqual(told.pulls, []);

  const found = follower();
  found.made.heard({ refreshing: true, pulledAt: 100 });
  found.panel.open = false;
  found.clock.advance(FOLLOW_EVERY);
  assert.deepEqual(found.pulls, []);
  assert.equal(found.made.active(), false);
});

test("a closed panel never starts a follow-up, and a pull that failed ends one", () => {
  const closed = follower({ open: false });
  closed.made.heard({ refreshing: true, pulledAt: 100 });
  assert.equal(closed.made.active(), false);
  assert.equal(closed.clock.pending(), 0);

  const failed = follower({ answer: () => null });
  failed.made.heard({ refreshing: true, pulledAt: 100 });
  failed.clock.advance(FOLLOW_EVERY);
  assert.equal(failed.made.active(), false);
  assert.equal(failed.clock.pending(), 0);
});

test("answers heard while following never stack a second timer", () => {
  const h = follower();
  h.made.heard({ refreshing: true, pulledAt: 100 });
  h.made.heard({ refreshing: true, pulledAt: 100 });
  h.made.heard({ refreshing: true, pulledAt: 100 });
  assert.equal(h.clock.pending(), 1);
  h.clock.advance(FOLLOW_EVERY);
  assert.equal(h.pulls.length, 1);
});

const flushed = () => new Promise((resolve) => setImmediate(resolve));

const task = (id, text) => ({ id, text, owner: "jonasc", who: "me", at: 1, comments: [] });

function fakeServer(t, first) {
  const server = { ...first };
  const asked = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    const said = { me: "jonasc", tasks: server.tasks, groups: [], shelf: "ok", refreshing: server.refreshing, pulledAt: server.pulledAt };
    return { ok: true, json: async () => said };
  };
  t.after(() => {
    tasksApi.closeTasks();
    globalThis.fetch = real;
  });
  return { server, asked };
}

const texts = () => st.tasks.list.map((one) => one.text);

test("opening the tasks shows what is here at once, then a pull a second later shows what the team's fetch brought", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { server, asked } = fakeServer(t, { refreshing: true, pulledAt: 100, tasks: [task("t-0000000001", "already here")] });
  tasksApi.openTasks();
  assert.equal(asked[0], "/api/tasks?fresh=1");
  await flushed();
  assert.deepEqual(texts(), ["already here"]);
  assert.equal(tasksApi.tasksRefreshFollower.active(), true);
  Object.assign(server, { refreshing: false, pulledAt: 200, tasks: [task("t-0000000001", "already here"), task("t-0000000002", "came with the fetch")] });
  const before = asked.length;
  t.mock.timers.tick(FOLLOW_EVERY);
  assert.deepEqual(asked.slice(before), ["/api/tasks"]);
  await flushed();
  assert.deepEqual(texts(), ["already here", "came with the fetch"]);
  assert.equal(tasksApi.tasksRefreshFollower.active(), false);
  const after = asked.length;
  t.mock.timers.tick(FOLLOW_FOR);
  assert.equal(asked.length, after, "nothing more is pulled once the fresh fetch is on screen");
});

test("closing the tasks stops the follow-up even while the team's fetch is still running", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { asked } = fakeServer(t, { refreshing: true, pulledAt: 100, tasks: [] });
  tasksApi.openTasks();
  await flushed();
  assert.equal(tasksApi.tasksRefreshFollower.active(), true);
  tasksApi.closeTasks();
  assert.equal(tasksApi.tasksRefreshFollower.active(), false);
  const before = asked.length;
  t.mock.timers.tick(FOLLOW_EVERY * 3);
  assert.equal(asked.length, before);
});
