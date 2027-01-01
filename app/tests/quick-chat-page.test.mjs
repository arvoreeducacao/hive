import { test, after } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";
import { FONT_DEFAULTS } from "../lib/config.mjs";
import { PT_BR } from "../assets/i18n.mjs";

Object.defineProperty(navigator, "userAgent", { value: `${navigator.userAgent} Electron/30.0.0`, configurable: true });
window.hiveLink = { open: () => ({ send() {}, close() {} }) };

const told = [];
const answers = new Map();
const opened = [];
let taken = "";
window.hiveQuickChat = {
  tell: async (said) => {
    told.push(said);
    return { taken: said.key ? taken : "" };
  },
  open: () => opened.push(true),
  answer: (id, said) => answers.set(id, said)
};

const seat = (name) => ({ name, title: name, where: "local", state: "idle", kind: "chat", raw: "idle" });
const answered = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const realFetch = globalThis.fetch;
const spawned = [];
let spawnSays = { ok: true, id: "n1", name: "reading-plan" };
globalThis.fetch = async (where, init) => {
  const path = String(where);
  if (path.startsWith("/api/spawn")) {
    spawned.push(JSON.parse(init.body));
    return { ...answered(spawnSays), ok: !!spawnSays.ok, status: spawnSays.ok ? 200 : 500 };
  }
  if (path.startsWith("/api/hive")) return answered({ sessions: [seat("library")], spawning: [], archived: [], pod: { up: false, name: "" } });
  if (path.startsWith("/api/config")) return answered({ config: { font: FONT_DEFAULTS, keys: {} }, defaults: { font: FONT_DEFAULTS } });
  return answered({});
};
after(() => { globalThis.fetch = realFetch; });

const st = await state();
await views();
const { DEFAULT_KEYS, MAC_KEYS, CTRL_KEYS } = await app("core");
const { bootSolid } = await app("shared");
const { reloadConfig } = await app("brand-face");
const { drafts, openDraft } = await app("draft-seat");
const { paintKeys, keysGridModel } = await app("leader-key");
const { quickChatNote, takeQuickChat, tellQuickChat } = await app("quick-chat");
await app("themes");
await app("hold-numbers");

bootSolid();

const settle = () => new Promise((done) => setTimeout(done, 20));

function hive() {
  st.LIMIT = 6;
  st.data = { sessions: [seat("library")], spawning: [], archived: [], pod: { up: false, name: "" } };
  st.blocks = [{ id: "b0", label: "", manual: true, keys: ["library"] }];
  st.block = 0;
  st.focus = 0;
  st.open = null;
  st.seatsKnown = true;
  st.capturing = null;
  st.leader = null;
  st.chords = {};
  st.keys = { ...DEFAULT_KEYS, quickChat: { ...MAC_KEYS.quickChat } };
}

await reloadConfig();
await settle();

test("the shortcut belongs to the Mac app, and has no default anywhere else", () => {
  assert.deepEqual(MAC_KEYS.quickChat, { ctrl: true, shift: true, code: "Space" });
  assert.equal(CTRL_KEYS.quickChat, null);
});

test("the page hands over the key and the face, and lets the key go while a shortcut is being picked", async () => {
  hive();
  await tellQuickChat({ again: true });
  assert.deepEqual(told.at(-1).key, { code: "Space", meta: false, ctrl: true, alt: false, shift: true });
  assert.equal(typeof told.at(-1).face.model.name, "string");
  const before = told.length;
  await tellQuickChat();
  assert.equal(told.length, before, "nothing changed, nothing is said");
  st.capturing = "newChat";
  await tellQuickChat();
  assert.equal(told.at(-1).key, null);
  st.capturing = null;
  st.keys.quickChat = null;
  await tellQuickChat({ again: true });
  assert.equal(told.at(-1).key, null);
});

