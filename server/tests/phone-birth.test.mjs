import test from "node:test";
import assert from "node:assert/strict";
import { BORN_KEY, keyOfTheFirstWords, titleOfMission, withBorn } from "../phone/birth.mjs";
import { threadNodes } from "../phone/turns.mjs";

const AT = Date.parse("2026-12-23T12:00:00Z");
const born = { text: "plan the fair", at: AT };
const event = (seq, value) => ({ lane: "events", seq, at: AT, value });

test("a chat that is still opening shows the words the person sent, and that it is at work", () => {
  const nodes = threadNodes(withBorn([], born), { working: true });
  assert.deepEqual(nodes.map((node) => node.key), [BORN_KEY, "live"]);
  assert.equal(nodes[0].row.intent.text, "plan the fair");
  assert.equal(nodes[1].from, AT, "the clock counts from the moment it was sent");
  assert.equal(keyOfTheFirstWords(nodes), "");
});

test("when the chat lands, the real words take the place of the ones already on the screen", () => {
  const rows = [event(1, { type: "system" }), event(2, { type: "user", text: "plan the fair" })];
  const nodes = threadNodes(withBorn(rows, born), { working: true });
  assert.deepEqual(nodes.map((node) => node.key), ["e-2", "live"], "the words never show twice");
  assert.equal(keyOfTheFirstWords(nodes), "e-2");
  assert.equal(withBorn(rows, null), rows);
});

test("words another chat sent do not count as the person's", () => {
  const rows = [event(1, { type: "user", text: "hello", from: "other-chat" })];
  assert.equal(threadNodes(withBorn(rows, born))[0].key, BORN_KEY);
});

test("the title of a chat being born is the first line, short and clean", () => {
  assert.equal(titleOfMission("  plan   the fair\nwith the families"), "plan the fair");
  assert.equal(titleOfMission("x".repeat(200)).length, 80);
  assert.equal(titleOfMission(""), "");
});
