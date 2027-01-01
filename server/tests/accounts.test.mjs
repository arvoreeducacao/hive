import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { accountRanDry, assistantRanDry, compactRanDry, resetsAtFrom } from "../engine/protocol.mjs";
import { noteApiSpend, writeApiLogin } from "../engine/api-login.mjs";
import {
  accountOrder, accountsHeld, cleanAccountLabel, dropAccountMeta, firstLoginWithRoom, hasRoom, loginForNewChat, noteBack, noteSpent, pickAccount, readAccountMeta, readLedger, writeAccountLabel, writeAccountPaused,
  DEFAULT_ACCOUNT, GUESSED_WAIT_MS,
} from "../engine/accounts.mjs";

function machine(accounts = [], order = null) {
  const base = mkdtempSync(join(tmpdir(), "hive-ledger-"));
  mkdirSync(join(base, "accounts"), { recursive: true });
  for (const one of accounts) mkdirSync(join(base, "accounts", one), { recursive: true });
  if (order) writeFileSync(join(base, "accounts", "order.json"), JSON.stringify(order));
  return base;
}

const refused = (says) => ({
  type: "result", subtype: "success", is_error: true,
  terminal_reason: "api_error", api_error_status: 429, result: says,
});

const NOON = Date.parse("2026-08-24T15:00:00Z");

test("the hour an account says it comes back is read out of the sentence it says it in", () => {
  const said = [
    ["You've hit your session limit · resets 6:30pm (America/Sao_Paulo)", "2026-08-24T21:30:00.000Z"],
    ["You've hit your 5-hour limit · resets 1:10pm (America/Sao_Paulo)", "2026-08-24T16:10:00.000Z"],
    ["You've hit your weekly limit · resets Aug 25 at 2pm (America/Sao_Paulo)", "2026-08-25T17:00:00.000Z"],
    ["You've hit your org's monthly spend limit · run /usage-credits to raise it · your session limit resets 1am (America/Sao_Paulo)", "2026-08-25T04:00:00.000Z"],
  ];
  for (const [text, when] of said) {
    assert.equal(new Date(resetsAtFrom(text, NOON)).toISOString(), when, text);
  }
});

test("an hour that has already gone by today is tomorrow's, not this morning's", () => {
  const when = resetsAtFrom("resets 8am (America/Sao_Paulo)", NOON);
  assert.equal(new Date(when).toISOString(), "2026-08-25T11:00:00.000Z");
});

test("a sentence with no hour in it, or a zone nobody knows, reads as no hour at all", () => {
  assert.equal(resetsAtFrom("You've hit your individual spend limit · run /usage-credits", NOON), 0);
  assert.equal(resetsAtFrom("resets 3pm (Middle/Earth)", NOON), 0);
  assert.equal(resetsAtFrom("", NOON), 0);
});

test("a spent login and a busy server arrive as the same refusal and are told apart", () => {
  assert.equal(accountRanDry(refused("You've hit your org's monthly spend limit · run /usage-credits to raise it"), NOON).why, "spent");
  assert.equal(accountRanDry(refused("You've hit your individual spend limit · run /usage-credits to raise it"), NOON).why, "spent");
  assert.equal(accountRanDry(refused("You've hit your weekly limit · resets 2pm (America/Sao_Paulo)"), NOON).why, "spent");
  assert.equal(accountRanDry(refused("You've hit your 5-hour limit · resets 1:10pm (America/Sao_Paulo)"), NOON).why, "spent");
  assert.equal(accountRanDry(refused("Claude AI usage limit reached"), NOON).why, "spent");
  assert.equal(accountRanDry(refused("Your credit balance is too low to run this"), NOON).why, "spent");
  assert.equal(accountRanDry(refused("Claude Code can't use your Claude subscription, usually because a payment is past due · Pay or renew at https://claude.ai/settings/billing (if you just paid, try again shortly), or use an Anthropic API key instead"), NOON).why, "spent");
  assert.equal(accountRanDry(refused("Your organization has disabled Claude subscription access for Claude Code · Use an Anthropic API key instead, or ask your admin to enable access"), NOON).why, "spent");
  assert.equal(accountRanDry(refused("Billing is not enabled on this account"), NOON).why, "spent");
  assert.equal(accountRanDry(refused("No active billing account found"), NOON).why, "spent");
  assert.equal(accountRanDry({ type: "result", subtype: "success", is_error: true, terminal_reason: "api_error", api_error_status: 402, result: "Refused by gateway" }, NOON).why, "spent");
  assert.equal(accountRanDry(refused("Failed to authenticate: OAuth session expired"), NOON).why, "login");
  assert.equal(accountRanDry(refused("API Error: 529 Overloaded. This is a server-side issue"), NOON), null);
  assert.equal(accountRanDry(refused("API Error: Connection lost mid-response."), NOON), null);
  assert.equal(accountRanDry(refused("Internal error (billing is active, billing account found, line 402)"), NOON), null);
});

