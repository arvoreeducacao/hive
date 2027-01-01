import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { holdsTalk, talkInTail, transcriptMessages } from "../lib/transcript-tail.mjs";

const asked = (text, more = {}) => ({ type: "user", timestamp: "2026-12-01T10:00:00Z", message: { role: "user", content: text }, ...more });
const said = (text, more = {}) => ({ type: "assistant", timestamp: "2026-12-01T10:01:00Z", message: { role: "assistant", content: [{ type: "text", text }] }, ...more });
const noise = (n) => ({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: `t${n}`, content: "x".repeat(6000) }] } });
const lines = (entries) => entries.map((one) => JSON.stringify(one)).join("\n");
const told = (messages) => messages.map((one) => [one.role, one.text]);

test("the chat reads as the two sides of it, and what the program wrote for itself stays out", () => {
  const read = transcriptMessages(lines([
    asked("How much did we read?"),
    asked("This session is being continued.", { isCompactSummary: true }),
    asked("Caveat: a local command.", { isMeta: true }),
    asked("<task-notification>done</task-notification>"),
    asked("[hive] The person has not heard from you."),
    said("18 thousand hours"),
    said("18 thousand hours")
  ]));
  assert.deepEqual(told(read), [["user", "How much did we read?"], ["assistant", "18 thousand hours"]]);
});

test("what the person wrote while the chat worked is a message of theirs, and a note from another chat stays", () => {
  const note = "[hive] message from seat shop (local). Answer it by name with the hive tools. The cart is ready.";
  const read = transcriptMessages(lines([
    { type: "attachment", timestamp: "2026-12-01T10:02:00Z", attachment: { type: "queued_command", commandMode: "prompt", prompt: "and the coupon?" } },
    { type: "attachment", attachment: { type: "queued_command", commandMode: "task-notification", prompt: "a task ended" } },
    asked(note)
  ]));
  assert.deepEqual(told(read), [["user", "and the coupon?"], ["user", note]]);
  assert.equal(read[0].at, "2026-12-01T10:02:00Z");
});

test("a line that only carries the answer of a tool is not opened", () => {
  assert.equal(holdsTalk(JSON.stringify(noise(1))), false);
  assert.equal(holdsTalk(JSON.stringify(asked("hello"))), true);
  assert.equal(holdsTalk(JSON.stringify(said("hello"))), true);
});

function longChat() {
  const path = join(mkdtempSync(join(tmpdir(), "tail-")), "chat.jsonl");
  const work = Array.from({ length: 40 }, (_, n) => noise(n));
  writeFileSync(path, `${lines([asked("first"), said("one"), ...work, asked("second, with an ação"), said("two"), ...work, asked("third"), said("three"), ...work])}\n`);
  return path;
}

test("a tail with only tool work in it is read further back, until the chat has enough to show", async () => {
  const path = longChat();
  const all = await talkInTail(path, transcriptMessages, { enough: 40, first: 1000, chunk: 7001 });
  assert.deepEqual(told(all), [["user", "first"], ["assistant", "one"], ["user", "second, with an ação"], ["assistant", "two"], ["user", "third"], ["assistant", "three"]]);
  const few = await talkInTail(path, transcriptMessages, { enough: 2, first: 1000, chunk: 7001 });
  assert.deepEqual(told(few).slice(-2), [["user", "third"], ["assistant", "three"]]);
  assert.ok(few.length < all.length, "it read the whole file for two messages");
});

test("a chat bigger than the most it reads shows the end of it", async () => {
  const read = await talkInTail(longChat(), transcriptMessages, { enough: 40, first: 1000, chunk: 7001, most: 260_000 });
  assert.deepEqual(told(read), [["user", "third"], ["assistant", "three"]]);
});
