import { cellOn } from "./cell-on.js";
import { calmly } from "./pure-helpers.js";

const SETTLED_MS = 900;

const HELD_MS = 300;

const isHeld = (e) => performance.now() < (e.heldUntil || 0);

const holdStill = (e) => { e.heldUntil = performance.now() + HELD_MS; };

const justShown = (e) => { e.shownSince = performance.now(); };

function canMove(e) {
  if (!cellOn() || calmly() || document.hidden || !e.scroll?.isConnected) return false;
  const now = performance.now();
  const wide = e.scroll.clientWidth;
  if (wide !== e.glideWidth) {
    e.glideWidth = wide;
    e.shownSince = now;
  }
  e.shownSince ||= now;
  return now - e.shownSince > SETTLED_MS;
}

const canGlide = (e) => canMove(e) && !isHeld(e);

function keepsItsPlace(el, change) {
  const scroll = el.closest(".sv-scroll");
  const at = scroll?.scrollTop;
  change();
  if (scroll && scroll.scrollTop < at) scroll.scrollTop = at;
}

export { canGlide, canMove, holdStill, isHeld, justShown, keepsItsPlace };