test("an API key past its usage limits reads as spent until the date the refusal names, in the 400 and the 429 shapes", () => {
  const says = "API Error: 400 You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.";
  const reset = Date.UTC(2027, 0, 1, 0, 0);
  assert.deepEqual(accountRanDry({ type: "result", subtype: "success", is_error: true, api_error_status: 400, result: says }, NOON), { why: "spent", says, until: reset });
  assert.deepEqual(accountRanDry({ type: "result", subtype: "success", is_error: true, result: says }, NOON), { why: "spent", says, until: reset });
  assert.equal(accountRanDry(refused("API Error: 429 You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC."), NOON).until, reset);
  assert.equal(accountRanDry(refused("API Error: 429 rate_limit_error: rate limited, try again after 2027-01-01T03:00:00Z"), NOON).until, Date.UTC(2027, 0, 1, 3, 0));
  assert.equal(accountRanDry(refused("API Error: 429 Too many requests"), NOON), null);
  assert.equal(accountRanDry(refused("API Error: 400 prompt is too long: you reached your context limit"), NOON), null);
  assert.deepEqual(assistantRanDry({ type: "assistant", parent_tool_use_id: null, error: "invalid_request", message: { content: [{ type: "text", text: says }] } }, NOON), { why: "spent", says, until: reset });
  assert.equal(assistantRanDry({ type: "assistant", parent_tool_use_id: null, error: "invalid_request", message: { content: [{ type: "text", text: "API Error: 400 messages.0: bad shape" }] } }, NOON), null);
});

test("a reset written as a date and a UTC clock is read as that moment, and one already past reads as none", () => {
  assert.equal(resetsAtFrom("You will regain access on 2027-01-01 at 00:00 UTC.", NOON), Date.UTC(2027, 0, 1));
  assert.equal(resetsAtFrom("limit resets 2027-02-03 10:30 -03:00", NOON), Date.UTC(2027, 1, 3, 13, 30));
  assert.equal(resetsAtFrom("You will regain access on 2020-01-01 at 00:00 UTC.", NOON), 0);
});

test("a structured assistant billing error reads as spent, while other assistant frames do not", () => {
  const pastDue = assistantRanDry({
    type: "assistant",
    parent_tool_use_id: null,
    error: "oauth_org_not_allowed",
    message: { content: [{ type: "text", text: "payment is past due" }] },
  });
  assert.deepEqual(pastDue, { why: "spent", says: "payment is past due", until: 0 });
  assert.equal(assistantRanDry({ type: "assistant", parent_tool_use_id: null, error: "billing_error", message: { content: [] } }).says, "billing_error");
  assert.equal(assistantRanDry({ type: "assistant", parent_tool_use_id: null, error: "account_on_hold", message: { content: [] } }).why, "spent");
  assert.equal(assistantRanDry({ type: "assistant", parent_tool_use_id: "toolu_1", error: "billing_error", message: { content: [] } }), null);
  assert.equal(assistantRanDry({ type: "assistant", parent_tool_use_id: null, error: "overloaded", message: { content: [] } }), null);
  assert.equal(assistantRanDry({ type: "assistant", parent_tool_use_id: null, message: { content: [{ type: "text", text: "ok" }] } }), null);
});

test("a compaction refused for a spent login reads as one, and a compaction that failed for anything else does not", () => {
  const failed = (error) => ({ type: "system", subtype: "status", status: null, compact_result: "failed", compact_error: error });
  const spent = compactRanDry(failed("Error during compaction: You've hit your 5-hour limit · resets 6:10pm (America/Sao_Paulo)"), NOON);
  assert.equal(spent.why, "spent");
  assert.equal(new Date(spent.until).toISOString(), "2026-08-24T21:10:00.000Z");
  assert.equal(compactRanDry(failed("Error during compaction: Failed to authenticate: OAuth session expired"), NOON).why, "login");
  assert.equal(compactRanDry(failed("Error during compaction: Conversation too short to compact"), NOON), null);
  assert.equal(compactRanDry({ type: "system", subtype: "status", status: "compacting" }, NOON), null);
  assert.equal(compactRanDry({ type: "system", subtype: "status", compact_result: "success" }, NOON), null);
});

