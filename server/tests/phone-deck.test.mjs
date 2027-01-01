import test from "node:test";
import assert from "node:assert/strict";
import { choicesOf, faceOf, splitAsk, swipeAnswer } from "../phone/deck.mjs";

const asks = (question, labels, more = {}) => ({ id: "q", questions: [{ question, multiSelect: false, options: labels.map((one) => (Array.isArray(one) ? { label: one[0], description: one[1] } : { label: one, description: "" })), ...more }] });

test("the card asks with the question itself, and what came around it explains", () => {
  assert.deepEqual(splitAsk("Three hotels fit. The closest one charges for the room. Which one do I book?"), { ask: "Which one do I book?", why: "Three hotels fit. The closest one charges for the room." });
  assert.deepEqual(splitAsk("When does it go out?"), { ask: "When does it go out?", why: "" });
  assert.deepEqual(splitAsk("Pick one"), { ask: "Pick one", why: "" });
});

test("a question that would lose a character when split stays whole", () => {
  const odd = "Use v1.2.3? See http://x.test/a?b=1 first.";
  assert.deepEqual(splitAsk(odd), { ask: odd, why: "" });
});

test("the advised option is the main button and what a drag to the right answers", () => {
  const { picks, advised } = choicesOf(asks("Which?", ["Later", ["Now (Recommended)", "nobody waits"]]));
  assert.deepEqual(picks.map((one) => one.said), ["Now", "Later"]);
  assert.equal(picks[0].label, "Now (Recommended)", "the answer that travels is the option as the chat wrote it");
  assert.equal(advised, true);
  assert.equal(faceOf(asks("Which?", ["Later", ["Now (Recommended)", "nobody waits"]])).why, "nobody waits");
});

test("why one option is there is not said when the chat advised none", () => {
  assert.equal(faceOf(asks("When?", [["Today", "it goes at 5 pm"], "Monday"])).why, "");
});

test("a question the card cannot answer in one tap opens the chat instead", () => {
  assert.deepEqual(choicesOf(asks("Which days?", ["Mon", "Tue"], { multiSelect: true })).picks, []);
  assert.deepEqual(choicesOf(asks("Which?", ["a", "b", "c", "d"])).picks, []);
  assert.deepEqual(choicesOf(asks("Which?", ["x".repeat(61), "b"])).picks, []);
  assert.deepEqual(choicesOf({ questions: [asks("One?", ["a"]).questions[0], asks("Two?", ["b"]).questions[0]] }).picks, []);
  assert.equal(faceOf(asks("Which?", ["a", "b", "c", "d"])).why, "a, b, c, d");
});

test("a drag to the right answers only what the chat advised, or the one option there is", () => {
  assert.equal(swipeAnswer(faceOf(asks("Which?", ["Later", "Now (Recommended)"]))).label, "Now (Recommended)");
  assert.equal(swipeAnswer(faceOf(asks("Go?", ["Go"]))).label, "Go");
  assert.equal(swipeAnswer(faceOf(asks("When?", ["Today", "Monday"]))), null);
  assert.equal(swipeAnswer(faceOf(asks("Which?", ["a", "b", "c", "d"]))), null);
});
