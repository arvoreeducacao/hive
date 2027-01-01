import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { API_LOGIN_FILE, apiKeyVia, apiLoginEnv, apiRoom, apiSpentSince, budgetFrom, budgetRefusal, checkApiKey, costMeter, envWithoutApiLogin, noteApiSpend, periodOf, readApiLogin, spendFileOf, writeApiLogin } from "../engine/api-login.mjs";
import { accountsRoot, loginForNewChat, noteSpent, readLedger, withDryKeys, writeOrder, DEFAULT_ACCOUNT } from "../engine/accounts.mjs";
import { accountFailover } from "../engine/failover.mjs";

const KEY = "sk-ant-api03-" + "a".repeat(40);
const GATEWAY_KEY = "vck_" + "a".repeat(40);

function loginDir() {
  const dir = join(mkdtempSync(join(tmpdir(), "hive-api-login-")), "accounts", "credits");
  mkdirSync(dir, { recursive: true });
  return dir;
}

test("a key is kept with its limit in a file only the owner reads", () => {
  const dir = loginDir();
  writeApiLogin(dir, { key: KEY, budgetUsd: 180, renewsOn: 5 });
  assert.equal(statSync(join(dir, API_LOGIN_FILE)).mode & 0o777, 0o600);
  assert.deepEqual(readApiLogin(dir), { key: KEY, budgetUsd: 180, renewsOn: 5 });
});

test("a folder without a key, or with something that is not a key, is not an API login", () => {
  const dir = loginDir();
  assert.equal(readApiLogin(dir), null);
  assert.equal(readApiLogin(""), null);
  writeFileSync(join(dir, API_LOGIN_FILE), JSON.stringify({ key: "hello", budgetUsd: 10, renewsOn: 1 }));
  assert.equal(readApiLogin(dir), null);
  assert.throws(() => writeApiLogin(dir, { key: "sk-live-nope", budgetUsd: 10, renewsOn: 1 }), /starts with sk-ant- or vck_/);
});

test("the limit is dollars above zero and the renewal is a day that every month has", () => {
  assert.deepEqual(budgetFrom({ budgetUsd: "179.999", renewsOn: 28 }), { budgetUsd: 180, renewsOn: 28 });
  assert.throws(() => budgetFrom({ budgetUsd: 0, renewsOn: 1 }), /above zero/);
  assert.throws(() => budgetFrom({ budgetUsd: 10, renewsOn: 31 }), /from 1 to 28/);
  assert.throws(() => budgetFrom({ budgetUsd: 10, renewsOn: 1.5 }), /from 1 to 28/);
});

test("the month runs from the last renewal day to the next one", () => {
  const mid = new Date(2026, 11, 15, 10).getTime();
  assert.deepEqual(periodOf(1, mid), { from: new Date(2026, 11, 1).getTime(), until: new Date(2027, 0, 1).getTime() });
  assert.deepEqual(periodOf(20, mid), { from: new Date(2026, 10, 20).getTime(), until: new Date(2026, 11, 20).getTime() });
  const theDay = new Date(2026, 11, 20).getTime();
  assert.equal(periodOf(20, theDay).from, theDay);
});

test("only what was spent since the renewal counts against the limit", () => {
  const dir = loginDir();
  writeApiLogin(dir, { key: KEY, budgetUsd: 10, renewsOn: 1 });
  const now = new Date(2026, 11, 15).getTime();
  noteApiSpend(dir, 50, { at: new Date(2026, 10, 30).getTime() });
  noteApiSpend(dir, 2.5, { at: new Date(2026, 11, 2).getTime(), seat: "one" });
  noteApiSpend(dir, 4, { at: new Date(2026, 11, 3).getTime(), seat: "two" });
  noteApiSpend(dir, 0);
  writeFileSync(spendFileOf(dir, new Date(2026, 11, 5).getTime()), "not json\n", { flag: "a" });
  assert.equal(apiSpentSince(dir, new Date(2026, 11, 1).getTime(), now), 6.5);
  const room = apiRoom(dir, now);
  assert.equal(room.spentUsd, 6.5);
  assert.equal(room.leftUsd, 3.5);
  assert.equal(room.percent, 65);
  assert.equal(room.dry, false);
  assert.equal(room.until, new Date(2027, 0, 1).getTime());
  noteApiSpend(dir, 3.5, { at: new Date(2026, 11, 4).getTime() });
  assert.equal(apiRoom(dir, now).dry, true);
  assert.equal(apiRoom(dir, now).percent, 100);
});

test("each month of spend has a file of its own, and a period that crosses two months reads both and nothing older", () => {
  const dir = loginDir();
  writeApiLogin(dir, { key: KEY, budgetUsd: 100, renewsOn: 20 });
  noteApiSpend(dir, 40, { at: new Date(2026, 9, 25).getTime() });
  noteApiSpend(dir, 5, { at: new Date(2026, 10, 25).getTime() });
  noteApiSpend(dir, 7, { at: new Date(2026, 11, 2).getTime() });
  assert.notEqual(spendFileOf(dir, new Date(2026, 10, 25).getTime()), spendFileOf(dir, new Date(2026, 11, 2).getTime()));
  const room = apiRoom(dir, new Date(2026, 11, 10).getTime());
  assert.equal(room.spentUsd, 12);
  assert.equal(room.from, new Date(2026, 10, 20).getTime());
});

