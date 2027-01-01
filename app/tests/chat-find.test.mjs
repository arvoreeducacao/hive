import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { app, until, views } from "./dom.mjs";

await views();
const { svEvent } = await app("chat-and-panes");
const { getStructured, svEarlierBar, svLoadWhole, svRevealBlock } = await app("chat-stretches");
const { svConvShown } = await app("conversation-model");
const { DEFAULT_KEYS, ACTIONS } = await app("core");
const { closeChatFind, dropFor, findCount, findMatches, findOffsets, findRanges, firstHitFrom, nearestHit, openChatFind, stepFind } = await app("chat-find");

let seats = 0;
const seat = () => {
  const e = getStructured({ name: `find-${++seats}`, where: "local", agent: "claude" });
  document.body.appendChild(e.host);
  return e;
};

let seq = 0;
const ask = (text) => ({ type: "user", seq: ++seq, message: { content: [{ type: "text", text }] } });
const answer = (text) => ({ type: "assistant", seq: ++seq, message: { content: [{ type: "text", text }] } });
const turns = (from, to) => Array.from({ length: to - from }, (_, at) => [ask(`pergunta ${from + at}`), answer(`resposta ${from + at}`)]).flat();

test("the bar steps under a match it would cover, and stays home for the others", () => {
  const bar = { top: 60, bottom: 104, left: 600, right: 920 };
  assert.equal(dropFor(bar, { top: 70, bottom: 92, left: 640, right: 690 }), 40);
  assert.equal(dropFor(bar, { top: 70, bottom: 92, left: 80, right: 130 }), 0);
  assert.equal(dropFor(bar, { top: 200, bottom: 222, left: 640, right: 690 }), 0);
});

test("a match folds case and never overlaps itself", () => {
  assert.deepEqual(findOffsets("Deploy, deploy, DEPLOY", "deploy"), [0, 8, 16]);
  assert.deepEqual(findOffsets("aaaa", "aa"), [0, 2]);
  assert.deepEqual(findOffsets("ΣΟΦΟΣ", "σοφος"), [0]);
  assert.deepEqual(findOffsets("anything", ""), []);
});

test("the count steps around both ends and reads like T3's", () => {
  assert.equal(stepFind(0, 3, -1), 2);
  assert.equal(stepFind(2, 3, 1), 0);
  assert.equal(stepFind(0, 0, 1), 0);
  assert.equal(findCount(0, 0), "0/0");
  assert.equal(findCount(4, 12), "5/12");
});

test("only what was asked and answered is searched, not tools, thinking or the buttons a block carries", () => {
  const blocks = [
    { key: "a", kind: "bubble", body: "<p>onde fica o <b>deploy</b>?</p>" },
    { key: "b", kind: "tool", body: "deploy deploy" },
    { key: "c", kind: "think", body: "deploy" },
    { key: "d", kind: "said", parts: ["<p>o deploy roda no CI</p>", `<div class="md-codebox"><pre><code>npm run deploy</code></pre><button type="button" class="md-copy">deploy</button></div>`] }
  ];
  assert.deepEqual(findMatches(blocks, "DEPLOY"), [
    { key: "a", occurrence: 0 },
    { key: "d", occurrence: 0 },
    { key: "d", occurrence: 1 }
  ]);
});

test("a match crosses inline marks but never two paragraphs", () => {
  const el = document.createElement("div");
  el.innerHTML = "<p>roda o <b>dep</b>loy</p><p>dep</p><p>loy</p>";
  const ranges = findRanges(el, "deploy");
  assert.equal(ranges.length, 1);
  assert.equal(ranges[0].toString(), "deploy");
  assert.equal(findMatches([{ key: "x", kind: "said", parts: [el.innerHTML] }], "deploy").length, 1);
});

test("the first match is the one at the reading position, and past the last one it wraps to the top", () => {
  const blocks = [{ key: "a" }, { key: "b" }, { key: "c" }];
  const hits = [{ key: "a", occurrence: 0 }, { key: "b", occurrence: 0 }, { key: "b", occurrence: 1 }, { key: "c", occurrence: 0 }];
  assert.equal(firstHitFrom(hits, blocks, null), 0);
  assert.equal(firstHitFrom(hits, blocks, { key: "b", occurrence: 1 }), 2);
  assert.equal(firstHitFrom(hits, blocks, { key: "b", occurrence: 2 }), 3);
  assert.equal(firstHitFrom([{ key: "a", occurrence: 0 }], blocks, { key: "c", occurrence: 0 }), 0);
});

const windowed = (e, total, shown) => {
  svEarlierBar(e, { turns: shown, turnsTotal: total });
  for (const ev of turns(total - shown, total)) svEvent(e, ev);
};

