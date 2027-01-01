import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "./dom.mjs";

const hive = await app("conversation-model");

const seat = () => ({
  name: "rute", tag: "t", where: "local", at: 0, atBottom: true, scroll: document.createElement("div"), host: document.createElement("div"),
  tools: new Map(), subs: new Map(), conv: hive.svConvSeed(), subsView: null, convView: { show() {} }
});

test("a turn's time reads like T3: tenths under ten seconds, then whole units", () => {
  assert.equal(hive.workedFor(3400), "3.4s");
  assert.equal(hive.workedFor(38000), "38s");
  assert.equal(hive.workedFor(125000), "2m 5s");
  assert.equal(hive.workedFor(3600000 + 61000), "1h 1m 1s");
  assert.equal(hive.workedFor(-1), "");
});

test("stopping a turn says how long it ran since the person asked, instead of how long the interrupt took", () => {
  const e = seat();
  hive.svConvLine(e, "sv-user", "arruma o login");
  e.conv.blocks.at(-1).at = "1000";
  e.at = 1000 + 125000;
  hive.svConvStopped(e);
  const said = e.conv.blocks.at(-1);
  assert.equal(said.kind, "meta");
  assert.match(said.cls, /sv-stopped/);
  assert.equal(said.text, "You stopped after 2m 5s");
});

test("a stop with no question in view still says the person stopped it", () => {
  const e = seat();
  e.at = 5000;
  hive.svConvStopped(e);
  assert.equal(e.conv.blocks.at(-1).text, "You stopped this response");
});
