import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { app } from "./dom.mjs";

const { keepItsRoom, letItSettle } = await app("cell-swap");
const { growTo } = await app("cell-grow");

const ROOM = 500;

const ABOVE = 900;

const px = (value) => parseFloat(value) || 0;

let scroll = null;

let said = null;

let words = 0;

let flying = null;

const tall = () => (flying ? px(flying[0].height) : Math.max(words, px(said.style.minHeight)));

beforeEach(() => {
  document.body.classList.add("look-cell");
  flying = null;
  words = 300;
  let y = 0;
  scroll = document.createElement("div");
  scroll.className = "sv-scroll";
  said = document.createElement("div");
  scroll.append(said);
  document.body.append(scroll);
  const end = () => ABOVE + tall() - ROOM;
  Object.defineProperty(scroll, "scrollTop", { get: () => (y = Math.min(y, end())), set: (value) => { y = Math.max(0, Math.min(value, end())); } });
  Object.defineProperty(said, "offsetHeight", { get: () => { y = Math.min(y, end()); return tall(); } });
  said.getBoundingClientRect = () => { y = Math.min(y, end()); return { width: 300, height: tall() }; };
  said.animate = (frames) => { flying = frames; return { finished: new Promise(() => {}), cancel() {} }; };
  scroll.scrollTop = end();
});

afterEach(() => {
  scroll.remove();
  document.body.classList.remove("look-cell");
});

test("a message changed for a shorter one shrinks from its own size, and the chat above it does not fall", () => {
  const was = scroll.scrollTop;
  const room = keepItsRoom(said);
  words = 40;
  assert.equal(scroll.scrollTop, was, "the room is kept while the new words arrive");
  letItSettle(room);
  assert.deepEqual(flying.map((one) => one.height), ["300px", "40px"]);
  assert.equal(scroll.scrollTop, was, "measuring the new size does not cost the place of the chat");
});

test("a box that closes keeps the place of the chat too", () => {
  const was = scroll.scrollTop;
  growTo({ scroll }, said, () => { words = 60; });
  assert.deepEqual(flying.map((one) => one.height), ["300px", "60px"]);
  assert.equal(scroll.scrollTop, was);
});
