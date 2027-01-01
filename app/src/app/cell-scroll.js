import { cellOn } from "./cell-on.js";
import { sizeAtOnce } from "./cell-sizes.js";
import { slideRows } from "./cell-slide.js";
import { canGlide, canMove, isHeld } from "./cell-still.js";
import { dropTail, easeTail, planTail, wearTail } from "./cell-tail.js";

const EASE = 0.24;

const QUICKEN = 0.06;

const LEAP = 1.2;

const BATCH = 14;

const RESIZED_MS = 260;

const known = new WeakSet();

const measuring = new WeakSet();

const widths = new WeakMap();

const gliding = new WeakMap();

const DONE = 0.5;

function followsEnd(e) {
  if (cellOn() && e.scroll?.style) e.scroll.style.overflowAnchor = e.atBottom ? "none" : "";
}

const leftOf = (s) => s.scrollHeight - s.clientHeight - s.scrollTop;

function stopGlide(s) {
  const run = gliding.get(s);
  if (!run) return;
  cancelAnimationFrame(run.frame);
  gliding.delete(s);
  dropTail(s, run.rows);
}

function follow(e, run) {
  const s = e.scroll;
  if (!e.atBottom) return run.far * (1 - run.pace);
  const left = leftOf(s);
  if (left <= DONE) return 0;
  s.scrollTop += Math.max(1, left * run.pace);
  return leftOf(s);
}

const reachEnd = (s) => { s.scrollTop = s.scrollHeight; };

function land(e) {
  stopGlide(e.scroll);
  if (e.atBottom) reachEnd(e.scroll);
}

function landGlide(e) {
  if (isHeld(e) && canMove(e)) slideRows(e, () => land(e));
  else land(e);
}

function stepGlide(e, run) {
  const s = e.scroll;
  if (!canGlide(e)) return landGlide(e);
  run.pace = Math.min(EASE, run.pace + QUICKEN);
  run.far = follow(e, run);
  if (run.wide) run.wide.left *= 1 - run.pace;
  easeTail(run.rows, 1 - run.pace);
  if (run.far <= DONE && !(run.wide?.left > DONE)) return land(e);
  wearTail(s, run.rows, run.far, run.wide);
  run.frame = requestAnimationFrame(() => stepGlide(e, run));
}

function startGlide(e, far, wide) {
  const s = e.scroll;
  const run = gliding.get(s) || { far: 0, wide: null, pace: 0, frame: 0, rows: [] };
  run.far = far;
  run.rows = planTail(s);
  if (wide) run.wide = wide;
  wearTail(s, run.rows, far, run.wide);
  if (gliding.has(s)) return;
  gliding.set(s, run);
  run.frame = requestAnimationFrame(() => stepGlide(e, run));
}

function glide(e) {
  const s = e.scroll;
  if (!canGlide(e)) {
    if (gliding.has(s)) landGlide(e);
    return false;
  }
  const far = leftOf(s);
  if (far > s.clientHeight * LEAP) {
    stopGlide(s);
    return false;
  }
  if (far > DONE || gliding.has(s)) startGlide(e, Math.max(0, far));
  return true;
}

function widen(e, el, was) {
  const grown = el.offsetWidth - was;
  if (grown <= 1 || !e.atBottom || !canGlide(e)) return;
  const wide = gliding.get(e.scroll)?.wide;
  startGlide(e, Math.max(0, leftOf(e.scroll)), { el, left: grown + (wide?.el === el ? wide.left : 0) });
}

function steadyEnd(e, change) {
  const s = e.scroll;
  const left = e.atBottom ? leftOf(s) : 0;
  change();
  if (!e.atBottom) return;
  const moved = leftOf(s) - left;
  if (Math.abs(moved) > DONE) s.scrollTop += moved;
}

function measureSome(e, s) {
  const due = [];
  for (let at = s.children.length - 1; at >= 0 && due.length < BATCH; at -= 1) {
    const row = s.children[at];
    if (!row.hidden && !known.has(row)) due.push(row);
  }
  if (!due.length || !s.isConnected) return void measuring.delete(s);
  for (const row of due) known.add(row);
  sizeAtOnce(due, () => measureSome(e, s), (change) => steadyEnd(e, change));
}

function forgetHeights(e, but = []) {
  for (const row of e.scroll.children) known.delete(row);
  for (const row of but) known.add(row);
}

function knowHeights(e) {
  const s = e.scroll;
  if (!cellOn() || !s?.isConnected || document.hidden || !s.clientWidth || measuring.has(s)) return;
  const moved = widths.has(s) && widths.get(s) !== s.clientWidth;
  measuring.add(s);
  setTimeout(() => {
    if (widths.get(s) !== s.clientWidth) for (const row of s.children) known.delete(row);
    widths.set(s, s.clientWidth);
    measureSome(e, s);
  }, moved ? RESIZED_MS : 0);
}

export { followsEnd, forgetHeights, glide, knowHeights, widen };
