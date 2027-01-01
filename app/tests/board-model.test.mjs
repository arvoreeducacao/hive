import { test } from "node:test";
import assert from "node:assert/strict";
import { apart, colsIn, combOf, countsOf, kindOf, layOut, marksOf, nameOf, placeOf, proofOf, shownItems, sizeOf, subOf } from "../src/app/board-model.js";

const say = (text) => text;

const ask = (id, state, more = {}) => ({ id, state, title: `request ${id}`, words: `words ${id}`, at: id, cid: `c${id}`, uuid: "", note: "", proof: "", options: [], chat: "", log: [], ...more });

const spots = ({ at }) => [...at.values()].map((spot) => spot.join(","));

test("four colours: only what needs the person is hot", () => {
  assert.equal(kindOf(ask(1, "waiting")), "hot");
  assert.equal(kindOf(ask(1, "refused")), "hot");
  assert.equal(kindOf(ask(1, "queued", { alone: true })), "hot");
  assert.equal(kindOf(ask(1, "queued")), "queue");
  assert.equal(kindOf(ask(1, "doing")), "run");
  assert.equal(kindOf(ask(1, "done")), "done");
});

test("a request with no title yet goes by the person's own words, in one line", () => {
  assert.equal(nameOf(ask(1, "queued", { title: "", words: "fix the\n  menu" })), "fix the menu");
});

test("the line under a request says why it is there", () => {
  assert.equal(subOf(ask(1, "waiting", { note: "warn or block?" }), say), "warn or block?");
  assert.equal(subOf(ask(1, "queued", { alone: true }), say), "nobody took it");
  assert.equal(subOf(ask(1, "done", { proof: "https://example.com/pr/1" }), say), "see the proof");
  assert.equal(subOf(ask(1, "done", { proof: "ran it twice" }), say), "read the proof");
});

test("a proof is a link, a picture or a sentence", () => {
  assert.equal(proofOf(ask(1, "done", { proof: "https://example.com/pr/1" })).kind, "link");
  assert.equal(proofOf(ask(1, "done", { proof: "/tmp/shots/menu fixed.png" })).kind, "picture");
  assert.equal(proofOf(ask(1, "done", { proof: "see https://example.com" })).kind, "words");
});

test("what the person took off the board is not on it", () => {
  assert.deepEqual(shownItems({ items: [ask(1, "dropped"), ask(2, "doing")] }).map((one) => one.id), [2]);
  assert.deepEqual(countsOf([ask(1, "waiting"), ask(2, "doing"), ask(3, "doing"), ask(4, "done")]), { hot: 1, run: 2, queue: 0, done: 1 });
});

test("requests sit around the chat that does them, and what nobody took floats free", () => {
  const { chats, loose } = combOf([ask(1, "doing"), ask(2, "doing", { chat: "helper" }), ask(3, "queued"), ask(4, "queued", { note: "after 1" })]);
  assert.deepEqual(chats.map((one) => [one.chat, one.cells.map((cell) => cell.key)]), [["", ["r1", "r4"]], ["helper", ["r2"]]]);
  assert.deepEqual(loose.map((one) => one.key), ["r3"]);
});

test("a chat that finished everything, or closed, leaves the comb and its requests stay", () => {
  const finished = combOf([ask(1, "done", { chat: "helper" })]);
  assert.deepEqual(finished.chats.map((one) => [one.chat, one.count]), [["", 1]]);
  const closed = combOf([ask(1, "doing", { chat: "gone" })], () => false);
  assert.deepEqual(closed.chats.map((one) => [one.chat, one.count]), [["", 1]]);
});

test("three finished requests join into one cell, and the open ones never do", () => {
  const { chats } = combOf([ask(1, "done"), ask(2, "done"), ask(3, "done"), ask(4, "doing")]);
  assert.deepEqual(chats[0].cells.map((one) => one.key), ["r4", "done:"]);
  assert.equal(chats[0].cells[1].joined, 3);
});

test("a chat with too many open requests says how many are left out, with the urgent ones in", () => {
  const items = Array.from({ length: 9 }, (_, n) => ask(n + 1, n === 8 ? "waiting" : "doing"));
  const [me] = combOf(items).chats;
  assert.equal(me.cells.length, 6);
  assert.equal(me.cells[0].key, "r9");
  assert.equal(me.cells.at(-1).more, 4);
});

test("every cell has its own place and a request touches its chat", () => {
  const items = [1, 2, 3, 4, 5, 6].map((id) => ask(id, "doing")).concat([7, 8, 9].map((id) => ask(id, "doing", { chat: "a" })), [10, 11].map((id) => ask(id, "doing", { chat: "b" })), [12, 13].map((id) => ask(id, "queued")));
  const comb = combOf(items);
  for (const cols of [2, 3, 4, 6]) {
    const laid = layOut(comb, cols);
    assert.equal(new Set(spots(laid)).size, laid.at.size, `${cols} columns: two cells on one place`);
    assert.equal(laid.at.size, 16, `${cols} columns: something is missing`);
    for (const [c, r] of laid.at.values()) assert.ok(c >= 0 && c < cols && r >= 0 && r < laid.rows);
  }
  const wide = layOut(comb, 6);
  for (const { key, cells } of comb.chats) for (const cell of cells) assert.equal(apart(wide.at.get(key), wide.at.get(cell.key)), 1, `${cell.key} is away from ${key}`);
});

test("a new request does not shuffle the ones that were there", () => {
  const before = layOut(combOf([ask(1, "doing"), ask(2, "doing")]), 5);
  const after = layOut(combOf([ask(1, "waiting"), ask(2, "doing"), ask(3, "doing"), ask(4, "queued")]), 5, before.at);
  for (const key of ["chat:", "r1", "r2"]) assert.deepEqual(after.at.get(key), before.at.get(key));
});

test("the comb fits the room it has", () => {
  assert.equal(colsIn(100), 1);
  for (const width of [340, 520, 760, 1200]) assert.ok(sizeOf(colsIn(width), 4).width <= width, `${width}`);
  assert.deepEqual(placeOf([1, 1]), { x: 207, y: 119 });
});

test("a message carries one mark for each request it made", () => {
  const marks = marksOf({ items: [ask(1, "done", { cid: "c1", uuid: "u1" }), ask(2, "waiting", { cid: "c1", uuid: "u1" }), ask(3, "dropped", { cid: "c1" })] });
  assert.deepEqual(marks.get("c1").map((one) => [one.id, one.kind]), [[1, "done"], [2, "hot"]]);
  assert.deepEqual(marks.get("u1"), marks.get("c1"));
});
