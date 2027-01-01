import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "./dom.mjs";

const { STEP_MS, dryInk, freshInk, inked, wordsDue } = await app("cell-letters");

const block = (html) => {
  const el = document.createElement("div");
  el.innerHTML = html;
  return el;
};

test("letters arrive by whole words, and a word cut in half waits for its other half", () => {
  assert.equal(wordsDue("agora sim vai", STEP_MS), "agora ".length);
  assert.equal(wordsDue("metad", STEP_MS), 0);
  assert.equal(wordsDue("metad", 1000), "metad".length);
  assert.equal(wordsDue("a", STEP_MS), 0);
});

test("a long backlog drains in a few steps instead of one word at a time", () => {
  const text = "palavra ".repeat(100);
  const first = wordsDue(text, STEP_MS);
  assert.ok(first > text.length / 8, `took ${first} of ${text.length}`);
  assert.ok(first < text.length);
  assert.equal(text[first - 1], " ");
});

test("only what just arrived fades in, and the words stay the same", () => {
  const ink = freshInk();
  const el = block("<p>primeira parte</p>");
  inked(ink, el, 0);
  el.innerHTML = "<p>primeira parte e <b>mais</b> um pouco</p>";
  inked(ink, el, 1000);
  assert.equal(el.textContent, "primeira parte e mais um pouco");
  assert.equal([...el.querySelectorAll(".cell-ink")].map((one) => one.textContent).join(""), " e mais um pouco");
  dryInk(el);
  assert.equal(el.querySelectorAll(".cell-ink").length, 0);
  assert.equal(el.innerHTML, "<p>primeira parte e <b>mais</b> um pouco</p>");
  clearTimeout(ink.tidy);
});

test("code keeps its own nodes, so the copy button still reads one text", () => {
  const ink = freshInk();
  const el = block("<p>veja</p><pre>const a = 1;</pre>");
  inked(ink, el, 0);
  assert.equal(el.querySelector("pre .cell-ink"), null);
  assert.equal(el.querySelector("p .cell-ink").textContent, "veja");
  clearTimeout(ink.tidy);
});