test("loading the whole chat keeps the screen as it was and says every turn is now held", async () => {
  const e = seat();
  seq = 1000;
  windowed(e, 20, 5);
  const firstOnScreen = svConvShown(e.conv)[1].key;
  const fetchWas = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    seq = 0;
    return { json: async () => ({ events: turns(0, 15), earlier: false }) };
  };
  try {
    assert.equal(await svLoadWhole(e), true);
  } finally {
    globalThis.fetch = fetchWas;
  }
  assert.equal(asked.length, 1);
  assert.match(asked[0], /\/api\/seat\/earlier\?name=find-\d+&where=local&before=1001&turns=1000000$/);
  assert.equal(e.conv.blocks.filter((one) => one.kind === "bubble").length, 20);
  assert.equal(e.conv.shownFrom, firstOnScreen, "nothing new is painted");
  assert.equal(e.earlier.more, false);
  assert.equal(e.earlier.say.textContent, "the last 5 of 20 turns");
  assert.equal(await svLoadWhole(e), true, "a second search does not ask again");
});

test("a chat whose whole history is already here does not ask the server", async () => {
  const e = seat();
  for (const ev of turns(0, 3)) svEvent(e, ev);
  const fetchWas = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("the server must not be asked"); };
  try {
    assert.equal(await svLoadWhole(e), true);
  } finally {
    globalThis.fetch = fetchWas;
  }
});

test("a server that fails the whole history makes the search say so, and nothing is spliced", async () => {
  const e = seat();
  windowed(e, 20, 5);
  const held = e.conv.blocks.length;
  const fetchWas = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("down"); };
  try {
    assert.equal(await svLoadWhole(e), false);
  } finally {
    globalThis.fetch = fetchWas;
  }
  assert.equal(e.conv.blocks.length, held);
  assert.equal(e.earlier.more, true);
  assert.equal(e.earlier.loading, false);
});

test("revealing a folded block paints from its turn, and the bar goes once nothing is left above", () => {
  const e = seat();
  for (const ev of turns(0, 6)) svEvent(e, ev);
  svEarlierBar(e, null);
  e.earlier.more = false;
  const bubbles = e.conv.blocks.filter((one) => one.kind === "bubble");
  e.conv.shownFrom = bubbles[4].key;
  const answerOfTurn2 = e.conv.blocks[e.conv.blocks.indexOf(bubbles[2]) + 1];
  assert.equal(svRevealBlock(e, answerOfTurn2.key), true);
  assert.equal(e.conv.shownFrom, bubbles[2].key);
  assert.equal(e.atBottom, false);
  assert.equal(svRevealBlock(e, answerOfTurn2.key), false, "a block already on screen is left alone");
  assert.equal(svRevealBlock(e, bubbles[0].key), true);
  assert.equal(e.conv.shownFrom, null);
  assert.equal(e.earlier, null);
});

test("⌘F finds in turns the server had not sent yet and brings the first one to the screen", async () => {
  const e = seat();
  seq = 1000;
  windowed(e, 20, 5);
  const fetchWas = globalThis.fetch;
  globalThis.fetch = async () => {
    seq = 0;
    return { json: async () => ({ events: [...turns(0, 3), ask("onde está o sinal raro?"), answer("o sinal raro está aqui"), ...turns(4, 15)], earlier: false }) };
  };
  try {
    assert.equal(openChatFind(e.name), true);
    const { input } = e.find.nodes;
    assert.equal(document.activeElement, input);
    assert.equal(input.placeholder, "Find in thread");
    input.value = "SINAL RARO";
    input.dispatchEvent(new Event("input"));
    await until(() => e.find.nodes.count.textContent === "1/2");
  } finally {
    globalThis.fetch = fetchWas;
  }
  assert.equal(e.find.hits.length, 2);
  assert.equal(e.find.nodes.count.textContent, "1/2");
  const hit = e.find.hits[e.find.index];
  const shown = svConvShown(e.conv).map((one) => one.key);
  assert.ok(shown.includes(hit.key), "the turn of the match is painted");
  const { next } = e.find.nodes;
  next.click();
  assert.equal(e.find.nodes.count.textContent, "2/2");
  next.click();
  assert.equal(e.find.nodes.count.textContent, "1/2", "past the last match it wraps");
  const enter = new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true });
  e.find.nodes.input.dispatchEvent(enter);
  assert.equal(e.find.nodes.count.textContent, "2/2", "shift+enter goes back");
  e.find.nodes.input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert.equal(e.find.open, false);
  assert.equal(e.host.querySelector(".sv-find"), null);
});

