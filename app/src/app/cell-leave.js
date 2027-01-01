import { cellOn } from "./cell-on.js";
import { calmly } from "./pure-helpers.js";

const LEAVE_MS = 130;

const leaving = new WeakMap();

function takeAway(el, { y = 6 } = {}) {
  if (!el?.isConnected || leaving.has(el)) return;
  if (!cellOn() || calmly() || document.hidden || !el.animate) return void el.remove();
  el.classList.add("leaving");
  el.inert = true;
  const run = el.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateY(${y}px) scale(.98)` }], { duration: LEAVE_MS, easing: "cubic-bezier(.4, 0, 1, 1)", fill: "forwards" });
  leaving.set(el, run);
  run.finished.catch(() => {}).then(() => {
    if (leaving.get(el) !== run) return;
    leaving.delete(el);
    el.remove();
  });
}

function bringBack(el) {
  const run = leaving.get(el);
  leaving.delete(el);
  run?.cancel();
  el.classList.remove("leaving");
  el.inert = false;
}

export { bringBack, takeAway };
