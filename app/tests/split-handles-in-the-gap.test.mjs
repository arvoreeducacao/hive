import { test } from "node:test";
import assert from "node:assert/strict";
import "./dom.mjs";

const HANDLE_WIDTH = 8;
const INFO_WIDTH = 380;
const THREAD_WIDTH = 392;

const pixels = (css) => [...String(css).replace(/var\(--[\w-]+,\s*([\d.]+px)\)/g, "$1").matchAll(/([+-])?\s*([\d.]+)px/g)]
  .reduce((sum, [, sign, value]) => sum + (sign === "-" ? -Number(value) : Number(value)), 0);

function measure(mode) {
  const tile = document.createElement("article");
  tile.className = `tile open ${mode}`.trim();
  tile.innerHTML = `<div class="side"></div><div class="well"></div><div class="x-split"></div><div class="x-split-thread"></div>`;
  document.body.append(tile);
  const look = getComputedStyle(tile);
  const centerOf = (handle) => pixels(getComputedStyle(tile.querySelector(handle)).left) + HANDLE_WIDTH / 2;
  const found = { pad: pixels(look.paddingLeft), gap: pixels(look.columnGap), info: centerOf(".x-split"), thread: centerOf(".x-split-thread") };
  tile.remove();
  return found;
}

test("with nothing beside the chat, the details handle sits on the line between the details and the chat", () => {
  assert.equal(measure("").info, INFO_WIDTH);
});

for (const mode of ["arting", "reviewing", "threading"]) {
  test(`with a pane open (${mode}), the details handle sits in the middle of the gap after the details`, () => {
    const { pad, gap, info } = measure(mode);
    assert.equal(gap, 12, "the pane layout keeps its gap");
    assert.equal(info, pad + INFO_WIDTH + gap / 2);
  });
}

test("with the slack thread open, the thread handle sits in the middle of the gap after the thread, apart from the details handle", () => {
  const { pad, gap, info, thread } = measure("threading");
  assert.equal(thread, pad + INFO_WIDTH + gap + THREAD_WIDTH + gap / 2);
  assert.notEqual(thread, info);
});
