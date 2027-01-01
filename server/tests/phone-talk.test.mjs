import test from "node:test";
import assert from "node:assert/strict";
import { isWakeUp, talkNodes } from "../phone/talk.mjs";
import { threadNodes } from "../phone/turns.mjs";
import { parkWakeText } from "../../app/assets/park-wake.mjs";
import { wakeText } from "../../app/assets/pr-wake.mjs";

const AT = new Date(2026, 11, 23, 12).getTime();
const MIN = 60000;
let seq = 0;
const event = (value, minute = 0) => ({ lane: "events", seq: (seq += 1), at: AT + minute * MIN, value });
const user = (text, minute, from = "") => event({ type: "user", text, from }, minute);
const said = (text, minute) => event({ type: "assistant", text }, minute);
const tool = (name, minute) => event({ type: "tool", name, target: name }, minute);
const ask = (id, minute) => event({ type: "question", id, questions: [{ question: `${id}?` }] }, minute);
const closed = (id, minute, more = {}) => event({ type: "question-closed", id, ...more }, minute);
const result = (minute, value = {}) => event({ type: "result", cost: 0.5, error: "", ...value }, minute);

const sideOf = ({ kind, row, closed: done }) => {
  if (kind !== "row") return "mid";
  if (row.lane === "intents") return "me";
  if (row.value.type === "user") return row.value.from ? "work" : "me";
  if (row.value.type === "question") return done ? "chat" : "ask";
  return row.value.type === "note" ? "work" : "chat";
};
const talk = (rows, { working = false, now = AT + 60 * MIN } = {}) => talkNodes(threadNodes(rows, { working, ends: true }), { sideOf, now });
const shape = (nodes) => nodes.map((node) => `${node.kind === "row" ? node.row.value?.text || node.row.value?.id || node.row.intent.text : node.kind === "answer" ? `(${node.text})` : node.kind}`);

test("the line written between steps gives its place to the next one, and the steps never show", () => {
  const nodes = talk([user("ask", 0), said("I will look", 1), tool("Read", 1), user("from a peer", 1, "other"), tool("Bash", 2), said("done", 3), result(4)]);
  assert.deepEqual(shape(nodes), ["ask", "done"]);
  assert.equal(nodes.at(-1).edited, true);
});

test("only an edit replaces the message of an earlier turn, and never past what I said", () => {
  const edit = (text, minute) => event({ type: "assistant", text, edits: true }, minute);
  assert.deepEqual(shape(talk([user("ask", 0), said("going up", 1), result(2), said("other news", 3), result(4)])), ["ask", "going up", "other news"]);
  assert.deepEqual(shape(talk([user("ask", 0), said("going up", 1), result(2), user("a peer", 3, "other"), edit("it is up", 3), result(4)])), ["ask", "it is up"]);
  assert.deepEqual(shape(talk([user("ask", 0), said("going up", 1), result(2), user("ok", 3), edit("it is up", 4), result(5)])), ["ask", "going up", "ok", "it is up"]);
});

test("a message taken back leaves the conversation", () => {
  const back = event({ type: "note", subtype: "unsaid", text: "message taken back" }, 3);
  assert.deepEqual(shape(talk([user("ask", 0), said("it broke", 1), result(2), back, result(3)])), ["ask"]);
});

test("a message with a number changes where it stands, and leaves when it is taken back", () => {
  const sent = (told, text, minute, more = {}) => event({ type: "assistant", text, told, ...more }, minute);
  const note = (text, minute) => event({ type: "note", subtype: "aside", text }, minute);
  const rows = [user("ask", 0), note("looking", 1), sent(1, "going up", 1), tool("Bash", 2), sent(2, "the phone is next", 3), result(4), user("a peer", 5, "other"), sent(1, "it is up", 6, { edits: true }), result(7)];
  const nodes = talk(rows);
  assert.deepEqual(shape(nodes), ["ask", "it is up", "the phone is next"]);
  assert.equal(nodes[1].edited, true);
  assert.equal(nodes[1].row.at, AT + MIN, "it keeps the hour it was sent");
  assert.notEqual(nodes[1].key, talk(rows.slice(0, 6))[1].key, "the new words are drawn");
  const back = event({ type: "note", subtype: "unsaid", text: "message taken back", told: 2 }, 8);
  assert.deepEqual(shape(talk([...rows, back, result(9)])), ["ask", "it is up"]);
});

