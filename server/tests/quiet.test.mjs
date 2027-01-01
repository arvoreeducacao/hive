import test from "node:test";
import assert from "node:assert/strict";
import { hushed, isQuiet, withoutQuiet } from "../engine/quiet.mjs";
import { eventLine } from "../engine/protocol.mjs";

const said = (text, extra = {}) => ({ type: "assistant", parent_tool_use_id: null, message: { role: "assistant", content: [{ type: "text", text }] }, ...extra });

test("a turn that has nothing to say leaves no message behind", () => {
  assert.deepEqual(hushed(said("[quiet]")).message.content, []);
  const result = hushed({ type: "result", subtype: "success", result: "[quiet]" });
  assert.equal(result.result, "");
  assert.equal(result.quiet, true);
});

test("what was said before the mark stays, and only the mark goes", () => {
  assert.equal(hushed(said("O PR entrou.\n\n[quiet]")).message.content[0].text, "O PR entrou.");
  assert.equal(hushed(said("O PR entrou. [quiet]")).message.content[0].text, "O PR entrou.");
  const result = hushed({ type: "result", result: "O PR entrou.\n[quiet]" });
  assert.equal(result.result, "O PR entrou.");
  assert.equal(result.quiet, undefined);
});

test("a message that talks about the mark is left alone", () => {
  const text = "Escreva `[quiet]` quando não houver nada a dizer.";
  assert.equal(isQuiet(text), false);
  assert.equal(withoutQuiet(text), text);
  const event = said(text);
  assert.equal(hushed(event), event);
});

test("a subagent is not the one talking to the person", () => {
  const event = said("[quiet]", { parent_tool_use_id: "toolu_1" });
  assert.equal(hushed(event), event);
});

test("the log of the chat is written without the mark", () => {
  assert.doesNotMatch(eventLine(3, said("[quiet]")), /quiet/);
  assert.equal(JSON.parse(eventLine(4, { type: "result", result: "[quiet]" })).quiet, true);
});

test("an edit and a take-back reach the log as a fact, never as a mark", () => {
  const edited = hushed(said("[edit]\nAll live."));
  assert.equal(edited.edits, true);
  assert.equal(edited.message.content[0].text, "All live.");
  assert.equal(hushed({ type: "result", result: "[edit] All live." }).result, "All live.");
  const gone = hushed(said("[delete]"));
  assert.equal(gone.unsays, true);
  assert.deepEqual(gone.message.content, []);
  assert.equal(hushed({ type: "result", result: "[delete]" }).quiet, true);
  assert.equal(hushed(said("[delete] All live.")).edits, true, "taking back and saying again is an edit");
});

test("a link that starts like an edit is only a link", () => {
  const event = said("[edit](https://x.dev) open");
  assert.equal(hushed(event), event);
});
