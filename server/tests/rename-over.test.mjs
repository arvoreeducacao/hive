import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { RENAME_PAUSES_MS, heldOpen, renameOver, renameOverSync } from "../engine/rename-over.mjs";

const refusal = (code) => Object.assign(new Error(`${code}: operation not permitted, rename 'seat.json.tmp' -> 'seat.json'`), { code });

function refusing(codes) {
  const left = [...codes];
  const tried = [];
  return {
    tried,
    move(from, to) {
      tried.push([from, to]);
      const code = left.shift();
      if (code) throw refusal(code);
    }
  };
}

const total = (pauses) => pauses.reduce((sum, ms) => sum + ms, 0);

test("on Windows a rename refused because a reader holds the file is tried again until it lands", async () => {
  for (const code of ["EPERM", "EACCES", "EBUSY"]) {
    const { tried, move } = refusing([code, code, code]);
    const waited = [];
    await renameOver("seat.json.tmp", "seat.json", { platform: "win32", move, wait: async (ms) => { waited.push(ms); } });
    assert.equal(tried.length, 4, code);
    assert.deepEqual(tried.at(-1), ["seat.json.tmp", "seat.json"]);
    assert.deepEqual(waited, RENAME_PAUSES_MS.slice(0, 3), code);
  }
});

test("a file held for good gives up with the error it got, after about a second of tries", async () => {
  const { tried, move } = refusing(Array(1000).fill("EPERM"));
  const waited = [];
  await assert.rejects(
    renameOver("seat.json.tmp", "seat.json", { platform: "win32", move, wait: async (ms) => { waited.push(ms); } }),
    { code: "EPERM" }
  );
  assert.equal(tried.length, RENAME_PAUSES_MS.length + 1);
  assert.deepEqual(waited, RENAME_PAUSES_MS);
  assert.ok(total(RENAME_PAUSES_MS) <= 1000, "the retries stay bounded");
  assert.ok(RENAME_PAUSES_MS.slice(0, 100).every((ms) => ms <= 2), "a reader that lets go in milliseconds is caught in milliseconds");
});

test("on Linux and macOS a refused rename fails at once, as it always did", async () => {
  for (const platform of ["linux", "darwin"]) {
    const { tried, move } = refusing(["EPERM"]);
    let waited = 0;
    await assert.rejects(renameOver("a.tmp", "a", { platform, move, wait: async () => { waited++; } }), { code: "EPERM" });
    assert.equal(tried.length, 1, platform);
    assert.equal(waited, 0, platform);
    assert.equal(heldOpen(refusal("EPERM"), platform), false);
  }
});

test("an error that is not a held file is not waited on, on Windows either", async () => {
  for (const code of ["ENOENT", "ENOSPC", "EXDEV", "EISDIR"]) {
    const { tried, move } = refusing([code]);
    let waited = 0;
    await assert.rejects(renameOver("a.tmp", "a", { platform: "win32", move, wait: async () => { waited++; } }), { code });
    assert.equal(tried.length, 1, code);
    assert.equal(waited, 0, code);
  }
});

test("the writers that cannot await get the same tries, waited out in place", () => {
  const landed = refusing(["EBUSY", "EPERM"]);
  const waited = [];
  renameOverSync("drafts.json.tmp", "drafts.json", { platform: "win32", move: landed.move, wait: (ms) => { waited.push(ms); } });
  assert.equal(landed.tried.length, 3);
  assert.deepEqual(waited, RENAME_PAUSES_MS.slice(0, 2));

  const held = refusing(Array(1000).fill("EACCES"));
  assert.throws(() => renameOverSync("a.tmp", "a", { platform: "win32", move: held.move, wait: () => {} }), { code: "EACCES" });
  assert.equal(held.tried.length, RENAME_PAUSES_MS.length + 1);

  const unix = refusing(["EPERM"]);
  assert.throws(() => renameOverSync("a.tmp", "a", { platform: "linux", move: unix.move, wait: () => assert.fail("Linux never waits") }), { code: "EPERM" });
  assert.equal(unix.tried.length, 1);
});

test("a file another thread holds open is replaced once it lets go, and nothing is left beside it", async () => {
  const home = await mkdtemp(join(tmpdir(), "hive-rename-over-"));
  const file = join(home, "fleet.json");
  try {
    writeFileSync(file, "old");
    writeFileSync(`${file}.tmp`, "new");
    const holder = new Worker(
      `const { openSync, closeSync } = require("node:fs");
       const { parentPort, workerData } = require("node:worker_threads");
       const fd = openSync(workerData, "r");
       parentPort.postMessage("held");
       setTimeout(() => { closeSync(fd); parentPort.postMessage("free"); }, 60);`,
      { eval: true, workerData: file }
    );
    await once(holder, "message");
    renameOverSync(`${file}.tmp`, file);
    await once(holder, "exit");
    assert.equal(readFileSync(file, "utf8"), "new");
    assert.deepEqual(await readdir(home), ["fleet.json"]);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