test("a folder that is not an API login has no room to report", () => {
  assert.equal(apiRoom(loginDir()), null);
  assert.equal(apiRoom(""), null);
});

test("the refusal names the limit and waits for the renewal", () => {
  const said = budgetRefusal({ budgetUsd: 180, until: 1234 });
  assert.equal(said.why, "budget");
  assert.equal(said.until, 1234);
  assert.match(said.says, /\$180\.00 for the month/);
});

test("the meter counts only what the running total grew, from the total a resumed conversation brings", () => {
  const meter = costMeter(2);
  assert.equal(meter.read(2.5), 0.5);
  assert.equal(meter.read(3), 0.5);
  assert.equal(meter.read(0), 0, "a crashed turn that reports nothing changes nothing");
  assert.equal(meter.seen, 3);
  assert.equal(meter.read(0.4), 0.4, "a total that went down is a fresh count");
  meter.restart();
  assert.equal(meter.read(1), 1);
  assert.equal(costMeter().read(0.25), 0.25);
});

test("Anthropic is asked whether the key works, and a refusal stops it from being kept", async () => {
  const asked = [];
  const ask = (status) => async (url, init) => { asked.push(init.headers["x-api-key"]); return { status }; };
  assert.deepEqual(await checkApiKey(KEY, { ask: ask(200) }), { ok: true, checked: true });
  assert.deepEqual(await checkApiKey(KEY, { ask: ask(401) }), { ok: false, checked: true, via: "anthropic" });
  assert.deepEqual(await checkApiKey(KEY, { ask: async () => { throw new Error("offline"); } }), { ok: true, checked: false });
  assert.deepEqual(asked, [KEY, KEY]);
});

test("a key of the Vercel AI Gateway is kept like any other, and its room says where it pays", () => {
  const dir = loginDir();
  writeApiLogin(dir, { key: GATEWAY_KEY, budgetUsd: 300, renewsOn: 1 });
  assert.deepEqual(readApiLogin(dir), { key: GATEWAY_KEY, budgetUsd: 300, renewsOn: 1 });
  assert.equal(apiRoom(dir).via, "vercel");
  writeApiLogin(dir, { key: KEY, budgetUsd: 300, renewsOn: 1 });
  assert.equal(apiRoom(dir).via, "anthropic");
  assert.deepEqual(["", null, "sk-live-nope", "vck_"].map(apiKeyVia), ["", "", "", ""]);
});

test("a chat on a gateway key talks to the gateway, and a chat on an Anthropic key does not", () => {
  assert.deepEqual(apiLoginEnv({ key: GATEWAY_KEY }), { ANTHROPIC_BASE_URL: "https://ai-gateway.vercel.sh/claude-code", ANTHROPIC_AUTH_TOKEN: GATEWAY_KEY, ANTHROPIC_API_KEY: "" });
  assert.deepEqual(apiLoginEnv({ key: KEY }), { ANTHROPIC_API_KEY: KEY });
  assert.deepEqual(apiLoginEnv(null), {});
});

test("a chat reborn takes no key and no gateway with it, only the address the person set", () => {
  const worn = { PATH: "/bin", CLAUDE_CONFIG_DIR: "/x", ...apiLoginEnv({ key: GATEWAY_KEY }) };
  assert.deepEqual(envWithoutApiLogin(worn, { PATH: "/bin" }), { PATH: "/bin", CLAUDE_CONFIG_DIR: "/x" });
  assert.deepEqual(envWithoutApiLogin(worn, { ANTHROPIC_BASE_URL: "https://proxy.example" }), { PATH: "/bin", CLAUDE_CONFIG_DIR: "/x", ANTHROPIC_BASE_URL: "https://proxy.example" });
});

test("Vercel is the one asked about its own key, and Anthropic never sees it", async () => {
  const asked = [];
  const ask = (status) => async (url, init) => { asked.push([new URL(url).hostname, init.headers]); return { status }; };
  assert.deepEqual(await checkApiKey(GATEWAY_KEY, { ask: ask(200) }), { ok: true, checked: true });
  assert.deepEqual(await checkApiKey(GATEWAY_KEY, { ask: ask(401) }), { ok: false, checked: true, via: "vercel" });
  assert.deepEqual(asked[0], ["ai-gateway.vercel.sh", { authorization: `Bearer ${GATEWAY_KEY}` }]);
  assert.equal((await checkApiKey("hello", { ask: ask(200) })).ok, false);
  assert.equal(asked.length, 2, "what is not a key goes nowhere");
});

function machineWith(accounts) {
  const base = mkdtempSync(join(tmpdir(), "hive-accounts-"));
  for (const one of accounts) mkdirSync(join(accountsRoot(base), one), { recursive: true });
  return base;
}

