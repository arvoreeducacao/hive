import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { MAC_KEY_CODES, carbonModsOf, ownerOf } = createRequire(import.meta.url)("../main/key-owner.js");

test("every key the shortcut editor can name has one code of the Mac keyboard", () => {
  const codes = Object.values(MAC_KEY_CODES);
  assert.equal(new Set(codes).size, codes.length);
  for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") assert.equal(typeof MAC_KEY_CODES[`Key${letter}`], "number", letter);
  for (let digit = 0; digit < 10; digit += 1) assert.equal(typeof MAC_KEY_CODES[`Digit${digit}`], "number");
  assert.deepEqual([MAC_KEY_CODES.Space, MAC_KEY_CODES.KeyA, MAC_KEY_CODES.F1, MAC_KEY_CODES.F20], [49, 0, 122, 90]);
});

test("the modifiers are the ones the system counts", () => {
  assert.equal(carbonModsOf({}), 0);
  assert.equal(carbonModsOf({ meta: true }), 0x100);
  assert.equal(carbonModsOf({ ctrl: true, shift: true }), 0x1200);
  assert.equal(carbonModsOf({ alt: true, meta: true, ctrl: false }), 0x900);
});

test("a key it does not know belongs to nobody", () => {
  assert.equal(ownerOf({ code: "Lang1", alt: true }), "");
  assert.equal(ownerOf(null), "");
});
