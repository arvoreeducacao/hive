import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "./dom.mjs";

const { phonePicturesIn } = await app("pure-helpers");

const shot = (name) => `/home/ana/.hive/shots/cadencia/${name}`;

test("a message the phone sent before pictures travelled as pictures shows them, not their paths", () => {
  assert.deepEqual(phonePicturesIn(`look at this ${shot("celular-111.jpg")} ${shot("celular-111-1.png")}`), { text: "look at this [Image #1] [Image #2]", images: [shot("celular-111.jpg"), shot("celular-111-1.png")] });
  assert.deepEqual(phonePicturesIn(shot("celular-111.jpg")), { text: "[Image #1]", images: [shot("celular-111.jpg")] });
});

test("a path the person wrote about stays a path", () => {
  for (const said of ["ship it", `open ${shot("celular-111.jpg")} and tell me`, "/home/ana/shots/plan.png", ""]) assert.deepEqual(phonePicturesIn(said), { text: said, images: [] });
});
