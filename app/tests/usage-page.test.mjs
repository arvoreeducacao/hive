import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { app, dom, state, views } from "./dom.mjs";

const st = await state();
await views();
let answers = {};
const posted = [];
globalThis.fetch = async (path, how) => {
  if (how?.method === "POST") posted.push([String(path), JSON.parse(how.body)]);
  const key = Object.keys(answers).find((one) => String(path).startsWith(one));
  const said = key ? answers[key] : {};
  if (said === "never") return new Promise(() => {});
  if (said === "down") throw new Error("down");
  return { ok: true, status: 200, json: async () => said, text: async () => JSON.stringify(said) };
};
const { closeUsage, openUsage } = await app("usage");
await app("cell");
await app("hold-numbers");

const el = (sel) => document.querySelector(`#usage ${sel}`);
const all = (sel) => [...document.querySelectorAll(`#usage ${sel}`)];
const settle = () => new Promise((done) => setTimeout(done, 20));
const press = (one) => one.dispatchEvent(new dom.MouseEvent("click", { bubbles: true, cancelable: true }));
const pick = async (key) => { press(el(`[data-key="${key}"]`)); await settle(); };

const HOUR = 3600000;
const limit = (kind, percent, more = {}) => ({ kind, percent, resets_at: new Date(Date.now() + 30 * HOUR + 60000).toISOString(), ...more });
const accounts = [
  { provider: "claude", account: "ana", label: "Claude", signedIn: true, limits: [limit("session", 38), limit("weekly_all", 91)] },
  { provider: "claude", account: "shop", label: "Claude", signedIn: true, limits: [limit("weekly_all", 12)] },
  { provider: "codex", account: "default", label: "Codex", signedIn: false, limits: [], error: "not signed in" },
  { provider: "gemini", account: "default", label: "Gemini", signedIn: true, limits: [], error: "the page did not answer" }
];
const spend = (usd) => ({ input: 100, output: 50, cache_read: 800, cache_write: 50, usd, saved_usd: 1 });

function usage(active = 60) {
  return {
    person: "me", machine: "box",
    window: { from: "2026-11-01", to: "2026-11-30", calendar_days: 30 },
    totals: { sessions_with_activity: 3, active_hours: 2, active_days: 2, current_streak_days: 1, longest_streak_days: 2, top_model: "claude-opus-5-5", tokens: { total: 10 }, subagents_spawned: 0, prs_touched: 0, interruptions: 0, automation: { runs: 7, tokens: { total: 3e6 } } },
    concurrency: { peak: 2, at: "2026-11-30T12:00:00Z", mean_when_active: 1.2, minutes_with_2_plus: 5, active_minutes: active, distribution: { 1: 55, 2: 5 } },
    hour_of_day: Array.from({ length: 24 }, (_, hour) => ({ hour_utc: hour, active_minutes: hour === 12 ? 60 : 0, mean_concurrency: 1 })),
    heatmap: [{ date: "2026-11-30", active_minutes: active, sessions: 3, peak_concurrency: 2 }],
    limits_insights: { window_hours: 24, items: [{ kind: "cron", percent: 5 }, { kind: "long_context", percent: 61 }] },
    cost: { periods: [{ key: "7d", days: 7, conversations: 4 }, { key: "30d", days: 30, conversations: 9 }], days: Array.from({ length: 30 }, (_, at) => ({ date: `2026-11-${String(at + 1).padStart(2, "0")}`, models: at === 29 ? { "Opus 5.5": spend(10), "Haiku 5.5": spend(2) } : {} })), hours: [], since: "", unpriced: [] }
  };
}

const WEEK = Array.from({ length: 7 }, (_, at) => `2026-11-${24 + at}`);

const weigh = (session, usd, more = {}) => ({ session, usd, days: [0, 0, 0, 0, 0, usd * 0.75, usd * 0.25], reread_usd: usd * 0.76, reply_usd: usd * 0.15, helpers_usd: usd * 0.09, context: 412000, last: new Date(Date.now() - 20 * 60000).toISOString(), seat: "", title: `Chat ${session}`, agent: "claude", cwd: "/shop", model: "", ...more });

