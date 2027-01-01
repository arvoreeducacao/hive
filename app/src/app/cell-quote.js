import { cellOn } from "./cell-on.js";
import { holdStill } from "./cell-still.js";
import { calmly } from "./pure-helpers.js";

const ROOM_MS = 240;

const ROOM = "cubic-bezier(.2, .8, .2, 1)";

const growing = new WeakMap();

const GAP = 8;

const EDGE = 8;

function placeOver(pop, box, frame) {
  const wide = pop.offsetWidth;
  const tall = pop.offsetHeight;
  const over = box.top - frame.top - tall - GAP;
  const under = over < EDGE;
  const top = under ? box.bottom - frame.top + GAP : over;
  const left = box.left - frame.left + (Math.min(box.width, frame.width) - wide) / 2;
  pop.classList.toggle("under", under);
  pop.style.top = `${Math.max(EDGE, Math.min(top, frame.height - tall - EDGE))}px`;
  pop.style.left = `${Math.max(EDGE, Math.min(left, frame.width - wide - EDGE))}px`;
}

function makeRoom(e, tray, change) {
  const was = tray.offsetHeight;
  const made = change();
  const now = tray.offsetHeight;
  if (now === was || !cellOn() || calmly() || document.hidden || !tray.animate) return made;
  holdStill(e);
  tray.classList.add("making-room");
  const shut = { height: "0px", paddingTop: "0px", paddingBottom: "0px" };
  const sized = (tall) => (tall ? { height: `${tall}px` } : shut);
  const flight = tray.animate([sized(was), sized(now)], { duration: ROOM_MS, easing: ROOM });
  const before = growing.get(tray);
  growing.set(tray, flight);
  before?.cancel();
  flight.finished.catch(() => {}).then(() => {
    if (growing.get(tray) === flight) tray.classList.remove("making-room");
  });
  return made;
}

export { makeRoom, placeOver };
