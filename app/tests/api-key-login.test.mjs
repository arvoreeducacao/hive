import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { accountsDir, readAccounts } from "../lib/accounts.mjs";
import { budgetRow, dryAccounts, limitsPerAccount } from "../lib/limits.mjs";
import { noteApiSpend, writeApiLogin } from "../../server/engine/api-login.mjs";

const KEY = "sk-ant-api03-" + "b".repeat(40);

function machineWithAKey() {
  const home = mkdtempSync(join(tmpdir(), "hive-api-key-"));
  const dir = join(accountsDir(home), "credits");
  mkdirSync(dir, { recursive: true });
  writeApiLogin(dir, { key: KEY, budgetUsd: 20, renewsOn: 1 });
  noteApiSpend(dir, 5);
  return { home, dir };
}

test("a login that holds a key reads as signed in with its spend, and the CLI is never asked about it", async () => {
  const { home } = machineWithAKey();
  const asked = [];
  const list = await readAccounts(home, async (dir) => { asked.push(dir); return JSON.stringify({ loggedIn: true, email: "me@x" }); });
  const credits = list.find((one) => one.name === "credits");
  assert.equal(credits.loggedIn, true);
  assert.equal(credits.apiKey, true);
  assert.equal(credits.tier, "api key");
  assert.equal(credits.apiVia, "anthropic");
  assert.equal(credits.budgetUsd, 20);
  assert.equal(credits.spentUsd, 5);
  assert.ok(credits.renewsAt > Date.now());
  assert.ok(!("key" in credits), "the key never leaves the server");
  assert.deepEqual(asked, [""], "only the plan login is asked who it is");
});

test("the plan meter shows a key as its month against the limit, without asking the usage endpoint", async () => {
  const { dir } = machineWithAKey();
  const rooms = { credits: { budgetUsd: 20, spentUsd: 5, percent: 25, until: Date.parse("2027-01-01T03:00:00Z") } };
  const asked = [];
  const rows = await limitsPerAccount({
    accounts: ["credits"],
    apiRoomOf: (account) => rooms[account] || null,
    ask: async () => { asked.push("usage"); return { ok: true, json: async () => ({ limits: [] }) }; },
  });
  assert.deepEqual(asked, []);
  assert.equal(rows[0].apiKey, true);
  assert.deepEqual(rows[0].limits[0], { kind: "monthly", model: "", percent: 25, severity: "normal", resets_at: "2027-01-01T03:00:00.000Z", spentUsd: 5, budgetUsd: 20 });
  assert.ok(dir);
});

test("a key at its limit is out of room until the renewal, and says so in its own words", () => {
  const until = Date.now() + 5 * 86400000;
  const [dry] = dryAccounts([budgetRow("credits", { budgetUsd: 20, spentUsd: 20, percent: 100, until })]);
  assert.equal(dry.account, "credits");
  assert.equal(dry.until, until);
  assert.match(dry.says, /API key reached its limit/);
  assert.deepEqual(dryAccounts([budgetRow("credits", { budgetUsd: 20, spentUsd: 4, percent: 20, until })]), []);
});
