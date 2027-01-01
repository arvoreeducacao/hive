import { test } from "node:test";
import assert from "node:assert/strict";
import { CHAT_MAX, seatGlance } from "../lib/seat-glance.mjs";

const ts = "2026-12-29T12:00:00.000Z";
const at = Date.parse(ts);
const words = (text) => ({ content: [{ type: "text", text }] });
const person = (text, over = {}) => ({ type: "user", subtype: "say", ts, message: words(text), ...over });
const note = (text, over = {}) => ({ type: "assistant", ts, message: words(text), ...over });
const asks = (id, question) => ({ type: "driver", subtype: "question", id, ts, questions: [{ question }] });

test("a glance is the last thing the person wrote and the last thing the chat answered", () => {
  const { said } = seatGlance([person("Find flights"), note("Here are ten."), person("Only the ones before 9"), note("Found **three**.")]);
  assert.deepEqual(said, [{ by: "person", text: "Only the ones before 9", pictures: 0, at }, { by: "chat", text: "Found three.", at }]);
});

test("a message to the person wins over a note, wherever it was rewritten or taken back", () => {
  const first = note("Ready.", { told: { id: 1 } });
  assert.equal(seatGlance([person("Go"), first, note("a note of its own")]).said.at(-1).text, "Ready.");
  assert.equal(seatGlance([person("Go"), first, note("Ready, and sent.", { told: { id: 1 } })]).said.at(-1).text, "Ready, and sent.");
  assert.equal(seatGlance([person("Go"), note("a note"), first, note("", { told: { id: 1, gone: true } })]).said.at(-1).text, "a note");
});

test("a question that is open is what the chat says, and a closed one is not", () => {
  const events = [person("Book it"), note("Looking."), asks("q1", "Window or aisle?")];
  assert.deepEqual(seatGlance(events).said.at(-1), { by: "chat", text: "Window or aisle?", asks: true, at });
  assert.equal(seatGlance([...events, { type: "driver", subtype: "question_answered", id: "q1" }]).said.at(-1).text, "Looking.");
});

test("what another chat, the hive or a helper wrote is not the person", () => {
  const { said } = seatGlance([person("Mine"), person("From a chat", { from: "other" }), person("[hive] a reminder"), person("inside", { parent_tool_use_id: "t1" }), note("inside", { parent_tool_use_id: "t1" })]);
  assert.deepEqual(said.map((one) => one.text), ["Mine"]);
});

test("a picture with no words still counts, and long words are cut", () => {
  const { said } = seatGlance([person("[Image #1] [Image #2]"), note("a".repeat(CHAT_MAX * 2))]);
  assert.deepEqual([said[0].text, said[0].pictures], ["", 2]);
  assert.equal(said[1].text.length, CHAT_MAX);
  assert.deepEqual(seatGlance(null), { said: [] });
});
