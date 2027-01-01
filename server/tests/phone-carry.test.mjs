import assert from "node:assert/strict";
import { test } from "node:test";

import { createCarry, isMoved, isOver, sideways } from "../phone/carry.mjs";

const classes = () => {
  const worn = new Set();
  return { worn, add: (...names) => names.forEach((one) => worn.add(one)), remove: (...names) => names.forEach((one) => worn.delete(one)), toggle: (name, on) => (on ? worn.add(name) : worn.delete(name)) };
};

const piece = (rect = {}) => {
  const list = classes();
  return {
    classList: list, style: {}, textContent: "", held: [],
    set className(text) { list.worn.clear(); text.split(" ").filter(Boolean).forEach((one) => list.worn.add(one)); },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0, ...rect }),
    replaceChildren(...all) { this.held = all; },
    removeAttribute(name) { if (name === "style") this.style = {}; },
    cloneNode: () => piece(rect),
    animate() {}
  };
};

function stage() {
  const root = piece();
  const [held, hint, target, row] = [piece(), piece(), piece({ left: 300, top: 760, width: 52, height: 52 }), piece({ top: 250, width: 402, height: 67 })];
  const box = Object.assign(piece({ width: 402, height: 874 }), { children: [held, hint], ownerDocument: { documentElement: root } });
  const felt = [];
  const did = [];
  const carry = createCarry({ box, target, says: (over) => (over ? "let go" : "drag it here"), feel: (one) => felt.push(one), still: () => true });
  const drop = (lost = false) => carry.drop({ lost, onStill: () => did.push("still"), onBack: () => did.push("back"), onIn: () => did.push("in") });
  return { carry, box, held, hint, target, row, root, felt, did, drop, from: { x: 150, y: 280 } };
}

test("a finger that trembles has not moved, and one near the buttons is over them only after it travelled", () => {
  const from = { x: 150, y: 280 };
  assert.equal(isMoved(from, { x: 155, y: 284 }), false);
  assert.equal(isMoved(from, { x: 150, y: 295 }), true);
  assert.equal(isOver({ from, at: { x: 150, y: 600 }, line: 760 }), false);
  assert.equal(isOver({ from, at: { x: 40, y: 740 }, line: 760 }), true, "anywhere along the foot of the screen, not only on the button");
  assert.equal(isOver({ from: { x: 150, y: 740 }, at: { x: 150, y: 752 }, line: 760 }), false, "a row that sits by the buttons");
});

test("the card follows the finger down and barely to the sides, so it never leaves the screen", () => {
  assert.equal(sideways(40), 12);
  assert.equal(sideways(-400), -28);
});

test("dragging leaves the empty place in the list, says where to go and lights the button when it is there", () => {
  const { carry, box, held, hint, target, row, root, felt, did, drop, from } = stage();
  carry.take(row, from);
  assert.ok(row.classList.worn.has("slot"));
  assert.equal(hint.textContent, "");
  carry.move({ x: 150, y: 400 });
  assert.equal(held.style.translate, "0px 120px");
  assert.equal(hint.textContent, "drag it here");
  assert.ok(root.classList.worn.has("carrying"));
  carry.move({ x: 250, y: 780 });
  carry.move({ x: 250, y: 782 });
  assert.equal(hint.textContent, "let go");
  assert.ok(target.classList.worn.has("hot"));
  assert.deepEqual(felt, ["pick"], "one touch when it arrives");
  drop();
  assert.deepEqual(did, ["in"]);
  assert.equal(carry.on, false);
  assert.deepEqual([...box.classList.worn, ...row.classList.worn, ...root.classList.worn, ...target.classList.worn], ["carry"]);
});

test("letting go without moving opens the menu, and anywhere else gives the chat back to the list", () => {
  const { carry, row, did, drop, from } = stage();
  carry.take(row, from);
  drop();
  carry.take(row, from);
  carry.move({ x: 150, y: 420 });
  drop();
  carry.take(row, from);
  carry.move({ x: 250, y: 780 });
  drop(true);
  assert.deepEqual(did, ["still", "back", "back"], "a touch the system took away moves nothing");
});
