import { test } from "node:test";
import assert from "node:assert/strict";
import { until } from "./dom.mjs";

const box = (look) => {
  const el = document.createElement("div");
  el.className = look;
  document.body.appendChild(el);
  return el;
};

const failure = (check) => {
  try { check(); } catch (error) { return error; }
  return null;
};

test("a check that fails on an element reports its name, never the whole page", () => {
  const error = failure(() => assert.equal(box("card open"), null));
  assert.equal(error.code, "ERR_ASSERTION");
  assert.equal(error.actual, '<div class="card open">');
  assert.equal(error.expected, null);
  assert.equal(failure(() => assert.equal(box("card"), null, "the card is gone")).message, "the card is gone");
});

test("two elements that look the same are still two elements", () => {
  const [one, other] = [box("card"), box("card")];
  assert.equal(failure(() => assert.equal(one, other))?.code, "ERR_ASSERTION");
  assert.equal(failure(() => assert.equal(one, one)), null);
  assert.equal(failure(() => assert.deepEqual([one, 1], [one, 1])), null);
  assert.deepEqual(failure(() => assert.deepEqual([one], [])).actual, ['<div class="card">']);
});

test("waiting ends as soon as the condition holds, and gives up in the end", async () => {
  let ready = false;
  setTimeout(() => { ready = true; }, 20);
  await until(() => ready);
  assert.equal(ready, true);
  await until(() => false, 30);
});
