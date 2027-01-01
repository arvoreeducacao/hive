import test from "node:test";
import assert from "node:assert/strict";
import { answersOf, countSteps, kindOfTool, plainTool, saidAt, threadNodes } from "../phone/turns.mjs";

const AT = Date.parse("2026-12-23T12:00:00Z");
let seq = 0;
const event = (value, minute = 0) => ({ lane: "events", seq: (seq += 1), at: AT + minute * 60000, value });
const user = (text, minute) => event({ type: "user", text }, minute);
const said = (text, minute) => event({ type: "assistant", text }, minute);
const tool = (name, minute) => event({ type: "tool", name, target: name }, minute);
const result = (minute, value = {}) => event({ type: "result", cost: 0.42, error: "", ...value }, minute);
const shape = (nodes) => nodes.map((node) => (node.kind === "row" ? node.row.value?.text || node.row.value?.type || node.row.intent?.text : node.kind));

test("a finished turn folds its work above the last answer, and the answer carries the cost", () => {
  const nodes = threadNodes([user("ask", 0), said("I will look", 1), tool("Read", 1), tool("Bash", 2), said("done", 3), result(3)]);
  assert.deepEqual(shape(nodes), ["ask", "fold", "I will look", "steps", "done"]);
  const fold = nodes[1];
  assert.equal(fold.ms, 3 * 60000);
  assert.deepEqual(nodes.map((node) => node.fold === fold.key), [false, false, true, true, false]);
  assert.deepEqual(nodes.at(-1).ending, { cost: 0.42 });
  assert.equal(nodes[3].items.length, 2);
});

test("a running turn stays open: nothing folds, the last step is live and the clock counts from the question", () => {
  const nodes = threadNodes([user("ask", 0), said("I will look", 1), tool("Read", 1), said("found it", 2), tool("Bash", 3)], { working: true });
  assert.deepEqual(shape(nodes), ["ask", "I will look", "steps", "found it", "steps", "live"]);
  assert.ok(nodes.every((node) => !node.fold && !node.ending));
  assert.equal(nodes[2].live, undefined);
  assert.equal(nodes[4].live, true);
  assert.equal(nodes.at(-1).from, AT);
});

test("pictures, pages, questions and what I said in the middle stay out of the fold", () => {
  const nodes = threadNodes([user("ask"), tool("Edit"), event({ type: "shot" }), user("also this"), tool("Bash"), event({ type: "question", id: "q" }), event({ type: "question-closed", id: "q" }), said("done"), result(1)]);
  assert.deepEqual(shape(nodes.filter((node) => !node.fold)), ["ask", "fold", "shot", "also this", "question", "done"]);
  assert.equal(nodes.find((node) => node.row?.value?.type === "question").closed, true);
});

test("a one-line answer has no fold, and a turn that fails says why", () => {
  assert.deepEqual(shape(threadNodes([user("ask"), said("yes"), result(1)])), ["ask", "yes"]);
  const firstOf = (more) => threadNodes([user("ask")], more)[0].kind;
  assert.deepEqual([firstOf({}), firstOf({ gapBefore: true }), firstOf({ gapBefore: true, more: true })], ["row", "gap", "earlier"]);
  const failed = threadNodes([user("ask"), tool("Bash"), result(1, { error: "no credit" })]);
  assert.deepEqual(shape(failed), ["ask", "fold", "steps", "failed"]);
  assert.equal(failed.at(-1).error, "no credit");
});

test("the error a turn ended with is told once, and only the last one can go on", () => {
  const broke = () => [user("ask"), said("half of it", 1), said("API Error: 529 overloaded_error", 2), result(2, { error: "API Error: 529 overloaded_error" })];
  const nodes = threadNodes(broke());
  assert.deepEqual(shape(nodes), ["ask", "half of it", "failed"]);
  assert.equal(nodes.at(-1).last, true);
  const twice = threadNodes([...broke(), ...broke()]).filter((node) => node.kind === "failed");
  assert.deepEqual(twice.map((node) => !!node.last), [false, true]);
  assert.equal(threadNodes([...broke(), user("go on", 3)]).find((node) => node.kind === "failed").last, undefined);
});

test("a limit another account took over shows nothing, and one that stopped the chat ends it with one card", () => {
  const spent = [event({ type: "assistant", text: "You've hit your 5-hour limit", spent: true }, 1), result(1, { error: "You've hit your 5-hour limit", spent: true })];
  const moved = event({ type: "note", subtype: "account_changed", account: "work", passed: true }, 1);
  const out = event({ type: "note", subtype: "limit", state: "out", until: AT + 3600000 }, 1);
  const later = { now: AT + 2 * 60000 };
  assert.deepEqual(shape(threadNodes([user("ask"), ...spent, moved, said("done", 2), result(2)], later)), ["ask", "done"]);
  const stopped = threadNodes([user("ask"), ...spent, out], later);
  assert.deepEqual(shape(stopped), ["ask", "limit"]);
  assert.equal(stopped.at(-1).limit.back, AT + 3600000);
  assert.deepEqual(shape(threadNodes([user("ask"), ...spent, out], { ...later, working: true })), ["ask", "live"]);
});

