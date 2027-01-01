import { test } from "node:test";
import assert from "node:assert/strict";
import { app, views } from "./dom.mjs";

await views();
const { svEvent } = await app("chat-and-panes");
const { getStructured, svEarlierBar } = await app("chat-stretches");
const { hitWidth, indexFromPointer, minimapItems, plainText, railHeight, readingIndex, topPercent } = await app("chat-minimap");

let seats = 0;
const seat = () => {
  const e = getStructured({ name: `minimap-${++seats}`, where: "local", agent: "claude" });
  document.body.appendChild(e.host);
  return e;
};

let seq = 0;
const ask = (text) => ({ type: "user", seq: ++seq, message: { content: [{ type: "text", text }] } });
const answer = (text) => ({ type: "assistant", seq: ++seq, message: { content: [{ type: "text", text }] } });
const talk = (e, from, to) => { for (let i = from; i < to; i++) { svEvent(e, ask(`pergunta ${i}`)); svEvent(e, answer(`resposta ${i}`)); } };

const settled = () => new Promise((done) => setTimeout(done, 60));

test("one strip per question, previewed with the last answer of its turn", () => {
  const blocks = [
    { key: "a", kind: "said", parts: ["<p>antes de tudo</p>"] },
    { key: "q1", kind: "bubble", body: "<p>primeira</p>" },
    { key: "s1", kind: "said", parts: ["<p>vou olhar</p>"] },
    { key: "t1", kind: "tool" },
    { key: "s2", kind: "said", parts: ["<p>pronto</p>"] },
    { key: "q2", kind: "bubble", body: "<p>segunda</p>" }
  ];
  const items = minimapItems(blocks);
  assert.deepEqual(items.map((one) => one.key), ["q1", "q2"]);
  assert.equal(items[0].answer.key, "s2");
  assert.equal(items[1].answer, null);
});

test("in the conversation look only what the person wrote gets a strip", () => {
  const blocks = [
    { key: "q1", kind: "bubble", text: "primeira", body: "<p>primeira</p>" },
    { key: "s1", kind: "said", parts: ["<p>vou olhar</p>"] },
    { key: "p1", kind: "bubble", peer: true, text: "terminei", body: "<p>terminei</p>" },
    { key: "w1", kind: "bubble", wake: { events: [] }, text: "", body: "" },
    { key: "h1", kind: "bubble", text: "[hive] message from seat outro", body: "<p>recado</p>" },
    { key: "s2", kind: "said", parts: ["<p>pronto</p>"] },
    { key: "q2", kind: "bubble", text: "segunda", body: "<p>segunda</p>" }
  ];
  const items = minimapItems(blocks, true);
  assert.deepEqual(items.map((one) => one.key), ["q1", "q2"]);
  assert.equal(items[0].answer.key, "s2", "the answer to a notice still belongs to the question before it");
  assert.equal(minimapItems(blocks).length, 5, "the classic look keeps a strip for each");
});

test("changing the look draws the marks again without waiting for the next message", async () => {
  const e = seat();
  talk(e, 0, 3);
  svEvent(e, { ...ask("terminei"), subtype: "say", from: "outro" });
  await settled();
  const strips = () => e.host.querySelectorAll(".sv-mm-strip").length;
  assert.equal(strips(), 4);
  document.body.classList.add("look-cell");
  document.dispatchEvent(new CustomEvent("hive:look", { detail: "cell" }));
  await settled();
  const inTheLook = strips();
  document.body.classList.remove("look-cell");
  document.dispatchEvent(new CustomEvent("hive:look", { detail: "" }));
  await settled();
  assert.equal(inTheLook, 3);
  assert.equal(strips(), 4);
});

