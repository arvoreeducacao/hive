import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { $, DEFAULT_KEYS } = await app("core");
const { closeSeat } = await app("tiles");
const { pull } = await app("focus-navigation");

window.hiveLink = { open: () => ({ send() {}, close() {} }) };

const posts = [];
let listed = [];
let answerKill = null;

const was = globalThis.fetch;
const answer = (value) => ({ ok: true, json: async () => value, text: async () => JSON.stringify(value) });

globalThis.fetch = async (url, init) => {
  posts.push({ url, body: init?.body ? JSON.parse(init.body) : null });
  if (String(url).startsWith("/api/hive")) return answer({ sessions: listed.map((s) => ({ ...s })), spawning: [], archived: [], pod: { up: false, name: "" } });
  if (url === "/api/seat/leftovers") return answer({ processes: [], worktrees: [] });
  if (url === "/api/kill") return new Promise((done) => { answerKill = (value) => done(answer(value)); });
  return answer({});
};
test.after(() => { globalThis.fetch = was; });

const settle = async () => { for (let i = 0; i < 4; i++) await new Promise((done) => setImmediate(done)); };

const seat = (name) => ({ name, title: name, where: "local", state: "idle", kind: "chat" });

function hive(sessions) {
  st.LIMIT = 4;
  st.data = { sessions, spawning: [], archived: [], pod: { up: false, name: "" } };
  st.spaces = [{ id: "w0", name: "" }];
  st.space = "w0";
  st.blocks = [{ id: "b0", ws: "w0", label: "", manual: true, keys: sessions.map((s) => s.name) }];
  st.block = 0;
  st.focus = 0;
  st.open = null;
  st.seatsKnown = true;
  st.keys = { ...DEFAULT_KEYS };
  listed = sessions.map((s) => ({ ...s }));
  posts.length = 0;
  answerKill = null;
  $("confirm").classList.remove("on");
}

const shown = () => st.data.sessions.map((s) => s.name).sort();

const kills = () => posts.filter((p) => p.url === "/api/kill").map((p) => p.body.name);

async function closeAndConfirm(s) {
  const closing = closeSeat(s);
  await settle();
  assert.equal($("confirm").classList.contains("on"), true);
  document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  await settle();
  return { closing };
}

test("the tile leaves on the yes, before the server answers, and a poll in the meantime does not bring it back", async () => {
  hive([seat("one"), seat("two")]);
  const { closing } = await closeAndConfirm(seat("two"));
  assert.deepEqual(kills(), ["two"]);
  assert.ok(answerKill, "the close is still waiting on the server");
  assert.deepEqual(shown(), ["one"]);
  assert.deepEqual([...st.blocks[0].keys], ["one"]);
  await pull();
  assert.deepEqual(shown(), ["one"], "a poll that still lists the chat put the tile back");
  listed = [seat("one")];
  answerKill({ ok: true });
  await closing;
  assert.deepEqual(shown(), ["one"]);
  listed = [seat("one"), seat("two")];
  await pull();
  assert.deepEqual(shown(), ["one", "two"], "a chat opened later under the same name stayed hidden");
});

test("a poll that lands after the close but still lists the chat keeps it hidden until a poll drops it", async () => {
  hive([seat("one"), seat("two")]);
  const { closing } = await closeAndConfirm(seat("two"));
  answerKill({ ok: true });
  await closing;
  assert.deepEqual(shown(), ["one"]);
  listed = [seat("one")];
  await pull();
  listed = [seat("one"), seat("two")];
  await pull();
  assert.deepEqual(shown(), ["one", "two"]);
});

test("a close the server refuses puts the tile back in its slot, painted, and says why", async () => {
  hive([seat("one"), seat("two"), seat("three")]);
  await pull();
  assert.ok(document.querySelector('.tile[data-name="two"]'), "the tile was never painted before the close");
  const { closing } = await closeAndConfirm(seat("two"));
  assert.deepEqual(shown(), ["one", "three"]);
  assert.equal(document.querySelector('.tile[data-name="two"]'), null);
  answerKill({ error: "two would not close" });
  await closing;
  await settle();
  assert.deepEqual(shown(), ["one", "three", "two"]);
  assert.deepEqual([...st.blocks[0].keys], ["one", "two", "three"], "the refused chat lost its place in the block");
  assert.ok(document.querySelector('.tile[data-name="two"]'), "the same poll as before the close skipped the paint, so the tile stayed off");
  assert.match($("c-text").textContent, /two would not close/);
});

test("a refused chat whose block filled up during the close lands where the layout has room, never over the limit", async () => {
  hive([seat("one"), seat("two")]);
  st.LIMIT = 2;
  const { closing } = await closeAndConfirm(seat("two"));
  st.blocks[0].keys.push("three");
  st.data = { ...st.data, sessions: [...st.data.sessions, seat("three")] };
  listed = [seat("one"), seat("two"), seat("three")];
  answerKill({ error: "two would not close" });
  await closing;
  await settle();
  assert.ok(st.blocks.every((b) => b.keys.length <= st.LIMIT), "a block went over its limit");
  assert.deepEqual([...st.blocks[0].keys], ["one", "three"]);
  assert.ok(st.blocks.some((b) => b.keys.includes("two")), "the refused chat has no place on the screen");
});

test("a closed chat the server still lists after 10 s shows again, so a reused name is never hidden for good", async () => {
  hive([seat("one"), seat("two")]);
  const { closing } = await closeAndConfirm(seat("two"));
  answerKill({ ok: true });
  await closing;
  await pull();
  assert.deepEqual(shown(), ["one"]);
  const realNow = Date.now;
  Date.now = () => realNow() + 11000;
  try {
    await pull();
  } finally {
    Date.now = realNow;
  }
  assert.deepEqual(shown(), ["one", "two"]);
});

test("the server answers once the window is gone and leaves the stray processes to stop on their own time", () => {
  const server = readFileSync(new URL("../server.mjs", import.meta.url), "utf8");
  const start = server.indexOf("async function killSeatWindow(");
  const body = server.slice(start, server.indexOf("\n}\n", start));
  assert.match(body, /killSeatWindow\(name, where, \{ reapLater = false \} = \{\}\)/);
  assert.match(body, /const reaped = reapSeatLeftovers\(name\)/);
  assert.match(body, /if \(!reapLater \|\| erasesItsFolder\) await reaped;/, "an anonymous chat erases its folder, so it must wait for its processes");
  assert.ok(body.indexOf("windowGone(name)") < body.indexOf("reapSeatLeftovers(name)"), "the stray processes are stopped only after the window is gone");
});

test("closing the seat that holds the keyboard lets go of it, so the other tiles do not stay dimmed", async () => {
  hive([{ ...seat("typed-shell"), kind: "shell" }, seat("other-chat")]);
  await pull();
  st.typing = "typed-shell";
  await pull();
  const { closing } = await closeAndConfirm({ ...seat("typed-shell"), kind: "shell" });
  assert.equal(st.typing, null, "the closed seat kept the keyboard");
  assert.equal(document.body.classList.contains("typing-on"), false, "the body stayed in typing mode, which dims every other tile");
  answerKill({ ok: true });
  await closing;
  assert.equal(document.body.classList.contains("typing-on"), false);
});
