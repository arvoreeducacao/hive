import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { createVoicing, loudOf, minutesOf, saysFor } from "../phone/voicing.mjs";

const real = globalThis.document;
let open = null;

afterEach(() => {
  open?.close();
  open = null;
  globalThis.document = real;
});

function part() {
  return { hidden: false, disabled: false, textContent: "", said: [], focused: 0, focus() { this.focused += 1; }, replaceChildren(...said) { this.said = said; } };
}

const screen = (on = true) => ({ classList: { contains: (name) => on && name === "on" }, append(box) { box.parentElement = this; } });

function stage() {
  const parts = Object.fromEntries(["ok", "says", "again", "type", "clock"].map((name) => [name, part()]));
  const worn = new Set();
  const vars = {};
  const box = {
    parentElement: null,
    flushed: 0,
    dataset: {},
    inert: true,
    classList: { contains: (name) => worn.has(name), add: (name) => worn.add(name), remove: (name) => worn.delete(name), toggle: (name, on) => (on ? worn.add(name) : worn.delete(name)) },
    style: { setProperty: (name, value) => { vars[name] = value; }, removeProperty: (name) => { delete vars[name]; } },
    querySelector: (wanted) => parts[wanted.match(/"(.+)"/)[1]],
    getBoundingClientRect() { this.flushed += 1; return { left: 0, top: 0, width: 375, height: 812 }; }
  };
  globalThis.document = { createElement: () => ({ textContent: "" }) };
  open = createVoicing({ box, now: () => 9_000, t: (text) => text, raised: (text) => text.charAt(0).toUpperCase() + text.slice(1) });
  return { box, parts, vars, worn, voicing: open };
}

test("the light stays on in silence and grows with the voice", () => {
  assert.equal(loudOf(0), 0.5);
  assert.equal(loudOf(1), 1.2);
  assert.equal(loudOf(4), 1.2);
  assert.equal(loudOf(-1), 0.5);
});

test("the clock counts minutes and seconds", () => {
  assert.equal(minutesOf(0), "0:00");
  assert.equal(minutesOf(9_900), "0:09");
  assert.equal(minutesOf(125_000), "2:05");
  assert.equal(minutesOf(-50), "0:00");
});

test("a new chat asks for its mission, and a chat that exists just listens", () => {
  assert.deepEqual(saysFor({ state: "hearing", fresh: true }), ["what should this chat do?", "I am listening"]);
  assert.deepEqual(saysFor({ state: "opening", fresh: true }), ["what should this chat do?", "opening the microphone"]);
  assert.deepEqual(saysFor({ state: "writing", fresh: true }), ["turning it into text", "on your computer"]);
  assert.deepEqual(saysFor({ state: "hearing" }), ["go ahead", "I am listening"]);
  assert.deepEqual(saysFor({ state: "failed", why: "there is no network right now" }), ["there is no network right now", ""]);
});

test("a new chat comes in already listening, inside its own screen, and takes the focus once", () => {
  const { box, parts, voicing } = stage();
  const draft = screen(false);
  voicing.paint({ state: "opening", fresh: true, on: draft });
  assert.equal(voicing.on, true);
  assert.equal(box.parentElement, draft);
  assert.equal(box.flushed, 0, "it faded in over a screen that was still sliding");
  assert.equal(box.inert, false);
  assert.equal(parts.ok.disabled, true);
  voicing.paint({ state: "hearing", since: 2_000, fresh: true, on: draft });
  assert.equal(parts.ok.disabled, false);
  assert.equal(parts.ok.focused, 1);
  assert.equal(parts.clock.textContent, "0:07");
});

test("in a chat that is already up, it fades in over that chat and moves with it", () => {
  const { box, voicing } = stage();
  const draft = screen();
  const seat = screen();
  voicing.paint({ state: "opening", on: draft });
  assert.equal(box.flushed, 1);
  voicing.paint({ state: "opening", on: seat });
  assert.equal(box.parentElement, seat);
  assert.equal(voicing.on, true);
});

test("a failure swaps the arrow for another try, and only a new chat offers the keyboard", () => {
  const { parts, voicing } = stage();
  const draft = screen();
  voicing.paint({ state: "failed", why: "there is no network right now", on: draft });
  assert.equal(parts.ok.hidden, true);
  assert.equal(parts.again.hidden, false);
  assert.equal(parts.type.hidden, true);
  voicing.paint({ state: "writing", fresh: true, on: draft });
  assert.equal(parts.ok.hidden, false);
  assert.equal(parts.again.hidden, true);
  assert.equal(parts.type.hidden, false);
});

test("closing takes it out of reach, and it can stay in sight while its screen slides away", () => {
  const { box, worn, voicing } = stage();
  const draft = screen();
  voicing.paint({ state: "hearing", fresh: true, on: draft });
  voicing.close({ stay: true });
  assert.equal(voicing.on, false);
  assert.equal(box.inert, true);
  assert.equal(worn.has("stay"), true);
  voicing.paint({ state: "opening", on: draft });
  assert.equal(worn.has("stay"), false);
  voicing.close();
  assert.equal(worn.has("stay"), false);
});

test("held by a finger, it follows the finger to the left and never to the right", () => {
  const { vars, worn, voicing } = stage();
  const draft = screen();
  voicing.paint({ state: "hearing", held: true, on: draft });
  assert.equal(worn.has("held"), true);
  voicing.slide(-42.4);
  assert.equal(vars["--slid"], "-42px");
  voicing.slide(30);
  assert.equal(vars["--slid"], "0px");
  voicing.paint({ state: "writing", on: draft });
  assert.equal(worn.has("held"), false, "the finger let go: the buttons are back");
  assert.equal("--slid" in vars, false);
});
