import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { getStructured } = await app("chat-stretches");
const { svEvent } = await app("chat-and-panes");
const { svConvFlushAll } = await app("conversation-model");
const { limitBanner } = await app("composer-limit");
const { settleNotices } = await app("cell-notice");
const { setSeatFast } = await app("composer-models");

const later = () => new Promise((go) => setTimeout(go, 0));

function seat(accounts = []) {
  const name = `notice-${Math.random().toString(36).slice(2, 7)}`;
  st.data = { sessions: [{ name, where: "local", state: "idle" }], spawning: [] };
  st.providers = [{ id: "claude", name: "Claude", installed: true, enabled: true, ready: true, accounts }];
  const e = getStructured({ name, where: "local" });
  e.agent = "claude";
  document.body.append(e.host);
  return e;
}

const said = (e) => (svConvFlushAll(), [...e.scroll.querySelectorAll(".sv-meta")].map((el) => el.textContent));

const driver = (e, subtype, more = {}) => svEvent(e, { type: "driver", subtype, ...more });

afterEach(() => {
  document.body.classList.remove("look-cell");
  st.providers = [];
});

function drawerWith(html) {
  const host = document.createElement("div");
  host.innerHTML = `<div class="sv-drawer">${html}</div><form class="sv-composer"></form>`;
  document.body.append(host);
  const drawer = host.firstElementChild;
  Object.defineProperty(drawer, "offsetHeight", { get: () => drawer.querySelectorAll(".cp-ban, .cp-stash-tab").length * 48 });
  const flights = [];
  const fly = function (frames) {
    let land;
    const finished = new Promise((go) => { land = go; });
    const one = { el: this, frames, land, cancelled: false, finished, cancel() { one.cancelled = true; } };
    flights.push(one);
    return one;
  };
  drawer.animate = fly;
  Element.prototype.animate = fly;
  return { e: { host }, host, drawer, flights, done: () => { delete Element.prototype.animate; host.remove(); } };
}

const ban = (kind) => `<section class="cp-ban ${kind}"><b>${kind}</b></section>`;

test("a notice comes out of the field, and the space opens for it instead of jumping", async () => {
  document.body.classList.add("look-cell");
  const { e, drawer, flights, done } = drawerWith("");
  settleNotices(e, drawer, () => { drawer.innerHTML = ban("cp-limit"); });
  assert.ok(drawer.querySelector(".cp-limit").classList.contains("comes"));
  assert.deepEqual(flights[0].frames.map((one) => one.height), ["0px", "48px"]);
  assert.ok(drawer.classList.contains("moves"));
  flights[0].land();
  await later();
  assert.equal(drawer.classList.contains("moves"), false);
  settleNotices(e, drawer, () => { drawer.innerHTML = ban("cp-limit"); });
  assert.equal(flights.length, 1, "the same notice painted again does not move");
  assert.equal(drawer.querySelector(".comes"), null);
  done();
});

test("a notice that goes away fades where it was while the space closes", async () => {
  document.body.classList.add("look-cell");
  const { e, host, drawer, flights, done } = drawerWith(ban("cp-stop"));
  settleNotices(e, drawer, () => { drawer.innerHTML = ""; });
  assert.equal(drawer.innerHTML, "", "the notice is gone at once for anyone who asks");
  const ghost = host.querySelector(".cp-gone");
  assert.equal(ghost.getAttribute("aria-hidden"), "true");
  assert.ok(ghost.querySelector(".cp-stop"));
  for (const one of flights) one.land();
  await later();
  assert.equal(host.querySelector(".cp-gone"), null);
  done();
});

test("the other look changes at once, and so does a question card that comes", () => {
  const { e, drawer, flights, done } = drawerWith("");
  settleNotices(e, drawer, () => { drawer.innerHTML = ban("cp-stop"); });
  assert.equal(flights.length, 0);
  document.body.classList.add("look-cell");
  settleNotices(e, drawer, () => { drawer.innerHTML = ban("cp-ask"); });
  assert.equal(flights.length, 0);
  assert.equal(drawer.querySelector(".stays"), null, "a new card is dealt");
  done();
});

const card = (question, picked = false) => `<section class="cp-ban cp-ask"><div class="cp-ask-body"><div class="cp-ask-q">${question}</div><button aria-pressed="${picked}"></button></div></section>`;

test("a question card that is already there is not dealt again when an option is picked", () => {
  document.body.classList.add("look-cell");
  const { e, drawer, flights, done } = drawerWith(card("Publish today?"));
  settleNotices(e, drawer, () => { drawer.innerHTML = card("Publish today?", true); });
  const shown = drawer.querySelector(".cp-ask");
  assert.ok(shown.classList.contains("stays"));
  assert.equal(shown.classList.contains("turns"), false);
  assert.equal(flights.length, 0);
  settleNotices(e, drawer, () => { drawer.innerHTML = card("Which photo?"); });
  assert.ok(drawer.querySelector(".cp-ask.stays.turns"), "the next question fades in inside the same card");
  done();
});

