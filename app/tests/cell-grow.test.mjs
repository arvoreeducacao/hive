import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { getStructured } = await app("chat-stretches");
const { svEvent } = await app("chat-and-panes");
const { svConvActions, svConvFlushAll } = await app("conversation-model");
const { paintEditPencil } = await app("edit-message");
const { paintStamp } = await app("structured-seats");
const { growTo } = await app("cell-grow");

const SIZES = [[".sv-edit", 112, 560], [".sv-edit-box", 40, 180], [".sv-user", 40, 120], [".sv-msg", 40, 300]];

const sizeOf = (el) => SIZES.find(([name]) => el.matches(name)) || ["", 0, 0];

function laidOut(e) {
  const flights = [];
  const was = { rect: Element.prototype.getBoundingClientRect, tall: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight"), wide: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth") };
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get() { return sizeOf(this)[1]; } });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get() { return sizeOf(this)[2]; } });
  Element.prototype.getBoundingClientRect = function () {
    let top = 0;
    for (let one = this.previousElementSibling; one; one = one.previousElementSibling) top += sizeOf(one)[1];
    const [, height, width] = sizeOf(this);
    return { top, left: 0, width, height, bottom: top + height, right: width };
  };
  Element.prototype.animate = function (frames) {
    flights.push({ el: this, frames });
    return { finished: new Promise(() => {}), cancel() {} };
  };
  const done = () => {
    Element.prototype.getBoundingClientRect = was.rect;
    for (const [name, one] of [["offsetHeight", was.tall], ["offsetWidth", was.wide]]) {
      if (one) Object.defineProperty(HTMLElement.prototype, name, one);
      else delete HTMLElement.prototype[name];
    }
    delete Element.prototype.animate;
    e.host.remove();
  };
  return { flights, done };
}

function seat() {
  const name = `grow-${Math.random().toString(36).slice(2, 7)}`;
  st.data = { sessions: [{ name, where: "local", state: "idle" }], spawning: [] };
  const e = getStructured({ name, where: "local" });
  e.agent = "claude";
  document.body.append(e.host);
  return e;
}

const say = (e, text, uuid, more = {}) => svEvent(e, { type: "user", subtype: "say", cid: `c-${uuid}`, uuid, images: [], message: { role: "user", content: [{ type: "text", text }] }, ...more }, true);

const answer = (e, text) => svEvent(e, { type: "assistant", message: { id: text, role: "assistant", content: [{ type: "text", text }] } }, true);

function pencilOf(e, uuid) {
  svConvFlushAll();
  const bubble = e.scroll.querySelector(`[data-uuid="${uuid}"]`);
  paintStamp(bubble);
  paintEditPencil(e, bubble);
  return bubble.querySelector(".st-edit");
}

const heights = (flights) => flights.filter((one) => one.frames[0].height).map((one) => one.frames.map((frame) => frame.height));

const spaceUnder = (flights) => flights.filter((one) => one.frames[0].marginBottom).map((one) => one.frames.map((frame) => parseFloat(frame.marginBottom)));

afterEach(() => document.body.classList.remove("look-cell"));

test("the message opens to be edited where it is, and the space for the buttons grows from its size", () => {
  document.body.classList.add("look-cell");
  const e = seat();
  say(e, "with the new photo", "u1");
  answer(e, "done");
  const pencil = pencilOf(e, "u1");
  const { flights, done } = laidOut(e);
  pencil.click();
  assert.equal(e.scroll.querySelector(".sv-edit").style.getPropertyValue("--was-wide"), "120px");
  assert.deepEqual(heights(flights), [["40px", "112px"]]);
  flights.length = 0;
  svConvActions(e).editCancel(e.conv.blocks.find((one) => one.editing));
  assert.ok(e.scroll.querySelector('.sv-user[data-uuid="u1"]'));
  const [[from, to]] = spaceUnder(flights);
  assert.equal(from - to, 72);
  done();
});

test("a saved edit turns into the message in the same place", () => {
  document.body.classList.add("look-cell");
  const e = seat();
  say(e, "with the new photo", "u1");
  answer(e, "done");
  const pencil = pencilOf(e, "u1");
  const { flights, done } = laidOut(e);
  pencil.click();
  flights.length = 0;
  svEvent(e, { type: "driver", subtype: "rewound", target: "u1" }, true);
  say(e, "with the old photo", "u2", { edited: true });
  assert.equal(e.scroll.querySelector(".sv-edit"), null);
  assert.match(e.scroll.querySelector(".sv-user").textContent, /with the old photo/);
  assert.equal(spaceUnder(flights)[0][0], 72);
  done();
});

test("the other look opens and closes the edit at once", () => {
  const e = seat();
  say(e, "with the new photo", "u1");
  const pencil = pencilOf(e, "u1");
  const { flights, done } = laidOut(e);
  pencil.click();
  svConvFlushAll();
  assert.ok(e.scroll.querySelector(".sv-edit"));
  svConvActions(e).editCancel(e.conv.blocks.find((one) => one.editing));
  svConvFlushAll();
  assert.equal(e.scroll.querySelector(".sv-edit"), null);
  assert.equal(flights.length, 0);
  done();
});

test("a card grows to its new height, and stays still when nothing changes", () => {
  document.body.classList.add("look-cell");
  const el = document.createElement("div");
  document.body.append(el);
  let tall = 48;
  Object.defineProperty(el, "offsetHeight", { get: () => tall });
  const flights = [];
  el.animate = (frames) => { flights.push(frames.map((one) => one.height)); return { finished: new Promise(() => {}) }; };
  growTo({}, el, () => { tall = 200; });
  growTo({}, el, () => {});
  assert.deepEqual(flights, [["48px", "200px"]]);
  el.remove();
});

test("the card of a command says how it ended in common words", () => {
  const e = seat();
  const shell = (cid, more) => svEvent(e, { type: "driver", subtype: "shell", cid, command: "ls", cwd: "/Users/ana/site", ...more }, true);
  shell("a", { code: 3, ms: 2400 });
  shell("b", { timedOut: true, ms: 60000 });
  shell("c", { signal: "SIGTERM", ms: 900 });
  shell("d", { code: 0, ms: 12, quiet: true });
  svConvFlushAll();
  const text = (name) => [...e.scroll.querySelectorAll(`.sv-shell ${name}`)].map((el) => el.textContent);
  assert.deepEqual(text(".sh-state"), ["failed with code 3 · 2.4s", "stopped after 60.0s: it was taking too long", "stopped after 900ms", "12ms"]);
  assert.equal(text(".sh-note")[3], "the chat does not see this command, and it leaves when the page reloads");
  e.host.remove();
});
