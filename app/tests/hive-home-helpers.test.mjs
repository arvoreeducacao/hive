import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");

function twoHomes() {
  const root = mkdtempSync(join(tmpdir(), "hive-home-"));
  const home = join(root, "home");
  const hive = join(root, "second-hive");
  mkdirSync(home, { recursive: true });
  mkdirSync(hive, { recursive: true });
  return { root, home, hive };
}

function cleanEnv(extra) {
  const env = { ...process.env };
  for (const key of ["HIVE_SERVER_URL", "HIVE_STATE_DIR", "HIVE_HUB", "HIVE_SERVER_DIR"]) delete env[key];
  return { ...env, ...extra };
}

test("pair reads the server address from the config under HIVE_HOME, not from the default hive", () => {
  const { home, hive } = twoHomes();
  writeFileSync(join(hive, "config"), "HIVE_SERVER_URL=http://127.0.0.1:9\n");
  mkdirSync(join(home, ".hive"), { recursive: true });
  const r = spawnSync(process.execPath, [join(APP, "lib", "pair.mjs"), "list"], {
    env: cleanEnv({ HOME: home, HIVE_HOME: hive, HIVE_STATE_DIR: hive }),
    encoding: "utf8"
  });
  assert.notEqual(r.status, 0);
  assert.doesNotMatch(r.stderr, /no address written down/, "pair ignored the config of the hive HIVE_HOME names");
  assert.match(r.stderr, /no hive key yet/, "pair stopped before it reached the key, so this test proves nothing");
});