const weighed = (rows, silent = []) => ({ ...usage(), generated_at: new Date().toISOString(), chats: { days: WEEK, rows, silent } });

const seated = (...sessions) => { st.data = { ...st.data, sessions: sessions.map((one) => ({ where: "local", kind: "structured", structured: true, state: "idle", ...one })) }; };

function wear(look) {
  document.body.classList.toggle("look-cell", look === "cell");
  document.dispatchEvent(new dom.CustomEvent("hive:look", { detail: look }));
}

async function open(over, check) {
  answers = { "/api/limits": { accounts }, "/api/usage": usage(), ...over };
  Object.assign(st, { usage: null, usageAsked: false, usageFailed: "", usagePick: "", usageQuery: "", usageChat: "", usageSide: "main", usageChatsWhole: false, usageSizes: {}, usageSummaries: {}, usageRevive: { key: "", trouble: "" }, usageReading: false, usageCostPeriod: "30d", limits: {}, limitsAt: 0, limitsFailed: false });
  document.body.classList.add("experience-raycast");
  wear("cell");
  openUsage();
  await settle();
  try { await check(); } finally {
    closeUsage();
    wear("classic");
    document.body.classList.remove("experience-raycast");
  }
}

test("each account says at the side how much of the week is used and when it renews", () => open({}, () => {
  const rows = all(".mm-row.two");
  assert.deepEqual(rows.map((row) => row.querySelector(".mm-name").textContent), ["Claude · ana", "Claude · shop", "Codex", "Gemini"]);
  assert.deepEqual(rows.map((row) => row.querySelector("b")?.textContent || ""), ["91%", "12%", "", ""]);
  assert.deepEqual(rows.map((row) => row.querySelector(".mm-said").textContent), ["Renews in 1d 6h", "Renews in 1d 6h", "Not signed in", "Did not answer"]);
  assert.ok(rows[0].classList.contains("hot"));
  assert.equal(el(".pw-list"), null);
  assert.equal(el(".pw-foot"), null);
}));

test("an account opens as a page with its limits, and only with them", () => open({}, async () => {
  await pick("acc:claude/ana");
  assert.equal(el("h1").textContent, "Claude · ana");
  assert.deepEqual(all(".ug-meter b").map((one) => one.textContent), ["38%", "91%"]);
  assert.equal(el(".ug-bars"), null);
}));

test("an account that is out offers to sign in, and one that did not answer offers to try again", () => open({}, async () => {
  await pick("acc:codex/default");
  assert.equal(el(".kp-empty button").textContent, "Sign in");
  await pick("acc:gemini/default");
  assert.match(el("[role='alert']").textContent, /did not load.*The page did not answer/);
  assert.ok(el("[data-page-again]"));
}));

test("the cost follows the period and lists each model", () => open({}, async () => {
  await pick("m:cost");
  assert.deepEqual(all(".ug-table tbody th").map((one) => one.textContent), ["Opus 5.5", "Haiku 5.5"]);
  assert.equal(el(".ug-stats dd").textContent, "US$ 12");
  assert.equal(el(".mm-row[data-key='m:cost'] .mm-said").textContent, "US$ 12");
  press(all(".ug-periods button")[0]);
  await settle();
  assert.equal(all(".ug-col").length, 7);
}));

test("what weighs on the limits comes from the biggest to the smallest, with the hours it covers", () => open({}, async () => {
  await pick("m:atOnce");
  assert.deepEqual(all(".ug-pct").map((one) => one.textContent), ["61%", "5%"]);
  assert.match(el(".kp-part h2 span").textContent, /24 hours/);
}));

test("each day keeps its numbers, with what a number counts beside it", () => open({}, async () => {
  await pick("m:days");
  assert.equal(all(".ug-stats dd").at(-1).textContent, "7 3M tokens");
  assert.equal(all(".ug-day.today, .ug-day").length % 7, 0);
}));