test("the next turn keeps its own time and its own fold", () => {
  const nodes = threadNodes([user("one", 0), tool("Bash", 1), said("a", 2), result(2), user("two", 60), tool("Bash", 61), said("b", 65), result(65)]);
  assert.deepEqual(nodes.filter((node) => node.kind === "fold").map((node) => node.ms), [2 * 60000, 5 * 60000]);
  assert.equal(new Set(nodes.map((node) => node.key)).size, nodes.length);
});

test("what I sent from the phone shows until it lands, and controls never show, not even when the chat refuses one", () => {
  const intent = (value, more = {}) => ({ lane: "intents", by: "me", seq: (seq += 1), at: AT, intent: value, ...more });
  const nodes = threadNodes([intent({ type: "say", text: "waiting" }), intent({ type: "say", text: "landed" }, { landed: true }), intent({ type: "control", op: "catalog" }, { n: 1 }), event({ type: "intent-done", n: 1, ok: false, error: "no" }), intent({ type: "interrupt" }, { n: 2 }), event({ type: "intent-done", n: 2, ok: false, error: "no" })]);
  assert.deepEqual(shape(nodes), ["waiting", undefined, "refused"]);
  const late = threadNodes([event({ type: "intent-done", n: 7, ok: false, error: "this chat is asleep and has not remembered its catalog yet; a message wakes it and it answers then" })]);
  assert.deepEqual(late, [], "the order it answers may be older than what the phone keeps");
});

test("a message the chat refused carries the reason itself, and leaves once it is sent again", () => {
  const say = (at, more = {}, again) => ({ lane: "intents", by: "me", seq: at, n: at, mine: true, at: AT + at, intent: { type: "say", text: "swap the fish", ...(again ? { again } : {}) }, ...more });
  const refused = event({ type: "intent-done", n: 1, ok: false, error: "the chat is closed" });
  const first = threadNodes([say(1), refused]);
  assert.deepEqual(shape(first), ["swap the fish"]);
  assert.equal(first[0].refused, "the chat is closed");
  const again = threadNodes([say(1), refused, say(2, {}, 1)]);
  assert.deepEqual(again.map((node) => [node.key, node.refused]), [["i-me-2", undefined]]);
  assert.deepEqual(shape(threadNodes([say(1, { landed: true }), refused])), [], "it did land after all, so nothing is wrong");
});

test("the hour is when it was said, not when it reached the server", () => {
  assert.equal(saidAt({ at: AT + 9e6, value: { ts: "2026-12-23T12:00:00.000Z" } }), AT);
  assert.equal(saidAt({ at: AT, value: { ts: "" } }), AT);
  assert.equal(saidAt(undefined), 0);
});

test("steps are counted by what they do, the most frequent first", () => {
  assert.deepEqual(countSteps(["Read", "Bash", "Bash", "Write", "Bash", "Edit"].map((name) => ({ name }))), [{ kind: "run", n: 3 }, { kind: "edit", n: 2 }, { kind: "read", n: 1 }]);
  assert.equal(kindOfTool("mcp__hive__peers"), "other");
  assert.equal(plainTool("mcp__hive__browser_navigate"), "browser navigate");
});

test("a card is answered whole or not at all", () => {
  const questions = [{ question: "color?" }, { question: "screens?", multiSelect: true }];
  assert.equal(answersOf(questions, [new Set(["blue"]), new Set()]), null);
  assert.deepEqual(answersOf(questions, [new Set(["blue"]), new Set(["list", "chat"])]), { "color?": "blue", "screens?": ["list", "chat"] });
});

test("a question is shown as the card it is, never as a step of the work", () => {
  const nodes = threadNodes([user("ask", 0), tool("AskUserQuestion", 1), event({ type: "question", id: "q1", questions: [] }, 1)]);
  assert.ok(!nodes.some((node) => node.kind === "steps"));
});

test("pictures whose file is gone become one line for the turn, and never break its steps in two", () => {
  const gone = (seq) => ({ lane: "events", seq, at: seq * 1000, value: { type: "shot", gone: "missing" } });
  const nodes = threadNodes([user("look", 0), tool("Read", 1), gone(90), tool("Read", 2), gone(91), said("they are gone", 3), result(4)]);
  const lost = nodes.filter((one) => one.kind === "lost");
  assert.equal(lost.length, 1);
  assert.equal(lost[0].n, 2);
  assert.equal(nodes.filter((one) => one.kind === "steps").length, 1);
});
