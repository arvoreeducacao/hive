import test from "node:test";
import assert from "node:assert/strict";
import { callFace, callsIn, missedCallText, readMissedCall, spokenFor } from "../phone/calls.mjs";
import { isWakeUp } from "../phone/talk.mjs";
import { threadNodes } from "../phone/turns.mjs";

const AT = Date.parse("2026-03-09T12:00:00Z");
let seq = 0;
const event = (value, more = {}) => ({ lane: "events", seq: (seq += 1), at: AT + seq * 1000, value, ...more });
const intent = (value, more = {}) => ({ lane: "intents", by: "phone", seq: (seq += 1), n: seq, at: AT + seq * 1000, intent: value, ...more });

test("what was said in a call stays with the call, and does not show again as a message", () => {
  const rows = [
    event({ type: "user", text: "publish the notes" }),
    event({ type: "call", id: "c1", text: "One note has a price. Do I publish?" }),
    intent({ type: "say", text: "take it out", call: "c1" }, { landed: true }),
    event({ type: "user", text: "take it out" }, { inCall: "c1" }),
    intent({ type: "say", text: "and tell the team", call: "c1" }),
    intent({ type: "call", id: "c1", ended: "answered", seconds: 38 }),
    event({ type: "assistant", text: "Done." })
  ];
  assert.deepEqual(callsIn(rows).get("c1"), { said: ["take it out", "and tell the team"], ended: { how: "answered", seconds: 38 } });
  const nodes = threadNodes(rows);
  assert.deepEqual(nodes.map((node) => node.row?.value?.text), ["publish the notes", "One note has a price. Do I publish?", "Done."]);
  assert.deepEqual(nodes[1].call.said, ["take it out", "and tell the team"]);
});

test("words of a call that did not come with the page stay as a message", () => {
  const rows = [event({ type: "user", text: "take it out" }, { inCall: "gone" }), intent({ type: "say", text: "hello", call: "gone" })];
  assert.equal(threadNodes(rows).length, 2);
});

test("the card follows the call: waiting, canceled, ringing, answered or missed", () => {
  const set = { at: AT + 60000 };
  assert.equal(callFace(set, {}, null, AT), "waiting");
  assert.equal(callFace(set, { off: AT }, null, AT), "off");
  assert.equal(callFace(set, { rang: AT }, null, AT), "rang");
  assert.equal(callFace(set, {}, null, AT + 60001), "rang");
  assert.equal(callFace({}, undefined, null, AT), "rang");
  assert.equal(callFace({}, {}, { how: "answered", seconds: 4 }, AT), "answered");
  assert.equal(callFace({}, {}, { how: "missed" }, AT), "missed");
  assert.equal(callFace({}, {}, { how: "declined" }, AT), "missed");
  assert.deepEqual([0.4, 38, 60, 125].map(spokenFor), ["1 s", "38 s", "1 min", "2 min 5 s"]);
});

test("the note that a call was missed is read back with what it was about, and is no message of the person", () => {
  const text = missedCallText("The flight\nchanged gates");
  assert.deepEqual(readMissedCall(text), { how: "call", task: "The flight changed gates" });
  assert.equal(readMissedCall(`${text}\nmore`), null);
  assert.equal(readMissedCall("hello"), null);
  assert.equal(isWakeUp({ type: "user", text }), true);
});
