import test from "node:test";
import assert from "node:assert/strict";
import { createStaleWhileRefresh } from "../lib/stale-while-refresh.mjs";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((ok, no) => { resolve = ok; reject = no; });
  return { promise, resolve, reject };
}

function harness({ freshFor = 100, maxKeys } = {}) {
  const clock = { at: 1000 };
  const loads = [];
  const cache = createStaleWhileRefresh({
    freshFor,
    maxKeys,
    now: () => clock.at,
    load: (key) => {
      const call = { key, ...deferred() };
      loads.push(call);
      return call.promise;
    }
  });
  return { cache, clock, loads };
}

const stillPending = (promise) => Promise.race([
  promise.then(() => false, () => false),
  new Promise((resolve) => setImmediate(() => resolve(true)))
]);

const settled = () => new Promise((resolve) => setImmediate(resolve));

test("the first read waits for the first value", async () => {
  const h = harness();
  const first = h.cache.read("a");
  assert.equal(await stillPending(first), true);
  assert.equal(h.loads.length, 1);
  h.loads[0].resolve("one");
  const read = await first;
  assert.equal(read.value, "one");
  assert.equal(read.has, true);
  assert.equal(read.error, null);
  assert.equal(read.at, 1000);
});

test("a held value is answered at once, and once it is older than its window it is refreshed behind the answer", async () => {
  const h = harness({ freshFor: 100 });
  const first = h.cache.read("a");
  h.loads[0].resolve("one");
  await first;
  h.clock.at += 50;
  assert.equal((await h.cache.read("a")).value, "one");
  assert.equal(h.loads.length, 1, "a value inside its window loads nothing");
  h.clock.at += 60;
  const stale = await h.cache.read("a");
  assert.equal(stale.value, "one", "the stale value comes back without waiting");
  assert.equal(stale.refreshing, true);
  assert.equal(h.loads.length, 2);
  h.loads[1].resolve("two");
  await settled();
  const fresh = await h.cache.read("a");
  assert.equal(fresh.value, "two");
  assert.equal(fresh.refreshing, false);
  assert.equal(h.loads.length, 2);
});

test("callers at the same time share one refresh per key", async () => {
  const h = harness({ freshFor: 100 });
  const waiting = [h.cache.read("a"), h.cache.read("a"), h.cache.read("a")];
  assert.equal(h.loads.length, 1);
  h.loads[0].resolve("one");
  assert.deepEqual((await Promise.all(waiting)).map((read) => read.value), ["one", "one", "one"]);
  h.clock.at += 200;
  await h.cache.read("a");
  await h.cache.read("a");
  await h.cache.read("a", { wait: false });
  assert.equal(h.loads.length, 2, "stale reads during a refresh never start a second one");
  const otherKey = h.cache.read("b");
  assert.equal(h.loads.length, 3, "another key has its own refresh");
  h.loads[1].resolve("two");
  h.loads[2].resolve("bee");
  assert.equal((await otherKey).value, "bee");
});

test("a failed refresh keeps the last good value and says why, and the next stale read tries again", async () => {
  const h = harness({ freshFor: 100 });
  const first = h.cache.read("a");
  h.loads[0].resolve("one");
  await first;
  h.clock.at += 200;
  const waited = h.cache.read("a", { wait: true });
  h.loads[1].reject(new Error("git is down"));
  const failed = await waited;
  assert.equal(failed.value, "one");
  assert.equal(failed.error.message, "git is down");
  assert.equal(failed.at, 1000, "the value keeps the age of the last good load");
  const again = await h.cache.read("a");
  assert.equal(again.value, "one");
  assert.equal(again.error.message, "git is down");
  assert.equal(h.loads.length, 3);
  h.loads[2].resolve("two");
  await settled();
  const healed = await h.cache.read("a");
  assert.equal(healed.value, "two");
  assert.equal(healed.error, null);
});

test("a first load that fails leaves no value, and the next read waits for a new try", async () => {
  const h = harness();
  const first = h.cache.read("a");
  h.loads[0].reject(new Error("no shelf"));
  const failed = await first;
  assert.equal(failed.has, false);
  assert.equal(failed.value, undefined);
  assert.equal(failed.error.message, "no shelf");
  const second = h.cache.read("a");
  assert.equal(await stillPending(second), true);
  assert.equal(h.loads.length, 2);
  h.loads[1].resolve("one");
  assert.equal((await second).value, "one");
});