test("an answered question card goes down behind the field while its space closes", async () => {
  document.body.classList.add("look-cell");
  const { e, host, drawer, flights, done } = drawerWith(card("Publish today?"));
  settleNotices(e, drawer, () => { drawer.innerHTML = ""; });
  const ghost = host.querySelector(".cp-gone");
  const down = flights.find((one) => one.el === ghost);
  assert.match(down.frames.at(-1).transform, /^translateY\(/);
  assert.match(down.frames.at(-1).clipPath, /^inset\(0 0 /);
  assert.deepEqual(flights.find((one) => one.el === drawer).frames.map((one) => one.height), ["48px", "0px"]);
  for (const one of flights) one.land();
  await later();
  assert.equal(host.querySelector(".cp-gone"), null);
  done();
});

test("the lines about accounts use the name the person gave, never the name of the folder", () => {
  document.body.classList.add("look-cell");
  const e = seat([{ name: "default", loggedIn: true }, { name: "acc-2", label: "Work", loggedIn: true }]);
  driver(e, "account_took_over", { from: "acc-2", account: "default" });
  driver(e, "account_came_home", { account: "acc-2" });
  driver(e, "login_reread", { account: "acc-9" });
  assert.deepEqual(said(e), [
    "Work is out of room. The chat goes on with Terminal account",
    "Work has room again. The chat went back to it",
    "The login of acc-9 had expired. The chat is trying once more"
  ]);
});

test("the limit says once when the chat goes on, and the lines that repeat it can be told apart", () => {
  document.body.classList.add("look-cell");
  const e = seat();
  const at = new Date(Date.now() + 3600000).toISOString();
  driver(e, "every_account_spent", { until: at, why: "spent" });
  driver(e, "resume_planned", { at });
  const box = document.createElement("div");
  box.innerHTML = limitBanner(e);
  assert.match(box.querySelector(".cp-limit-title").textContent, /^Back (tomorrow )?at \d\d:\d\d$/);
  assert.equal(box.querySelector(".cp-limit-left").textContent, "in 1 h");
  assert.equal(box.querySelector(".cp-limit-why").textContent, "No account has room left.");
  assert.equal(box.querySelector(".cp-limit-turn").getAttribute("aria-checked"), "true");
  assert.ok(box.querySelector('[data-act="limit-snooze"]'), "the chat can still be left aside");
  svConvFlushAll();
  assert.equal(e.scroll.querySelectorAll(".sv-meta.sv-limit").length, 2);
});

test("a new try says why in common words and keeps the code for who points at it", () => {
  const e = seat();
  driver(e, "turn_started");
  for (const [code, why] of [[529, "the model has too many requests now"], [429, "too many requests at the same time"], [503, "the model service failed"], ["ECONNRESET", "the connection dropped"], ["something else", "something else"]]) {
    svEvent(e, { type: "system", subtype: "api_retry", attempt: 1, ...(typeof code === "number" ? { error_status: code } : { error: code }) });
    svConvFlushAll();
    const line = e.scroll.querySelector(".tl-retry .tl-why");
    assert.equal(line.textContent, `· ${why}`);
    assert.equal(line.title, String(code));
  }
});

test("a try that passes leaves no line in the conversation, and one that goes on shows until the answer comes", () => {
  document.body.classList.add("look-cell");
  const e = seat();
  const lines = () => (svConvFlushAll(), [...e.scroll.querySelectorAll(".tl-retry .tl-label")].map((el) => el.textContent));
  const tries = (attempt) => svEvent(e, { type: "system", subtype: "api_retry", attempt, max_retries: 10, error_status: 529 });
  svEvent(e, { type: "user", subtype: "say", images: [], message: { role: "user", content: [{ type: "text", text: "is it up?" }] } });
  driver(e, "turn_started");
  tries(1);
  tries(2);
  assert.deepEqual(lines(), []);
  svEvent(e, { type: "assistant", message: { content: [{ type: "tool_use", id: "r1", name: "Bash", input: { command: "ls" } }] } });
  assert.deepEqual(lines(), []);
  for (const attempt of [1, 2, 3, 4]) tries(attempt);
  assert.deepEqual(lines(), ["Trying again · 4 of 10"]);
  svEvent(e, { type: "assistant", message: { content: [{ type: "tool_use", id: "r2", name: "Bash", input: { command: "ls" } }] } });
  assert.deepEqual(lines(), []);
});

test("a connection that drops midway is work, also in a chat that started on an older version", () => {
  document.body.classList.add("look-cell");
  const e = seat();
  const dropped = (stop_reason) => svEvent(e, { type: "assistant", error: "server_error", message: { model: "<synthetic>", role: "assistant", stop_reason, content: [{ type: "text", text: "API Error: Connection lost mid-response. The response above may be incomplete." }] } });
  const kinds = () => e.conv.blocks.map((one) => one.kind);
  driver(e, "turn_started");
  dropped("tool_use");
  assert.deepEqual(kinds(), ["aside"]);
  dropped("stop_sequence");
  assert.deepEqual(kinds(), ["aside", "said"], "an error that ends the turn still reaches the person");
});

test("the speed switch says it in a sentence", () => {
  const e = seat();
  e.ws = { readyState: 1, send() {} };
  setSeatFast(e, true);
  setSeatFast(e, false);
  assert.deepEqual(said(e), ["Fast mode is on", "Fast mode is off"]);
});

test("no notice of the conversation look wears a colored edge", () => {
  const sheet = readFileSync(new URL("../assets/cell-chat.css", import.meta.url), "utf8");
  const rules = sheet.split("\n").filter((line) => /\.cp-ban|\.cp-toast|\.sv-meta/.test(line));
  assert.ok(rules.length > 10);
  for (const rule of rules) assert.doesNotMatch(rule, /border-(left|inline-start)/);
});
