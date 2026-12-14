import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { ANTIGRAVITY_USAGE_ARGS, antigravityLimitsFromUsageJson, antigravityLimitsPerAccount, dryAccounts } from "../lib/limits.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const server = readFileSync(join(HERE, "server.mjs"), "utf8");

const SAMPLE = JSON.stringify({
  conversation_id: "",
  status: "SUCCESS",
  command: {
    name: "usage",
    data: {
      groups: [
        {
          name: "Gemini Models",
          buckets: [
            { id: "gemini-weekly", window: "weekly", remaining_fraction: 0.9923, reset_time: "2026-12-10T16:25:43Z" },
            { id: "gemini-5h", window: "5h", remaining_fraction: 0.15, reset_time: "2026-12-03T21:25:43Z" },
          ],
        },
        {
          name: "Claude and GPT models",
          buckets: [
            { id: "3p-weekly", window: "weekly", remaining_fraction: 1, reset_time: "1970-01-01T00:00:00Z" },
            { id: "3p-5h", window: "5h", remaining_fraction: 0, reset_time: "2026-12-03T22:00:00Z" },
          ],
        },
      ],
    },
  },
});

test("agy usage --json reads as session and weekly rows per model group, ignoring epoch-zero resets", () => {
  const limits = antigravityLimitsFromUsageJson(SAMPLE);
  assert.deepEqual(limits, [
    { kind: "weekly", model: "Gemini Models", percent: 1, severity: "normal", resets_at: "2026-12-10T16:25:43Z", window_minutes: 10080 },
    { kind: "session", model: "Gemini Models", percent: 85, severity: "warning", resets_at: "2026-12-03T21:25:43Z", window_minutes: 300 },
    { kind: "weekly", model: "Claude and GPT models", percent: 0, severity: "normal", resets_at: "", window_minutes: 10080 },
    { kind: "session", model: "Claude and GPT models", percent: 100, severity: "exceeded", resets_at: "2026-12-03T22:00:00Z", window_minutes: 300 },
  ]);
});

test("non-usage, malformed, or unauthenticated agy output reads as no rows", () => {
  assert.deepEqual(antigravityLimitsFromUsageJson(""), []);
  assert.deepEqual(antigravityLimitsFromUsageJson("error getting token source: You are not logged into Antigravity."), []);
  assert.deepEqual(antigravityLimitsFromUsageJson(JSON.stringify({ status: "ERROR", error: "not logged in" })), []);
  assert.deepEqual(antigravityLimitsFromUsageJson(JSON.stringify({
    command: {
      data: {
        groups: [{
          name: "Gemini Models",
          buckets: [
            { window: "weekly", remaining_fraction: null, reset_time: "2026-12-10T16:25:43Z" },
            { window: "5h", remaining_fraction: "", reset_time: "2026-12-03T21:25:43Z" },
            { window: "5h", remaining_fraction: "   ", reset_time: "2026-12-03T21:25:43Z" },
            { window: "daily", remaining_fraction: 0, reset_time: "2026-12-03T21:25:43Z" },
            { remaining_fraction: 0, reset_time: "2026-12-03T21:25:43Z" },
          ],
        }],
      },
    },
  })), []);
});

test("each antigravity login is asked with usage --json and errors surface cleanly", async () => {
  const asked = [];
  const run = async (args, env) => {
    asked.push([args, env]);
    if (env?.BROKEN) return "You are not logged into Antigravity.\n";
    return SAMPLE;
  };
  const rows = await antigravityLimitsPerAccount({
    accounts: [{ name: "default", env: {} }, { name: "spare", env: { BROKEN: "1" } }],
    run,
  });
  assert.deepEqual(asked.map(([args]) => args), [ANTIGRAVITY_USAGE_ARGS, ANTIGRAVITY_USAGE_ARGS]);
  assert.deepEqual(ANTIGRAVITY_USAGE_ARGS, ["usage", "--json"]);
  assert.equal(rows[0].provider, "antigravity");
  assert.equal(rows[0].signedIn, true);
  assert.equal(rows[0].limits.length, 4);
  assert.deepEqual(rows[1], { account: "spare", provider: "antigravity", signedIn: true, limits: [], error: "You are not logged into Antigravity." });
});

