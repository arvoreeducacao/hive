import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, rmSync, mkdtempSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { SETTLE_MS, memoFile, stampOf } from "../lib/file-memo.mjs";

const LATER = () => Date.now() + SETTLE_MS * 10;

function counted(parse = (text) => text, options = {}) {
  const reads = [];
  const read = memoFile(parse, {
    now: LATER,
    readText: (file) => { reads.push(file); return readFileSync(file, "utf8"); },
    ...options
  });
  return { read, reads };
}

const folder = () => mkdtempSync(join(tmpdir(), "hive-file-memo-"));

test("a file that has not moved is read once and then answered from memory", () => {
  const dir = folder();
  const file = join(dir, "errands.json");
  writeFileSync(file, '{"seat":{"errand":"one"}}');
  const { read, reads } = counted(JSON.parse);
  assert.deepEqual(read(file), { seat: { errand: "one" } });
  assert.deepEqual(read(file), { seat: { errand: "one" } });
  assert.deepEqual(read(file), { seat: { errand: "one" } });
  assert.equal(reads.length, 1);
  rmSync(dir, { recursive: true, force: true });
});

test("a file that moved is read again, whoever wrote it", () => {
  const dir = folder();
  const file = join(dir, "errands.json");
  writeFileSync(file, '{"a":1}');
  const { read, reads } = counted(JSON.parse);
  assert.deepEqual(read(file), { a: 1 });
  writeFileSync(file, '{"a":2,"b":3}');
  assert.deepEqual(read(file), { a: 2, b: 3 });
  appendFileSync(file, " ");
  assert.deepEqual(read(file), { a: 2, b: 3 });
  assert.equal(reads.length, 3);
  rmSync(dir, { recursive: true, force: true });
});

test("a file touched a moment ago is read every time, so a second write in the same tick is not missed", () => {
  const dir = folder();
  const file = join(dir, "status.md");
  writeFileSync(file, "one");
  const { read, reads } = counted((text) => text, { now: Date.now });
  assert.equal(read(file), "one");
  assert.equal(read(file), "one");
  assert.equal(reads.length, 2);
  rmSync(dir, { recursive: true, force: true });
});

test("a missing file answers what the reader makes of nothing, and is looked for again next time", () => {
  const dir = folder();
  const file = join(dir, "parked.json");
  const { read, reads } = counted((text) => text ?? "none");
  assert.equal(read(file), "none");
  writeFileSync(file, "here");
  assert.equal(read(file), "here");
  rmSync(file);
  assert.equal(read(file), "none");
  assert.equal(reads.length, 1);
  rmSync(dir, { recursive: true, force: true });
});

test("memory holds a bounded number of files and lets the oldest go first", () => {
  const dir = folder();
  const files = ["a", "b", "c"].map((name) => join(dir, name));
  for (const file of files) writeFileSync(file, file);
  const { read, reads } = counted((text) => text, { held: 2 });
  for (const file of files) read(file);
  read(files[2]);
  read(files[1]);
  assert.equal(reads.length, 3);
  read(files[0]);
  assert.equal(reads.length, 4);
  rmSync(dir, { recursive: true, force: true });
});

test("the stamp changes with every write and is empty for a file that is not there", () => {
  const dir = folder();
  const file = join(dir, "events.ndjson");
  assert.equal(stampOf(file), null);
  writeFileSync(file, "{}\n");
  const first = stampOf(file);
  appendFileSync(file, "{}\n");
  assert.notEqual(stampOf(file).key, first.key);
  assert.ok(Math.abs(stampOf(file).at - Date.now()) < 60000);
  rmSync(dir, { recursive: true, force: true });
});

test("what a reader changes inside the answer never reaches the next reader", () => {
  const dir = folder();
  const file = join(dir, "errands.json");
  writeFileSync(file, '{"seat":{"errand":"one","prs":[]}}');
  const { read, reads } = counted(JSON.parse);
  const first = read(file);
  first.seat.errand = "changed by a reader";
  first.seat.prs.push("o/r#1");
  const second = read(file);
  assert.deepEqual(second, { seat: { errand: "one", prs: [] } });
  second.seat.errand = "changed again";
  assert.deepEqual(read(file), { seat: { errand: "one", prs: [] } });
  assert.equal(reads.length, 1, "the copies must not cost a read of the file");
  rmSync(dir, { recursive: true, force: true });
});
