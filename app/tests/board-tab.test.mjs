import { after, afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { app, state, until, views } from "./dom.mjs";

const answered = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const realFetch = globalThis.fetch;
globalThis.fetch = () => Promise.resolve(answered({ sessions: [], ok: true }));
window.hiveLink = { open: () => ({ send() {}, close() {} }) };
after(() => { globalThis.fetch = realFetch; });

const st = await state();
await views();
const { getStructured } = await app("chat-stretches");
const { boardMoved, boardOf, keepBoard } = await app("board-store");
const { boardKeys, paintBoard } = await app("board-tab");

let seq = 0;
let e = null;
let s = null;
let pane = null;
let sent = [];
let reply = () => ({ ok: true });

const ask = (id, state, more = {}) => ({ id, state, title: `Request ${id}`, words: `words ${id}`, at: 1700000000000 + id, cid: `c${id}`, uuid: "", note: "", proof: "", options: [], chat: "", log: [{ at: 1700000000000, what: "came" }], ...more });

const show = (items, rev = (boardOf(s.name)?.rev || 0) + 1) => {
  keepBoard(e, { on: true, rev, items });
  paintBoard(pane, s);
};

const cell = (key) => pane.querySelector(`.bd-cell[data-key="${key}"]:not(.gone)`);

const press = (within, act, more = "") => pane.querySelector(`${within} [data-bd="${act}"]${more}`).click();

beforeEach(() => {
  document.body.classList.add("look-cell", "no-motion");
  s = { name: `board-${++seq}`, where: "local", kind: "chat", structured: true, state: "working", title: "The orders screen", agent: "claude", cwd: "/tmp/board", trees: [] };
  st.data = { sessions: [s, { ...s, name: `${s.name}-helper`, title: "The report", by: s.name }], spawning: [], archived: [], pod: { up: false, name: "" } };
  e = getStructured(s);
  sent = [];
  reply = () => ({ ok: true, board: boardOf(s.name) });
  e.ws = { readyState: 1, close() {}, send(text) {
    const cmd = JSON.parse(text);
    sent.push(cmd);
    queueMicrotask(() => { const done = e.pending.get(cmd.cid); e.pending.delete(cmd.cid); done?.(reply(cmd)); });
  } };
  const tile = document.createElement("div");
  pane = document.createElement("div");
  tile.append(pane);
  document.body.append(tile);
});

afterEach(() => {
  pane.querySelector('[data-bd="view"][data-to="comb"]')?.click();
  pane.parentElement.remove();
  document.body.classList.remove("look-cell", "no-motion");
  st.data = null;
});

test("the comb puts the requests around who does them, and counts them by colour", () => {
  show([ask(1, "waiting", { note: "warn or block?" }), ask(2, "doing", { chat: `${s.name}-helper` }), ask(3, "queued")]);
  assert.equal(cell("r1").dataset.kind, "hot");
  assert.match(cell("r1").textContent, /Request 1.*warn or block\?/);
  assert.match(cell("chat:").textContent, /1 request/);
  assert.match(cell(`chat:${s.name}-helper`).textContent, /The report/);
  assert.deepEqual([...pane.querySelectorAll(".bd-legend b")].map((one) => one.textContent), ["1", "1", "1", "0"]);
});

test("a chat with a board and nothing on it says what will show up", () => {
  show([]);
  assert.match(pane.querySelector(".bd-list").textContent, /Nothing asked yet/);
  assert.equal(pane.querySelector(".bd").dataset.view, "list");
});

test("opening a request shows the person's words, and an option answers it as theirs", async () => {
  show([ask(1, "waiting", { note: "warn or block?", options: ["Warn", "Block"] })]);
  cell("r1").click();
  assert.match(pane.querySelector(".bd-pop .bd-quote").textContent, /words 1/);
  press(".bd-pop", "answer", '[data-at="1"]');
  await until(() => sent.some((one) => one.type === "say"), 2000);
  const said = sent.find((one) => one.type === "say");
  assert.equal(said.text, "Request 1: Block");
  assert.equal(said.about, 1);
  assert.equal(pane.querySelector(".bd-pop"), null);
});

test("Escape closes what is open and gives the place back to the request", () => {
  show([ask(1, "doing")]);
  cell("r1").click();
  const taken = [];
  pane.addEventListener("keydown", (event) => taken.push(boardKeys(event)));
  const escape = (from) => from.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  escape(pane.querySelector(".bd-pop .cell-ib"));
  assert.equal(pane.querySelector(".bd-pop"), null);
  assert.ok(document.activeElement === cell("r1"));
  escape(cell("r1"));
  assert.deepEqual(taken, [true, false]);
});

test("a mark on a message opens its request and takes the keyboard there, so Escape closes it", async () => {
  show([ask(1, "doing"), ask(2, "waiting", { note: "Which one?" })]);
  const said = document.createElement("div");
  said.className = "tile";
  said.dataset.name = s.name;
  said.innerHTML = '<div class="sv-scroll"><span class="bd-marks"><button data-id="2"></button></span></div>';
  document.body.append(said);
  said.querySelector("button").click();
  paintBoard(pane, s);
  await until(() => document.activeElement?.closest?.(".bd-pop"));
  assert.match(document.activeElement.closest(".bd-pop").textContent, /Request 2/);
  said.remove();
});

test("taking a request off can be undone", async () => {
  show([ask(1, "queued", { note: "later" })]);
  reply = (cmd) => ({ ok: true, board: { on: true, rev: 50 + sent.length, items: [ask(1, cmd.act === "drop" ? "dropped" : "queued", { note: "later" })] } });
  cell("r1").click();
  press(".bd-pop", "drop");
  await until(() => !pane.querySelector(".bd-toast").hidden, 2000);
  assert.deepEqual(sent.filter((one) => one.type === "board").map((one) => [one.act, one.id]), [["drop", 1]]);
  press(".bd-toast", "undo");
  await until(() => sent.filter((one) => one.type === "board").length === 2, 2000);
  assert.equal(sent.filter((one) => one.type === "board").at(-1).act, "back");
});

test("a request goes to another chat from its menu", async () => {
  show([ask(1, "doing")]);
  cell("r1").click();
  press(".bd-pop", "menu");
  assert.deepEqual([...pane.querySelectorAll(".bd-menu button")].map((one) => one.textContent), ["The report"]);
  press(".bd-menu", "move");
  await until(() => sent.some((one) => one.act === "move"), 2000);
  assert.equal(sent.find((one) => one.act === "move").chat, `${s.name}-helper`);
});

test("a move the Hive refused puts the request back where it was", async () => {
  show([ask(1, "doing")]);
  reply = () => ({ ok: false, error: "that request is not on the board any more" });
  cell("r1").click();
  press(".bd-pop", "menu");
  press(".bd-menu", "move");
  assert.ok(cell(`chat:${s.name}-helper`), "it goes at once, before the answer");
  await until(() => !pane.querySelector(".bd-toast").hidden, 2000);
  assert.match(pane.querySelector(".bd-toast").textContent, /did not take it/);
  assert.equal(cell(`chat:${s.name}-helper`), null);
});

test("the list has the same requests by what they need, and the choice is kept", () => {
  show([ask(1, "doing"), ask(2, "waiting", { note: "which one?" }), ask(3, "done", { proof: "ran it twice" })]);
  press(".bd-seg", "view", '[data-to="list"]');
  assert.deepEqual([...pane.querySelectorAll(".bd-list section")].map((one) => one.dataset.group), ["hot", "run", "done"]);
  assert.equal(localStorage.getItem("hive.board.view"), "list");
  press('[data-group="done"]', "open");
  assert.match(pane.querySelector(".bd-detail .bd-proof").textContent, /ran it twice/);
});

test("words of a request are text, never markup", () => {
  show([ask(1, "doing", { title: "<img src=x onerror=alert(1)>", words: "<b>bold</b>" })]);
  cell("r1").click();
  assert.equal(pane.querySelector(".bd-comb img, .bd-pop img, .bd-quote b"), null);
});

test("the bubble that asked carries the marks of its requests", () => {
  const block = { kind: "bubble", key: "k1", text: "two things", dataset: { cid: "c1" } };
  e.conv.blocks.push(block);
  show([ask(1, "done"), ask(2, "waiting", { cid: "c1" })]);
  assert.deepEqual(block.marks.map((one) => [one.id, one.kind, one.says]), [[1, "done", "Request 1: ready"], [2, "hot", "Request 2: it waits for you"]]);
});

test("news of the board is asked for once, and an old one is left alone", async () => {
  show([ask(1, "doing")], 7);
  let pulls = 0;
  const pull = async () => { pulls += 1; return { ok: true, board: { on: true, rev: 9, items: [ask(1, "done", { proof: "done" })] } }; };
  boardMoved(e, 7, pull);
  boardMoved(e, 8, pull);
  boardMoved(e, 9, pull);
  await until(() => boardOf(s.name).rev === 9, 2000);
  assert.equal(pulls, 1);
});
