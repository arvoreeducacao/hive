import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { accountRanDry, compactRanDry, untilSessionLetsGo } from "../engine/protocol.mjs";
import { accountUnder, accountsRoot, hasRoom, noteBack, noteSpent, readLedger, writeAccountPaused, writeOrder, DEFAULT_ACCOUNT, GUESSED_WAIT_MS } from "../engine/accounts.mjs";
import { accountFailover } from "../engine/failover.mjs";
import { CODE_MODE_NEEDS_A_PLAN, codeModeRefusesLogin } from "../engine/agents.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const driver = readFileSync(join(HERE, "engine/driver.mjs"), "utf8");

function machineWith(accounts, provider = "claude") {
  const base = mkdtempSync(join(tmpdir(), "hive-accounts-"));
  for (const one of accounts) mkdirSync(join(accountsRoot(base, provider), one), { recursive: true });
  return base;
}

function bench({ bornOn = "", home = "", busy = false, accounts = ["work", "spare"], provider = "claude", refuses } = {}) {
  const base = machineWith(accounts, provider);
  const applied = [];
  const emitted = [];
  const persisted = [];
  const said = [];
  let lastSaid = null;
  const logins = accountFailover({
    base,
    provider,
    bornIn: bornOn ? join(accountsRoot(base, provider), bornOn) : "",
    home,
    emit: (e) => emitted.push(e),
    persist: (p) => persisted.push(p),
    apply: (move) => applied.push(move),
    redo: () => { if (lastSaid) said.push(lastSaid); return !!lastSaid; },
    busy: () => busy,
    refuses,
  });
  return {
    logins, base, applied, emitted, persisted, said,
    remember: (item) => { lastSaid = item; },
    theTurnEnded: (message) => logins.turnEnded(accountRanDry(message)),
  };
}

const changed = (emitted) => emitted.filter((e) => e.subtype === "account_changed");

test("moving to another account hands the child the folder that login lives in", () => {
  const b = bench();
  assert.equal(b.logins.moveTo("work"), "work");
  assert.equal(b.logins.name, "work");
  assert.deepEqual(b.applied, [{ name: "work", dir: join(b.base, "accounts", "work"), why: "asked" }]);
  assert.deepEqual(changed(b.emitted).map((e) => e.account), ["work"]);
  assert.equal(b.persisted.filter((p) => "account" in p).at(-1).account, "work");
});

test("going back to the account everybody starts with hands the child no folder at all", () => {
  const b = bench({ bornOn: "work" });
  assert.equal(b.logins.moveTo(""), "");
  assert.equal(b.logins.dir, "");
  assert.deepEqual(b.applied.at(-1), { name: "", dir: "", why: "asked" });
});

test("an account this machine does not hold leaves the seat where it was", () => {
  const b = bench({ bornOn: "work" });
  assert.throws(() => b.logins.moveTo("spare2"), /no account called spare2/);
  assert.equal(b.logins.name, "work");
  assert.deepEqual(b.applied, []);
  assert.deepEqual(changed(b.emitted), []);
});

test("a name that could climb out of the accounts folder never reaches the filesystem", () => {
  for (const account of ["../../.ssh", "work/../..", "Work", "-work"]) {
    const b = bench();
    assert.throws(() => b.logins.moveTo(account), /goes by that name/, `${account} was taken`);
    assert.equal(b.logins.name, "");
  }
});

test("picking the account the seat already runs on costs it nothing", () => {
  const b = bench({ bornOn: "work" });
  assert.equal(b.logins.moveTo("work"), "work");
  assert.deepEqual(b.applied, []);
  assert.deepEqual(changed(b.emitted), []);
});

test("a login picked by hand becomes the seat's home, so the walk home does not undo it", async () => {
  const b = bench();
  b.logins.moveTo("work");
  assert.equal(b.logins.home, "work");
  assert.equal(b.persisted.at(-1).home, "work");
  assert.equal(await b.logins.goHome(), false);
  assert.equal(b.logins.name, "work");
});

test("failover skips a paused login and does not walk home to a paused home login", async () => {
  const b = bench({ bornOn: "work", accounts: ["work", "spare"] });
  await writeOrder(b.base, ["work", DEFAULT_ACCOUNT, "spare"]);
  await writeAccountPaused(b.base, DEFAULT_ACCOUNT, true);
  b.remember("hi");
  const moved = await b.theTurnEnded({
    type: "result", subtype: "success", is_error: true,
    terminal_reason: "api_error", api_error_status: 429,
    result: "You've hit your session limit · resets 6:30pm (America/Sao_Paulo)",
  });
  assert.equal(moved, true);
  assert.equal(b.logins.name, "spare");
  await noteBack(b.base, "work");
  await writeAccountPaused(b.base, "work", true);
  assert.equal(await b.logins.goHome(), false);
  assert.equal(b.logins.name, "spare");
});

