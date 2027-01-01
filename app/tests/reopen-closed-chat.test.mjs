import test from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { $, ACTION_GROUPS, ACTION_NAMES, CTRL_KEYS, DEFAULT_CHORDS, DEFAULT_KEYS, IS_MAC, MAC_KEYS } = await app("core");
const { applyBindings } = await app("shared");
const { whichAction } = await app("brand-face");
const { closeSeat } = await app("tiles");
const { pull } = await app("focus-navigation");
const { reopenClosedChat } = await app("chat-shortcuts");
const { dismissHud } = await app("hud");
await app("themes");
await app("hold-numbers");

window.hiveLink = { open: () => ({ send() {}, close() {} }) };

const posts = [];
let listed = [];
let answers = [];
let holdKill = null;

const was = globalThis.fetch;
const answer = (value) => ({ ok: true, json: async () => value, text: async () => JSON.stringify(value) });

globalThis.fetch = async (url) => {
  posts.push(String(url));
  if (String(url).startsWith("/api/hive")) return answer({ sessions: listed.map((s) => ({ ...s })), spawning: [], archived: [], pod: { up: false, name: "" } });
  if (url === "/api/seat/leftovers") return answer({ processes: [], worktrees: [] });
  if (url === "/api/kill") return holdKill ? new Promise((done) => { holdKill = () => done(answer({ ok: true })); }) : answer({ ok: true });
  if (url === "/api/seat/reopen") {
    const said = answers.shift() || { ok: true, none: true };
    if (said.name) listed = [...listed, seat(said.name)];
    return answer(said);
  }
  return answer({});
};
test.after(() => { globalThis.fetch = was; });

const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((done) => setImmediate(done)); };

const seat = (name) => ({ name, title: name, where: "local", state: "idle", kind: "chat" });

async function hive(names, { focus = 0 } = {}) {
  st.LIMIT = 4;
  listed = names.map(seat);
  st.data = { sessions: names.map(seat), spawning: [], archived: [], pod: { up: false, name: "" } };
  st.blocks = [{ id: "b0", label: "", manual: true, keys: [...names] }];
  st.block = 0;
  st.focus = focus;
  st.open = null;
  st.seatsKnown = true;
  st.typing = null;
  st.pending = false;
  st.leader = null;
  st.chords = {};
  st.keys = { ...DEFAULT_KEYS };
  st.explicitKeys = new Set();
  st.capturing = null;
  st.tourAt = -1;
  answers = [];
  holdKill = null;
  dismissHud();
  $("confirm").classList.remove("on");
  await pull();
  posts.length = 0;
}

const reopens = () => posts.filter((url) => url === "/api/seat/reopen").length;

const chord = (extra = {}) => {
  const ev = new window.KeyboardEvent("keydown", { key: "T", code: "KeyT", shiftKey: true, ctrlKey: !IS_MAC, metaKey: IS_MAC, bubbles: true, cancelable: true, ...extra });
  (document.activeElement || document).dispatchEvent(ev);
  return ev;
};

async function closeAndConfirm(name) {
  const closing = closeSeat(seat(name));
  await settle();
  document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  await settle();
  return closing;
}

test("the browser's own keys reopen a chat: ⇧⌘T on the Mac, Ctrl+Shift+T on Linux and Windows", async () => {
  assert.deepEqual(MAC_KEYS.reopenChat, { meta: true, shift: true, code: "KeyT" });
  assert.deepEqual(CTRL_KEYS.reopenChat, { ctrl: true, shift: true, code: "KeyT" });
  assert.equal(DEFAULT_CHORDS.reopenChat, "shift+x");
  assert.equal(ACTION_NAMES.reopenChat, "Reopen closed chat");
  assert.ok(ACTION_GROUPS.some(([id, , actions]) => id === "chats" && actions.includes("reopenChat")));
  await hive(["one"]);
  for (const [keys, mods] of [[MAC_KEYS, { metaKey: true }], [CTRL_KEYS, { ctrlKey: true }]]) {
    st.keys = { ...keys };
    assert.equal(whichAction(new window.KeyboardEvent("keydown", { code: "KeyT", shiftKey: true, ...mods })).action, "reopenChat");
    assert.equal(whichAction(new window.KeyboardEvent("keydown", { code: "KeyT", ...mods })).action, "term", "the new terminal lost its key");
  }
});

test("whoever gave these keys to another action keeps them", async () => {
  await hive(["one"]);
  const mine = IS_MAC ? "shift+meta+t" : "ctrl+shift+t";
  assert.deepEqual(applyBindings({ themes: mine }), []);
  assert.equal(st.keys.reopenChat, null);
  applyBindings({});
});

test("the chat comes back where it was, and gets the focus", async () => {
  await hive(["one", "two", "three"], { focus: 1 });
  listed = [seat("one"), seat("three")];
  await closeAndConfirm("two");
  assert.deepEqual([...st.blocks[0].keys], ["one", "three"]);
  answers = [{ ok: true, name: "two", was: "two", title: "two" }];
  assert.equal(chord().defaultPrevented, true);
  await settle();
  assert.equal(reopens(), 1);
  assert.deepEqual([...st.blocks[0].keys], ["one", "two", "three"]);
  assert.equal(st.blocks[st.block].keys[st.focus], "two");
});

test("a chat closed a moment ago is not still hidden when it comes back", async () => {
  await hive(["one", "two"], { focus: 1 });
  await closeAndConfirm("two");
  assert.equal(listed.some((one) => one.name === "two"), true, "the server still lists it in this test, as it may for a moment");
  listed = [seat("one")];
  answers = [{ ok: true, name: "two", was: "two", title: "two" }];
  await reopenClosedChat();
  assert.deepEqual(st.data.sessions.map((one) => one.name).sort(), ["one", "two"]);
});

test("pressed while the close is still on its way, it waits for that close instead of bringing an older chat", async () => {
  await hive(["one", "two"], { focus: 1 });
  holdKill = () => {};
  const closing = closeAndConfirm("two");
  await settle();
  answers = [{ ok: true, name: "two", was: "two", title: "two" }];
  chord();
  await settle();
  assert.equal(reopens(), 0, "the server was asked before it knew the chat was closed");
  listed = [seat("one")];
  holdKill();
  await closing;
  await settle();
  assert.equal(reopens(), 1);
  assert.ok(st.data.sessions.some((one) => one.name === "two"));
});

test("it answers while the person types in another chat, and holding the keys down reopens only one", async () => {
  await hive(["one"]);
  st.typing = "one";
  const first = chord();
  assert.equal(first.defaultPrevented, true);
  for (let i = 0; i < 5; i++) chord({ repeat: true });
  await settle();
  assert.equal(reopens(), 1);
  st.typing = null;
  chord({ repeat: true });
  await settle();
  assert.equal(reopens(), 1);
});

test("a key the terminal needs stays with the terminal", async () => {
  await hive(["one"]);
  st.keys = { ...DEFAULT_KEYS, term: null, reopenChat: { ctrl: true, code: "KeyT" } };
  st.typing = "one";
  chord({ ctrlKey: true, metaKey: false, shiftKey: false });
  await settle();
  assert.equal(reopens(), 0);
});

test("with nothing left to reopen, or a chat that will not come back, it says so", async () => {
  await hive(["one"]);
  await reopenClosedChat();
  assert.match($("hud").textContent, /No closed chat to reopen/);
  answers = [{ error: "tmux refused", title: "Stuck chat" }];
  await reopenClosedChat();
  assert.match($("hud").textContent, /Could not reopen “Stuck chat” — tmux refused/);
});
