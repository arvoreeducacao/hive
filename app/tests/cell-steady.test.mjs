import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

const st = await state();
const { layersOf } = await app("cell-tail");
const { followsEnd, glide, knowHeights } = await app("cell-scroll");
const { keepPlaces } = await app("cell-slide");
const { canGlide, holdStill } = await app("cell-still");
const { comesBack } = await app("cell-return");

const frames = [];
const kept = {};

const nextFrame = () => { for (const run of frames.splice(0)) run(performance.now()); };

function row(kind, top, tall) {
  const el = document.createElement("div");
  el.className = kind;
  const at = { top, tall };
  Object.defineProperties(el, { offsetTop: { configurable: true, get: () => at.top }, offsetHeight: { get: () => at.tall } });
  el.at = at;
  return el;
}

function chat(rows) {
  const scroll = document.createElement("div");
  const size = { tall: 1000, y: 500 };
  Object.defineProperties(scroll, {
    clientHeight: { get: () => 500 }, clientWidth: { get: () => 400 }, offsetWidth: { get: () => 400 },
    scrollHeight: { get: () => size.tall },
    scrollTop: { get: () => size.y, set: (value) => { size.y = Math.max(0, Math.min(value, size.tall - 500)); } }
  });
  scroll.getBoundingClientRect = () => ({ top: 0, bottom: 500, width: 400, height: 500 });
  for (const el of rows) {
    el.getBoundingClientRect = () => {
      const lift = parseFloat(el.style.translate.split(" ")[1]) || 0;
      const top = el.at.top - size.y + lift;
      return { top, bottom: top + el.at.tall, width: 300, height: el.at.tall };
    };
    scroll.append(el);
  }
  document.body.append(scroll);
  return { e: { scroll, atBottom: true, shownSince: performance.now() - 5000, glideWidth: 400 }, size };
}

const liftOf = (el) => parseFloat(el.style.translate.split(" ")[1]) || 0;

beforeEach(() => {
  document.body.classList.add("look-cell");
  frames.length = 0;
  kept.raf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (run) => frames.push(run);
});

afterEach(() => {
  document.body.classList.remove("look-cell");
  globalThis.requestAnimationFrame = kept.raf;
  delete Element.prototype.animate;
});

test("the line at the end keeps its place, and what comes above it is cut where the line begins", () => {
  const [line, text] = layersOf([{ el: "line", top: 100, end: 120, drift: 0 }, { el: "text", top: 40, end: 95 }], 30);
  assert.deepEqual(line, { el: "line", shift: -30, cut: 0 });
  assert.deepEqual(text, { el: "text", shift: 0, cut: 30 });
});

test("a line that has just come rises with the text, and nothing is cut", () => {
  const [line, text] = layersOf([{ el: "line", top: 100, end: 120, drift: 30 }, { el: "text", top: 40, end: 95 }], 30);
  assert.equal(line.shift, 0);
  assert.equal(text.cut, 0);
});

test("without a line at the end, nothing is held or cut", () => {
  for (const one of layersOf([{ el: "b", top: 60, end: 95 }, { el: "a", top: 0, end: 50 }], 80)) assert.deepEqual([one.shift, one.cut], [0, 0]);
});