test("a wide window puts each chart beside what explains it, and nothing on the page stops at the width of a text", () => open({}, async () => {
  await pick("m:cost");
  assert.deepEqual(all(".ug-split > *").map((one) => !!one.querySelector(".ug-bars, .ug-table")), [true, true]);
  await pick("m:atOnce");
  assert.deepEqual(all(".ug-split > *").map((one) => one.className), ["ug-chart", "kp-part"]);
  await pick("m:hours");
  assert.deepEqual(all(".ug-split > *").map((one) => one.className), ["ug-chart"]);
  await pick("m:days");
  assert.deepEqual(all(".ug-split > *").map((one) => one.className), ["ug-cal", "ug-stats"]);
  assert.equal(el(".ug-cal").style.getPropertyValue("--weeks"), String(all(".ug-week").length));
  const css = readFileSync(new URL("../assets/cell-pages.css", import.meta.url), "utf8");
  assert.match(css, /#usage \.mm-read > :not\(\.mm-lead, \.kp-empty, \.kp-set\) \{ max-width: none; \}/);
}));

test("a computer where no chat worked says so instead of drawing an empty chart", () => open({ "/api/usage": usage(0) }, async () => {
  for (const key of ["m:atOnce", "m:hours", "m:days"]) {
    await pick(key);
    assert.match(el(".kp-empty").textContent, /No chat worked in the last 30 days/);
    assert.equal(el(".ug-bars"), null);
  }
}));

test("the accounts show while the chats are still being read", () => open({ "/api/usage": "never" }, async () => {
  assert.equal(all(".mm-row.two").length, 4);
  await pick("m:cost");
  assert.match(el(".ug-wait").textContent, /up to a minute/);
  assert.ok(el(".kp-wait"));
}));

test("limits and usage that fail say so, stay said when another row is picked, and try again", () => open({ "/api/usage": "down", "/api/limits": "down" }, async () => {
  assert.match(el(".mm-none").textContent, /limits did not load/);
  await pick("m:hours");
  assert.match(el("[role='alert']").textContent, /usage did not load/);
  answers = { "/api/limits": { accounts }, "/api/usage": usage() };
  press(el(".mm-none button"));
  await settle();
  assert.equal(all(".mm-row.two").length, 4);
}));

test("the arrows walk the rows, from the accounts to this computer, and Escape closes", () => open({}, async () => {
  const key = (name) => document.dispatchEvent(new dom.KeyboardEvent("keydown", { key: name, code: name, bubbles: true, cancelable: true }));
  const here = () => el("[aria-selected='true'].mm-row").dataset.key;
  key("ArrowUp");
  assert.equal(here(), "m:days");
  key("ArrowDown");
  key("ArrowDown");
  assert.equal(here(), "acc:claude/shop");
  key("Escape");
  assert.equal(document.querySelector("#usage").hidden, true);
}));

test("the page waits for the accounts and opens on the first one, not on the row that was there before them", () => open({ "/api/limits": "never" }, async () => {
  assert.equal(el("h1"), null);
  assert.ok(el(".mm-sheet .kp-wait"));
  await pick("m:cost");
  assert.equal(el("h1").textContent, "Cost and tokens");
}));

const chatNames = () => all(".ug-chat .mm-name").map((one) => one.textContent);

test("the heaviest chats come first, each with its share, its state and whether it is still open", () => open({ "/api/usage": weighed([weigh("a", 60, { seat: "sales" }), weigh("b", 39.8), weigh("c", 0.2, { seat: "stock" })]) }, async () => {
  seated({ name: "sales", title: "Sales by store", state: "working" });
  await pick("m:chats");
  assert.equal(el("h1").firstChild.textContent, "Heaviest chats");
  assert.deepEqual(chatNames(), ["Sales by store", "Chat b", "Chat c"]);
  assert.deepEqual(all(".ug-chat .ug-pct").map((one) => one.textContent), ["60%", "40%", "<1%"]);
  assert.deepEqual(all(".ug-chat .rc-dot").map((one) => one.className), ["rc-dot working", "rc-dot gone", "rc-dot gone"]);
  assert.deepEqual(all(".ug-chat .ug-who").map((one) => one.querySelector("small")?.textContent || ""), ["", "closed", "closed"]);
  assert.equal(all(".ug-share i")[0].style.width, "100%");
}));

test("past the first twenty the rest waits behind one row that says how much it weighs", () => open({ "/api/usage": weighed(Array.from({ length: 24 }, (_, at) => weigh(`n${at}`, 24 - at))) }, async () => {
  seated();
  await pick("m:chats");
  assert.equal(all("[data-chat]").length, 20);
  assert.equal(el("[data-more]").textContent, "Show the other 4 chats3%");
  press(el("[data-more]"));
  await settle();
  assert.equal(all("[data-chat]").length, 24);
  assert.equal(el("[data-more]"), null);
}));

test("an open chat says its size and what it spent on, and a large one is offered a summary first", () => open({ "/api/usage": weighed([weigh("a", 60, { seat: "sales" }), weigh("b", 40)]), "/api/seat/size": { tokens: 430000, summarized: false } }, async () => {
  seated({ name: "sales", title: "Sales by store" });
  await pick("m:chats");
  press(el("[data-chat='a']"));
  await settle();
  assert.equal(el("[data-side='details']").getAttribute("aria-selected"), "true", "on a narrow window the chat opens over the list");
  assert.equal(el(".kp-head p").textContent, "Last reply 20 min ago");
  assert.deepEqual(all(".ug-stats dd").map((one) => one.textContent), ["60%", "430k tokens"]);
  assert.deepEqual(all(".ug-lines li > b").map((one) => one.textContent), ["76%", "15%", "9%"]);
  assert.deepEqual(all(".ug-col > b").map((one) => one.textContent), ["45%"]);
  assert.ok(el("[data-chat-summarize]").classList.contains("main"));
  assert.ok(!el("[data-chat-open]").classList.contains("main"));
  assert.ok(el("[data-chat-close]"));
}));

test("a small chat is offered to open first, and a closed one only to resume", () => open({ "/api/usage": weighed([weigh("a", 60, { seat: "sales", context: 40000 }), weigh("b", 40)]) }, async () => {
  seated({ name: "sales" });
  await pick("m:chats");
  press(el("[data-chat='a']"));
  await settle();
  assert.ok(el("[data-chat-open]").classList.contains("main"));
  press(el("[data-side='main']"));
  await settle();
  press(el("[data-chat='b']"));
  await settle();
  assert.equal(el(".kp-head p").textContent, "Closed, it no longer spends");
  assert.deepEqual(all(".ug-stats dd").map((one) => one.textContent), ["40%", "in 7 days"]);
  assert.deepEqual(all(".mm-foot button").map((one) => one.textContent), ["Resume chat"]);
  answers["/api/revive"] = { ok: false, error: "the folder is gone" };
  press(el("[data-chat-resume]"));
  await settle();
  assert.deepEqual(posted.at(-1), ["/api/revive", { id: "b", where: "local", cwd: "/shop", title: "Chat b", structured: true, agent: "claude", model: "" }]);
  assert.match(el(".ug-told").textContent, /Could not open this chat again\. the folder is gone/);
}));

test("closing asks first, beside the button that was pressed, and a no closes nothing", () => open({ "/api/usage": weighed([weigh("a", 60, { seat: "sales" })]) }, async () => {
  seated({ name: "sales", title: "Sales by store" });
  await pick("m:chats");
  press(el("[data-chat='a']"));
  await settle();
  const button = el("[data-chat-close]");
  button.getBoundingClientRect = () => ({ left: 500, right: 620, top: 300, bottom: 330, width: 120, height: 30 });
  const before = posted.length;
  press(button);
  await settle();
  const confirm = document.getElementById("confirm");
  assert.ok(confirm.classList.contains("on"));
  assert.equal(confirm.querySelector(".box").style.top, "338px");
  press(document.getElementById("c-no"));
  await settle();
  assert.equal(posted.slice(before).some(([url]) => url === "/api/kill"), false);
  assert.equal(el("h1").textContent, "Sales by store");
}));

test("a part that spent almost nothing says less than one percent, never zero", () => open({ "/api/usage": weighed([weigh("a", 60, { reread_usd: 26.4, reply_usd: 33.5, helpers_usd: 0.1 })]) }, async () => {
  seated();
  await pick("m:chats");
  press(el("[data-chat='a']"));
  await settle();
  assert.deepEqual(all(".ug-lines li > b").map((one) => one.textContent), ["44%", "56%", "<1%"]);
}));

test("asking for a summary goes to the chat itself, and a refusal is said with its reason", () => open({ "/api/usage": weighed([weigh("a", 60, { seat: "sales" })]), "/api/seat/compact": { error: "driver socket: gone" }, "/api/seat/size": { tokens: 412000, summarized: false } }, async () => {
  seated({ name: "sales" });
  await pick("m:chats");
  press(el("[data-chat='a']"));
  await settle();
  press(el("[data-chat-summarize]"));
  await settle();
  assert.deepEqual(posted.at(-1), ["/api/seat/compact", { name: "sales" }]);
  assert.match(el("[role='alert']").textContent, /The summary failed\. driver socket: gone/);
  assert.equal(el("[data-chat-summarize]").disabled, false);
}));

test("a chat already summarized is not offered another summary", () => open({ "/api/usage": weighed([weigh("a", 60, { seat: "sales" })]), "/api/seat/size": { tokens: 38000, summarized: true } }, async () => {
  seated({ name: "sales" });
  await pick("m:chats");
  press(el("[data-chat='a']"));
  await settle();
  assert.equal(all(".ug-stats dd").at(-1).textContent, "38k tokens");
  assert.equal(el("[data-chat-summarize]"), null);
}));

test("an agent that reports no spend is named at the end, with its chats inside", () => open({ "/api/usage": weighed([weigh("a", 60)], [weigh("q1", 0, { agent: "cursor", title: "Winter menu" }), weigh("q2", 0, { agent: "cursor", title: "Spring menu" })]) }, async () => {
  seated();
  await pick("m:chats");
  assert.match(all(".ug-chat").at(-1).textContent, /Cursor, 2 chats.*does not report its spend/);
  press(el("[data-chat='silent:cursor']"));
  await settle();
  assert.equal(el("h1").textContent, "Cursor");
  assert.deepEqual(all(".ug-lines li > span").map((one) => one.textContent), ["Winter menu", "Spring menu"]);
  assert.equal(el(".mm-foot"), null);
}));

test("the arrows walk the chats when the list has the keyboard, and the side when it does not", () => open({ "/api/usage": weighed([weigh("a", 60), weigh("b", 40)]) }, async () => {
  seated();
  await pick("m:chats");
  const key = (name) => document.dispatchEvent(new dom.KeyboardEvent("keydown", { key: name, code: name, bubbles: true, cancelable: true }));
  el("[data-chat='a']").focus();
  key("ArrowDown");
  assert.equal(el(".ug-chat[aria-selected='true']").dataset.chat, "b");
  assert.equal(document.activeElement.dataset.chat, "b");
  document.activeElement.blur();
  key("ArrowDown");
  assert.equal(el(".mm-row[aria-selected='true']").dataset.key, "m:cost");
}));

test("reading again keeps the numbers on screen, and a week with no chat says so", () => open({ "/api/usage": weighed([weigh("a", 60)]) }, async () => {
  seated();
  await pick("m:chats");
  answers["/api/usage"] = "never";
  press(el("[data-usage-again]"));
  await settle();
  assert.deepEqual(chatNames(), ["Chat a"]);
  assert.ok(el("[data-usage-again]").classList.contains("turning"));
  st.usage = weighed([]);
  await pick("m:chats");
  assert.match(el(".kp-empty").textContent, /No chat spent in the last 7 days/);
}));
