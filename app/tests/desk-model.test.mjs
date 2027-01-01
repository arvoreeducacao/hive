import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DOING, FALLBACK, chatRows, doingSaid, planRows, plainSaid } from "../src/app/desk-model.js";
import { PT_BR } from "../assets/i18n.mjs";
import { WORDS } from "../../server/sync/doing-said.mjs";
import { observationOf } from "../src/app/notice-gate.js";

const NOW = Date.parse("2027-01-10T12:00:00Z");
const seat = (name, state, more = {}) => ({ name, title: name.toUpperCase(), kind: "structured", structured: true, state, raw: state === "answered" ? "idle" : state, ...more });
const ask = (id = "q1") => [{ id, at: "2027-01-10T11:59:00Z", questions: [{ question: "One or two?", multiSelect: false, options: [{ label: "One" }, { label: "Two", description: "as before" }] }] }];

const say = (text, vars = {}) => text.replace(/\{(\w+)\}/g, (whole, key) => vars[key] ?? whole);

const splitOf = (seats, { marks = {}, archived = [], doing = {}, open = seats.map((one) => one.name) } = {}) => chatRows(seats, {
  lookOf: (one) => observationOf(one, {}), markOf: (name) => marks[name], unreadOf: (one) => one.state === "answered", isArchived: (name) => archived.includes(name), now: NOW,
  doingOf: (name) => doing[name], open, say
});
const rowsOf = (seats, more) => splitOf(seats, more).chats;
const namesOf = (rows) => rows.map((one) => one.name);

test("the dock mirrors the window: every open chat in the order of the window, the quiet ones too, and who waits comes first", () => {
  const seats = [seat("w", "working"), seat("d", "answered"), seat("n", "needs", { asks: ask() }), seat("calm", "idle"), seat("bad", "answered", { finish: { error: true, at: "2027-01-10T10:00:00Z" } })];
  const { chats, rest } = splitOf(seats, { open: ["calm", "bad", "n", "d", "w"] });
  assert.deepEqual(chats.map((one) => [one.name, one.state]), [["n", "needs"], ["calm", "idle"], ["bad", "failed"], ["d", "answered"], ["w", "working"]]);
  assert.deepEqual(rest, []);
});

test("a chat off the screen stays behind the last line, and comes up only while it waits for the person", () => {
  const seats = [seat("here", "idle"), seat("calm", "idle"), seat("busy", "working"), seat("done", "answered"), seat("calls", "needs", { asks: ask() })];
  const { chats, rest } = splitOf(seats, { open: ["here"] });
  assert.deepEqual(namesOf(chats), ["calls", "here"]);
  assert.deepEqual(namesOf(rest), ["done", "busy", "calm"]);
  const answered = splitOf([...seats.slice(0, 4), seat("calls", "working")], { open: ["here"] });
  assert.deepEqual(namesOf(answered.chats), ["here"], "answered, it goes back");
  assert.deepEqual(namesOf(splitOf(seats, { open: [] }).chats), ["calls"]);
});

test("a chat is on the screen when one of its subchats is", () => {
  const seats = [seat("boss", "idle"), seat("kid", "working", { by: "boss" }), seat("other", "idle")];
  const { chats, rest } = splitOf(seats, { open: ["kid", "gone"] });
  assert.deepEqual(namesOf(chats), ["boss"]);
  assert.deepEqual(namesOf(rest), ["other"]);
});

test("a chat opened by another never shows alone: it counts inside its parent", () => {
  const rows = rowsOf([seat("boss", "idle"), seat("kid", "working", { by: "boss" }), seat("grandkid", "working", { by: "kid" }), seat("quiet", "answered", { by: "boss" })]);
  assert.deepEqual(rows.map((one) => [one.name, one.state, one.kids, one.line]), [["boss", "working", 2, "2 subchats working"]]);
  assert.equal(rowsOf([seat("lost", "working", { by: "gone" })])[0].name, "lost", "a chat whose parent is gone is on its own");
  assert.deepEqual(rowsOf([seat("a", "working", { by: "b" }), seat("b", "working", { by: "a" })]).map((one) => one.name), ["a", "b"], "a loop does not hang");
});

test("a child that waits calls through its parent, and a click goes to the child", () => {
  const [row] = rowsOf([seat("boss", "working"), seat("kid", "needs", { by: "boss", asks: ask("q9") })]);
  assert.equal(row.name, "boss");
  assert.equal(row.state, "needs");
  assert.equal(row.to, "kid");
  assert.equal(row.line, "One or two?");
  assert.equal(row.at, "2027-01-10T11:59:00Z");
});

test("archived, snoozed and settled chats stay out, and so does a terminal", () => {
  const seats = [seat("a", "answered"), seat("b", "answered"), seat("c", "needs", { asks: ask() }), seat("t", "working", { of: "a" }), seat("s", "working", { kind: "shell" })];
  assert.deepEqual(rowsOf(seats, { archived: ["a"], marks: { b: { settledAt: 1 }, c: { snoozeUntil: NOW + 5 } } }), []);
});

test("the second line is the question, the start of the last answer or what the chat does now", () => {
  const line = (one, doing) => rowsOf([one], { doing: { a: doing } })[0].line;
  assert.equal(line(seat("a", "needs", { asks: ask() })), "One or two?");
  assert.equal(line(seat("a", "needs")), "Waiting for you", "a permission has no question to show");
  assert.equal(line(seat("a", "answered", { finish: { text: "## Done\nIt **works**." } })), "Done It works.");
  assert.equal(line(seat("a", "answered", { finish: { error: true, text: "" } })), "Stopped with an error");
  assert.equal(line(seat("a", "working"), { kind: "said", text: "look at the video frame by frame" }), "Look at the video frame by frame");
  assert.equal(line(seat("a", "working")), "Working", "until the first word arrives");
  assert.equal(line(seat("a", "working", { structured: false, summary: "writing the plan" })), "writing the plan");
  assert.equal(line(seat("a", "idle", { finish: { text: "It is ready." } })), "It is ready.");
  assert.equal(line(seat("a", "idle")), "Idle");
});

