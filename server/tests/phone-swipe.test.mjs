import assert from "node:assert/strict";
import { test } from "node:test";

import { isTap, systemSwipesBack } from "../phone/swipe.mjs";

test("only on an iPhone or an iPad does the system carry the page back by itself", () => {
  assert.equal(systemSwipesBack({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 AcmeTools/1", platform: "iPhone", maxTouchPoints: 5 }), true);
  assert.equal(systemSwipesBack({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari", platform: "MacIntel", maxTouchPoints: 5 }), true, "an iPad says it is a Mac");
  assert.equal(systemSwipesBack({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari", platform: "MacIntel", maxTouchPoints: 0 }), false);
  assert.equal(systemSwipesBack({ userAgent: "Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/141 Mobile", platform: "Linux armv81", maxTouchPoints: 5 }), false);
  assert.equal(systemSwipesBack(), false);
});

test("a finger that slid over the field or stayed on it did not ask for the keyboard", () => {
  const from = { x: 160, y: 800, at: 1000 };
  assert.equal(isTap(from, { x: 163, y: 802, at: 1080 }), true);
  assert.equal(isTap(from, { x: 160, y: 760, at: 1080 }), false, "it was dragging the page");
  assert.equal(isTap(from, { x: 160, y: 800, at: 1700 }), false, "it was holding to paste");
  assert.equal(isTap(null, { x: 160, y: 800, at: 1080 }), false);
});
