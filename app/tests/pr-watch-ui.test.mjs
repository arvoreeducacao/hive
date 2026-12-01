import { after, test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";
import { readWake, wakeText } from "../assets/pr-wake.mjs";

const realFetch = globalThis.fetch;
const asked = [];
globalThis.fetch = async (url, init) => {
  asked.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null });
  return { ok: true, json: async () => ({ ok: true }) };
};
after(() => { globalThis.fetch = realFetch; });

await views();
const st = await state();
const rows = await app("timeline-rows");
const { watchBanner } = await app("pr-watch-strip");
const { paintDrawer } = await app("composer-drawer");
const { railViewModel } = await app("mirror");

const KEYS = ["acme/api-acme#4482", "acme/acme-infra#212", "acme/frontend-acme-nextjs#3130"];
const say = (text, vars) => (vars ? String(text).replace(/\{(\w+)\}/g, (whole, key) => (key in vars ? String(vars[key]) : whole)) : text);
const ask = (text, at) => ({ key: `k${at}`, kind: "bubble", body: text, text, at: String(at), dataset: {} });
const seatWith = (watch) => ({ name: "turmas", where: "local", state: "idle", kind: "chat", structured: true, title: "Turmas com total de alunos", ...(watch ? { watch } : {}) });

test("a wake-up from the watch is its own row with the events, and any other note from the hive stays a message", () => {
  const woke = wakeText([
    { key: KEYS[0], kind: "check-failed", detail: "test" },
    { key: KEYS[2], kind: "comment", detail: 'marina-lima: "a coluna de total pode ir para a direita?"' }
  ], 2, 12);
  const out = rows.deriveTimelineRows([{ ...ask(woke, 1000), wake: readWake(woke) }, ask("[hive] You were parked and the hive woke you.", 2000)], { say, busy: false });
  const [first, second] = out.filter((row) => row.block?.kind === "bubble");
  assert.deepEqual(first.wake.events.map((one) => `${one.key} ${one.kind}`), [`${KEYS[0]} check-failed`, `${KEYS[2]} comment`]);
  assert.equal(first.wake.wakes, 2);
  assert.equal(second.wake, undefined);
});

test("the strip over the composer says what the chat watches, how often it woke and offers Stop", () => {
  st.data = { sessions: [seatWith({ keys: KEYS, wakes: 4, cap: 12, since: 1 })], spawning: [], archived: [], pod: { up: false, name: "" } };
  const host = document.createElement("div");
  host.innerHTML = '<div class="sv-drawer"></div>';
  const strip = document.createElement("div");
  strip.innerHTML = watchBanner({ name: "turmas" });
  assert.match(strip.querySelector(".cp-bstrong").textContent, /^Watching 3 PRs$/);
  assert.equal(strip.querySelector(".cp-watch-list").textContent, "api-acme#4482, acme-infra#212, frontend-acme-nextjs#3130");
  assert.equal(strip.querySelector(".cp-watch-woke").textContent, "woke 4 times");
  assert.match(strip.querySelector(".cp-watch-woke").title, /12/);
  assert.equal(strip.querySelector('[data-act="watch-stop"]').textContent, "Stop");
  st.data.sessions = [seatWith({ keys: [KEYS[0]], wakes: 0, cap: 12, since: 1 })];
  strip.innerHTML = watchBanner({ name: "turmas" });
  assert.equal(strip.querySelector(".cp-bstrong").textContent, "Watching api-acme#4482");
  assert.equal(strip.querySelector(".cp-watch-woke"), null, "no wake yet, nothing to count");
  assert.equal(watchBanner({ name: "turmas", ask: { id: "q1" } }), "", "a question in the drawer comes first");
  st.data.sessions = [seatWith(null)];
  assert.equal(watchBanner({ name: "turmas" }), "");
});

test("Stop asks the hive to stop watching this chat and the strip goes away", async () => {
  st.data = { sessions: [seatWith({ keys: KEYS, wakes: 1, cap: 12, since: 1 })], spawning: [], archived: [], pod: { up: false, name: "" } };
  const host = document.createElement("div");
  host.innerHTML = '<div class="sv-drawer"></div><form class="sv-composer"></form>';
  document.body.appendChild(host);
  const e = { name: "turmas", host, box: {} };
  paintDrawer(e);
  host.querySelector('[data-act="watch-stop"]').click();
  for (let n = 0; n < 5; n += 1) await new Promise((done) => setTimeout(done, 5));
  const stop = asked.find((one) => one.url === "/api/pr-watch/stop");
  assert.deepEqual(stop.body, { name: "turmas" });
  assert.equal(st.data.sessions[0].watch, undefined);
  host.remove();
});

test("the chat's row on the rail carries the eye while it watches", () => {
  st.data = { sessions: [seatWith({ keys: KEYS, wakes: 0, cap: 12, since: 1 })], spawning: [], archived: [], pod: { up: false, name: "" } };
  st.spaces = [{ id: "w0", name: "" }];
  st.space = "w0";
  st.blocks = [{ id: "b0", ws: "w0", keys: ["turmas"] }];
  st.block = 0;
  document.body.classList.add("experience-raycast");
  const watching = JSON.stringify(railViewModel());
  st.data.sessions = [seatWith(null)];
  const idle = JSON.stringify(railViewModel());
  document.body.classList.remove("experience-raycast");
  assert.match(watching, /"watch":\{"say":"Watching 3 PRs"\}/);
  assert.doesNotMatch(idle, /"watch":\{/);
});
