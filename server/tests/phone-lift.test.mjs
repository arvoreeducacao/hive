import assert from "node:assert/strict";
import { test } from "node:test";

import { placeLift } from "../phone/lift.mjs";

const room = { height: 778 };

test("a message in the middle of the screen stays where it is, with the menu under it", () => {
  assert.deepEqual(placeLift({ from: { x: 8, y: 200 }, natural: 60, rows: 3, room, top: 56 }), { y: 200, height: 60, menu: 272, cut: false });
});

test("a message near the end goes up until the whole menu fits", () => {
  const { y, height, menu } = placeLift({ from: { x: 8, y: 700 }, natural: 60, rows: 3, room, top: 56 });
  assert.ok(y < 700);
  assert.equal(menu, y + height + 12);
  assert.ok(menu + 3 * 52 <= room.height);
});

test("a message whose start is above the screen comes back under the header", () => {
  assert.equal(placeLift({ from: { x: 8, y: -300 }, natural: 200, rows: 3, room, top: 56 }).y, 72);
});

test("a message taller than the screen is cut, and the menu is still in sight", () => {
  const { y, height, menu, cut } = placeLift({ from: { x: 8, y: -900 }, natural: 2400, rows: 3, room, top: 56 });
  assert.equal(cut, true);
  assert.ok(height < 2400 && y >= 72);
  assert.ok(menu + 3 * 52 <= room.height);
});
