import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CLEANUP_DAYS_DEFAULT, CLEANUP_EVERY_MS, cleanCleanupDays, cleanCleanupFolders, cleanupDue, readCleanupStamp, readDuSizes, staleEntries, storageReport, sweepEntries, writeCleanupStamp } from "../lib/storage-cleanup.mjs";
import { cleanPatch } from "../lib/config.mjs";

const DAY = 24 * 60 * 60 * 1000;

test("the days default to 7, 0 turns the clean-up off, and a bad value falls back to 7 with a problem", () => {
  const problems = [];
  assert.equal(CLEANUP_DAYS_DEFAULT, 7);
  assert.equal(cleanCleanupDays(undefined, "config", problems), 7);
  assert.equal(cleanCleanupDays(0, "config", problems), 0);
  assert.equal(cleanCleanupDays(30, "config", problems), 30);
  assert.deepEqual(problems, []);
  assert.equal(cleanCleanupDays(1000, "config", problems), 7);
  assert.equal(problems.length, 1);
  assert.equal(cleanPatch({ cleanupAfterDays: 0 }).clean.cleanupAfterDays, 0);
});

test("every folder is cleaned unless the person switched it off, and a folder the hive does not clean is refused", () => {
  const problems = [];
  assert.deepEqual(cleanCleanupFolders(undefined, "config", problems), { events: true, videos: true, shots: true, scratch: true, worktrees: false, traces: true });
  assert.deepEqual(cleanCleanupFolders({ videos: false }, "config", problems), { events: true, videos: false, shots: true, scratch: true, worktrees: false, traces: true });
  assert.deepEqual(problems, []);
  cleanCleanupFolders({ stt: false }, "config", problems);
  assert.equal(problems.length, 1);
  assert.deepEqual(cleanPatch({ cleanupFolders: { shots: false } }).clean.cleanupFolders, { shots: false });
  assert.equal(cleanPatch({ cleanupFolders: { shelf: true } }).problems.length, 1);
});

test("the clean-up is due a day after the last one, so a computer that was off catches up when it is back", () => {
  const now = Date.UTC(2026, 11, 4, 12);
  assert.equal(cleanupDue({ lastAt: 0, now }), true);
  assert.equal(cleanupDue({ lastAt: now - 2 * 3600000, now }), false);
  assert.equal(cleanupDue({ lastAt: now - CLEANUP_EVERY_MS, now }), true);
  assert.equal(cleanupDue({ lastAt: now - 5 * DAY, now }), true);
  assert.equal(cleanupDue({ lastAt: now + DAY, now }), true, "a clock that went back does not freeze the clean-up");
});

test("an entry goes only when everything inside it sat untouched past the days", () => {
  const now = Date.now();
  const entries = [{ name: "old", at: now - 8 * DAY }, { name: "fresh", at: now - 2 * DAY }, { name: "unknown", at: 0 }];
  assert.deepEqual(staleEntries(entries, { now, days: 7 }).map((one) => one.name), ["old"]);
  assert.deepEqual(staleEntries(entries, { now, days: 0 }), []);
});

test("sweeping a folder removes the old entries, keeps a folder with one fresh file inside, and says what it freed", async () => {
  const home = mkdtempSync(join(tmpdir(), "storage-cleanup-"));
  const now = Date.now();
  const old = (path) => utimesSync(path, (now - 10 * DAY) / 1000, (now - 10 * DAY) / 1000);
  writeFileSync(join(home, "old.mp4"), "12345");
  old(join(home, "old.mp4"));
  mkdirSync(join(home, "render-a"));
  writeFileSync(join(home, "render-a", "frame.png"), "123");
  old(join(home, "render-a", "frame.png"));
  old(join(home, "render-a"));
  mkdirSync(join(home, "render-b"));
  writeFileSync(join(home, "render-b", "old.png"), "1");
  old(join(home, "render-b", "old.png"));
  writeFileSync(join(home, "render-b", "new.png"), "1");
  old(join(home, "render-b"));
  writeFileSync(join(home, "today.mp4"), "1");
  const said = await sweepEntries(home, { now, days: 7 });
  assert.deepEqual(said.gone.sort(), ["old.mp4", "render-a"]);
  assert.equal(said.freed, 8);
  assert.equal(existsSync(join(home, "render-b", "old.png")), true);
  assert.equal(existsSync(join(home, "today.mp4")), true);
});

test("the stamp survives a restart and a missing stamp reads as never cleaned", async () => {
  const home = mkdtempSync(join(tmpdir(), "storage-stamp-"));
  const file = join(home, "cleanup.json");
  assert.deepEqual(await readCleanupStamp(file), { at: 0, freed: 0 });
  await writeCleanupStamp(file, { at: 123, freed: 456 });
  assert.deepEqual(await readCleanupStamp(file), { at: 123, freed: 456 });
});

test("the report lists the cleaned folders, then what stays, with sizes from du and the shelf marked unused on the Drive", () => {
  const home = "/h/.hive";
  const sizes = readDuSizes(["100\t/h/.hive", "40\t/h/.hive/events", "10\t/h/.hive/videos", "30\t/h/.hive/shelf"].join("\n"));
  const report = storageReport({ home, sizes, days: 7, folders: { events: true, videos: false, shots: true, scratch: true, worktrees: false, traces: true }, outside: { scratch: 7, worktrees: 9 }, stamp: { at: 1000, freed: 5 }, shelfUnused: true, now: 2000 });
  assert.equal(report.total, 100 * 1024);
  assert.deepEqual(report.rows.map((row) => [row.key, row.bytes, row.cleaned]), [
    ["events", 40 * 1024, true], ["videos", 10 * 1024, false], ["shots", 0, true], ["scratch", 7, true], ["worktrees", 9, false], ["traces", 0, true], ["shelf", 30 * 1024, false], ["stt", 0, false]
  ]);
  assert.equal(report.nextAt, 1000 + CLEANUP_EVERY_MS);
  assert.deepEqual(report.shelf, { bytes: 30 * 1024, unused: true });
  assert.equal(storageReport({ home, sizes, days: 0, folders: {}, stamp: { at: 0 }, shelfUnused: false }).nextAt, 0);
});
