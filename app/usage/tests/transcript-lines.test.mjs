import { test } from "node:test";
import assert from "node:assert";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { asUtf8, eachLine } from "../transcript-lines.mjs";

async function linesOf(body) {
  const root = await mkdtemp(join(tmpdir(), "hive-lines-"));
  const file = join(root, "one.jsonl");
  await writeFile(file, body);
  const lines = [];
  try {
    await eachLine(file, (line) => lines.push(asUtf8(line)));
    return lines;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("every line comes once and in order, the last one without its break too", async () => {
  assert.deepEqual(await linesOf("one\ntwo\n\nfour"), ["one", "two", "", "four"]);
  assert.deepEqual(await linesOf("one\n"), ["one"]);
  assert.deepEqual(await linesOf(""), []);
});

test("a line longer than what is read at a time comes whole, with its accents", async () => {
  const long = `${"ação ".repeat(700_000)}fim`;
  const lines = await linesOf(`antes\n${long}\ndepois`);
  assert.equal(lines.length, 3);
  assert.equal(lines[0], "antes");
  assert.ok(lines[1] === long, "the long line was broken");
  assert.equal(lines[2], "depois");
});