test("the row of the shortcut says who else uses it", async () => {
  hive();
  const note = () => keysGridModel().groups.flatMap((group) => group.rows).find((row) => row.action === "quickChat").note;
  for (const [who, says] of [["app", /^Another app already uses/], ["system", /^macOS already uses/], ["unfit", /does not work from other apps/], ["shared", /^Another app also answers/], ["", /^$/]]) {
    taken = who;
    await tellQuickChat({ again: true });
    assert.match(note(), says);
  }
  taken = "app";
  await tellQuickChat({ again: true });
  st.keys.quickChat = null;
  assert.equal(quickChatNote(), "", "with no shortcut there is nothing to say");
  taken = "";
});

test("a combination that never arrives is another app's, and the row says so while it waits", () => {
  hive();
  const press = (type, key, more) => window.dispatchEvent(new KeyboardEvent(type, { key, code: key, cancelable: true, ...more }));
  st.capturing = "quickChat";
  press("keydown", "Shift", { shiftKey: true });
  press("keyup", "Shift");
  assert.equal(quickChatNote(), "", "shift alone starts no shortcut");
  press("keydown", "Control", { ctrlKey: true });
  press("keydown", "Shift", { ctrlKey: true, shiftKey: true });
  window.dispatchEvent(new Event("blur"));
  assert.match(quickChatNote(), /^Only ⌃⇧ reached the Hive/);
  press("keydown", "Alt", { altKey: true });
  assert.equal(quickChatNote(), "", "the next try starts clean");
  st.capturing = "newChat";
  press("keyup", "Alt");
  assert.equal(quickChatNote(), "");
  st.capturing = null;
});

test("every word of the row and of the field has its Portuguese", () => {
  for (const said of ["New chat from any app", "Started in the background", "The Hive did not answer. Your text is still here.", "Another app also answers {key}. Pick another shortcut if they get in the way."]) assert.ok(PT_BR[said], said);
});

test("what comes from the field opens a chat with the text and the files", async () => {
  hive();
  await takeQuickChat({ id: 1, text: "Compare the plan with the board", files: [{ path: "/tmp/plan.pdf", name: "plan.pdf", type: "application/pdf", size: 1200, kind: "file" }, { path: "/tmp/board.png", name: "board.png", type: "image/png", size: 900, kind: "image" }] });
  assert.deepEqual(answers.get(1), { ok: true });
  assert.match(spawned.at(-1).prompt, /^Compare the plan with the board .*@\/tmp\/plan\.pdf/);
  assert.deepEqual(spawned.at(-1).images, ["/tmp/board.png"]);
  assert.equal(st.blocks[st.block].keys[st.focus], "job:n1", "the person lands on the chat that started");
});

test("a half-written new chat is never overwritten, and a background one does not move the person", async () => {
  hive();
  const mine = openDraft();
  const box = mine.e.host.querySelector("textarea");
  box.value = "half of an idea";
  box.dispatchEvent(new Event("input"));
  const { open, block, focus } = st;
  await takeQuickChat({ id: 2, text: "Something else", behind: true });
  assert.deepEqual(answers.get(2), { ok: true });
  assert.equal(spawned.at(-1).prompt, "Something else");
  assert.deepEqual([st.open, st.block, st.focus], [open, block, focus]);
  await takeQuickChat({ id: 3, text: "And another" });
  assert.equal(spawned.at(-1).prompt, "And another");
  assert.equal(drafts.get(mine.id)?.e.host.querySelector("textarea").value, "half of an idea");
});

test("a chat that does not open says why, and leaves no empty draft behind", async () => {
  hive();
  const before = drafts.size;
  spawnSays = { ok: false, error: "no room for one more" };
  await takeQuickChat({ id: 4, text: "One more", behind: true });
  assert.deepEqual(answers.get(4), { ok: false, kept: false, error: "no room for one more" });
  assert.equal(drafts.size, before);
  await takeQuickChat({ id: 5, text: "One more, in front" });
  spawnSays = { ok: true, id: "n1", name: "reading-plan" };
  assert.deepEqual(answers.get(5), { ok: false, kept: true, error: "no room for one more" });
  assert.ok([...drafts.values()].some((one) => one.e.host.querySelector("textarea").value === "One more, in front"), "the window keeps the text");
});
