import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

await state();
const { $ } = await app("core");
const { bootSolid } = await app("shared");
await app("new-chat");
await app("rail-edge");
bootSolid();

document.body.classList.add("experience-raycast");
document.dispatchEvent(new CustomEvent("hive:experience", { detail: { experience: "raycast", was: "current" } }));

const edge = () => $("rail-edge");
const folded = () => $("shell").classList.contains("rail-min");
const saved = () => localStorage.getItem("hive-rail-min");
const fire = (type, x, extra = {}) => edge().dispatchEvent(new window.PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, button: 0, clientX: x, ...extra }));

function expanded() {
  $("shell").classList.remove("rail-min");
  localStorage.setItem("hive-rail-min", "");
}

test("the edge of the rail is a handle beside the toggle, shown only in the default look", () => {
  assert.ok(edge(), "the handle exists");
  assert.equal(edge().previousElementSibling, $("rail-toggle"));
  assert.equal(edge().getAttribute("role"), "separator");
  assert.equal(edge().hidden, false);
  document.body.classList.remove("experience-raycast");
  document.dispatchEvent(new CustomEvent("hive:experience", { detail: { experience: "current", was: "raycast" } }));
  assert.equal(edge().hidden, true, "the old look has no handle, so the grid keeps two columns");
  document.body.classList.add("experience-raycast");
  document.dispatchEvent(new CustomEvent("hive:experience", { detail: { experience: "raycast", was: "current" } }));
});

test("dragging the edge far enough left folds the rail while held, and letting go keeps it folded", () => {
  expanded();
  fire("pointerdown", 244);
  fire("pointermove", 200);
  assert.equal(folded(), false, "a short pull does nothing");
  fire("pointermove", 120);
  assert.equal(folded(), true, "past the pull the rail folds as a preview");
  assert.equal(saved(), "", "the preview is not saved yet");
  fire("pointermove", 220);
  assert.equal(folded(), false, "turning back before letting go brings it back");
  fire("pointermove", 100);
  fire("pointerup", 100);
  assert.equal(folded(), true);
  assert.equal(saved(), "1");
  assert.match(edge().title, /show the sidebar/);
});

test("dragging the folded edge right shows the rail, and a click on it does the same", () => {
  fire("pointerdown", 56);
  fire("pointermove", 200);
  assert.equal(folded(), false);
  fire("pointerup", 200);
  assert.equal(folded(), false);
  assert.equal(saved(), "");
  $("shell").classList.add("rail-min");
  fire("pointerdown", 56);
  fire("pointerup", 57);
  assert.equal(folded(), false, "a click on the folded edge shows the rail");
  fire("pointerdown", 244);
  fire("pointerup", 244);
  assert.equal(folded(), false, "a click on the open edge leaves it open");
});

test("a drag the system takes away puts the rail back as it was", () => {
  expanded();
  fire("pointerdown", 244);
  fire("pointermove", 60);
  assert.equal(folded(), true);
  fire("pointercancel", 60);
  assert.equal(folded(), false);
  assert.equal(saved(), "");
  fire("pointerdown", 244);
  fire("pointermove", 60);
  window.dispatchEvent(new window.Event("blur"));
  assert.equal(folded(), false, "leaving the window mid-drag rolls it back too");
  assert.equal(document.body.classList.contains("rail-edge-dragging"), false);
});

test("in the conversation look the edge sets the width of the sidebar, folds it when pulled shut and keeps the width it had", () => {
  expanded();
  document.body.classList.add("look-cell", "no-motion");
  document.dispatchEvent(new CustomEvent("hive:look", { detail: "cell" }));
  const wide = () => document.body.style.getPropertyValue("--k-side");
  assert.equal(edge().title, "");
  assert.equal(edge().getAttribute("aria-valuenow"), "288");
  fire("pointerdown", 348);
  fire("pointermove", 400);
  assert.equal(wide(), "340px");
  fire("pointermove", 900);
  assert.equal(wide(), "440px", "it stops at the widest");
  fire("pointermove", 388);
  fire("pointerup", 388);
  assert.equal(wide(), "328px");
  assert.equal(localStorage.getItem("hive-rail-wide"), "328");
  fire("pointerdown", 388);
  fire("pointermove", 100);
  assert.equal(folded(), true);
  fire("pointerup", 120);
  assert.equal(wide(), "328px", "folding does not eat the width");
  assert.equal(saved(), "1");
  fire("pointerdown", 72);
  fire("pointerup", 72);
  assert.equal(folded(), false);
  edge().dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
  assert.equal(wide(), "344px");
  edge().dispatchEvent(new window.MouseEvent("dblclick", { bubbles: true }));
  assert.equal(wide(), "");
  assert.equal(localStorage.getItem("hive-rail-wide"), "");
  document.body.classList.remove("look-cell", "no-motion");
});
