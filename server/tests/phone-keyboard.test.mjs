import test from "node:test";
import assert from "node:assert/strict";
import { SETTLES_MS, createHeights, createKeyboard, createPlace, createTaps, fieldAt } from "../phone/keyboard.mjs";

function desk() {
  const view = { full: 800, height: 800, top: 0, scale: 1 };
  const rooms = [];
  const tall = {};
  let at = 0;
  const keyboard = createKeyboard({ measure: () => view, onRoom: (room) => rooms.push(room), recall: (full) => tall[full], remember: (full, value) => { tall[full] = value; }, now: () => at });
  return { view, rooms, tall, keyboard, later: (ms) => { at += ms; } };
}

test("the page gives the keyboard its room, and takes it back as soon as the field is left", () => {
  const { view, rooms, keyboard, later } = desk();
  keyboard.fit();
  assert.deepEqual(rooms, [], "nothing changed");
  view.height = 468.4;
  keyboard.fit();
  assert.deepEqual(rooms.at(-1), { typing: true, height: 468, top: 0 });
  assert.equal(keyboard.up, true);
  assert.equal(keyboard.leaves(), true);
  assert.deepEqual(rooms.at(-1), { typing: false, height: 0, top: 0 });
  later(80);
  keyboard.fit();
  assert.equal(rooms.length, 2, "the screen still measures small while the keyboard slides out");
  view.height = 800;
  keyboard.fit();
  assert.equal(rooms.length, 2);
  assert.equal(keyboard.leaves(), false);
});

test("a keyboard that stays gets its room back: at once when another field takes it, or after the wait", () => {
  const { view, rooms, keyboard, later } = desk();
  view.height = 468;
  keyboard.fit();
  keyboard.leaves();
  assert.equal(keyboard.comes(), false);
  assert.equal(rooms.at(-1).typing, true);
  keyboard.leaves();
  later(SETTLES_MS);
  keyboard.fit();
  assert.equal(rooms.at(-1).typing, true);
});

test("the composer rises with a keyboard the page has seen before, without waiting to measure it", () => {
  const { view, rooms, tall, keyboard, later } = desk();
  assert.equal(keyboard.comes(), false, "the first time there is nothing to go by");
  view.height = 468;
  keyboard.fit();
  assert.equal(tall[800], 332);
  keyboard.leaves();
  view.height = 800;
  keyboard.fit();
  assert.equal(keyboard.comes(), true);
  assert.deepEqual(rooms.at(-1), { typing: true, height: 468, top: 0 });
  const told = rooms.length;
  later(60);
  keyboard.fit();
  assert.equal(rooms.length, told, "the screen still measures whole while the keyboard slides in");
  view.height = 440;
  keyboard.fit();
  assert.deepEqual(rooms.at(-1), { typing: true, height: 440, top: 0 });
  assert.equal(tall[800], 360);
});

test("a keyboard that never shows gives the room back, and the page stops expecting it", () => {
  const { rooms, tall, keyboard, later } = desk();
  tall[800] = 332;
  assert.equal(keyboard.comes(), true);
  later(SETTLES_MS);
  keyboard.fit();
  assert.deepEqual(rooms.at(-1), { typing: false, height: 0, top: 0 });
  assert.equal(keyboard.comes(), false);
});

test("a zoomed page is not a keyboard", () => {
  const { view, rooms, keyboard } = desk();
  Object.assign(view, { height: 400, scale: 2 });
  keyboard.fit();
  assert.deepEqual(rooms, []);
});

function screen({ stick = false } = {}) {
  const thread = { clientHeight: 700, scrollHeight: 2000, scrollTop: 900 };
  const box = { foot: 60 };
  const toTheEnd = () => { thread.scrollTop = thread.scrollHeight - thread.clientHeight; };
  return { thread, box, place: createPlace({ thread, foot: () => box.foot, sticks: () => stick, toTheEnd }) };
}

test("the words above the composer stay above it when the keyboard comes and when it goes", () => {
  const { thread, box, place } = screen();
  place.scrolled("a");
  thread.clientHeight = 400;
  box.foot = 110;
  assert.equal(place.moved(), true, "a scroll heard now is the keyboard, not the hand");
  place.resized("a");
  assert.equal(thread.scrollTop, 900 + 300 + 50);
  assert.equal(place.moved(), false);
  thread.clientHeight = 700;
  box.foot = 60;
  place.resized("a");
  assert.equal(thread.scrollTop, 900);
});

test("a chat at its end stays at its end, and another chat does not inherit the place of the last one", () => {
  const end = screen({ stick: true });
  end.place.scrolled("a");
  end.thread.clientHeight = 400;
  end.place.resized("a");
  assert.equal(end.thread.scrollTop, 1600);
  const other = screen();
  other.place.scrolled("a");
  other.thread.clientHeight = 400;
  other.thread.scrollTop = 120;
  other.place.resized("b");
  assert.equal(other.thread.scrollTop, 120);
});

