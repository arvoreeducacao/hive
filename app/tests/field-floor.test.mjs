import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const at = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
globalThis.document = { body: { classList: { contains: (name) => name === "look-cell" && globalThis.wearsCell } } };
const { FIELD_FLOOR, writeFromTheFloor } = await import("../src/app/field-floor.js");

function field({ disabled = false } = {}) {
  let hear;
  const textarea = { disabled, focused: 0, focus() { this.focused++; } };
  writeFromTheFloor({ addEventListener: (kind, fn) => { assert.equal(kind, "mousedown"); hear = fn; } }, textarea);
  const press = (selector, button = 0) => {
    let held = false;
    hear({ button, target: { matches: (list) => list.split(", ").includes(selector) }, preventDefault: () => { held = true; } });
    return held;
  };
  return { textarea, press };
}

test("a press anywhere on the floor of the field puts the caret in it", () => {
  globalThis.wearsCell = true;
  const { textarea, press } = field();
  for (const spot of FIELD_FLOOR.split(", ")) assert.equal(press(spot), true, spot);
  assert.equal(textarea.focused, FIELD_FLOOR.split(", ").length);
});

test("a button inside the field, another mouse button and the classic look keep their own press", () => {
  globalThis.wearsCell = true;
  const { textarea, press } = field();
  assert.equal(press(".sv-clip"), false);
  assert.equal(press(".sv-bar", 2), false);
  globalThis.wearsCell = false;
  assert.equal(press(".sv-bar"), false);
  assert.equal(textarea.focused, 0);
});

test("a field that cannot be written on does not take the caret", () => {
  globalThis.wearsCell = true;
  const { textarea, press } = field({ disabled: true });
  press(".sv-bar");
  assert.equal(textarea.focused, 0);
});

test("the field keeps its size in every chat, only its buttons go quiet", () => {
  const rules = at("../assets/cell.css").split("\n").filter((line) => line.includes(".tile:not(.focused)") && line.includes(".sv-composer") && line.includes(".sv-bar"));
  assert.equal(rules.length, 1);
  assert.match(rules[0], /\{ opacity: \.4; \}$/);
});

test("both fields hear a press on their floor", () => {
  for (const file of ["chat-stretches.js", "draft-seat.js"]) assert.match(at(`../src/app/${file}`), /writeFromTheFloor\([^\n]*textarea\);/, file);
});
