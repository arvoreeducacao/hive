import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { hubClaudeModels, hubOfMachine } from "../engine/hub-models.mjs";

const files = (map) => (file) => {
  if (!(file in map)) throw new Error(`ENOENT ${file}`);
  return map[file];
};

test("the hub comes from the environment first, then from the machine's config", () => {
  assert.equal(hubOfMachine({ HIVE_HUB: "/work/hub", HIVE_STATE_DIR: "/s" }, files({})), "/work/hub");
  assert.equal(hubOfMachine({ HIVE_STATE_DIR: "/s" }, files({ [join("/s", "config")]: "HIVE_DEV=ana\nHIVE_HUB=\"/work/hub\"\n" })), "/work/hub");
  assert.equal(hubOfMachine({ HIVE_STATE_DIR: "/s" }, () => ""), "");
});

test("the claude models come from the hub's hive.json, and a missing or broken file gives none", () => {
  const env = { HIVE_HUB: "/work/hub" };
  const manifest = JSON.stringify({ repos: [], models: { claude: ["claude-opus-5-6"] } });
  assert.deepEqual(hubClaudeModels(env, files({ [join("/work/hub", "hive.json")]: manifest })), ["claude-opus-5-6"]);
  assert.deepEqual(hubClaudeModels(env, files({ [join("/work/hub", "hive.json")]: "{not json" })), []);
  assert.deepEqual(hubClaudeModels(env, () => ""), []);
  assert.deepEqual(hubClaudeModels({ HIVE_STATE_DIR: "/s" }, () => ""), []);
});