test("a turn that ended well is never read as a spent login", () => {
  assert.equal(accountRanDry({ type: "result", subtype: "success", is_error: false, terminal_reason: "completed", result: "spend limit" }), null);
  assert.equal(accountRanDry({ type: "assistant", result: "You've hit your session limit" }), null);
  assert.equal(accountRanDry(null), null);
});

test("the logins a machine holds always start with the one it had before it held any", async () => {
  assert.deepEqual(await accountsHeld(machine([])), [DEFAULT_ACCOUNT]);
  assert.deepEqual(await accountsHeld(machine(["work", "spare"])), [DEFAULT_ACCOUNT, "spare", "work"]);
});

test("with nothing written down the seat tries its own login first, then the rest", async () => {
  assert.deepEqual(await accountOrder(machine(["work", "spare"]), "work"), ["work", DEFAULT_ACCOUNT, "spare"]);
  assert.deepEqual(await accountOrder(machine(["work"]), ""), [DEFAULT_ACCOUNT, "work"]);
});

test("an order the person wrote down is the order, and names they do not hold are dropped", async () => {
  const base = machine(["work", "spare"], ["spare", "gone", "work"]);
  assert.deepEqual(await accountOrder(base, "work"), ["spare", "work", DEFAULT_ACCOUNT]);
});

test("a login with no mark has room, one with an hour ahead of it does not, one with no hour never does", async () => {
  const base = machine(["work"]);
  assert.equal(hasRoom(await readLedger(base), "work"), true);
  await noteSpent(base, "work", { until: Date.now() + 60000 });
  assert.equal(hasRoom(await readLedger(base), "work"), false);
  await noteSpent(base, "work", { until: Date.now() - 60000 });
  assert.equal(hasRoom(await readLedger(base), "work"), true);
  await noteSpent(base, "work", { until: 0, why: "login" });
  assert.equal(hasRoom(await readLedger(base), "work", Date.now() + 31536000000), false);
});

test("what one seat writes down every other seat reads, and neither erases the other", async () => {
  const base = machine(["work", "spare"]);
  await noteSpent(base, "work", { until: Date.now() + 60000, says: "no room" });
  await noteSpent(base, "spare", { until: Date.now() + 60000, says: "none here either" });
  const ledger = await readLedger(base);
  assert.deepEqual(Object.keys(ledger).sort(), ["spare", "work"]);
  await noteBack(base, "work");
  assert.deepEqual(Object.keys(await readLedger(base)), ["spare"]);
});

test("what a seat says about a refusal is kept short enough to sit in a panel", async () => {
  const base = machine([]);
  await noteSpent(base, DEFAULT_ACCOUNT, { says: "x".repeat(900) });
  assert.equal((await readLedger(base))[DEFAULT_ACCOUNT].says.length, 300);
});

test("the login picked is the next one down the order with room, and never the one that just failed", async () => {
  const now = Date.now();
  const order = ["work", DEFAULT_ACCOUNT, "spare"];
  const ledger = { work: { until: now + 60000 } };
  assert.equal(pickAccount({ order, current: "work", ledger, now }), DEFAULT_ACCOUNT);
  assert.equal(pickAccount({ order, current: "work", ledger: { ...ledger, default: { until: now + 60000 } }, now }), "spare");
  assert.equal(pickAccount({ order, current: "work", ledger: { work: { until: 0 }, default: { until: 0 }, spare: { until: 0 } }, now }), "");
  assert.equal(pickAccount({ order: [DEFAULT_ACCOUNT], current: "", ledger: {}, now }), "");
});

test("a machine that only ever had one login behaves as it did before any of this existed", async () => {
  const base = machine([]);
  const order = await accountOrder(base, "");
  assert.deepEqual(order, [DEFAULT_ACCOUNT]);
  assert.equal(pickAccount({ order, current: "", ledger: await readLedger(base) }), "");
});

test("the guessed wait is a wait, not an afternoon", () => {
  assert.ok(GUESSED_WAIT_MS > 60000 && GUESSED_WAIT_MS <= 3600000);
});

test("a new chat opens on the first login of the saved order, not on default", async () => {
  const base = machine(["work-api"], ["work-api", "default"]);
  assert.equal(await firstLoginWithRoom(base, "claude", NOON), "work-api");
  assert.equal(await loginForNewChat(base, "", "claude", NOON), "work-api");
});