test("while the answer grows, the working line stands still on the screen until the chat has reached the end", () => {
  const text = row("sv-msg", 900, 50);
  const line = row("tl-working", 960, 20);
  const { e, size } = chat([text, line]);
  const seen = () => line.at.top - size.y + liftOf(line);
  const was = seen();
  size.tall += 40;
  text.at.tall += 40;
  line.at.top += 40;
  assert.equal(glide(e), true);
  assert.ok(Math.abs(seen() - was) < 0.02, "at once");
  assert.match(text.style.clipPath, /^inset\(0 0\.00px 40\.00px 0/);
  for (let at = 0; at < 60 && frames.length; at += 1) {
    nextFrame();
    assert.ok(Math.abs(seen() - was) < 0.6, `frame ${at}`);
  }
  assert.equal(size.y, 540);
  assert.equal(line.style.translate, "");
  assert.equal(text.style.clipPath, "");
  assert.equal(text.hasAttribute("data-rises"), false);
});

test("the rows are read when the chat changes, not on each frame of the motion", () => {
  const text = row("sv-msg", 900, 50);
  const line = row("tl-working", 960, 20);
  const { e, size } = chat([text, line]);
  let reads = 0;
  Object.defineProperty(text, "offsetTop", { get: () => { reads += 1; return text.at.top; } });
  size.tall += 40;
  text.at.tall += 40;
  line.at.top += 40;
  glide(e);
  const once = reads;
  assert.ok(once > 0);
  for (let at = 0; at < 60 && frames.length; at += 1) nextFrame();
  assert.equal(reads, once);
});

test("a message that changes place slides from where it was", () => {
  const card = row("tl-sub", 900, 40);
  const said = row("sv-msg", 850, 40);
  const { e } = chat([said, card]);
  const slides = new Map();
  Element.prototype.animate = function (steps) { slides.set(this, steps[0].transform); return { finished: new Promise(() => {}), cancel() {} }; };
  const settle = keepPlaces(e);
  said.at.top = 900;
  card.at.top = 850;
  settle(() => {});
  assert.equal(slides.get(said), "translateY(-50.00px)");
  assert.equal(slides.get(card), "translateY(50.00px)");
});

test("a new row is measured whole before anything moves, and the mark goes away after two frames", () => {
  const { e } = chat([row("sv-msg", 850, 40)]);
  const settle = keepPlaces(e);
  const next = row("sv-user", 900, 40);
  next.getBoundingClientRect = () => ({ top: 400, bottom: 440, width: 300, height: 40 });
  next.style.contentVisibility = "visible";
  e.scroll.append(next);
  settle(() => {});
  assert.ok(next.hasAttribute("data-sizing"));
  nextFrame();
  nextFrame();
  assert.equal(next.hasAttribute("data-sizing"), false);
  assert.equal(next.style.contentVisibility, "visible", "the message in flight keeps its own hold");
});

test("someone who has scrolled up, or who asked for less motion, sees no slide", () => {
  const said = row("sv-msg", 850, 40);
  const { e } = chat([said]);
  let slides = 0;
  Element.prototype.animate = () => { slides += 1; return { finished: new Promise(() => {}), cancel() {} }; };
  e.atBottom = false;
  let settle = keepPlaces(e);
  said.at.top = 700;
  settle(() => {});
  e.atBottom = true;
  st.away = true;
  settle = keepPlaces(e);
  said.at.top = 850;
  settle(() => {});
  st.away = false;
  assert.equal(slides, 0);
});

test("a box that changes size holds the glide for its own time only, not for a whole second", async () => {
  const { e } = chat([row("sv-msg", 850, 40)]);
  assert.equal(canGlide(e), true);
  holdStill(e);
  assert.equal(canGlide(e), false);
  await new Promise((go) => setTimeout(go, 330));
  assert.equal(canGlide(e), true);
});

test("the browser does not move the chat on its own while the chat follows the end, and does when someone reads above", () => {
  const { e } = chat([row("sv-msg", 850, 40)]);
  followsEnd(e);
  assert.equal(e.scroll.style.overflowAnchor, "none");
  e.atBottom = false;
  followsEnd(e);
  assert.equal(e.scroll.style.overflowAnchor, "");
});

function guessed(at, guess, real) {
  const el = row("sv-msg", at, guess);
  let grown = false;
  Object.defineProperty(el.at, "tall", { get: () => (grown ||= el.hasAttribute("data-sizing")) ? real : guess });
  return el;
}

const later = () => new Promise((done) => setTimeout(done, 1));

test("when the rows are measured again, the end of the chat keeps its place in the same instant", async () => {
  const rows = [guessed(0, 40, 90), guessed(40, 40, 62)];
  const { e, size } = chat(rows);
  Object.defineProperty(size, "tall", { get: () => 920 + rows.reduce((sum, el) => sum + el.offsetHeight, 0) });
  knowHeights(e);
  await later();
  assert.equal(e.scroll.scrollHeight, 1072);
  assert.equal(size.y, 572);
  nextFrame();
  nextFrame();
  assert.equal(size.y, 572);
  assert.ok(rows.every((el) => !el.hasAttribute("data-sizing")));
});

test("whoever is reading above stays where they are, and a folded row is not measured", async () => {
  const folded = guessed(80, 0, 0);
  folded.hidden = true;
  const rows = [guessed(0, 40, 90), folded];
  const { e, size } = chat(rows);
  Object.defineProperty(size, "tall", { get: () => 960 + rows[0].offsetHeight });
  e.atBottom = false;
  size.y = 200;
  knowHeights(e);
  await later();
  assert.equal(size.y, 200);
  assert.ok(rows[0].hasAttribute("data-sizing"));
  assert.ok(!folded.hasAttribute("data-sizing"));
});

test("a chat that comes back to the screen is at its end in the same instant, without a glide", () => {
  const rows = [guessed(0, 40, 90), guessed(40, 40, 62)];
  const { e, size } = chat(rows);
  Object.defineProperty(size, "tall", { get: () => 920 + rows.reduce((sum, el) => sum + el.offsetHeight, 0) });
  size.y = 0;
  assert.equal(canGlide(e), true);
  comesBack(e);
  assert.equal(size.y, 572, "the rows near the end have their real height before the chat goes there");
  assert.equal(canGlide(e), false);
  assert.equal(glide(e), false);
});

test("a chat that comes back shows the line its reader was on", () => {
  const rows = Array.from({ length: 6 }, (_, at) => row("sv-msg", at * 200, 200));
  const { e, size } = chat(rows);
  Object.assign(e, { atBottom: false, convRows: rows.map((_, at) => ({ key: `k${at}` })), tlPos: { key: "k2", offset: 30 } });
  size.y = 0;
  comesBack(e);
  assert.equal(size.y, 430);
  assert.equal(e.atBottom, false);
});

test("outside the conversation look a chat that comes back is left alone", () => {
  document.body.classList.remove("look-cell");
  const { e, size } = chat([row("sv-msg", 850, 40)]);
  size.y = 0;
  comesBack(e);
  assert.equal(size.y, 0);
  assert.equal(canGlide(e), false);
});