test("an antigravity login is dry only when every model group is out of room, until the earliest group resets", () => {
  const now = Date.parse("2026-12-03T18:00:00Z");
  const soon = "2026-12-03T19:00:00Z";
  const later = "2026-12-03T22:00:00Z";
  const oneGroupDry = JSON.stringify({
    command: {
      data: {
        groups: [
          { name: "Gemini Models", buckets: [{ window: "5h", remaining_fraction: 0.5, reset_time: soon }] },
          { name: "Claude and GPT models", buckets: [{ window: "5h", remaining_fraction: 0, reset_time: later }] },
        ],
      },
    },
  });
  assert.deepEqual(dryAccounts([{ account: "default", provider: "antigravity", limits: antigravityLimitsFromUsageJson(oneGroupDry) }], { now }), []);

  const allGroupsDry = JSON.stringify({
    command: {
      data: {
        groups: [
          { name: "Gemini Models", buckets: [{ window: "5h", remaining_fraction: 0, reset_time: soon }] },
          { name: "Claude and GPT models", buckets: [{ window: "weekly", remaining_fraction: 0, reset_time: later }] },
        ],
      },
    },
  });
  const dry = dryAccounts([{ account: "default", provider: "antigravity", limits: antigravityLimitsFromUsageJson(allGroupsDry) }], { now });
  assert.equal(dry.length, 1);
  assert.equal(dry[0].until, Date.parse(soon));
  assert.match(dry[0].says, /five-hour window and its week$/);

  const singleGroupDry = JSON.stringify({
    command: {
      data: {
        groups: [{ name: "Gemini Models", buckets: [{ window: "5h", remaining_fraction: 0, reset_time: soon }] }],
      },
    },
  });
  const single = dryAccounts([{ account: "default", provider: "antigravity", limits: antigravityLimitsFromUsageJson(singleGroupDry) }], { now });
  assert.equal(single.length, 1);
  assert.match(single[0].says, /five-hour window/);
  assert.equal(single[0].until, Date.parse(soon));
});

test("the bar, resets and usage list distinguish antigravity model groups and highlight the highest weekly share", async () => {
  const { app, state, views } = await import("./dom.mjs");
  const st = await state();
  await views();
  const { accountMeterModel, limitResets } = await app("limit-chip");
  const { accountRowModel } = await app("usage");
  const row = {
    account: "default",
    provider: "antigravity",
    label: "Antigravity",
    signedIn: true,
    limits: antigravityLimitsFromUsageJson(JSON.stringify({
      command: {
        data: {
          groups: [
            {
              name: "Gemini Models",
              buckets: [
                { id: "gemini-weekly", window: "weekly", remaining_fraction: 0.9, reset_time: "2026-12-10T16:25:43Z" },
                { id: "gemini-5h", window: "5h", remaining_fraction: 0.67, reset_time: "2026-12-03T21:25:43Z" },
              ],
            },
            {
              name: "Claude and GPT models",
              buckets: [
                { id: "3p-weekly", window: "weekly", remaining_fraction: 0.15, reset_time: "2026-12-09T12:00:00Z" },
                { id: "3p-5h", window: "5h", remaining_fraction: 1, reset_time: "1970-01-01T00:00:00Z" },
              ],
            },
          ],
        },
      },
    })),
  };
  st.limits = { accounts: [row], tightest: "default" };
  const meter = accountMeterModel(row, [row]);
  assert.deepEqual(meter.parts.map((one) => [one.k, one.pct]), [
    ["Gemini week", "10%"],
    ["Gemini 5h", "33%"],
    ["Claude/GPT week", "85%"],
    ["Claude/GPT 5h", "0%"],
  ]);
  const resets = limitResets([row]);
  assert.equal(resets.length, 3);
  assert.match(resets[0].text, /^Gemini week renews /);
  assert.match(resets[1].text, /^Gemini 5h renews /);
  assert.match(resets[2].text, /^Claude\/GPT week renews /);
  const listRow = accountRowModel(row);
  assert.equal(listRow.pct, "85%");
  assert.equal(listRow.hot, true);
});

test("the app asks antigravity beside the others and marks its ledger", () => {
  assert.match(server, /antigravityLimitsNow\(\)\.catch\(\(\) => \[\]\)/);
  assert.match(server, /await markSpentAccounts\(rows, "antigravity"\)/);
});
