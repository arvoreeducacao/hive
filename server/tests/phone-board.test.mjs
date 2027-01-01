import test from "node:test";
import assert from "node:assert/strict";
import { asksOf, groupsOf, itemsOf, kindOf, lineOf, linkOf, marksFor, nameOf, wallOf } from "../phone/board.mjs";

const one = (id, state, more = {}) => ({ id, title: `ask ${id}`, words: "fix the menu and the button", cid: "c1", state, note: "", proof: "", options: [], chat: "", ...more });
const boardOf = (...items) => ({ on: true, rev: 1, items });

test("the phone shows four kinds of request, and what waits for the person comes first", () => {
  const items = [one(1, "done"), one(2, "queued"), one(3, "doing"), one(4, "waiting"), one(5, "refused"), one(6, "doing", { alone: true }), one(7, "done")];
  assert.deepEqual(items.map(kindOf), ["done", "queue", "run", "hot", "hot", "hot", "done"]);
  assert.deepEqual(groupsOf(items).map((group) => [group.kind, group.items.map((item) => item.id)]), [["hot", [4, 5, 6]], ["run", [3]], ["queue", [2]], ["done", [7, 1]]]);
  assert.equal(asksOf(boardOf(...items)), 3);
});

test("a chat that keeps no board and a request taken off show nothing", () => {
  assert.deepEqual(itemsOf(null), []);
  assert.deepEqual(itemsOf({ on: false, items: [one(1, "doing")] }), []);
  assert.deepEqual(itemsOf(boardOf(one(1, "dropped"), one(2, "doing"))).map((item) => item.id), [2]);
});

test("each request says in one line where it stands", () => {
  assert.deepEqual(lineOf(one(1, "waiting", { note: "Which one?" })), ["", {}, "Which one?"]);
  assert.deepEqual(lineOf(one(1, "refused", { note: "it breaks the list" })), ["the AI does not want to do it: {why}", { why: "it breaks the list" }]);
  assert.deepEqual(lineOf(one(1, "doing", { alone: true })), ["nobody took it"]);
  assert.deepEqual(lineOf(one(1, "doing")), ["being done"]);
  assert.deepEqual(lineOf(one(1, "queued")), ["in line"]);
  assert.deepEqual(lineOf(one(1, "done", { proof: "it fits 320 points" })), ["", {}, "it fits 320 points"]);
  assert.deepEqual(lineOf(one(1, "done", { proof: "https://example.com/pr/1" })), ["it is ready"]);
  assert.equal(nameOf(one(1, "queued", { title: "" })), "fix the menu and the button");
});

test("only a proof that is a web address opens", () => {
  assert.equal(linkOf(one(1, "done", { proof: " https://example.com/pr/1 " })), "https://example.com/pr/1");
  for (const proof of ["javascript:alert(1)", "it is at https://example.com", ""]) assert.equal(linkOf(one(1, "done", { proof })), "");
  assert.equal(linkOf(one(1, "doing", { proof: "https://example.com" })), "");
});

test("the marks of a message are the requests it brought, by its id or by its words", () => {
  const board = boardOf(one(1, "done"), one(2, "doing"), one(3, "queued", { cid: "c2", words: "and the letters" }), one(4, "waiting", { cid: "", words: "a  message\nfrom the phone" }));
  assert.deepEqual(marksFor(board, { cid: "c1", text: "anything" }), [{ id: 1, kind: "done" }, { id: 2, kind: "run" }]);
  assert.deepEqual(marksFor(board, { cid: "c9", text: "a message from the phone" }), [{ id: 4, kind: "hot" }]);
  assert.deepEqual(marksFor(board, { text: "and the letters" }), [{ id: 3, kind: "queue" }]);
  assert.deepEqual(marksFor(board, {}), []);
  assert.deepEqual(marksFor(null, { cid: "c1" }), []);
});

test("the wall names the request of the moment and counts the others by where they stand", () => {
  const moved = (at) => ({ log: [{ at, what: "x" }] });
  const items = [one(1, "done", moved(9)), one(2, "doing", moved(3)), one(3, "doing", moved(5)), one(4, "queued"), one(5, "waiting", moved(4)), one(6, "done"), one(7, "dropped", moved(99))];
  assert.deepEqual(wallOf(boardOf(...items)), { now: "ask 3", done: 2, hot: 1, run: 1, queue: 1 });
  assert.equal(wallOf(boardOf()), null);
  assert.equal(wallOf({ on: false, items }), null);
  assert.equal(wallOf(undefined), null);
});

test("with nothing being done the wall names what moved last, and says when it waits for the person", () => {
  const moved = (at) => ({ log: [{ at, what: "x" }] });
  assert.deepEqual(wallOf(boardOf(one(1, "done", moved(9)), one(2, "waiting", moved(5)))), { now: "ask 1", done: 0, hot: 1, run: 0, queue: 0 });
  assert.deepEqual(wallOf(boardOf(one(1, "done", moved(2)), one(2, "waiting", moved(5)))), { now: "ask 2", asks: true, done: 1, hot: 0, run: 0, queue: 0 });
});

test("a message nobody named yet is the request of the moment, without the paths of its pictures", () => {
  const fresh = (words, at = 8) => one(9, "queued", { title: "", raw: true, words, log: [{ at, what: "came" }] });
  const wall = (words) => wallOf(boardOf(one(1, "doing", { log: [{ at: 2, what: "doing" }] }), fresh(words)));
  assert.deepEqual(wall("how does it look here? /home/ana/shots/one.jpg"), { now: "how does it look here?", done: 0, hot: 0, run: 1, queue: 0 });
  assert.equal(wall("/home/ana/shots/one.jpg").now, "ask 1");
  assert.equal(wall("a ".repeat(80)).now.length <= 60, true);
});