test("a seat mid-turn keeps its login until the turn lets go", () => {
  assert.match(driver, /setAccount: async \(\) => \{\s*if \(gate\.busy\) throw new Error\("this chat is mid-turn/);
});

test("the seat says which login it is on, and starting says it too", () => {
  assert.match(driver, /current: \{ model: currentModel, effort, from: [^}]*account: logins\.name(?:, fast: fastMode)? \}/);
  assert.match(driver, /subtype: "started"[^}]*account: logins\.name/);
});

test("the claude driver moves the session in place: new env, fresh input, the old stream closed", () => {
  assert.match(driver, /function wearLogin\(dir\) \{\s*const inherited = \{ \.\.\.process\.env \};\s*if \(dir\) inherited\.CLAUDE_CONFIG_DIR = dir;\s*else delete inherited\.CLAUDE_CONFIG_DIR;\s*const apiLogin = readApiLogin\(dir\);\s*if \(apiLogin\) Object\.assign\(inherited, apiLoginEnv\(apiLogin\)\);\s*options\.env = inherited;/);
  assert.match(driver, /function sessionTakesLogin\(dir\) \{\s*wearLogin\(dir\);\s*options\.mcpServers = seatMcpServers\(dir\);\s*reopenOnceTheOldSessionLetsGo\(\);\s*\}/);
});

test("the new Claude Code process starts only after the old one let the session go", () => {
  const reopen = driver.slice(driver.indexOf("function reopenOnceTheOldSessionLetsGo() {"), driver.indexOf("function sessionTakesLogin(dir) {"));
  assert.ok(reopen.length > 0, "the reopen helper is gone");
  assert.match(reopen, /const stale = session;\s*const staleInput = input;\s*const fresh = channel\(\);\s*input = fresh;\s*generation \+= 1;\s*staleInput\.close\(\);/, "a message said during the move must land in the fresh input, and the old stream must not end the seat");
  assert.match(reopen, /if \(sleeping\) return;/, "a sleeping seat opens on the new login when it wakes");
  assert.match(reopen, /untilSessionLetsGo\(stale\)\.then\(\(\) => \{\s*if \(sleeping \|\| leaving \|\| input !== fresh\) return;\s*openSession\(false\);\s*runConsume\(\);/, "Claude Code refuses a session another live process still holds: Session ID is already in use");
  assert.match(driver, /function sessionRereadsMcp\(\) \{\s*options\.mcpServers = seatMcpServers\([^)]*\);\s*reopenOnceTheOldSessionLetsGo\(\);\s*\}/);
});

test("waiting for the old session ends when it lets go, and never hangs the move", async () => {
  let returned = false;
  await untilSessionLetsGo({ return: async () => { await new Promise((r) => setTimeout(r, 20)); returned = true; } }, { waitMs: 1000 });
  assert.equal(returned, true, "the move waited for the old process to exit");
  const started = Date.now();
  await untilSessionLetsGo({ return: () => new Promise(() => {}) }, { waitMs: 50 });
  assert.ok(Date.now() - started < 1000, "a process that never exits holds the move only for the wait");
  await untilSessionLetsGo({ return: () => { throw new Error("already closed"); } }, { waitMs: 50 });
  await untilSessionLetsGo(null, { waitMs: 50 });
  await untilSessionLetsGo({}, { waitMs: 50 });
});

const SOMEWHERE = "/home/someone/.hive";

test("only a folder the hive handed out counts as an account", () => {
  assert.equal(accountUnder(SOMEWHERE, "claude", ""), "");
  assert.equal(accountUnder(SOMEWHERE, "claude", join(SOMEWHERE, "accounts", "work")), "work");
  assert.equal(accountUnder(SOMEWHERE, "claude", join(SOMEWHERE, "accounts", "work") + "/"), "work");
  assert.equal(accountUnder(SOMEWHERE, "claude", "/home/someone/.claude-work"), null);
  assert.equal(accountUnder(SOMEWHERE, "codex", join(SOMEWHERE, "providers", "codex", "accounts", "work")), "work");
  assert.equal(accountUnder(SOMEWHERE, "codex", join(SOMEWHERE, "accounts", "work")), null);
});

test("a seat born on a folder the hive did not hand out never rotates", async () => {
  const b = bench();
  const logins = accountFailover({ base: b.base, bornIn: "/home/someone/.claude-work" });
  assert.equal(logins.name, null);
  assert.equal(logins.dir, "/home/someone/.claude-work");
  assert.equal(await logins.turnEnded({ why: "spent", says: "no room", until: 0 }), false);
  assert.equal(await logins.goHome(), false);
});

test("a seat brought back on a login this machine no longer holds opens on the login everybody starts with", () => {
  const b = bench({ accounts: ["work"] });
  const gone = join(accountsRoot(b.base), "work-api");
  const logins = accountFailover({ base: b.base, bornIn: gone, home: "work-api", leavesGoneLogin: true });
  assert.equal(logins.lost, "work-api");
  assert.equal(logins.name, "", "Claude Code would create the folder again, empty, and the hive would count it as a login");
  assert.equal(logins.dir, "");
  assert.equal(logins.home, DEFAULT_ACCOUNT);
});

test("the other agents keep the login their environment names, gone or not, until their drivers learn to leave it", () => {
  const b = bench({ accounts: ["work"] });
  const logins = accountFailover({ base: b.base, bornIn: join(accountsRoot(b.base), "work-api") });
  assert.equal(logins.lost, "");
  assert.equal(logins.name, "work-api");
});

test("the claude driver leaves a login that is gone", () => {
  assert.match(driver, /bornIn: process\.env\.CLAUDE_CONFIG_DIR \|\| "",\n  leavesGoneLogin: true,/);
});

test("a seat on a login it still holds has lost nothing", () => {
  const b = bench({ bornOn: "work" });
  assert.equal(b.logins.lost, "");
  assert.equal(b.logins.name, "work");
});

test("a home on a login this machine no longer holds is not taken, so the seat never walks toward it", () => {
  const b = bench({ bornOn: "work", home: "work" });
  b.logins.setHome("work-api");
  assert.equal(b.logins.home, "work");
  b.logins.setHome(DEFAULT_ACCOUNT);
  assert.equal(b.logins.home, DEFAULT_ACCOUNT);
  b.logins.setHome("spare");
  assert.equal(b.logins.home, "spare");
});

test("the claude driver opens a seat whose login is gone without that folder, and says so", () => {
  assert.match(driver, /if \(logins\.lost \|\| readApiLogin\(logins\.dir\)\) wearLogin\(logins\.dir\);/, "the child would still get CLAUDE_CONFIG_DIR pointing at the removed login");
  assert.match(driver, /if \(logins\.lost\) \{\s*persistSession\(\{ account: logins\.name \}\);\s*emit\(\{ type: "driver", subtype: "warning", message: `this chat ran on the login \$\{logins\.lost\}, which is no longer on this machine/);
});

const ranOut = (says) => ({
  type: "result", subtype: "success", is_error: true,
  terminal_reason: "api_error", api_error_status: 429, result: says,
});

const SPENT = "You've hit your org's monthly spend limit · run /usage-credits to raise it";
const OVERLOADED = "API Error: 529 Overloaded. This is a server-side issue, usually temporary";

test("a turn that dies with no room left is carried on by another login", async () => {
  const b = bench({ bornOn: "work", home: "work" });
  b.remember({ text: "finish the migration", images: [] });
  assert.equal(await b.theTurnEnded(ranOut(SPENT)), true);
  assert.equal(b.logins.name, "", "the login everybody starts with is the first one tried");
  assert.deepEqual(b.said.map((i) => i.text), ["finish the migration"]);
  const took = b.emitted.find((e) => e.subtype === "account_took_over");
  assert.equal(took.from, "work");
  assert.equal(took.account, DEFAULT_ACCOUNT);
});

test("a turn that fails with missing billing or past-due payment moves to another valid login", async () => {
  const b = bench({ bornOn: "work", home: "work" });
  b.remember({ text: "finish the migration", images: [] });
  assert.equal(await b.theTurnEnded({
    type: "result", subtype: "success", is_error: true,
    terminal_reason: "api_error", api_error_status: 403,
    result: "Claude Code can't use your Claude subscription, usually because a payment is past due · Pay or renew at https://claude.ai/settings/billing (if you just paid, try again shortly), or use an Anthropic API key instead",
  }), true);
  assert.equal(b.logins.name, "");
  assert.deepEqual(b.said.map((i) => i.text), ["finish the migration"]);
  const took = b.emitted.find((e) => e.subtype === "account_took_over");
  assert.equal(took.from, "work");
  assert.equal(took.account, DEFAULT_ACCOUNT);
  const ledger = await readLedger(b.base);
  assert.equal(ledger.work.why, "spent");
});

test("a compaction refused for a spent login is asked again on another login", async () => {
  const b = bench({ bornOn: "work", home: "work" });
  b.remember({ text: "/compact", images: [] });
  const refused = compactRanDry({ type: "system", subtype: "status", compact_result: "failed", compact_error: `Error during compaction: ${SPENT}` });
  assert.equal(await b.logins.turnEnded(refused), true);
  assert.equal(b.logins.name, "");
  assert.deepEqual(b.said.map((i) => i.text), ["/compact"]);
});

test("the driver carries a refused compaction and assistant billing error to the end of its turn, where the logins read it", () => {
  assert.match(driver, /compactRefused = compactRanDry\(message\) \|\| compactRefused;/);
  assert.match(driver, /if \(message\.type === "assistant" && !message\.parent_tool_use_id\) assistantRefused = assistantRanDry\(message\);/);
  assert.match(driver, /const refusalIn = \(message\) => accountRanDry\(message\) \|\| budgetRanDry\(message\) \|\| compactRefused \|\| \(endedOnApiError\(message\) \? assistantRefused : null\);/);
  assert.match(driver, /async function theTurnEnded\(message\) \{\s*const spent = refusalIn\(message\);\s*compactRefused = null;\s*assistantRefused = null;/);
});

test("a login already written down as spent is stepped over, not walked into", async () => {
  const b = bench({ bornOn: "work", home: "work" });
  await noteSpent(b.base, DEFAULT_ACCOUNT, { until: Date.now() + 3600000 });
  assert.equal(await b.theTurnEnded(ranOut(SPENT)), true);
  assert.equal(b.logins.name, "spare");
});

test("the login that ran out is written down for every other seat on the machine", async () => {
  const b = bench({ bornOn: "work", home: "work" });
  await b.theTurnEnded(ranOut("You've hit your session limit · resets 11:30pm (America/Sao_Paulo)"));
  const ledger = await readLedger(b.base);
  assert.ok(ledger.work.until > Date.now(), "the hour it comes back is kept, not guessed");
  assert.equal(hasRoom(ledger, "work"), false);
  assert.equal(hasRoom(ledger, "spare"), true);
});

test("a limit with no hour on it still parks the login, for a guessed while", async () => {
  const b = bench({ bornOn: "work", home: "work" });
  await b.theTurnEnded(ranOut(SPENT));
  const ledger = await readLedger(b.base);
  assert.ok(ledger.work.until > Date.now(), "an unreadable clock is a short wait, never no wait");
  assert.ok(ledger.work.until <= Date.now() + GUESSED_WAIT_MS + 1000);
});

test("a busy minute on the other end is not a spent account, and moves nobody", async () => {
  const b = bench({ bornOn: "work", home: "work" });
  assert.equal(await b.theTurnEnded(ranOut(OVERLOADED)), false);
  assert.equal(b.logins.name, "work");
  assert.deepEqual(await readLedger(b.base), {});
});

test("a turn that simply ended leaves every login where it was", async () => {
  const b = bench({ bornOn: "work", home: "work" });
  const done = { type: "result", subtype: "success", is_error: false, terminal_reason: "completed", result: "done" };
  assert.equal(await b.theTurnEnded(done), false);
  assert.equal(b.logins.name, "work");
  assert.deepEqual(b.emitted.filter((e) => e.subtype === "account_took_over"), []);
});

test("with nowhere left to go the seat stays put and says so", async () => {
  const b = bench({ bornOn: "work", home: "work", accounts: ["work"] });
  await noteSpent(b.base, DEFAULT_ACCOUNT, { until: Date.now() + 3600000 });
  assert.equal(await b.theTurnEnded(ranOut(SPENT)), false);
  assert.equal(b.logins.name, "work");
  const stuck = b.emitted.find((e) => e.subtype === "every_account_spent");
  assert.equal(stuck.account, "work");
  assert.deepEqual(b.said, [], "nothing is said twice when there is no fresh login to say it on");
});

const RESET_YEAR = new Date().getUTCFullYear() + 2;
const API_USAGE_LIMIT = `API Error: 400 You have reached your specified API usage limits. You will regain access on ${RESET_YEAR}-01-01 at 00:00 UTC.`;
const API_USAGE_RESET = Date.UTC(RESET_YEAR, 0, 1, 0, 0);

test("a 400 that says the API usage limits are reached parks the key until the date it gives and hands the turn on", async () => {
  const b = bench({ bornOn: "work", home: "work" });
  b.remember({ text: "teste", images: [] });
  const refused = { type: "result", subtype: "success", is_error: true, terminal_reason: "api_error", api_error_status: 400, result: API_USAGE_LIMIT };
  assert.equal(await b.theTurnEnded(refused), true);
  assert.notEqual(b.logins.name, "work");
  assert.deepEqual(b.said.map((i) => i.text), ["teste"]);
  const ledger = await readLedger(b.base);
  assert.equal(ledger.work.until, API_USAGE_RESET);
  assert.equal(hasRoom(ledger, "work"), false);
  const took = b.emitted.find((e) => e.subtype === "account_took_over");
  assert.equal(took.from, "work");
  assert.equal(took.until, API_USAGE_RESET);
});

test("with every login out of room the seat names the one that comes back first and when", async () => {
  const b = bench({ bornOn: "work", home: "work" });
  const soon = Date.now() + 3600000;
  await noteSpent(b.base, DEFAULT_ACCOUNT, { until: soon + 7200000 });
  await noteSpent(b.base, "spare", { until: soon });
  assert.equal(await b.theTurnEnded(ranOut(API_USAGE_LIMIT)), false);
  const stuck = b.emitted.find((e) => e.subtype === "every_account_spent");
  assert.equal(stuck.back, "spare");
  assert.equal(stuck.until, soon);
  assert.ok(b.emitted.some((e) => e.subtype === "resume_planned"));
});

const EXPIRED = "Failed to authenticate: OAuth session expired and could not be refreshed";

test("a login that answers expired is read again once, on the same account, before anything is written down", async () => {
  const b = bench({ bornOn: "work", home: "work" });
  b.remember({ text: "teste", images: [] });
  assert.equal(await b.theTurnEnded(ranOut(EXPIRED)), true);
  assert.equal(b.logins.name, "work", "the seat stays on its own login");
  assert.equal(b.applied.length, 1, "the child is opened again, so it reads the login from disk");
  assert.equal(b.applied[0].why, "relogin");
  assert.equal(b.applied[0].dir, join(accountsRoot(b.base), "work"));
  assert.deepEqual(b.said.map((i) => i.text), ["teste"]);
  assert.ok(b.emitted.some((e) => e.subtype === "login_reread" && e.account === "work"));
  assert.deepEqual(await readLedger(b.base), {}, "a login another process already refreshed is never parked");
});

test("the seat on the login everybody starts with is read again too", async () => {
  const b = bench({ accounts: [] });
  b.remember({ text: "teste", images: [] });
  assert.equal(await b.theTurnEnded(ranOut(EXPIRED)), true);
  assert.equal(b.applied[0].dir, "");
  assert.deepEqual(await readLedger(b.base), {});
});

test("a second expired answer in a row is a login that really needs a person, and says so", async () => {
  const b = bench({ accounts: [] });
  b.remember({ text: "teste", images: [] });
  await b.theTurnEnded(ranOut(EXPIRED));
  assert.equal(await b.theTurnEnded(ranOut(EXPIRED)), false);
  assert.equal(b.said.length, 1, "read again once, never in a loop");
  const stuck = b.emitted.find((e) => e.subtype === "every_account_spent");
  assert.equal(stuck.why, "login");
});

test("a turn that goes through earns the seat a fresh re-read for the next time the login lapses", async () => {
  const b = bench({ accounts: [] });
  b.remember({ text: "teste", images: [] });
  await b.theTurnEnded(ranOut(EXPIRED));
  await b.theTurnEnded({ type: "result", subtype: "success", is_error: false, terminal_reason: "completed", result: "ok" });
  assert.equal(await b.theTurnEnded(ranOut(EXPIRED)), true);
  assert.equal(b.applied.length, 2);
});

test("a login that needs a person back is parked with no hour, so nobody walks into it", async () => {
  const b = bench({ bornOn: "work", home: "work" });
  await b.theTurnEnded(ranOut(EXPIRED));
  await b.theTurnEnded(ranOut(EXPIRED));
  const ledger = await readLedger(b.base);
  assert.equal(ledger.work.why, "login");
  assert.equal(ledger.work.until, 0);
  assert.equal(hasRoom(ledger, "work"), false);
  assert.equal(hasRoom(ledger, "work", Date.now() + 30 * 24 * 3600000), false);
});

test("a ring of spent logins ends in a stop, never in a spin", async () => {
  const b = bench({ bornOn: "work", home: "work" });
  b.remember({ text: "keep going", images: [] });
  for (let round = 0; round < 12; round += 1) await b.theTurnEnded(ranOut(SPENT));
  assert.ok(b.emitted.some((e) => e.subtype === "every_account_spent"), "the seat says the machine is out");
  assert.equal(b.said.length, 2, "one try on each of the other two logins, and no more");
  const ledger = await readLedger(b.base);
  assert.deepEqual(Object.keys(ledger).sort(), ["default", "spare", "work"]);
});

test("the seat walks home once the login it was opened on is past its hour", async () => {
  const b = bench({ bornOn: "work", home: "work" });
  await b.theTurnEnded(ranOut("You've hit your session limit · resets 11:30pm (America/Sao_Paulo)"));
  assert.equal(b.logins.name, "");
  assert.equal(await b.logins.goHome(), false);
  assert.equal(b.logins.name, "", "not while the hour has not come");
  await noteSpent(b.base, "work", { until: Date.now() - 1000 });
  assert.equal(await b.logins.goHome(), true);
  assert.equal(b.logins.name, "work");
  assert.equal(b.emitted.at(-1).subtype, "account_came_home");
  assert.deepEqual(await readLedger(b.base), {}, "the mark is torn up on the way back in");
});

test("nobody is moved home in the middle of an answer", async () => {
  const b = bench({ bornOn: "work", home: "work", busy: true });
  await b.theTurnEnded(ranOut(SPENT));
  assert.equal(b.logins.name, "");
  await noteBack(b.base, "work");
  assert.equal(await b.logins.goHome(), false);
  assert.equal(b.logins.name, "");
});

test("the login the seat was opened on survives a restart as the one it goes back to", () => {
  assert.match(driver, /if \(storedSession\.home\) logins\.setHome\(storedSession\.home\);/);
  assert.match(driver, /persistSession\(\{ home: logins\.home \}\);/);
});

test("another provider keeps its logins, its ledger and its order in a folder of its own", async () => {
  const b = bench({ bornOn: "work", home: "work", provider: "codex" });
  b.remember({ text: "carry on", images: [] });
  assert.equal(b.logins.dir, join(b.base, "providers", "codex", "accounts", "work"));
  assert.equal(await b.theTurnEnded(ranOut(SPENT)), true);
  assert.equal(b.logins.name, "");
  assert.deepEqual(Object.keys(await readLedger(b.base, "codex")), ["work"]);
  assert.deepEqual(await readLedger(b.base, "claude"), {}, "the claude ledger never hears about a codex login");
  assert.deepEqual(b.applied.at(-1), { name: "", dir: "", why: "spent" });
});

test("with every login spent the seat waits for the earliest reset and runs the refused turn again by itself", async () => {
  const base = machineWith(["work"]);
  const emitted = [];
  const said = [];
  const timers = [];
  let busy = false;
  const logins = accountFailover({
    base,
    bornIn: join(accountsRoot(base, "claude"), "work"),
    home: "work",
    emit: (e) => emitted.push(e),
    redo: () => { said.push("again"); return true; },
    busy: () => busy,
    later: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    forget: () => {},
  });
  await noteSpent(base, DEFAULT_ACCOUNT, { until: Date.now() + 2 * 3600000 });
  assert.equal(await logins.turnEnded(accountRanDry(ranOut("You've hit your session limit · resets 11:30pm (America/Sao_Paulo)"))), false);
  assert.ok(emitted.some((e) => e.subtype === "resume_planned"));
  assert.equal(timers.length, 1);
  assert.ok(timers[0].ms > 0);
  busy = true;
  await timers[0].fn();
  assert.deepEqual(said, [], "a seat that is busy again is left alone");
  busy = false;
  await noteSpent(base, "work", { until: Date.now() - 1000 });
  await logins.resumeAfterSpent();
  assert.deepEqual(said, ["again"]);
  assert.ok(emitted.some((e) => e.subtype === "resumed_after_limit"));
});

function waitingSeat({ busy = () => false } = {}) {
  const base = machineWith(["work", "spare"]);
  const emitted = [];
  const said = [];
  const logins = accountFailover({
    base,
    bornIn: join(accountsRoot(base, "claude"), "work"),
    home: "work",
    emit: (e) => emitted.push(e),
    redo: () => { said.push(logins.name || DEFAULT_ACCOUNT); return true; },
    busy,
    later: () => "timer",
    forget: () => {},
  });
  return { base, emitted, said, logins };
}

test("a seat waiting for a reset runs the refused turn as soon as another login has room", async () => {
  const b = waitingSeat();
  await noteSpent(b.base, DEFAULT_ACCOUNT, { until: Date.now() + 48 * 3600000 });
  await noteSpent(b.base, "spare", { until: 0, why: "login", says: "Not logged in · Please run /login" });
  assert.equal(await b.logins.turnEnded(accountRanDry(ranOut(SPENT))), false);
  assert.equal(b.logins.resumeArmed, true);
  assert.equal(await b.logins.lookForRoom(), false, "nothing has room yet");
  assert.deepEqual(b.said, []);

  await noteBack(b.base, "spare");
  assert.equal(await b.logins.lookForRoom(), true);
  assert.deepEqual(b.said, ["spare"], "the refused turn runs on the login that came back, not days later");
  assert.equal(b.logins.resumeArmed, false);
  assert.equal(b.emitted.at(-1).subtype, "resumed_after_limit");
  assert.equal(await b.logins.resumeWhenRoomOpens(), false, "and it runs only once");
  assert.deepEqual(b.said, ["spare"]);
});

test("a seat waiting for a reset leaves a login alone until its reset has settled", async () => {
  const b = waitingSeat();
  await noteSpent(b.base, DEFAULT_ACCOUNT, { until: Date.now() + 48 * 3600000 });
  await noteSpent(b.base, "spare", { until: Date.now() + 3600000 });
  await b.logins.turnEnded(accountRanDry(ranOut(SPENT)));
  await noteSpent(b.base, "spare", { until: Date.now() - 1000 });
  assert.equal(await b.logins.resumeWhenRoomOpens(), false, "a second after the reset the provider can still refuse");
  await noteSpent(b.base, "spare", { until: Date.now() - 60000 });
  assert.equal(await b.logins.resumeWhenRoomOpens(), true);
  assert.deepEqual(b.said, ["spare"]);
});

test("room that opens does not wake a seat that is busy, cancelled its resume or has its other login paused", async () => {
  let busy = false;
  const b = waitingSeat({ busy: () => busy });
  await noteSpent(b.base, DEFAULT_ACCOUNT, { until: Date.now() + 48 * 3600000 });
  await noteSpent(b.base, "spare", { until: Date.now() + 48 * 3600000 });
  await b.logins.turnEnded(accountRanDry(ranOut(SPENT)));
  await noteBack(b.base, "spare");
  await writeAccountPaused(b.base, "spare", true);
  assert.equal(await b.logins.resumeWhenRoomOpens(), false, "a paused login is not room");
  await writeAccountPaused(b.base, "spare", false);
  busy = true;
  assert.equal(await b.logins.resumeWhenRoomOpens(), false);
  busy = false;
  b.logins.cancelResume();
  assert.equal(await b.logins.resumeWhenRoomOpens(), false);
  assert.deepEqual(b.said, []);
});

test("the claude driver looks for room every minute, asleep or not", () => {
  assert.match(driver, /if \(leaving\) return;\s*if \(await logins\.resumeWhenRoomOpens\(\)\) return;\s*if \(!sleeping\) await logins\.goHome\(\);/);
});

test("a new turn from the person cancels the planned resume", async () => {
  const base = machineWith(["work"]);
  const timers = [];
  const forgotten = [];
  const logins = accountFailover({
    base, bornIn: join(accountsRoot(base, "claude"), "work"), home: "work",
    later: (fn, ms) => { timers.push(fn); return "t1"; },
    forget: (timer) => forgotten.push(timer),
  });
  await noteSpent(base, DEFAULT_ACCOUNT, { until: Date.now() + 3600000 });
  await logins.turnEnded(accountRanDry(ranOut(SPENT)));
  assert.equal(logins.resumeArmed, true);
  await logins.turnEnded(null);
  assert.equal(logins.resumeArmed, false);
  assert.deepEqual(forgotten, ["t1"]);
});

test("a planned resume is written to the session with the refused message, so a driver that sleeps or restarts plans it again", async () => {
  const base = machineWith(["work"]);
  const persisted = [];
  const timers = [];
  const emitted = [];
  const first = accountFailover({
    base, bornIn: join(accountsRoot(base, "claude"), "work"), home: "work",
    emit: (e) => emitted.push(e),
    persist: (patch) => persisted.push(patch),
    keep: () => ({ text: "run the tests again", images: [] }),
    later: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    forget: () => {},
  });
  await noteSpent(base, DEFAULT_ACCOUNT, { until: Date.now() + 2 * 3600000 });
  await first.turnEnded(accountRanDry(ranOut(SPENT)));
  const plan = persisted.at(-1).resume_after_limit;
  assert.ok(plan.at > Date.now(), "the time of the resume is kept");
  assert.deepEqual(plan.said, { text: "run the tests again", images: [] }, "and the message it runs again");

  const said = [];
  const reborn = [];
  const second = accountFailover({
    base, bornIn: join(accountsRoot(base, "claude"), "work"), home: "work",
    persist: (patch) => persisted.push(patch),
    redo: () => { said.push("again"); return true; },
    later: (fn, ms) => { reborn.push({ fn, ms }); return reborn.length; },
    forget: () => {},
  });
  assert.equal(second.resumeArmed, false, "a new driver knows nothing until it reads the session");
  assert.equal(second.restoreResume(plan), true);
  assert.equal(second.resumeArmed, true);
  assert.equal(second.resumeAt, plan.at);
  assert.ok(Math.abs(reborn[0].ms - (plan.at - Date.now())) < 5000, "it wakes at the same time the first one planned");
  await noteSpent(base, "work", { until: Date.now() - 1000 });
  reborn[0].fn();
  await new Promise((done) => setTimeout(done, 50));
  assert.deepEqual(said, ["again"]);
  assert.deepEqual(persisted.at(-1), { resume_after_limit: null }, "a resume that ran is no longer planned");
  assert.equal(second.restoreResume({}), false, "nothing to restore without a time");
});

test("the person can cancel the planned resume and plan it again for the reset", async () => {
  const base = machineWith(["work"]);
  const persisted = [];
  const emitted = [];
  const forgotten = [];
  const timers = [];
  const logins = accountFailover({
    base, bornIn: join(accountsRoot(base, "claude"), "work"), home: "work",
    emit: (e) => emitted.push(e),
    persist: (patch) => persisted.push(patch),
    later: (fn, ms) => { timers.push(fn); return `t${timers.length}`; },
    forget: (timer) => forgotten.push(timer),
  });
  assert.equal(logins.cancelResume(), false, "nothing to cancel yet");
  const until = Date.now() + 3600000;
  await noteSpent(base, DEFAULT_ACCOUNT, { until });
  await logins.turnEnded(accountRanDry(ranOut(SPENT)));
  assert.equal(logins.cancelResume(), true);
  assert.equal(logins.resumeArmed, false);
  assert.deepEqual(forgotten, ["t1"]);
  assert.deepEqual(persisted.at(-1), { resume_after_limit: null });
  assert.equal(emitted.at(-1).subtype, "resume_cancelled");

  await noteSpent(base, "work", { until: until + 600000 });
  const at = await logins.replanResume();
  assert.ok(at >= until, "planned again for the earliest reset");
  assert.equal(logins.resumeArmed, true);
  assert.equal(emitted.at(-1).subtype, "resume_planned");
});

test("the driver keeps the refused message with the plan and reads the plan back when it starts", () => {
  assert.match(driver, /keep: \(\) => \(lastSaid \? \{ text: lastSaid\.text, images: lastSaid\.images \|\| \[\] \} : null\)/);
  assert.match(driver, /const plannedResume = storedSession\.resume_after_limit;\nif \(plannedResume\?\.said\?\.text && logins\.restoreResume\(plannedResume\)\) lastSaid = /);
  assert.match(driver, /cancelResume: \(\) => \(\{ cancelled: logins\.cancelResume\(\) \}\)/);
});

test("every driver that hands a turn between accounts keeps the refused message and restores a planned resume when it starts", () => {
  for (const name of ["codex", "cursor", "gemini", "kimi", "kiro", "opencode", "turn"]) {
    const source = readFileSync(join(HERE, `engine/${name}-driver.mjs`), "utf8");
    const item = name === "turn" ? "lastTurn" : "lastSaid";
    assert.ok(source.includes(`keep: () => (${item} ? { text: ${item}.text, images: ${item}.images || [] } : null),`), `${name} keeps the refused message`);
    assert.ok(source.includes("const plannedResume = sessionStore.meta.resume_after_limit;") && source.includes("logins.restoreResume(plannedResume)"), `${name} restores the plan`);
    assert.ok(source.includes("cancelResume: () => ({ cancelled: logins.cancelResume() }),"), `${name} cancels the plan`);
  }
});

const onlyByPlan = (account) => (account === "spare" ? CODE_MODE_NEEDS_A_PLAN : "");

test("a Code Mode chat that runs out steps over a login it cannot resume on", async () => {
  const b = bench({ bornOn: "work", home: "work", refuses: onlyByPlan });
  await noteSpent(b.base, DEFAULT_ACCOUNT, { until: Date.now() + 3600000 });
  b.remember({ text: "keep orchestrating", images: [] });
  assert.equal(await b.theTurnEnded(ranOut(SPENT)), false);
  assert.equal(b.logins.name, "work", "the API key login would refuse to resume the session and the chat would die over and over");
  assert.deepEqual(b.applied, []);
  assert.ok(b.emitted.some((e) => e.subtype === "every_account_spent"));
  assert.deepEqual(b.said, []);
});

test("a Code Mode chat waits for a login it can resume on, not for the reset of one it cannot", async () => {
  const b = bench({ bornOn: "work", home: "work", refuses: onlyByPlan });
  await noteSpent(b.base, DEFAULT_ACCOUNT, { until: Date.now() + 3600000 });
  const keyBack = Date.now() + 60000;
  await noteSpent(b.base, "spare", { until: keyBack });
  b.remember({ text: "keep orchestrating", images: [] });
  assert.equal(await b.theTurnEnded(ranOut(SPENT)), false);
  const planned = b.emitted.find((e) => e.subtype === "resume_planned");
  assert.ok(planned, "the chat plans no resume");
  assert.ok(Date.parse(planned.at) >= Date.now() + GUESSED_WAIT_MS - 60000, "the chat would wake when the API key comes back, find nothing it can use and guess again");
  assert.ok(Date.parse(planned.at) > keyBack + 120000);
  b.logins.cancelResume();
});

test("a Code Mode chat still moves to a login it can resume on", async () => {
  const b = bench({ bornOn: "work", home: "work", accounts: ["work", "spare", "plan"], refuses: onlyByPlan });
  await noteSpent(b.base, DEFAULT_ACCOUNT, { until: Date.now() + 3600000 });
  b.remember({ text: "keep orchestrating", images: [] });
  assert.equal(await b.theTurnEnded(ranOut(SPENT)), true);
  assert.equal(b.logins.name, "plan");
});

test("a login the chat cannot resume on is refused by hand too, and the chat stays where it was", () => {
  const b = bench({ bornOn: "work", home: "work", refuses: onlyByPlan });
  assert.throws(() => b.logins.moveTo("spare"), new RegExp(CODE_MODE_NEEDS_A_PLAN));
  assert.equal(b.logins.name, "work");
  assert.equal(b.logins.home, "work");
  assert.deepEqual(b.applied, []);
  assert.equal(b.logins.moveTo("work"), "work", "staying on the login it already runs on is never refused");
});

test("a Code Mode chat does not walk home to a login it cannot resume on", async () => {
  const b = bench({ bornOn: "work", home: "spare", refuses: onlyByPlan });
  assert.equal(await b.logins.goHome(), false);
  assert.equal(b.logins.name, "work");
});

test("only a Code Mode chat on an API key login is refused", () => {
  assert.equal(codeModeRefusesLogin({ codeMode: true, apiKey: true }), CODE_MODE_NEEDS_A_PLAN);
  assert.equal(codeModeRefusesLogin({ codeMode: true, apiKey: false }), "");
  assert.equal(codeModeRefusesLogin({ codeMode: false, apiKey: true }), "");
  assert.equal(codeModeRefusesLogin(), "");
});

test("the claude driver tells the logins which accounts its Code Mode session cannot resume on", () => {
  assert.match(driver, /refuses: \(account, dir\) => codeModeRefusesLogin\(\{ codeMode, apiKey: !!readApiLogin\(dir\) \}\),/);
});

test("the logins hand the check the folder of the login it weighs", async () => {
  const asked = [];
  const b = bench({ bornOn: "work", home: "work", refuses: (account, dir) => { asked.push([account, dir]); return ""; } });
  await noteSpent(b.base, DEFAULT_ACCOUNT, { until: Date.now() + 3600000 });
  b.remember({ text: "keep orchestrating", images: [] });
  await b.theTurnEnded(ranOut(SPENT));
  assert.ok(asked.some(([account, dir]) => account === "spare" && dir === join(accountsRoot(b.base), "spare")));
  assert.ok(asked.some(([account, dir]) => account === DEFAULT_ACCOUNT && dir === ""));
});
