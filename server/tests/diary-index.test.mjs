import test from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, truncateSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { INDEX_VERSION, createDiaryIndex } from "../diary-index.mjs";
import { diaryText, partialLine, syntheticDiary } from "./synthetic-diary.mjs";

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

function bench() {
  const root = mkdtempSync(join(tmpdir(), "diary-index-"));
  const dir = join(root, "events-index");
  mkdirSync(dir, { recursive: true });
  mkdirSync(join(root, "events"), { recursive: true });
  const file = join(root, "events", "chat.ndjson");
  const opened = [];
  const index = (options = {}) => {
    const one = createDiaryIndex({ dir, chunkBytes: 512, persistAfterMs: 5, ...options });
    opened.push(one);
    return one;
  };
  const quiet = async () => { for (const one of opened) one.stop(); await wait(30); };
  return { root, dir, file, index, quiet, gone: () => { for (const one of opened) one.stop(); rmSync(root, { recursive: true, force: true }); } };
}

const shape = (snapshot) => ({ marks: snapshot.marks.slice(0, snapshot.humans), rows: snapshot.rows, results: snapshot.results, maxSeq: snapshot.maxSeq });

async function fromScratch(file) {
  const scratchDir = mkdtempSync(join(tmpdir(), "diary-index-scratch-"));
  const fresh = createDiaryIndex({ dir: scratchDir, chunkBytes: 4096 });
  try {
    return shape(await fresh.ready(file));
  } finally {
    fresh.stop();
    rmSync(scratchDir, { recursive: true, force: true });
  }
}

async function sidecarSettles(path, size) {
  for (let round = 0; round < 100; round += 1) {
    let held = null;
    try { held = JSON.parse(readFileSync(path, "utf8")); } catch {}
    if (held?.bytes === size) return held;
    await wait(10);
  }
  assert.fail(`the sidecar never reached ${size} bytes`);
}

test("the index grows with the diary, line by line, and ends where a fresh build ends", async () => {
  const { file, index, gone } = bench();
  try {
    const { lines } = syntheticDiary({ turns: 9 });
    writeFileSync(file, diaryText(lines.slice(0, 20)));
    const diary = index();
    const first = await diary.ready(file);
    assert.equal(first.rebuilt, true, "nothing was there to trust, so it was built");

    const cut = partialLine(JSON.parse(lines[40]).seq);
    appendFileSync(file, `${lines.slice(20, 40).join("\n")}\n${cut}`);
    const growing = await diary.ready(file);
    assert.equal(growing.rebuilt, false, "an append is read from where the index stopped");
    assert.equal(growing.pendingSeq, JSON.parse(lines[40]).seq, "the line still being written is not indexed, but its seq is seen");
    assert.deepEqual(shape(growing), await fromScratch(file));

    appendFileSync(file, `${lines[40].slice(cut.length)}\n${lines.slice(41).join("\n")}\n`);
    const whole = await diary.ready(file);
    assert.equal(whole.rebuilt, false);
    assert.equal(whole.pendingSeq, 0);
    assert.equal(whole.humans, 9);
    assert.deepEqual(shape(whole), await fromScratch(file));
    for (const [offset, seq] of whole.marks) {
      const line = readFileSync(file).subarray(offset).toString("utf8").split("\n")[0];
      assert.equal(JSON.parse(line).seq, seq, "every mark points at the start of its own line");
      assert.equal(JSON.parse(line).subtype, "say");
    }
  } finally {
    gone();
  }
});

test("a restart picks the index up from its sidecar instead of reading the whole diary again", async () => {
  const { file, index, gone } = bench();
  try {
    const { lines } = syntheticDiary({ turns: 6 });
    writeFileSync(file, diaryText(lines));
    const before = await index().ready(file);
    const kept = await sidecarSettles(index().sidecarOf(file), statSync(file).size);
    assert.equal(kept.version, INDEX_VERSION);
    const after = await index().ready(file);
    assert.equal(after.rebuilt, false, "the sidecar was there and still holds");
    assert.deepEqual(shape(after), shape(before));
  } finally {
    gone();
  }
});

test("a missing, broken or older sidecar is rebuilt from the diary", async () => {
  const { file, index, quiet, gone } = bench();
  try {
    const { lines } = syntheticDiary({ turns: 6 });
    writeFileSync(file, diaryText(lines));
    const sidecar = index().sidecarOf(file);
    const truth = await fromScratch(file);

    for (const [label, plant] of [
      ["missing", () => { if (existsSync(sidecar)) unlinkSync(sidecar); }],
      ["broken", () => writeFileSync(sidecar, "{not json")],
      ["older", () => writeFileSync(sidecar, JSON.stringify({ ...JSON.parse(readFileSync(sidecar, "utf8")), version: INDEX_VERSION - 1 }))]
    ]) {
      await index().ready(file);
      await sidecarSettles(sidecar, statSync(file).size);
      await quiet();
      plant();
      const read = await index().ready(file);
      assert.equal(read.rebuilt, true, `a ${label} sidecar was trusted`);
      assert.deepEqual(shape(read), truth, label);
    }
  } finally {
    gone();
  }
});

test("a diary cut short or written over is rebuilt, never trusted to the old offsets", async () => {
  const { file, index, gone } = bench();
  try {
    const long = syntheticDiary({ turns: 8 });
    writeFileSync(file, diaryText(long.lines));
    const diary = index();
    await diary.ready(file);

    truncateSync(file, Math.floor(statSync(file).size / 2));
    const shorter = await diary.ready(file);
    assert.equal(shorter.rebuilt, true, "a file shorter than the index was trusted");
    assert.deepEqual(shape(shorter), await fromScratch(file));

    const other = syntheticDiary({ turns: 11, textBytes: 900 });
    writeFileSync(file, diaryText(other.lines));
    const rewritten = await diary.ready(file);
    assert.equal(rewritten.rebuilt, true, "a diary written over in place, longer than before, was trusted");
    assert.deepEqual(shape(rewritten), await fromScratch(file));

    unlinkSync(file);
    writeFileSync(file, diaryText(long.lines));
    const reborn = await diary.ready(file);
    assert.equal(reborn.rebuilt, true, "a diary deleted and born again was trusted");
    assert.deepEqual(shape(reborn), await fromScratch(file));

    unlinkSync(file);
    assert.equal(await diary.ready(file), null, "a diary that is gone has no index");
  } finally {
    gone();
  }
});

test("a touch from the tail moves the index forward without anybody reading the chat", async () => {
  const { file, index, gone } = bench();
  try {
    const { lines } = syntheticDiary({ turns: 6 });
    writeFileSync(file, diaryText(lines.slice(0, 15)));
    const diary = index();
    diary.touch(file);
    await wait(20);
    assert.equal(existsSync(diary.sidecarOf(file)), false, "a chat nobody opened is not indexed by the tail");

    await diary.ready(file);
    appendFileSync(file, diaryText(lines.slice(15)));
    diary.touch(file);
    diary.touch(file);
    const kept = await sidecarSettles(diary.sidecarOf(file), statSync(file).size);
    assert.equal(kept.marks.length, 6);
    assert.deepEqual({ marks: kept.marks, rows: kept.rows, results: kept.results, maxSeq: kept.maxSeq }, await fromScratch(file));
  } finally {
    gone();
  }
});
