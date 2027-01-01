import { sizeAtOnce } from "./cell-sizes.js";
import { canGlide, canMove, isHeld } from "./cell-still.js";
import { comesIn, tailsOf } from "./cell-tail.js";

const REACH = 320;

const NEAR = 24;

const SLACK = 1.5;

const MOVE = { duration: 260, easing: "cubic-bezier(.2, .8, .2, 1)" };

const WITH_THE_BOX = { duration: 240, easing: "cubic-bezier(.4, 0, .2, 1)" };

const moving = new WeakMap();

const straight = (stick) => stick();

function placesOf(s) {
  const frame = s.getBoundingClientRect();
  const scale = frame.width / (s.offsetWidth || frame.width) || 1;
  const places = new Map();
  const note = (el, box) => places.set(el, (box.top - frame.top) / scale);
  for (const el of tailsOf(s)) if (el.offsetHeight) note(el, el.getBoundingClientRect());
  for (let at = s.children.length - 1; at >= 0; at -= 1) {
    const el = s.children[at];
    if (el.hidden || !el.offsetHeight) continue;
    const box = el.getBoundingClientRect();
    if (box.bottom < frame.top - REACH * scale) break;
    note(el, box);
  }
  return places;
}

function slide(el, from, how) {
  const run = el.animate([{ transform: `translateY(${from.toFixed(2)}px)`, zIndex: 1 }, { transform: "none", zIndex: 1 }], how);
  moving.set(el, run);
  const done = () => { if (moving.get(el) === run) moving.delete(el); };
  run.finished.then(done, done);
}

function slideFrom(e, before) {
  const s = e.scroll;
  const how = isHeld(e) ? WITH_THE_BOX : MOVE;
  for (const el of before.keys()) moving.get(el)?.cancel();
  for (const [el, top] of placesOf(s)) {
    const from = before.has(el) ? before.get(el) - top : 0;
    if (Math.abs(from) > SLACK && Math.abs(from) < s.clientHeight) slide(el, from, how);
  }
}

function slideRows(e, change) {
  const before = placesOf(e.scroll);
  change();
  slideFrom(e, before);
}

const shownIn = (s) => [...s.children].filter((el) => !el.hidden && el.offsetHeight);

function keepPlaces(e) {
  if (!e.atBottom || !canMove(e)) return straight;
  const s = e.scroll;
  const before = placesOf(s);
  const had = new Set(shownIn(s));
  return (stick) => {
    sizeAtOnce(shownIn(s).filter((el) => !had.has(el)).slice(-NEAR));
    for (const el of tailsOf(s)) if (!before.has(el)) comesIn(el);
    stick();
    slideFrom(e, before);
  };
}

function arrives(e, el) {
  if (el?.offsetHeight && canMove(e)) sizeAtOnce([el]);
}

const keepRoom = (e) => (canGlide(e) ? keepPlaces(e) : straight);

export { arrives, keepPlaces, keepRoom, slideRows };