test("the rail is laid out with T3's numbers", () => {
  assert.equal(topPercent(0, 5), 0);
  assert.equal(topPercent(4, 5), 100);
  assert.equal(topPercent(2, 5), 50);
  assert.equal(topPercent(0, 1), 0);
  assert.equal(railHeight(2), "min(8px, calc(100vh - 18rem))");
  assert.equal(railHeight(40), "min(312px, calc(100vh - 18rem))");
  assert.equal(indexFromPointer({ count: 5, top: 100, height: 40, y: 100 }), 0);
  assert.equal(indexFromPointer({ count: 5, top: 100, height: 40, y: 121 }), 2);
  assert.equal(indexFromPointer({ count: 5, top: 100, height: 40, y: 400 }), 4);
  assert.equal(indexFromPointer({ count: 0, top: 0, height: 40, y: 10 }), null);
  assert.equal(hitWidth(240), 40, "never wider than 40px");
  assert.equal(hitWidth(30), 18);
  assert.equal(hitWidth(8), 0, "a chat with no room on its left takes no clicks");
});

test("the preview is plain text on one line, without the buttons a block carries", () => {
  const said = { kind: "said", parts: ["<h2>Título</h2><p>um\n  parágrafo</p>", `<div class="md-codebox"><pre><code>npm ci</code></pre><button type="button">copy</button></div>`] };
  assert.equal(plainText(said), "Título um parágrafo npm ci");
  assert.equal(plainText({ kind: "bubble", body: "" }), null);
  assert.equal(plainText(null), null);
  assert.equal(plainText({ kind: "said", parts: [`<p>${"a".repeat(4000)}</p>`] }).length, 1500);
});

test("the turn being read is the first question on screen, or the one above it when none shows", () => {
  const items = [{ key: "q1" }, { key: "q2" }, { key: "q3" }];
  const at = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom }) });
  const view = { top: 0, bottom: 500 };
  assert.equal(readingIndex(items, new Map([["q1", at(-900, -850)], ["q2", at(100, 150)], ["q3", at(700, 750)]]), view), 1);
  assert.equal(readingIndex(items, new Map([["q1", at(-900, -850)], ["q2", at(-400, -350)], ["q3", at(700, 750)]]), view), 1, "reading the answer of the second question");
  assert.equal(readingIndex(items, new Map([["q3", at(100, 150)]]), view), 2, "questions folded away are above the screen");
  assert.equal(readingIndex([], new Map(), view), null);
});

test("a chat with fewer than two questions has no minimap", async () => {
  const e = seat();
  talk(e, 0, 1);
  await settled();
  assert.equal(e.minimap.box.hidden, true);
  talk(e, 1, 2);
  await settled();
  assert.equal(e.minimap.box.hidden, false);
  assert.equal(e.minimap.box.querySelectorAll(".sv-mm-strip").length, 2);
});

test("the strips follow the questions held in memory, the folded ones included", async () => {
  const e = seat();
  talk(e, 0, 6);
  svEarlierBar(e, null);
  e.earlier.more = false;
  e.conv.shownFrom = e.conv.blocks.filter((one) => one.kind === "bubble")[4].key;
  talk(e, 6, 7);
  await settled();
  assert.equal(e.minimap.box.querySelectorAll(".sv-mm-strip").length, 7);
});

test("choosing a folded question paints from its turn and leaves the bottom", async () => {
  const e = seat();
  talk(e, 0, 6);
  svEarlierBar(e, null);
  e.earlier.more = false;
  const questions = e.conv.blocks.filter((one) => one.kind === "bubble");
  e.conv.shownFrom = questions[4].key;
  await settled();
  const hit = e.minimap.box.querySelector(".sv-mm-hit");
  hit.dispatchEvent(new Event("focus"));
  for (let i = 0; i < 4; i++) hit.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
  hit.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
  hit.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  assert.equal(e.minimap.box.querySelector(".sv-mm-ask").textContent, "pergunta 1");
  assert.match(hit.getAttribute("aria-label"), /^Jump to message: pergunta 1$/);
  hit.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  assert.equal(e.conv.shownFrom, questions[1].key);
  assert.equal(e.atBottom, false);
});

test("the previous and next buttons say what they do", () => {
  const e = seat();
  const [prev, next] = e.minimap.box.querySelectorAll(".sv-mm-nav button");
  assert.equal(prev.getAttribute("aria-label"), "Previous turn");
  assert.equal(next.getAttribute("aria-label"), "Next turn");
});
