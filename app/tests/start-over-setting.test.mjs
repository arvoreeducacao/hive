import { test } from "node:test";
import assert from "node:assert/strict";
import { START_OVER_DEFAULT_K, SEAT_TUNING_ENVS, cleanPatch, cleanStartOver, seatTuningEnv } from "../lib/config.mjs";
import { START_OVER_ENV } from "../../server/engine/start-over.mjs";
import { app, state } from "./dom.mjs";

await state();
const { startOverK } = await app("pure-helpers");

test("the extract a chat carries when it starts over reads in thousands of characters, and zero sums up instead", () => {
  const problems = [];
  assert.equal(cleanStartOver(undefined, "config", problems), START_OVER_DEFAULT_K);
  assert.equal(cleanStartOver(64, "config", problems), 64);
  assert.equal(cleanStartOver(0, "config", problems), 0);
  assert.deepEqual(problems, []);
  assert.equal(cleanStartOver(500, "config", problems), START_OVER_DEFAULT_K);
  assert.match(problems[0], /startOver should be 0/);
  for (const wrong of [null, "", true, false, "lots"]) assert.equal(cleanStartOver(wrong, "config", []), START_OVER_DEFAULT_K, `${JSON.stringify(wrong)} keeps the default instead of turning it off`);
  assert.equal(cleanStartOver("16", "config", []), 16);
  assert.equal(cleanPatch({ startOver: 16 }).clean.startOver, 16);
});

test("a seat hears the extract size only when it differs from the default, and loses it when it goes back", () => {
  assert.ok(SEAT_TUNING_ENVS.includes(START_OVER_ENV));
  assert.equal(seatTuningEnv({})[START_OVER_ENV], undefined);
  assert.equal(seatTuningEnv({ startOver: START_OVER_DEFAULT_K })[START_OVER_ENV], undefined);
  assert.equal(seatTuningEnv({ startOver: 0 })[START_OVER_ENV], "0");
  assert.equal(seatTuningEnv({ startOver: 96 })[START_OVER_ENV], "96000");
});

test("the settings field takes empty as the default, clamps the size and refuses what is not a number", () => {
  assert.equal(startOverK(""), START_OVER_DEFAULT_K);
  assert.equal(startOverK("0"), 0);
  assert.equal(startOverK("4"), 8);
  assert.equal(startOverK("500"), 128);
  assert.equal(startOverK("abc"), null);
});
