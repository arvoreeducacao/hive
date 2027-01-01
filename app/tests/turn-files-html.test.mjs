import { test } from "node:test";
import assert from "node:assert/strict";

const { checkpointsOfTurns, pathIn } = await import(new URL("../src/app/turn-files-html.js", import.meta.url).href);

const PATHS = [
  { path: "app/src/app/turn-files.js", added: 10, removed: 2 },
  { path: "app/src/app/turn-files-html.js", added: 80, removed: 0 },
  { path: "app/tests/turn-files.test.mjs", added: 5, removed: 1 },
  { path: "README.md", added: 1, removed: 1 }
];

const TURN = { ordinal: 4, at: 5000, files: 4, added: 96, removed: 4, paths: PATHS };

test("a checkpoint belongs to the last turn asked before it was kept, and a baseline or an empty one to none", () => {
  const list = [{ ordinal: 1, at: 0, baseline: true, files: 0 }, { ordinal: 2, at: 2000, files: 1 }, { ordinal: 3, at: 9000, files: 2 }, { ordinal: 4, at: 9500, files: 0 }];
  const byTurn = checkpointsOfTurns([1000, 5000, 12000], list);
  assert.deepEqual([...byTurn].map(([turn, one]) => [turn, one.ordinal]), [[0, 2], [1, 3]]);
  assert.equal(checkpointsOfTurns([2400], [{ ordinal: 5, at: 2000, files: 1 }]).get(0)?.ordinal, 5, "kept in the same second the turn was asked");
});

test("an edit links to the diff of its turn by the path the turn kept, even through a symlinked one", () => {
  assert.equal(pathIn(TURN, "/private/w/hive/README.md"), "README.md");
  assert.equal(pathIn(TURN, "/w/hive/app/src/app/turn-files.js"), "app/src/app/turn-files.js");
  assert.equal(pathIn(TURN, "/w/hive/other.js"), "");
  assert.equal(pathIn(null, "a.js"), "");
});
