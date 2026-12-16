import { test } from "node:test";
import assert from "node:assert/strict";
import { posix, win32 } from "node:path";

import { inTree, sameTree } from "../lib/tree-paths.mjs";

test("a folder is in a tree when it is the tree or sits under it, and a sibling that shares the name is not", () => {
  assert.equal(inTree("/hub/wt-api", "/hub/wt-api", posix), true);
  assert.equal(inTree("/hub/wt-api/app/src", "/hub/wt-api", posix), true);
  assert.equal(inTree("/hub/wt-api-2", "/hub/wt-api", posix), false);
  assert.equal(inTree("/hub", "/hub/wt-api", posix), false);
  assert.equal(inTree("/hub/wt-api/..notes", "/hub/wt-api", posix), true);
});

test("on windows the folder a seat says with backslashes is in the tree git lists with forward slashes", () => {
  assert.equal(inTree("C:\\Users\\ana\\wt-api", "C:/Users/ana/wt-api", win32), true);
  assert.equal(inTree("C:\\Users\\ana\\wt-api\\app", "C:/Users/ana/wt-api", win32), true);
  assert.equal(inTree("c:\\users\\ana\\WT-API\\app", "C:/Users/ana/wt-api", win32), true, "windows does not care how a folder is cased");
  assert.equal(inTree("C:\\Users\\ana\\wt-api-2", "C:/Users/ana/wt-api", win32), false);
  assert.equal(inTree("D:\\Users\\ana\\wt-api", "C:/Users/ana/wt-api", win32), false);
});

test("a folder nobody said is in no tree", () => {
  assert.equal(inTree("", "/hub/wt-api", posix), false);
  assert.equal(inTree("/hub/wt-api", "", posix), false);
  assert.equal(inTree(undefined, "/hub/wt-api", posix), false);
});

test("the same tree is the same folder however it is spelled, and never one inside it", () => {
  assert.equal(sameTree("/hub/wt-api", "/hub/wt-api/", posix), true);
  assert.equal(sameTree("/hub/wt-api", "/hub/wt-api/app", posix), false);
  assert.equal(sameTree("C:\\Users\\ana\\wt-api", "C:/Users/ana/wt-api", win32), true);
  assert.equal(sameTree("C:\\Users\\ana\\wt-api", "C:/Users/ana/wt-api/app", win32), false);
  assert.equal(sameTree("", "", posix), false);
});