test("a tap finds the field it lands on, also through the label around it, and nothing else", () => {
  const made = (kind, more = {}) => ({ matches: () => kind === "text", ...more });
  const field = made("text");
  const inside = (found) => ({ closest: (asked) => ({ label: found.label, "button, a": found.button })[asked] || (asked.includes("textarea") && found.field) || null });
  assert.equal(fieldAt(inside({ field })), field);
  assert.equal(fieldAt(inside({ label: { control: field } })), field, "the glass of the search is part of it");
  assert.equal(fieldAt(inside({ label: { control: made("file") } })), null, "a picker of files brings no keyboard");
  assert.equal(fieldAt(inside({ label: { control: field }, button: {} })), null, "the button that clears the search keeps its own tap");
  assert.equal(fieldAt(inside({ field: made("text", { readOnly: true }) })), null);
  assert.equal(fieldAt(inside({ field: made("text", { disabled: true }) })), null);
  assert.equal(fieldAt(inside({})), null);
  assert.equal(fieldAt(null), null);
});

test("a field asks for the keyboard once, and a tap is free again when none comes or while it is up", () => {
  const { view, keyboard } = desk();
  const box = {};
  const search = {};
  assert.equal(keyboard.asks(box, false), true);
  assert.equal(keyboard.asks(box, true), false, "keys of its own, as on a tablet with a keyboard: the tap moves the caret");
  assert.equal(keyboard.asks(search, false), true);
  assert.equal(keyboard.asks(box, false), true, "a field that was left asks again");
  view.height = 468;
  keyboard.fit();
  assert.equal(keyboard.asks(box, true), false, "it is up");
  view.height = 800;
  keyboard.fit();
  assert.equal(keyboard.asks(box, true), true, "it went away with the field still active, as when the phone locks");
  assert.equal(keyboard.asks(box, true), false);
});

function finger() {
  const steps = [];
  let active = null;
  let at = 0;
  let free = true;
  const field = {
    matches: () => true,
    closest: (asked) => (asked.includes("textarea") ? field : null),
    focus: (how) => { active = field; steps.push(["focus", how]); },
    blur: () => { active = null; steps.push(["blur"]); }
  };
  const taps = createTaps({ active: () => active, now: () => at, asks: (on, again) => { steps.push(["asks", on === field, again]); return free; } });
  const touch = (x) => ({ clientX: x, clientY: 0 });
  const event = (target, more) => ({ target, held: false, preventDefault() { this.held = true; }, ...more });
  const tap = ({ target = field, clicked = target, slides = 0, lasts = 60 } = {}) => {
    taps.starts(event(target, { touches: [touch(0)] }));
    at += lasts;
    taps.ends(event(target, { changedTouches: [touch(slides)] }));
    const press = event(clicked);
    taps.presses(press);
    const click = event(clicked);
    taps.clicks(click);
    return { press: press.held, click: click.held };
  };
  return { steps, field, tap, elsewhere: { closest: () => null }, holds: (on) => { active = on; }, left: () => { free = false; } };
}

test("a tap on a field focuses it at the click, and keeps the scroll of the browser away", () => {
  const { steps, tap } = finger();
  assert.deepEqual(tap(), { press: true, click: true });
  assert.deepEqual(steps, [["asks", true, false], ["focus", { preventScroll: true }]]);
});

test("a field still active without its keyboard is left before the click, so the focus is a new one", () => {
  const { steps, field, tap, holds } = finger();
  holds(field);
  tap();
  assert.deepEqual(steps, [["asks", true, true], ["blur"], ["focus", { preventScroll: true }]]);
});

test("a slide, a long hold, a tap elsewhere and a field that asks for nothing stay with the browser", () => {
  const { steps, tap, elsewhere, left } = finger();
  const untouched = { press: false, click: false };
  assert.deepEqual(tap({ slides: 40 }), untouched);
  assert.deepEqual(tap({ lasts: 900 }), untouched);
  assert.deepEqual(tap({ target: elsewhere }), untouched);
  assert.deepEqual(steps, []);
  assert.deepEqual(tap({ clicked: elsewhere }), untouched, "the click fell on something else");
  left();
  assert.deepEqual(tap(), untouched, "the keyboard is up, or the device has keys of its own");
  assert.equal(steps.filter(([kind]) => kind === "focus").length, 0);
});

test("each field keeps its own height, because only some of them have suggestions over the keys", () => {
  let at = "typed";
  let kept = null;
  const heights = (held = {}) => createHeights({ read: () => held, write: (tall) => { kept = { ...tall }; }, field: () => at });
  const first = heights();
  assert.equal(first.recall(800), 0, "nothing seen yet");
  first.remember(800, 335);
  at = "find";
  assert.equal(first.recall(800), 335, "the last one seen is the best guess for a new field");
  first.remember(800, 308);
  at = "typed";
  assert.equal(first.recall(800), 335);
  assert.equal(first.recall(390), 0, "the phone on its side has another one");
  const next = heights(kept);
  assert.equal(next.recall(800), 335, "it holds after the page opens again");
  next.remember(800, 0);
  at = "find";
  assert.equal(next.recall(800), 0, "no keyboard for one field is no keyboard for any");
  assert.equal(heights({ 800: 320 }).recall(800), 320, "what an older page kept still counts");
});
