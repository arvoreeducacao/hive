import { test } from "node:test";
import assert from "node:assert/strict";
import { indexEntries, indexEntryOf, isMemoryFile, readMemory, withoutIndexLine } from "../lib/memory-files.mjs";

const SAVED = [
  "---",
  "name: deploy-em-pr-e-preview",
  "description: \"Deploy de PR sobe um preview, não produção\"",
  "metadata: ",
  "  node_type: memory",
  "  type: project",
  "  modified: 2026-09-18T22:35:50.796Z",
  "---",
  "",
  "O deploy de um PR sobe um preview.",
  ""
].join("\n");

test("a saved memory reads its name, description, and nested type", () => {
  const memory = readMemory("deploy-em-pr-e-preview.md", SAVED);
  assert.equal(memory.name, "deploy-em-pr-e-preview");
  assert.equal(memory.description, "Deploy de PR sobe um preview, não produção");
  assert.equal(memory.type, "project");
  assert.equal(memory.broken, false);
  assert.match(memory.body, /^O deploy/);
});

test("the index reads title, file and hook, and drops one line without touching the rest", () => {
  const index = "# Memória\n\n## Como trabalhar\n- [Responder em pt-BR](responder.md) — sempre\n- [Sem tsc](never-run-tsc.md) — só o spec\n";
  assert.deepEqual(indexEntries(index).map((one) => [one.title, one.file, one.hook]), [["Responder em pt-BR", "responder.md", "sempre"], ["Sem tsc", "never-run-tsc.md", "só o spec"]]);
  assert.equal(indexEntryOf(index, "never-run-tsc.md").title, "Sem tsc");
  assert.equal(indexEntryOf(index, "nope.md"), null);
  assert.equal(withoutIndexLine(index, "responder.md"), "# Memória\n\n## Como trabalhar\n- [Sem tsc](never-run-tsc.md) — só o spec\n");
});

test("a file with no frontmatter is still read, named after the file and marked as broken", () => {
  const memory = readMemory("a.md", "no fence");
  assert.deepEqual([memory.name, memory.body, memory.broken], ["a", "no fence", true]);
});

test("only markdown files other than the index count as memories", () => {
  assert.equal(isMemoryFile("a.md"), true);
  assert.equal(isMemoryFile("MEMORY.md"), false);
  assert.equal(isMemoryFile("../a.md"), false);
  assert.equal(isMemoryFile(".hidden.md"), false);
  assert.equal(isMemoryFile("a.txt"), false);
});