test("a load that throws before it returns a promise is kept as an error, not thrown at the caller", async () => {
  const cache = createStaleWhileRefresh({ load: () => { throw new Error("bad key"); } });
  const read = await cache.read("a");
  assert.equal(read.has, false);
  assert.equal(read.error.message, "bad key");
});

test("waiting asks for a value younger than the window it names, and a young enough value is answered at once", async () => {
  const h = harness({ freshFor: 1000 });
  const first = h.cache.read("a");
  h.loads[0].resolve("one");
  await first;
  h.clock.at += 10;
  assert.equal((await h.cache.read("a", { wait: true, freshFor: 50 })).value, "one");
  assert.equal(h.loads.length, 1);
  h.clock.at += 100;
  const waited = h.cache.read("a", { wait: true, freshFor: 50 });
  assert.equal(await stillPending(waited), true);
  h.loads[1].resolve("two");
  assert.equal((await waited).value, "two");
});

test("a zero window refreshes behind every read without making it wait", async () => {
  const h = harness({ freshFor: 60000 });
  const first = h.cache.read("a");
  h.loads[0].resolve("one");
  await first;
  const read = await h.cache.read("a", { freshFor: 0 });
  assert.equal(read.value, "one");
  assert.equal(read.refreshing, true);
  assert.equal(h.loads.length, 2);
});

test("invalidating refreshes at once, and the next read waits for a value loaded after the invalidation", async () => {
  const h = harness({ freshFor: 100 });
  const first = h.cache.read("a");
  h.loads[0].resolve("one");
  await first;
  h.cache.invalidate("a");
  assert.equal(h.loads.length, 2, "the refresh starts without waiting for a reader");
  const next = h.cache.read("a");
  assert.equal(await stillPending(next), true, "a value known to be outdated is not answered");
  h.loads[1].resolve("two");
  assert.equal((await next).value, "two");
});

test("a refresh already running when the key is invalidated does not count as fresh", async () => {
  const h = harness({ freshFor: 100 });
  const first = h.cache.read("a");
  h.loads[0].resolve("one");
  await first;
  h.clock.at += 200;
  await h.cache.read("a");
  assert.equal(h.loads.length, 2, "a refresh is running");
  h.cache.invalidate("a");
  const next = h.cache.read("a");
  h.loads[1].resolve("from before");
  assert.equal(await stillPending(next), true, "the refresh that started before the invalidation is not the answer");
  assert.equal(h.loads.length, 3, "a second refresh follows the first, never beside it");
  h.loads[2].resolve("after");
  assert.equal((await next).value, "after");
  assert.equal(h.loads.length, 3);
});

test("invalidating a key nobody has read loads nothing", async () => {
  const h = harness();
  h.cache.invalidate("ghost");
  await settled();
  assert.equal(h.loads.length, 0);
});

test("set keeps a value as fresh without loading it", async () => {
  const h = harness({ freshFor: 100 });
  h.cache.set("a", "given");
  const read = await h.cache.read("a");
  assert.equal(read.value, "given");
  assert.equal(h.loads.length, 0);
});

test("only the keys read most recently are kept", async () => {
  const h = harness({ freshFor: Infinity, maxKeys: 2 });
  const fill = async (key, value) => {
    const reading = h.cache.read(key);
    h.loads.at(-1).resolve(value);
    return reading;
  };
  await fill("a", "A");
  await fill("b", "B");
  assert.equal((await h.cache.read("a")).value, "A");
  await fill("c", "C");
  assert.equal(h.loads.length, 3);
  assert.equal((await h.cache.read("a")).value, "A");
  assert.equal(h.loads.length, 3, "the key read last is still held");
  const again = h.cache.read("b");
  assert.equal(h.loads.length, 4, "the key read least recently was dropped");
  h.loads[3].resolve("B again");
  assert.equal((await again).value, "B again");
});

test("a first read that an invalidation overtakes waits for the reload, not for the value from before it", async () => {
  const h = harness();
  const first = h.cache.read("a");
  await settled();
  h.cache.invalidate("a");
  h.loads[0].resolve("before the turn ended");
  for (let i = 0; i < 20 && h.loads.length < 2; i++) await settled();
  assert.equal(h.loads.length, 2, "the invalidation never queued a reload");
  assert.equal(await stillPending(first), true, "the read answered with the value from before the invalidation");
  h.loads[1].resolve("after the turn ended");
  assert.equal((await first).value, "after the turn ended");
});