test("a running turn has one working line, at the end, even before the first step", () => {
  assert.deepEqual(shape(talk([user("ask", 0)], { working: true })), ["ask", "work"]);
  const nodes = talk([user("ask", 0), tool("Read", 1), said("found it", 2), tool("Bash", 3)], { working: true });
  assert.deepEqual(shape(nodes), ["ask", "found it", "work"]);
  assert.equal(nodes.at(-1).from, AT);
});

test("a question waits under what came before it", () => {
  assert.deepEqual(shape(talk([user("ask", 0), tool("Read", 1), ask("q1", 5)])), ["ask", "q1"]);
  assert.deepEqual(shape(talk([user("ask", 0), said("almost", 1), tool("Read", 2), ask("q2", 5)])), ["ask", "almost", "q2"]);
});

test("an answered question reads like the chat asking and me answering, once", () => {
  const answered = [user("ask", 0), ask("q3", 1), closed("q3", 2, { said: "Yes" }), said("done", 3), result(3)];
  assert.deepEqual(shape(talk(answered)), ["ask", "q3", "(Yes)", "done"]);
  const fromHere = [user("ask", 0), ask("q4", 1), { lane: "intents", by: "me", seq: (seq += 1), at: AT + 2 * MIN, intent: { type: "answer", id: "q4", text: "Yes" } }, closed("q4", 2, { said: "Yes" }), result(3)];
  assert.deepEqual(shape(talk(fromHere)), ["ask", "q4", "Yes"]);
  assert.deepEqual(shape(talk([user("ask", 0), ask("q5", 1), closed("q5", 2)])), ["ask", "q5"]);
});

test("messages between chats and turns that say nothing leave no line", () => {
  assert.deepEqual(shape(talk([user("ask", 0), tool("Read", 1), said("done", 2), result(2), user("news", 10, "other"), tool("Bash", 11), result(12), user("more", 20, "other"), result(21)])), ["ask", "done"]);
  assert.deepEqual(shape(talk([user("a", 0, "other"), tool("Read", 1), result(2)])), []);
});

test("a turn without an answer says why it failed", () => {
  assert.deepEqual(shape(talk([user("ask", 0), tool("Bash", 1), result(2, { error: "no credit" })])), ["ask", "failed"]);
});

test("messages of the same side sit close, and only the last one of the chat offers its copy", () => {
  const nodes = talk([user("one", 0), user("two", 1), said("a", 2), said("b", 3), user("three", 4)]);
  assert.deepEqual(nodes.map((node) => node.near), [false, true, false, true, false]);
  assert.deepEqual(shape(nodes.filter((node) => node.latest)), ["b"]);
});

test("a new day opens with its name, once, and today alone needs none", () => {
  const day = 24 * 60;
  const rows = [user("one", -2 * day), said("a", -2 * day), user("two", 0), said("late echo", -2 * day), said("b", 1)];
  assert.deepEqual(shape(talk(rows)), ["day", "one", "a", "day", "two", "late echo", "b"]);
  assert.deepEqual(shape(talk([user("two", 0), said("b", 1)])), ["two", "b"]);
  const nodes = talk(rows);
  assert.equal(new Set(nodes.map((node) => node.key)).size, nodes.length);
});

test("what the hive writes to wake a chat is not something I said", () => {
  const value = (text, from = "") => ({ type: "user", text, from });
  const parked = parkWakeText({ task: "measure", why: "seven days of logs", check: "true" }, "person", "10:00");
  const watched = wakeText([{ key: "acme/app#7", kind: "merged" }], 1, 12);
  assert.equal(isWakeUp(value(parked)), true);
  assert.equal(isWakeUp(value(watched)), true);
  assert.equal(isWakeUp(value(`${parked}\n\nwhy did I get this?`)), false, "a note I quote and ask about is mine");
  assert.equal(isWakeUp(value("[hive] You were parked and the hive woke you, what does it mean?")), false);
  assert.equal(isWakeUp(value("[hive] print do navegador: https://example.com\nfix this button")), false, "what I sent from the browser is still mine");
  assert.equal(isWakeUp({ type: "assistant", text: parked }), false);
});
