import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "hive-session-links-"));
process.env.HIVE_HOME = join(root, "hive");
process.env.HIVE_HUB = join(root, "hub");
mkdirSync(join(root, "hub", ".hive"), { recursive: true });

const { storeSessionPrs } = await import("../lib/prs.mjs");
const { storeSessionThreads } = await import("../lib/slack.mjs");

const PRS = join(root, "hub", ".hive", "prs.json");
const THREADS = join(root, "hub", ".hive", "threads.json");
const PR = "https://github.com/o/r/pull/7";
const THREAD = "https://example-team.slack.com/archives/C0000000001/p1764600000123456";

const stampOf = (file) => statSync(file, { bigint: true }).mtimeNs;

test("a pull request the registry already holds for a chat is not written again", async () => {
  writeFileSync(PRS, JSON.stringify([{ key: "o/r#7", session: "seat", at: "x" }]));
  const before = stampOf(PRS);
  await storeSessionPrs([{ name: "seat", prs: [PR] }, { name: "other", prs: [PR] }]);
  assert.equal(stampOf(PRS), before);
});

test("a new pull request, or one nobody owned, is written down", async () => {
  writeFileSync(PRS, JSON.stringify([{ key: "o/r#7", at: "x" }]));
  await storeSessionPrs([{ name: "seat", prs: [PR, "https://github.com/o/r/pull/8"] }]);
  const kept = JSON.parse(readFileSync(PRS, "utf8"));
  assert.deepEqual(kept.map((one) => [one.key, one.session]), [["o/r#7", "seat"], ["o/r#8", "seat"]]);
});

test("a retired pull request stays retired and unowned", async () => {
  writeFileSync(PRS, JSON.stringify([{ key: "o/r#7", retired: true, at: "x" }]));
  const before = stampOf(PRS);
  await storeSessionPrs([{ name: "seat", prs: [PR] }]);
  assert.equal(stampOf(PRS), before);
});

test("a Slack thread the registry already holds is not written again, and a new one is", async () => {
  writeFileSync(THREADS, JSON.stringify([{ key: "C0000000001:1764600000.123456", link: THREAD, session: "seat", at: "x" }]));
  const before = stampOf(THREADS);
  await storeSessionThreads([{ name: "seat", threads: [THREAD] }]);
  assert.equal(stampOf(THREADS), before);
  await storeSessionThreads([{ name: "seat", threads: [THREAD, "https://example-team.slack.com/archives/C0000000001/p1764600000999999"] }]);
  assert.deepEqual(JSON.parse(readFileSync(THREADS, "utf8")).map((one) => one.key), ["C0000000001:1764600000.123456", "C0000000001:1764600000.999999"]);
});
