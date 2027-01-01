import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

await state();
const { swell, swelling } = await app("cell-motion");
const { makeRoom } = await app("cell-quote");

const wide = (el) => Object.defineProperty(el, "offsetWidth", { configurable: true, value: 400 });

function chat() {
  const tile = document.createElement("section");
  tile.innerHTML = '<div class="side"></div><div class="well"><div class="sv-scroll"></div><form class="sv-composer"><div class="sv-box"></div></form></div>';
  document.body.append(tile);
  return wide(tile);
}

afterEach(() => {
  delete document.startViewTransition;
  document.body.classList.remove("look-cell");
  for (const one of document.querySelectorAll("section")) one.remove();
});

test("a chat opens at once where the page cannot move it", () => {
  let opened = 0;
  assert.equal(swell(chat(), () => { opened += 1; }), false);
  assert.equal(opened, 1);
  assert.equal(swelling(), false);
});

test("a chat grows from its own place, and nothing it wore for the trip stays behind", async () => {
  document.body.classList.add("look-cell");
  const tile = chat();
  let land;
  const landed = new Promise((go) => { land = go; });
  let seen = "";
  document.startViewTransition = (apply) => {
    seen = tile.dataset.swells;
    apply();
    return { ready: Promise.resolve(), finished: landed };
  };
  let during = null;
  assert.equal(swell(tile, () => { during = swelling(); }), true);
  assert.equal(seen, "leaving");
  assert.equal(during, true, "the wall knows it must not move the chats a second time");
  assert.equal(tile.dataset.swells, "landed");
  land();
  await new Promise((go) => setTimeout(go, 0));
  assert.equal(swelling(), false);
  assert.equal(tile.dataset.swells, undefined);
  assert.equal(document.documentElement.classList.contains("cell-swelling"), false);
});

test("the message field grows into the quote instead of jumping", async () => {
  document.body.classList.add("look-cell");
  const tray = document.createElement("div");
  document.body.append(tray);
  let tall = 0;
  Object.defineProperty(tray, "offsetHeight", { get: () => tall });
  const flown = [];
  let land;
  tray.animate = (frames) => { flown.push(frames); return { cancel() {}, finished: new Promise((go) => { land = go; }) }; };
  makeRoom({}, tray, () => { tall = 48; });
  assert.deepEqual(flown[0].map((one) => one.height), ["0px", "48px"]);
  assert.ok(tray.classList.contains("making-room"));
  land();
  await new Promise((go) => setTimeout(go, 0));
  assert.equal(tray.classList.contains("making-room"), false);
  makeRoom({}, tray, () => {});
  assert.equal(flown.length, 1, "nothing moves when the size is the same");
  tray.remove();
});