test("a new chat skips a login of the order that is out of room", async () => {
  const base = machine(["work-api"], ["work-api", "default"]);
  await noteSpent(base, "work-api", { until: NOON + 3600000, why: "budget", now: NOON });
  assert.equal(await loginForNewChat(base, "", "claude", NOON), "");
  assert.equal(await loginForNewChat(base, "", "claude", NOON + 3600001), "work-api");
});

test("with every login out of room a new chat still opens on the first of the order", async () => {
  const base = machine(["work-api"], ["work-api", "default"]);
  await noteSpent(base, "work-api", { until: NOON + 3600000, now: NOON });
  await noteSpent(base, "default", { until: NOON + 7200000, now: NOON });
  assert.equal(await loginForNewChat(base, "", "claude", NOON), "work-api");
});

test("with no saved order a new chat opens on default, as it always did", async () => {
  const base = machine(["work-api"]);
  assert.equal(await loginForNewChat(base, "", "claude", NOON), "");
});

test("a login picked by hand wins over the order, and picking default is a real pick", async () => {
  const base = machine(["work-api", "spare"], ["work-api", "default", "spare"]);
  assert.equal(await loginForNewChat(base, "spare", "claude", NOON), "spare");
  assert.equal(await loginForNewChat(base, DEFAULT_ACCOUNT, "claude", NOON), "");
});

test("a new chat passes over a login the hive last saw signed out", async () => {
  const base = machine(["work"], ["work", "default"]);
  assert.equal(await loginForNewChat(base, "", "claude", NOON, ["work"]), "");
  assert.equal(await loginForNewChat(base, "", "claude", NOON, []), "work");
});

test("a new chat passes over an API key at its monthly limit even before the ledger hears of it", async () => {
  const base = machine(["work-api"], ["work-api", "default"]);
  const dir = join(base, "accounts", "work-api");
  writeApiLogin(dir, { key: "sk-ant-api03-" + "a".repeat(40), budgetUsd: 10, renewsOn: 1 });
  assert.equal(await loginForNewChat(base, "", "claude", NOON), "work-api");
  noteApiSpend(dir, 10, { at: NOON - 1000 });
  assert.equal(await loginForNewChat(base, "", "claude", NOON), "");
});

test("display labels and paused marks persist per provider, clean control characters and clear on removal", async () => {
  const base = machine(["work", "spare"]);
  assert.equal(await writeAccountLabel(base, DEFAULT_ACCOUNT, "  rute-pro  "), "rute-pro");
  assert.equal(await writeAccountLabel(base, "work", "Work Team"), "Work Team");
  await writeAccountPaused(base, DEFAULT_ACCOUNT, true);
  await writeAccountPaused(base, "work", true);
  assert.deepEqual(await readAccountMeta(base), {
    labels: { default: "rute-pro", work: "Work Team" },
    paused: ["default", "work"],
  });
  assert.equal(await writeAccountLabel(base, DEFAULT_ACCOUNT, ""), "");
  await writeAccountPaused(base, DEFAULT_ACCOUNT, false);
  await dropAccountMeta(base, "work");
  assert.deepEqual(await readAccountMeta(base), { labels: {}, paused: [] });
  assert.throws(() => cleanAccountLabel("bad\nlabel"), /control character/);
  await assert.rejects(() => writeAccountLabel(base, "ghost", "Ghost"), /no login named ghost/);
  await assert.rejects(() => writeAccountPaused(base, "ghost", true), /no login named ghost/);
});

test("paused logins are skipped by new chats and failover while manual picks still work", async () => {
  const base = machine(["work", "spare"], ["default", "work", "spare"]);
  await writeAccountPaused(base, DEFAULT_ACCOUNT, true);
  assert.equal(await firstLoginWithRoom(base, "claude", NOON), "work");
  assert.equal(await loginForNewChat(base, "", "claude", NOON), "work");
  assert.equal(await loginForNewChat(base, DEFAULT_ACCOUNT, "claude", NOON), "");
  assert.equal(pickAccount({ order: ["default", "work", "spare"], current: "work", ledger: {}, now: NOON, paused: ["default"] }), "spare");
});

test("concurrent metadata updates serialize so labels and pauses never overwrite each other", async () => {
  const base = machine(["work", "spare"]);
  await Promise.all([
    writeAccountLabel(base, DEFAULT_ACCOUNT, "rute-pro"),
    writeAccountPaused(base, "work", true),
    writeAccountLabel(base, "spare", "Backup"),
    writeAccountPaused(base, DEFAULT_ACCOUNT, true),
  ]);
  assert.deepEqual(await readAccountMeta(base), {
    labels: { default: "rute-pro", spare: "Backup" },
    paused: ["work", "default"],
  });
});
