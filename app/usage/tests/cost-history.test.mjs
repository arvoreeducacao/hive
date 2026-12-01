import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { costSummary, emptyHistory, localDate, mergeHistory, pruneHistory, readHistory, shiftDate, withCostHistory } from "../cost-history.mjs";
import { costOf, priceOf } from "../pricing.mjs";

const NOW = Date.parse("2026-11-30T15:30:00Z");
const TODAY = localDate(NOW);

const tokens = (input, output = 0, cache_read = 0, cache_write = 0) => ({ input, output, cache_read, cache_write });

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

test("a scanned day is merged into the kept one, field by field, keeping the higher count and every chat", () => {
  const kept = { version: 1, days: { [TODAY]: { sessions: ["a"], models: { "claude-opus-5-5": tokens(10, 5, 100, 0) } } } };
  const merged = mergeHistory(kept, [{ date: TODAY, sessions: ["b", "a"], models: { "claude-opus-5-5": tokens(8, 9, 100, 3), "claude-haiku-4-5": tokens(1) } }], { today: TODAY });
  assert.deepEqual(merged.days[TODAY], {
    sessions: ["a", "b"],
    models: { "claude-opus-5-5": tokens(10, 9, 100, 3), "claude-haiku-4-5": tokens(1) }
  });
});

test("a day the transcripts no longer hold stays in the history, so 90 days outlive the 30 Claude Code keeps", () => {
  const old = shiftDate(TODAY, -60);
  const kept = { version: 1, days: { [old]: { sessions: ["gone"], models: { "claude-opus-5-5": tokens(7) } } } };
  const merged = mergeHistory(kept, [{ date: TODAY, sessions: ["now"], models: { "claude-opus-5-5": tokens(1) } }], { today: TODAY });
  assert.deepEqual(Object.keys(merged.days), [old, TODAY]);
  assert.deepEqual(merged.days[old].models["claude-opus-5-5"], tokens(7));
});

test("the history keeps 120 days and drops what is older or dated after today", () => {
  const days = {};
  for (const back of [0, 119, 120, 200]) days[shiftDate(TODAY, -back)] = { sessions: [], models: { m: tokens(1) } };
  days[shiftDate(TODAY, 1)] = { sessions: [], models: { m: tokens(1) } };
  const pruned = pruneHistory({ version: 1, days }, TODAY);
  assert.deepEqual(Object.keys(pruned.days), [shiftDate(TODAY, -119), TODAY]);
});

test("a history file that is missing or broken reads as empty instead of failing the panel", async () => {
  const dir = await mkdtemp(join(tmpdir(), "hive-history-"));
  try {
    assert.deepEqual(await readHistory(join(dir, "none.json")), emptyHistory());
    await writeFile(join(dir, "broken.json"), "{ not json");
    assert.deepEqual(await readHistory(join(dir, "broken.json")), emptyHistory());
    await writeFile(join(dir, "odd.json"), JSON.stringify({ days: { "not-a-date": {}, [TODAY]: { sessions: [1, "x"], models: { m: { input: "3", output: -2 } } } } }));
    assert.deepEqual(await readHistory(join(dir, "odd.json")), { version: 1, days: { [TODAY]: { sessions: ["x"], models: { m: tokens(3) } } } });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the summary prices every model per day and hour, names the unpriced ones and counts distinct chats per period", () => {
  const history = { version: 1, days: {
    [TODAY]: { sessions: ["a", "b"], models: { "claude-opus-5-5": tokens(1_000_000), "kimi-code/k3": tokens(0, 1_000_000) } },
    [shiftDate(TODAY, -3)]: { sessions: ["a", "c"], models: { "claude-opus-5-5": tokens(0, 0, 2_000_000) } },
    [shiftDate(TODAY, -20)]: { sessions: ["d"], models: { "claude-haiku-4-5": tokens(1_000_000) } }
  } };
  const hours = [{ at: "2026-11-30T14:00:00.000Z", sessions: ["a"], models: { "claude-opus-5-5": tokens(500_000) } }];
  const summary = costSummary(history, hours, { now: NOW });
  assert.equal(summary.days.length, 90);
  assert.equal(summary.days.at(-1).date, TODAY);
  assert.equal(summary.hours.length, 24);
  assert.equal(summary.hours.at(-1).at, "2026-11-30T15:00:00.000Z");
  close(summary.hours.at(-2).models["Opus 5.5"].usd, 2);
  const today = summary.days.at(-1).models;
  close(today["Opus 5.5"].usd, 4);
  close(today["kimi-code/k3"].usd, costOf(tokens(0, 1_000_000), priceOf("claude-sonnet-5-5")));
  const threeBack = summary.days.at(-4).models["Opus 5.5"];
  close(threeBack.usd, 0.4);
  close(threeBack.saved_usd, 2 * (4 - 0.2));
  assert.deepEqual(summary.unpriced, [{ name: "kimi-code/k3", as: "Sonnet 5.5" }]);
  assert.deepEqual(Object.fromEntries(summary.periods.map((one) => [one.key, one.conversations])), { "24h": 1, "7d": 3, "30d": 4, "90d": 4 });
  assert.equal(summary.since, shiftDate(TODAY, -20));
});

test("the history file is written under the hive home, and the raw buckets give way to the priced summary", async () => {
  const dir = await mkdtemp(join(tmpdir(), "hive-history-"));
  const file = join(dir, "usage-history.json");
  try {
    const scanned = { totals: { sessions_with_activity: 1 }, cost_buckets: { days: [{ date: TODAY, sessions: ["a"], models: { "claude-opus-5-5": tokens(10) } }], hours: [] } };
    const data = await withCostHistory(scanned, file, { now: NOW });
    assert.equal(data.cost_buckets, undefined);
    assert.deepEqual(data.totals, { sessions_with_activity: 1 });
    assert.equal(data.cost.days.at(-1).models["Opus 5.5"].input, 10);
    const saved = JSON.parse(await readFile(file, "utf8"));
    assert.deepEqual(saved.days[TODAY], { sessions: ["a"], models: { "claude-opus-5-5": tokens(10) } });
    const again = await withCostHistory({ totals: {} }, file, { now: NOW });
    assert.equal(again.cost.days.at(-1).models["Opus 5.5"].input, 10, "an extractor that brings no buckets still shows the kept history");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
