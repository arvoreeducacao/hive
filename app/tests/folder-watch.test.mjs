import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FIRST_LOOK_MS, LOOK_AGAIN_MS, RETRY_MS, lookDue, outOfTheWay } from "../lib/folder-watch.mjs";

const server = readFileSync(new URL("../server.mjs", import.meta.url), "utf8");
const brief = server.slice(server.indexOf("function worktreeBrief()"), server.indexOf("async function dropWorktree"));

test("the folders are first read some minutes after the start, then a few times a day", () => {
  assert.equal(lookDue({ bornAt: 1000, now: 1000 + FIRST_LOOK_MS - 1 }), false);
  assert.equal(lookDue({ bornAt: 1000, now: 1000 + FIRST_LOOK_MS }), true);
  assert.equal(lookDue({ bornAt: 1, lastAt: 5000, now: 5000 + LOOK_AGAIN_MS - 1 }), false);
  assert.equal(lookDue({ bornAt: 1, lastAt: 5000, now: 5000 + LOOK_AGAIN_MS }), true);
});

test("a read that failed is tried again soon, not hours later", () => {
  assert.equal(lookDue({ bornAt: 1, lastAt: 5000, failed: true, now: 5000 + RETRY_MS - 1 }), false);
  assert.equal(lookDue({ bornAt: 1, lastAt: 5000, failed: true, now: 5000 + RETRY_MS }), true);
});

test("the summary that every screen asks for never weighs a folder", () => {
  assert.match(brief, /lookDue\(/);
  assert.doesNotMatch(brief, /keepMeasuring|measureWorktrees/);
});

test("a read of the folders gives way to everything else", () => {
  assert.deepEqual(outOfTheWay(["bash", ["-c", "du"]], "darwin"), ["nice", ["-n", "19", "bash", "-c", "du"]]);
  assert.deepEqual(outOfTheWay(["bash", ["-c", "du"]], "win32"), ["bash", ["-c", "du"]]);
});
