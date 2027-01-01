import { after, afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { foldAway, lift, originOf, putDown, resize } = await app("cell-lift");
const { askWords, stepWords } = await app("cell-words");
const { getStructured } = await app("chat-stretches");
const { svToolCard } = await app("subagents-dock");

const flights = [];
const box = { rect: Element.prototype.getBoundingClientRect, tall: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight") };
const rects = new WeakMap();
const talls = new WeakMap();
const wasAway = st.away;

Element.prototype.getBoundingClientRect = function () {
  const [left, top, width, height] = rects.get(this) || [0, 0, 0, 0];
  return { left, top, width, height, right: left + width, bottom: top + height };
};
Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get() { return talls.get(this) || 0; } });
Element.prototype.getAnimations = () => [];
Element.prototype.animate = function (frames) {
  const flight = { el: this, frames, cancelled: false };
  flight.finished = new Promise((done) => { flight.land = done; });
  flight.cancel = () => { flight.cancelled = true; };
  flights.push(flight);
  return flight;
};

beforeEach(() => {
  flights.length = 0;
  st.away = false;
  document.body.classList.add("look-cell");
});

afterEach(() => {
  document.body.classList.remove("look-cell");
  document.body.replaceChildren();
});

after(() => {
  st.away = wasAway;
  Element.prototype.getBoundingClientRect = box.rect;
  if (box.tall) Object.defineProperty(HTMLElement.prototype, "offsetHeight", box.tall);
  delete Element.prototype.animate;
  delete Element.prototype.getAnimations;
});

function piece(rect, tag = "div") {
  const el = document.createElement(tag);
  document.body.append(el);
  if (rect) rects.set(el, rect);
  return el;
}

test("a window grows from the thing the person clicked", () => {
  const chip = piece([100, 500, 80, 40], "button");
  const view = piece([200, 100, 400, 300]);
  lift(view, chip);
  assert.equal(flights.length, 1);
  assert.equal(flights[0].frames[0].transform, "translate(-260px, 270px) scale(0.200)");
  assert.equal(flights[0].frames.at(-1).transform, "none");
});

test("a window says that it is still rising until it stands still", async () => {
  const view = piece([200, 100, 400, 300]);
  lift(view, null);
  assert.equal(view.matches("[data-rising]"), true);
  flights[0].land();
  await flights[0].finished;
  await null;
  assert.equal(view.matches("[data-rising]"), false, "the tooltip of the window would wait for ever");
});

test("a window with no origin on the screen rises a little and never comes from a corner", () => {
  const gone = piece([100, -900, 80, 40], "button");
  const view = piece([200, 100, 400, 300]);
  lift(view, gone);
  lift(view, null);
  for (const flight of flights) assert.equal(flight.frames[0].transform, "translateY(10px) scale(.98)");
});

test("a window goes back to its origin before it leaves the page", async () => {
  const chip = piece([100, 500, 80, 40], "button");
  const view = piece([200, 100, 400, 300]);
  let left = 0;
  putDown(view, chip, () => { left += 1; });
  assert.equal(left, 0, "the window left before its way back ended");
  assert.equal(flights[0].frames.at(-1).transform, "translate(-260px, 270px) scale(0.200)");
  flights[0].land();
  await flights[0].finished;
  await null;
  assert.equal(left, 1);
  assert.equal(flights[0].cancelled, true, "the last frame stayed held on the piece");
});

test("without the look, or with motion turned off, every piece changes at once", () => {
  const view = piece([200, 100, 400, 300]);
  let done = 0;
  const all = () => {
    lift(view, null);
    putDown(view, null, () => { done += 1; });
    foldAway(view, () => { done += 1; });
    resize(view, () => { done += 1; });
  };
  document.body.classList.remove("look-cell");
  all();
  document.body.classList.add("look-cell");
  st.away = true;
  all();
  assert.equal(done, 6);
  assert.equal(flights.length, 0);
});

test("a window that changes its height travels between the two heights", () => {
  const view = piece([200, 100, 400, 300]);
  talls.set(view, 300);
  resize(view, () => talls.set(view, 520));
  assert.deepEqual(flights[0].frames, [{ height: "300px" }, { height: "520px" }]);
  resize(view, () => {});
  assert.equal(flights.length, 1, "a height that did not change still moved");
});

test("the origin is the control around the focus, not the glyph inside it", () => {
  const chip = piece(null, "button");
  const glyph = document.createElement("span");
  chip.append(glyph);
  assert.equal(originOf(glyph), chip);
  assert.equal(originOf(document.body), null);
});

test("the detail of a step names what was asked in common words, only in this look", () => {
  assert.equal(askWords("file_path"), "File");
  assert.equal(askWords("pattern"), "Looks for");
  assert.equal(askWords("max_results"), "Max results");
  document.body.classList.remove("look-cell");
  assert.equal(askWords("file_path"), "file_path");
});

test("a step of a helper keeps the name of the service that it used", () => {
  const face = { kind: "mcp", label: "search", server: "drive" };
  assert.match(stepWords("mcp__drive__search", face), / · drive$/);
  document.body.classList.remove("look-cell");
  assert.equal(stepWords("mcp__drive__search", face), "drive search");
});

test("a published page opens from the keyboard", () => {
  st.data = { sessions: [{ name: "page-keys", where: "local" }], spawning: [] };
  const e = getStructured({ name: "page-keys", where: "local" });
  const row = svToolCard(e, { id: "t1", name: "Artifact", input: { file_path: "/tmp/s/plan.html" } }, false);
  assert.equal(row.tabIndex, 0);
  assert.equal(row.getAttribute("role"), "button");
  const press = (key) => {
    const ev = new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    row.dispatchEvent(ev);
    return ev.defaultPrevented;
  };
  assert.equal(press("a"), false);
  assert.equal(press("Enter"), true);
  assert.equal(press(" "), true);
});
