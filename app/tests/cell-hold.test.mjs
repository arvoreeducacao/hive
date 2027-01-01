import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

const st = await state();
const { TWICE_MS, holdsTheWindow } = await app("cell-hold");
const { seatDrag } = await app("tiles");

const told = [];

let start = 0;

let tile = null;

const bridge = { hold: (by) => told.push(["hold", by.x, by.y]), drop: () => told.push(["drop"]), twice: () => told.push(["twice"]) };

const part = (name) => tile.querySelector(name);

function point(kind, on, x, y, at) {
  const ev = new window.Event(kind, { bubbles: true, cancelable: true });
  Object.defineProperties(ev, { button: { value: 0 }, pointerId: { value: 1 }, screenX: { value: x }, screenY: { value: y }, timeStamp: { value: start + at } });
  on.dispatchEvent(ev);
  return ev;
}

function click(on, x, y, at) {
  point("pointerdown", on, x, y, at);
  point("pointerup", on, x, y, at + 40);
  return point("click", on, x, y, at + 40);
}

beforeEach(() => {
  start += 60000;
  document.body.classList.add("look-cell");
  told.length = 0;
  st.data = { sessions: [{ name: "a" }], spawning: [], archived: [], pod: { up: false, name: "" } };
  st.blocks = [{ id: "b1", label: "", manual: true, keys: ["a"] }];
  st.open = null;
  st.planeOn = false;
  window.hiveWindow = bridge;
  tile = document.createElement("div");
  tile.className = "tile";
  tile.innerHTML = '<div class="side"><div class="t-head"><i class="rc-dot t-dot"></i><div class="t-ident"><span class="t-name">A long name</span></div><span class="cell-acts"><button type="button"></button></span></div></div>';
  document.body.append(tile);
  seatDrag(tile, "a");
});

afterEach(() => {
  point("pointercancel", document.body, 0, 0, 0);
  tile.remove();
  delete window.hiveWindow;
  document.body.classList.remove("look-cell", "head-clicked");
});

test("the name of a chat moves the window, and the click that ends the move opens nothing", () => {
  let opened = 0;
  part(".side").addEventListener("click", () => { opened += 1; });
  point("pointerdown", part(".t-name"), 100, 50, 1000);
  assert.equal(part(".t-head").draggable, false, "the chat itself is not lifted");
  point("pointermove", part(".t-name"), 102, 50, 1010);
  assert.deepEqual(told, [], "a hand that shakes is not a move");
  point("pointermove", part(".t-name"), 112, 53, 1020);
  point("pointermove", part(".t-name"), 180, 90, 1030);
  assert.deepEqual(told, [["hold", 12, 3]], "the window follows the pointer from there on its own");
  point("pointerup", part(".t-name"), 180, 90, 1100);
  point("click", part(".t-name"), 180, 90, 1100);
  assert.deepEqual(told.at(-1), ["drop"]);
  assert.equal(opened, 0);
});

test("a click on the name still opens the chat at once", () => {
  let opened = 0;
  part(".side").addEventListener("click", () => { opened += 1; });
  click(part(".t-name"), 100, 50, 1000);
  assert.equal(opened, 1);
  assert.deepEqual(told, []);
});

test("two clicks grow the window and leave the chats as they were", () => {
  let opened = 0;
  let renamed = 0;
  part(".side").addEventListener("click", () => { opened += 1; st.open = "a"; });
  part(".t-name").addEventListener("dblclick", () => { renamed += 1; });
  click(part(".t-name"), 100, 50, 1000);
  assert.ok(document.body.classList.contains("head-clicked"));
  click(part(".t-name"), 101, 50, 1150);
  point("dblclick", part(".t-name"), 101, 50, 1190);
  assert.deepEqual(told, [["twice"]]);
  assert.equal(st.open, null);
  assert.equal(opened, 1);
  assert.equal(renamed, 0);
});

test("two clicks far apart in time are two clicks", () => {
  let opened = 0;
  part(".side").addEventListener("click", () => { opened += 1; });
  click(part(".t-name"), 100, 50, 1000);
  click(part(".t-name"), 100, 50, 1000 + TWICE_MS + 100);
  assert.equal(opened, 2);
  assert.deepEqual(told, []);
});

test("a second press on a button is the button's", () => {
  let pressed = 0;
  part("button").addEventListener("click", () => { pressed += 1; });
  click(part(".t-name"), 100, 50, 1000);
  click(part("button"), 102, 50, 1150);
  assert.equal(pressed, 1);
  assert.deepEqual(told, []);
});

test("the seal still lifts the chat, and the buttons stay buttons", () => {
  point("pointerdown", part(".t-dot"), 20, 50, 1000);
  assert.equal(part(".t-head").draggable, true);
  point("pointermove", part(".t-dot"), 60, 50, 1010);
  assert.equal(holdsTheWindow(part("button")), false);
  assert.deepEqual(told, []);
});

test("without the Mac window under it, or in the classic look, the name keeps lifting the chat", () => {
  delete window.hiveWindow;
  assert.equal(holdsTheWindow(part(".t-name")), false);
  point("pointerdown", part(".t-name"), 100, 50, 1000);
  assert.equal(part(".t-head").draggable, true);
  window.hiveWindow = bridge;
  document.body.classList.remove("look-cell");
  assert.equal(holdsTheWindow(part(".t-name")), false);
});
