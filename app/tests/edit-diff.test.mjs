import { test } from "node:test";
import assert from "node:assert/strict";
import { app, views } from "./dom.mjs";

await views();

const { editLanded, editOf } = await app("edit-diff");
const { getStructured } = await app("chat-stretches");
const { svConvActions, svConvSeed, svConvFlushAll, svConvTool, svConvToolLanded } = await app("conversation-model");
const { structPool } = await app("structured-seats");
const { mountConversation } = await import(new URL("../src/views.js", import.meta.url).href);

const marks = (edit) => edit.lines.map((one) => one.text);

test("an edit is read from its old and new text: the lines it kept, took out and put in, with the count of each", () => {
  const edit = editOf("Edit", { file_path: "/w/api/src/sum.ts", old_string: "a\nb\nc\nd", new_string: "a\nB\nc\nd\ne" });
  assert.deepEqual(marks(edit), [" a", "-b", "+B", " c", " d", "+e"]);
  assert.equal(edit.added, 2);
  assert.equal(edit.removed, 1);
  assert.equal(edit.file, "/w/api/src/sum.ts");
});

test("a multi edit lays its edits one after the other, and a write counts every line it put in", () => {
  const multi = editOf("MultiEdit", { file_path: "/w/x.js", edits: [{ old_string: "a", new_string: "b" }, { old_string: "c", new_string: "" }] });
  assert.deepEqual(marks(multi), ["-a", "+b", "⋯", "-c"]);
  assert.deepEqual([multi.added, multi.removed], [1, 2]);
  const write = editOf("Write", { file_path: "/w/new.md", content: "one\ntwo\n" });
  assert.deepEqual([write.added, write.removed, write.write], [2, 0, true]);
});

test("a tool that changes no file, or an edit that changed nothing, carries no diff", () => {
  assert.equal(editOf("Read", { file_path: "/w/x.js" }), null);
  assert.equal(editOf("Edit", { file_path: "/w/x.js", old_string: "same", new_string: "same" }).added, 0);
  assert.equal(editOf("Edit", { old_string: "a", new_string: "b" }), null);
});

test("a failed edit loses its diff, and a write keeps one only when it made the file", () => {
  const edit = editOf("Edit", { file_path: "/w/x.js", old_string: "a", new_string: "b" });
  assert.equal(editLanded(edit, { failed: true }), null);
  assert.equal(editLanded(edit, { text: "The file /w/x.js has been updated successfully." }), edit);
  const write = editOf("Write", { file_path: "/w/x.js", content: "b" });
  assert.equal(editLanded(write, { text: "File created successfully at: /w/x.js" }), write);
  assert.equal(editLanded(write, { text: "The file /w/x.js has been updated successfully." }), null, "an overwrite hides what it took out");
});

test("the edit card opens on the file, its plus and minus, and the lines it changed, even after the tool answered", () => {
  const e = getStructured({ name: "edits-1", where: "local" });
  e.conv = svConvSeed();
  e.convView = mountConversation(e.scroll, svConvActions(e));
  svConvTool(e, { id: "t1", name: "Edit", input: { file_path: "/w/api/src/sum.ts", old_string: "x = 1", new_string: "x = 2\ny = 3" } }, true);
  svConvToolLanded(e, { tool_use_id: "t1", content: "The file /w/api/src/sum.ts has been updated successfully." }, true);
  const card = (svConvFlushAll(), e.scroll).querySelector(".sv-tool");
  const head = card.querySelector(".tedit");
  assert.equal(head.dataset.file, "/w/api/src/sum.ts");
  assert.match(head.textContent, /src\/sum\.ts/);
  assert.equal(head.querySelector(".add").textContent, "+2");
  assert.equal(head.querySelector(".del").textContent, "-1");
  assert.deepEqual([...card.querySelectorAll(".tdiff span")].map((one) => one.className), ["del", "add", "add"]);
  assert.ok(card.querySelector(".tbody").classList.contains("has-diff"), "the plain answer gives way to the diff");
  e.convView.dispose();
  structPool.delete(e.name);
});
