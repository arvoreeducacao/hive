import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CHANNEL_CHOICES, CHANNEL_DEFAULT, cleanChannel, cleanPatch } from "../lib/config.mjs";

const server = readFileSync(new URL("../server.mjs", import.meta.url), "utf8");

test("everyone is on stable until they choose nightly", () => {
  assert.deepEqual(CHANNEL_CHOICES, ["stable", "nightly"]);
  assert.equal(CHANNEL_DEFAULT, "stable");
  const problems = [];
  assert.equal(cleanChannel(undefined, "config", problems), "stable");
  assert.equal(cleanChannel(" nightly ", "config", problems), "nightly");
  assert.deepEqual(problems, []);
  assert.equal(cleanChannel("beta", "config", problems), "stable");
  assert.deepEqual(problems, ["config: channel should be stable, nightly"]);
});

test("the channel is kept in the config file like any other choice", () => {
  assert.equal(cleanPatch({ channel: "nightly" }).clean.channel, "nightly");
  assert.match(server, /channel: cleanChannel\(raw\.channel, tilde\(CONFIG_FILE\), problems\),/);
  assert.match(server, /channel: raw\.channel !== undefined/);
});

test("a change of channel is not answered from the cache of the other one", () => {
  assert.match(server, /updateCache\.channel === channel/);
  assert.match(server, /updatePicked\(releases, BUILT_FROM, \{[^}]*channel \}\)/);
});
