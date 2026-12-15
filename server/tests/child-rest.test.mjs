import test from "node:test";
import assert from "node:assert/strict";
import { createChildRest, WARM_GRACE_MS } from "../engine/child-rest.mjs";
import { SLEEP_AFTER_MS, SLEEP_UNWATCHED_MS, agentRests } from "../sleep.mjs";

function harness({ bornAsleep = false, anonymous = false, occupied = {} } = {}) {
  let clock = 1_000_000;
  const timers = [];
  const events = [];
  const patches = [];
  let putDowns = 0;
  const occupation = { leaving: false, sessionId: "abc", busy: false, queued: 0, questions: 0, tasks: 0, ...occupied };
  const rest = createChildRest({
    bornAsleep,
    anonymous,
    occupation: () => occupation,
    putDown: () => { putDowns += 1; },
    emit: (event) => events.push(event),
    persist: (patch) => patches.push(patch),
    env: {},
    now: () => clock,
    setTimer: (fn, ms) => { const one = { fn, at: clock + ms, live: true }; timers.push(one); return one; },
    clearTimer: (one) => { if (one) one.live = false; },
  });
  const advance = (ms) => {
    clock += ms;
    for (;;) {
      const due = timers.filter((one) => one.live && one.at <= clock).sort((a, b) => a.at - b.at)[0];
      if (!due) return;
      due.live = false;
      due.fn();
    }
  };
  return { rest, events, patches, occupation, advance, putDowns: () => putDowns };
}

test("child rest: an idle seat closes its agent once the unwatched sleep time passes, and says so", () => {
  const h = harness();
  h.rest.start();
  h.advance(SLEEP_UNWATCHED_MS - 1000);
  assert.equal(h.putDowns(), 0);
  h.advance(1000);
  assert.equal(h.putDowns(), 1);
  assert.equal(h.rest.sleeping, true);
  assert.deepEqual(h.patches.at(-1), { asleep: true });
  const slept = h.events.find((e) => e.subtype === "slept");
  assert.equal(slept.child_closed, true);
  assert.equal(slept.reborn, false);
});

test("child rest: a watched seat waits the longer sleep time", () => {
  const h = harness();
  h.rest.start();
  h.rest.command({ type: "presence", watched: true }, () => {});
  h.advance(SLEEP_UNWATCHED_MS + 1000);
  assert.equal(h.putDowns(), 0);
  h.advance(SLEEP_AFTER_MS);
  assert.equal(h.putDowns(), 1);
});

test("child rest: a turn, a queue, an open question or a seat with nothing to resume keeps the agent open", () => {
  for (const occupied of [{ busy: true }, { queued: 1 }, { questions: 1 }, { sessionId: "" }]) {
    const h = harness({ occupied });
    h.rest.start();
    h.advance(SLEEP_AFTER_MS * 2);
    assert.equal(h.putDowns(), 0, JSON.stringify(occupied));
  }
});

test("child rest: a message wakes the seat, and the wake leaves opening the agent to whoever needs it", () => {
  const h = harness({ bornAsleep: true });
  h.rest.start();
  assert.equal(h.rest.state().asleep, true);
  const handled = h.rest.command({ type: "say", text: "oi" }, () => assert.fail("a say is the driver's to answer"));
  assert.equal(handled, false);
  assert.equal(h.rest.sleeping, false);
  assert.deepEqual(h.patches.at(-1), { asleep: false });
  assert.equal(h.putDowns(), 0);
});

test("child rest: reads answer from what the awake seat remembered, without waking it", () => {
  const h = harness();
  h.rest.remember("catalog", { models: ["m1"] });
  h.rest.remember("setModel", { model: "x" });
  h.rest.retire("asked");
  let answer = null;
  assert.equal(h.rest.command({ type: "control", op: "catalog" }, (a) => { answer = a; }), true);
  assert.deepEqual(answer.data, { models: ["m1"] });
  assert.equal(h.rest.sleeping, true);
  h.rest.command({ type: "control", op: "mcp" }, (a) => { answer = a; });
  assert.equal(answer.ok, false);
  assert.equal(answer.asleep, true);
  assert.equal(h.rest.command({ type: "state" }, () => {}), false);
  assert.equal(h.rest.sleeping, true, "state never wakes a seat");
});

test("child rest: warm wakes with a short grace and opens the agent ahead of the message", () => {
  const h = harness({ bornAsleep: true });
  let opened = 0;
  let answer = null;
  h.rest.command({ type: "warm" }, (a) => { answer = a; }, { warm: () => { opened += 1; } });
  assert.deepEqual(answer, { ok: true, woke: true });
  assert.equal(opened, 1);
  h.advance(WARM_GRACE_MS);
  assert.equal(h.rest.sleeping, true, "a warm nobody used goes back to sleep after the grace");
});

test("child rest: rest closes the agent on request and refuses mid-turn", () => {
  const busy = harness({ occupied: { busy: true } });
  let answer = null;
  busy.rest.command({ type: "rest" }, (a) => { answer = a; });
  assert.equal(answer.ok, false);
  assert.equal(busy.putDowns(), 0);
  const idle = harness();
  idle.rest.command({ type: "rest" }, (a) => { answer = a; });
  assert.deepEqual(answer, { ok: true, asleep: true });
  assert.equal(idle.putDowns(), 1);
  idle.rest.command({ type: "rest" }, (a) => { answer = a; });
  assert.equal(answer.already, true);
});

test("child rest: an anonymous seat never sleeps", () => {
  const h = harness({ anonymous: true });
  h.rest.start();
  h.advance(SLEEP_AFTER_MS * 2);
  assert.equal(h.putDowns(), 0);
  assert.equal(h.rest.state().rests, false);
});

test("every driver that holds an agent process open rests; the per-turn driver has nothing to close", () => {
  for (const agent of ["claude", "codex", "kimi", "kiro", "cursor", "gemini", "antigravity", "opencode", undefined]) assert.equal(agentRests(agent), true, String(agent));
  assert.equal(agentRests("aider"), false);
});
