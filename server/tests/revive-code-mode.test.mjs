import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { codeModeOfSession } from "../sessions.mjs";

const SESSION = "39aacf3d-de67-41da-8bae-b7f46430e9c0";

function sessionsWith(files) {
  const dir = mkdtempSync(join(tmpdir(), "hive-sessions-"));
  for (const [name, meta] of Object.entries(files)) writeFileSync(join(dir, `${name}.json`), typeof meta === "string" ? meta : JSON.stringify(meta));
  return dir;
}

test("a revived conversation keeps the Code Mode it was born with, read from the chat that held it", () => {
  const dir = sessionsWith({
    "the-orchestrator": { session_id: SESSION, codeMode: true, updated: "2026-12-02T18:07:50.300Z" },
    "someone-else": { session_id: "0f27a11b-7741-451f-83ad-9f82c3cde688", codeMode: false },
  });
  assert.equal(codeModeOfSession(dir, SESSION), true);
});

test("a conversation born without Code Mode is revived without it", () => {
  const dir = sessionsWith({ "a-chat": { session_id: SESSION, codeMode: false } });
  assert.equal(codeModeOfSession(dir, SESSION), false);
});

test("when several chats held the conversation, the one written last decides", () => {
  const dir = sessionsWith({
    "first-name": { session_id: SESSION, codeMode: false, updated: "2026-11-30T10:00:00.000Z" },
    "second-name": { session_id: SESSION, codeMode: true, updated: "2026-12-02T18:00:00.000Z" },
  });
  assert.equal(codeModeOfSession(dir, SESSION), true);
});

test("a revive that lost the mode, a broken file or an unknown conversation says nothing, so the setting decides", () => {
  const dir = sessionsWith({
    "lost-it": { session_id: SESSION, updated: "2026-12-02T18:09:51.029Z" },
    "broken": "{not json",
  });
  assert.equal(codeModeOfSession(dir, SESSION), undefined);
  assert.equal(codeModeOfSession(dir, "another-id"), undefined);
  assert.equal(codeModeOfSession(join(dir, "missing"), SESSION), undefined);
  assert.equal(codeModeOfSession(dir, ""), undefined);
});
