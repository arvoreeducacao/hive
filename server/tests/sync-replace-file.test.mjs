import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { replaceFile } from "../sync/replace-file.mjs";

const place = () => mkdtempSync(join(tmpdir(), "hive-replace-"));
const stops = (code) => () => { throw Object.assign(new Error(code), { code }); };

test("a file is replaced whole, and nothing is left beside it", () => {
  const dir = place();
  const file = join(dir, "state.json");
  replaceFile(file, "one", { mode: 0o600 });
  replaceFile(file, "two", { mode: 0o600 });
  assert.equal(readFileSync(file, "utf8"), "two");
  assert.deepEqual(readdirSync(dir), ["state.json"]);
  if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
  rmSync(dir, { recursive: true, force: true });
});

test("a stop before the swap leaves the old file as it was", () => {
  const dir = place();
  const file = join(dir, "state.json");
  writeFileSync(file, "old");
  assert.throws(() => replaceFile(file, "new", { rename: stops("EIO") }), /EIO/);
  assert.equal(readFileSync(file, "utf8"), "old");
  rmSync(dir, { recursive: true, force: true });
});

test("a system that holds the file open still gets the new content", () => {
  const dir = place();
  const file = join(dir, "state.json");
  writeFileSync(file, "old");
  replaceFile(file, "new", { rename: stops("EPERM") });
  assert.equal(readFileSync(file, "utf8"), "new");
  assert.equal(existsSync(`${file}.fresh`), false);
  rmSync(dir, { recursive: true, force: true });
});