test("a query nothing matches says 0/0 and leaves previous and next off", async () => {
  const e = seat();
  for (const ev of turns(0, 3)) svEvent(e, ev);
  openChatFind(e.name);
  const { input, count, prev, next } = e.find.nodes;
  input.value = "ninguém disse isso";
  input.dispatchEvent(new Event("input"));
  await until(() => count.textContent === "0/0");
  assert.equal(count.textContent, "0/0");
  assert.equal(count.classList.contains("none"), true);
  assert.equal(prev.disabled, true);
  assert.equal(next.disabled, true);
  closeChatFind(e);
});

test("a new answer that matches is counted while the bar is open", async () => {
  const e = seat();
  for (const ev of turns(0, 2)) svEvent(e, ev);
  openChatFind(e.name);
  const { input, count } = e.find.nodes;
  input.value = "resposta";
  input.dispatchEvent(new Event("input"));
  await until(() => count.textContent.endsWith("/2"));
  assert.equal(count.textContent.endsWith("/2"), true);
  svEvent(e, answer("mais uma resposta"));
  await until(() => count.textContent.endsWith("/3"));
  assert.equal(count.textContent.endsWith("/3"), true);
  closeChatFind(e);
});

test("find is an action like any other: ⌘F on the mac, ctrl+f elsewhere, on the panel and in the dispatcher", () => {
  assert.deepEqual(Object.keys(DEFAULT_KEYS.find).sort(), [DEFAULT_KEYS.find.meta ? "meta" : "ctrl", "code"].sort());
  assert.equal(DEFAULT_KEYS.find.code, "KeyF");
  assert.ok(ACTIONS.some(([action]) => action === "find"));
  const dispatcher = readFileSync(new URL("../src/app/themes.js", import.meta.url), "utf8");
  assert.match(dispatcher, /case "find": return void openChatFind\(/);
});

test("the inbox unfolds a settled turn when the match is in a message it folded", async () => {
  const model = await app("conversation-model");
  model.svConvTimeline({ look: () => ({}) });
  const e = seat();
  svEvent(e, ask("procura a agulha"));
  svEvent(e, answer("a agulha estava no palheiro"));
  svEvent(e, { type: "assistant", seq: ++seq, message: { content: [{ type: "tool_use", id: "n1", name: "Read", input: { file_path: "/tmp/p" } }] } });
  svEvent(e, { type: "user", seq: ++seq, message: { content: [{ type: "tool_result", tool_use_id: "n1", content: "x" }] } });
  svEvent(e, answer("achei"));
  model.svConvFlush(e);
  assert.ok(e.scroll.querySelector('.sv-msg[hidden="until-found"]'), "the folded message is hidden until found");
  openChatFind(e.name);
  e.find.nodes.input.value = "palheiro";
  e.find.nodes.input.dispatchEvent(new Event("input"));
  await until(() => !e.scroll.querySelector('.sv-msg[hidden="until-found"]'));
  assert.equal(e.find.nodes.count.textContent, "1/1");
  assert.equal(e.scroll.querySelector('.sv-msg[hidden="until-found"]'), null, "the search opened the fold it was in");
  closeChatFind(e);
  model.svConvTimeline(null);
});

test("the palette opens the find on the message it matched, not on the first time the word shows up", async () => {
  const e = seat();
  for (const ev of [ask("a cadência parou ontem"), answer("vou olhar a cadência"), ask("e o worker?"), answer("o worker da cadência fez 3 retry e caiu na DLQ"), ask("cadência de novo")]) svEvent(e, ev);
  assert.equal(openChatFind(e.name, { query: "cadência", near: "o worker da cadência fez 3 retry e caiu na DLQ", role: "assistant" }), true);
  await until(() => e.find.hits.length);
  const hit = e.find.hits[e.find.index];
  const block = e.conv.blocks.find((one) => one.key === hit.key);
  assert.equal(block.kind, "said");
  assert.match(block.parts.join(""), /worker da cadência/);
  assert.equal(e.find.nodes.input.value, "cadência");
  closeChatFind(e);
});

test("the message the palette aims at is the block sharing most of its words, of the same side", () => {
  const blocks = [
    { key: "a", kind: "bubble", body: "<p>o worker da cadência</p>" },
    { key: "b", kind: "said", parts: ["<p>o worker da cadência fez 3 retry</p>"] },
    { key: "c", kind: "said", parts: ["<p>cadência</p>"] }
  ];
  const hits = findMatches(blocks, "cadência");
  assert.equal(nearestHit(hits, blocks, { text: "o worker da cadência fez 3 retry", kind: "said" }), 1);
  assert.equal(nearestHit(hits, blocks, { text: "o worker da cadência", kind: "bubble" }), 0);
  assert.equal(nearestHit(hits, blocks, { text: "", kind: "" }), -1);
});
