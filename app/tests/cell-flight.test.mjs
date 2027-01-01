import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

await state();
const { between, saidEl, takeOff } = await app("cell-flight");
const { spread } = await app("cell-motion");

test("the words leave from where they were typed and end on the message", () => {
  const from = { x: 10, y: 500 };
  const to = { x: 210, y: 300 };
  assert.deepEqual(between(from, to, 0), from);
  assert.deepEqual(between(from, to, 1), to);
  assert.deepEqual(between(from, to, 4), to, "a late frame does not pass the message");
  const half = between(from, to, .5);
  assert.ok(half.x > 110 && half.x < 210, "most of the way is done early");
});

test("outside the conversation look nothing flies and the message stays in sight", () => {
  document.body.classList.remove("look-cell");
  const host = document.createElement("div");
  host.innerHTML = '<div class="scroll"><div class="sv-user" data-cid="c1-a">oi</div></div><textarea></textarea>';
  document.body.append(host);
  const e = { scroll: host.querySelector(".scroll") };
  takeOff(host, host.querySelector("textarea"))(() => saidEl(e, "c1-a"));
  assert.equal(host.querySelector(".cell-flying"), null);
  assert.equal(saidEl(e, "c1-a").style.visibility, "");
  host.remove();
});

test("a theme changes at once where the page cannot animate it", () => {
  let worn = 0;
  assert.equal(spread(() => { worn += 1; }), false);
  assert.equal(worn, 1);
});

test("no animation of the look is named twice, because the last one wins in silence", () => {
  const css = readFileSync(new URL("../assets/cell.css", import.meta.url), "utf8");
  const names = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((one) => one[1]);
  assert.deepEqual(names.filter((name, at) => names.indexOf(name) !== at), []);
});