test("what a chat does now is one short sentence", () => {
  const said = (kind, text = "") => doingSaid({ kind, text }, say);
  assert.equal(said("run", "cd /tmp && npm run build -- --token abc"), "Running npm run build");
  assert.equal(said("run"), "Running a command");
  assert.equal(said("read", "page.tsx"), "Reading page.tsx");
  assert.equal(said("edit"), "Changing files");
  assert.equal(said("use", "sentry"), "Using sentry");
  assert.equal(said("says", "I found it. The old key was still there."), "I found it.");
  assert.equal(said("think"), "Thinking…");
  assert.equal(doingSaid(null, say), "");
});

test("the plan shows while it has steps to do, and the time is of who works or waits", () => {
  const since = "2027-01-10T11:40:00Z";
  const row = (one, doing, more = []) => rowsOf([one, ...more], { doing: { a: doing } })[0];
  assert.deepEqual(row(seat("a", "working", { turnSince: since }), { kind: "think", plan: { done: 3, total: 5 } }).plan, { done: 3, total: 5 });
  assert.equal(row(seat("a", "working"), { kind: "think", plan: { done: 5, total: 5 } }).plan, null);
  assert.equal(row(seat("a", "working", { turnSince: since, finish: { at: "2027-01-10T09:00:00Z" } })).at, since);
  assert.equal(row(seat("a", "answered", { finish: { at: "2027-01-10T11:50:00Z" } })).at, "2027-01-10T11:50:00Z");
  assert.equal(row(seat("a", "idle"), null, [seat("kid", "working", { by: "a", turnSince: since })]).at, since);
});

test("what the chat said comes out as plain text", () => {
  assert.equal(plainSaid("## Done\n\nI **fixed** the `search` in [this PR](https://x.y/1).\n\n- one\n- two\n\n```js\nlet a = 1;\n```"), "Done I fixed the search in this PR. one two");
  assert.equal(plainSaid("| a | b |\n|---|---|\n| 1 | 2 |"), "a b 1 2");
  assert.equal(plainSaid("a snake_case_name and 2 * 3 * 4"), "a snake_case_name and 2 * 3 * 4");
  assert.equal(plainSaid("x".repeat(900)).length, 140);
  assert.equal(plainSaid(undefined), "");
});

test("one ring for each provider with a login, two at most, on the account with the most room", () => {
  const window = (kind, percent) => ({ kind, percent, resets_at: "2027-01-10T15:00:00Z" });
  const plans = planRows([
    { provider: "claude", account: "spent", limits: [window("session", 12), window("weekly_all", 100)] },
    { provider: "claude", account: "work", limits: [window("session", 40), window("weekly_all", 61.4)] },
    { provider: "claude", account: "home", limits: [window("session", 19), window("weekly_all", 7)] },
    { provider: "kimi", account: "out", signedIn: false, limits: [window("session", 99)] },
    { provider: "codex", account: "me", limits: [window("session", 9)] },
    { provider: "cursor", account: "me", limits: [window("monthly", 9)] }
  ], { limitsOf: (row) => row.limits, colorOf: () => "#fff", brandOf: (key) => ({ box: "0 0 1 1", art: key }), nameOf: (row) => row.provider, meterName: (one) => one.kind });
  assert.deepEqual(plans.map((one) => [one.key, one.percent, one.hot]), [["claude", 19, false], ["codex", 9, false]]);
  assert.deepEqual(plans[0].accounts.map((one) => [one.name, one.percent]), [["home", 19], ["work", 61], ["spent", 100]], "the spent one is the last");
  assert.equal(plans[0].accounts[2].resets, "2027-01-10T15:00:00.000Z");
  assert.deepEqual(plans[1].accounts, [], "one account keeps its limits");
  assert.deepEqual(plans[1].meters, [{ name: "session", percent: 9, hot: false, resets: "2027-01-10T15:00:00.000Z" }]);
});

test("the number is red only when every account of the provider is near its end", () => {
  const at = (...percents) => planRows(percents.map((percent, n) => ({ provider: "claude", account: `a${n}`, limits: [{ kind: "session", percent }] })), { limitsOf: (row) => row.limits, colorOf: () => "#fff", brandOf: () => ({}), nameOf: () => "Claude", meterName: () => "Session" })[0];
  assert.deepEqual([at(100, 79).hot, at(100, 80).hot, at(100, 80).percent, at(92).hot], [false, true, 80, true]);
});

test("every line the dock can say is in Portuguese", () => {
  const source = readFileSync(new URL("../src/app/desk-model.js", import.meta.url), "utf8");
  const words = [...Object.values(DOING).flat(), ...Object.values(FALLBACK), ...[...source.matchAll(/say\((?:n === 1 \? )?"([^"]+)"(?: : "([^"]+)")?/g)].flatMap((one) => [one[1], one[2]])].filter(Boolean);
  assert.ok(words.length > 15);
  assert.deepEqual(words.filter((one) => !PT_BR[one]), []);
  const doing = Object.values(DOING).flat().filter(Boolean);
  assert.deepEqual(WORDS["pt-BR"], Object.fromEntries(doing.map((one) => [one, PT_BR[one]])), "the phone hears the same words the dock says");
});
