import test from "node:test";
import assert from "node:assert/strict";
import { createSharedRead, inTime } from "../lib/shared-read.mjs";

function clock() {
  const timers = new Map();
  let ids = 0;
  return {
    later: (run, ms) => { ids += 1; timers.set(ids, { run, ms }); return ids; },
    forget: (id) => { timers.delete(id); },
    ring: () => { for (const [id, one] of [...timers]) { timers.delete(id); one.run(); } },
    waiting: () => timers.size,
  };
}

const never = () => new Promise(() => {});

test("an answer in time comes back, and its clock is put away", async () => {
  const time = clock();
  assert.equal(await inTime(Promise.resolve("here"), 1000, time), "here");
  assert.equal(time.waiting(), 0);
});

test("work that never ends is refused when the limit rings", async () => {
  const time = clock();
  const asked = inTime(never(), 4000, time);
  time.ring();
  await assert.rejects(asked, /no answer in 4 s/);
});

test("a read that never ends says what it was waiting on, and the next one starts over", async () => {
  const time = clock();
  const late = [];
  let loads = 0;
  const providers = createSharedRead({
    limit: 20000,
    onLate: (names) => late.push(names),
    ...time,
    load: async (step) => {
      loads += 1;
      if (loads > 1) return ["claude"];
      await Promise.all([step("claude version", Promise.resolve("1")), step("kiro accounts", never())]);
      return [];
    },
  });
  const first = providers.read();
  const second = providers.read(true);
  await new Promise((go) => setImmediate(go));
  time.ring();
  await assert.rejects(first, /no answer in 20 s/);
  await assert.rejects(second, /no answer in 20 s/);
  assert.deepEqual(late, [["kiro accounts"]]);
  assert.deepEqual(await providers.read(), ["claude"]);
  assert.equal(loads, 2);
});

test("two askers share one read, and a fresh answer is not read again", async () => {
  let at = 0;
  let loads = 0;
  const providers = createSharedRead({ freshFor: 30000, limit: 20000, now: () => at, load: async () => { loads += 1; return loads; } });
  assert.deepEqual(await Promise.all([providers.read(), providers.read(true)]), [1, 1]);
  assert.equal(await providers.read(), 1);
  assert.equal(await providers.read(true), 2);
  at = 30000;
  assert.equal(await providers.read(), 3);
  providers.forget();
  assert.equal(await providers.read(), 4);
});

test("a read that fails does not hold the next one", async () => {
  let fails = true;
  const providers = createSharedRead({ limit: 20000, load: () => { if (fails) throw new Error("no config"); return ["claude"]; } });
  await assert.rejects(providers.read(), /no config/);
  fails = false;
  assert.deepEqual(await providers.read(), ["claude"]);
});