test("a key at its limit hands the chat to the next login with room and says the turn again there", async () => {
  const base = machineWith(["credits"]);
  const said = [];
  const logins = accountFailover({ base, bornIn: join(accountsRoot(base), "credits"), home: DEFAULT_ACCOUNT, redo: () => { said.push("again"); return true; } });
  const until = Date.now() + 10 * 86400000;
  assert.equal(await logins.turnEnded({ why: "budget", until, says: "this API key reached its limit" }), true);
  assert.equal(logins.name, "");
  assert.deepEqual(said, ["again"]);
  assert.equal((await readLedger(base)).credits.until, until);
});

test("a key at its limit with every plan spent waits for the earliest reset", async () => {
  const base = machineWith(["credits"]);
  const emitted = [];
  const timers = [];
  const logins = accountFailover({
    base,
    bornIn: join(accountsRoot(base), "credits"),
    home: DEFAULT_ACCOUNT,
    emit: (e) => emitted.push(e),
    redo: () => true,
    later: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    forget: () => {},
  });
  const planBack = Date.now() + 2 * 3600000;
  await noteSpent(base, DEFAULT_ACCOUNT, { until: planBack });
  assert.equal(await logins.turnEnded({ why: "budget", until: Date.now() + 10 * 86400000, says: "this API key reached its limit" }), false);
  assert.ok(emitted.some((e) => e.subtype === "every_account_spent"));
  assert.ok(emitted.some((e) => e.subtype === "resume_planned"));
  assert.equal(timers.length, 1);
  assert.ok(timers[0].ms <= planBack - Date.now() + 31000, "the seat waits for the plan, not for the key's renewal");
});

test("a key with less left this month than a turn needs is out of room, so new chats skip it and a running chat moves off it", async () => {
  const base = machineWith(["credits", "spare"]);
  const keyDir = join(accountsRoot(base), "credits");
  writeApiLogin(keyDir, { key: KEY, budgetUsd: 50, renewsOn: 1 });
  noteApiSpend(keyDir, 49, { seat: "one" });
  const room = apiRoom(keyDir);
  assert.equal(room.leftUsd, 1);
  assert.equal(room.dry, true);
  assert.match(budgetRefusal(room).says, /only \$1\.00 of its \$50\.00/);
  assert.equal(budgetRefusal(room).until, room.until);
  await writeOrder(base, ["credits", "spare", DEFAULT_ACCOUNT]);
  assert.equal(await loginForNewChat(base), "spare");
  const said = [];
  const logins = accountFailover({ base, bornIn: keyDir, home: "credits", redo: () => { said.push("again"); return true; } });
  assert.equal(await logins.turnEnded(budgetRefusal(room)), true);
  assert.equal(logins.name, "spare");
  assert.deepEqual(said, ["again"]);
  assert.equal(await logins.goHome(), false, "the seat does not walk back to a key that cannot pay for a turn");
});

test("a key whose last dollars cannot pay for a turn counts when every login is out, and its renewal is a reset the chat names", async () => {
  const base = machineWith(["credits", "other"]);
  const keyDir = join(accountsRoot(base), "other");
  writeApiLogin(keyDir, { key: KEY, budgetUsd: 20, renewsOn: 1 });
  noteApiSpend(keyDir, 19.5, { seat: "one" });
  const emitted = [];
  const logins = accountFailover({ base, bornIn: join(accountsRoot(base), "credits"), home: "credits", emit: (e) => emitted.push(e), redo: () => true, later: () => 1, forget: () => {} });
  await noteSpent(base, DEFAULT_ACCOUNT, { until: Date.now() + 40 * 86400000 });
  assert.equal(await logins.turnEnded({ why: "spent", until: Date.now() + 50 * 86400000, says: "usage limit reached" }), false);
  assert.equal(logins.name, "credits");
  const stuck = emitted.find((e) => e.subtype === "every_account_spent");
  assert.equal(stuck.back, "other");
  assert.equal(stuck.until, apiRoom(keyDir).until);
});

test("a small monthly limit still leaves room for turns until its last quarter", () => {
  const dir = loginDir();
  writeApiLogin(dir, { key: KEY, budgetUsd: 4, renewsOn: 1 });
  noteApiSpend(dir, 2.5);
  assert.equal(apiRoom(dir).dry, false);
  noteApiSpend(dir, 0.6);
  assert.equal(apiRoom(dir).dry, true);
});

test("a key marked spent once, with that mark already past, is still read as dry while its last dollars cannot pay for a turn", async () => {
  const base = machineWith(["credits", "spare"]);
  const keyDir = join(accountsRoot(base), "credits");
  writeApiLogin(keyDir, { key: KEY, budgetUsd: 50, renewsOn: 1 });
  noteApiSpend(keyDir, 49, { seat: "one" });
  await noteSpent(base, "credits", { until: Date.now() - 60000 });
  const ledger = withDryKeys(base, "claude", ["credits"], await readLedger(base));
  assert.equal(ledger.credits.until, apiRoom(keyDir).until);
});
