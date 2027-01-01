import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "./dom.mjs";

const { markEdges, softenEdges, wholeIn } = await app("soft-edges");

function strip({ left = 0, room = 200, wide = 500 } = {}) {
  const el = document.createElement("div");
  Object.defineProperties(el, {
    clientWidth: { value: room, configurable: true },
    scrollWidth: { value: wide, configurable: true },
    scrollLeft: { value: left, writable: true, configurable: true }
  });
  return el;
}

const sides = (el) => [el.classList.contains("more-before"), el.classList.contains("more-after")];

test("a row that fits has no soft edge", () => {
  const el = strip({ wide: 200 });
  markEdges(el);
  assert.deepEqual(sides(el), [false, false]);
});

test("the edge softens only on the side that hides something", () => {
  const el = strip();
  markEdges(el);
  assert.deepEqual(sides(el), [false, true]);
  el.scrollLeft = 120;
  markEdges(el);
  assert.deepEqual(sides(el), [true, true]);
  el.scrollLeft = 300;
  markEdges(el);
  assert.deepEqual(sides(el), [true, false]);
});

test("scrolling the row moves the soft edge", () => {
  const el = strip();
  softenEdges(el);
  el.scrollLeft = 300;
  el.dispatchEvent(new Event("scroll"));
  assert.deepEqual(sides(el), [true, false]);
});

test("a tab cut by the edge is not whole", () => {
  const el = strip();
  const tab = document.createElement("div");
  el.getBoundingClientRect = () => ({ left: 0, right: 200 });
  tab.getBoundingClientRect = () => ({ left: 90, right: 190 });
  assert.equal(wholeIn(el, tab), true);
  tab.getBoundingClientRect = () => ({ left: 150, right: 250 });
  assert.equal(wholeIn(el, tab), false);
  assert.equal(wholeIn(el, null), false);
});
