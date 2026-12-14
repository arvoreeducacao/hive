import { test } from "node:test";
import assert from "node:assert/strict";
import { createPrReads } from "../lib/pr-reads.mjs";

function reader() {
  const fetches = [];
  const gates = [];
  const reads = createPrReads({
    fetch: async (keys, talk) => {
      fetches.push({ keys, talk: [...talk] });
      await new Promise((done) => gates.push(done));
      return new Map(keys.map((key) => [key, { raw: { key, talk: talk.has(key) } }]));
    }
  });
  const openAll = async () => {
    while (gates.length) gates.shift()();
    await new Promise((done) => setImmediate(done));
  };
  const started = () => new Promise((done) => setImmediate(done));
  return { reads, fetches, openAll, started };
}

test("reads asked in the same turn go to GitHub together", async () => {
  const { reads, fetches, openAll, started } = reader();
  const first = reads.read(["o/r#1"]);
  const second = reads.read(["o/r#2"]);
  await started();
  await openAll();
  assert.deepEqual(fetches.map((one) => one.keys), [["o/r#1", "o/r#2"]]);
  assert.equal((await first).get("o/r#1").raw.key, "o/r#1");
  assert.equal((await second).get("o/r#2").raw.key, "o/r#2");
});

test("a pull request already being read is not asked again, only the new one is", async () => {
  const { reads, fetches, openAll, started } = reader();
  const first = reads.read(["o/r#1"]);
  await started();
  const second = reads.read(["o/r#1", "o/r#2"]);
  await started();
  await openAll();
  await openAll();
  assert.deepEqual(fetches.map((one) => one.keys), [["o/r#1"], ["o/r#2"]]);
  assert.deepEqual([...(await second).keys()], ["o/r#1", "o/r#2"]);
  assert.equal((await first).get("o/r#1"), (await second).get("o/r#1"));
});

test("a read that needs the conversation does not settle for one that left it out", async () => {
  const { reads, fetches, openAll, started } = reader();
  reads.read(["o/r#1"]);
  await started();
  const watched = reads.read(["o/r#1"], { talk: true });
  await started();
  await openAll();
  await openAll();
  assert.deepEqual(fetches, [{ keys: ["o/r#1"], talk: [] }, { keys: ["o/r#1"], talk: ["o/r#1"] }]);
  assert.equal((await watched).get("o/r#1").raw.talk, true);
});

test("a dropped read is asked again instead of joined", async () => {
  const { reads, fetches, openAll, started } = reader();
  reads.read(["o/r#1"]);
  await started();
  reads.drop("o/r#1");
  reads.read(["o/r#1"]);
  await started();
  await openAll();
  await openAll();
  assert.equal(fetches.length, 2);
});

test("a fetch that throws answers every pull request with the error instead of hanging", async () => {
  const reads = createPrReads({ fetch: async () => { throw new Error("gh is gone"); } });
  const read = await reads.read(["o/r#1", "o/r#2"]);
  assert.deepEqual([...read.values()], [{ error: "gh is gone" }, { error: "gh is gone" }]);
});
