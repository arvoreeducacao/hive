import { keepsItsPlace } from "./cell-still.js";
import { calmly } from "./pure-helpers.js";

const FADE_MS = 180;

const SETTLE_MS = 220;

const SETTLE_MOST_MS = 460;

const EASE = "cubic-bezier(.4, 0, .2, 1)";

const TINY = 1;

function ghostOf(el) {
  const ghost = document.createElement("div");
  ghost.className = "cell-ghost";
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  for (const one of el.children) if (!one.matches(".sv-stamp, .cell-ghost")) ghost.append(one.cloneNode(true));
  return ghost;
}

function keepItsRoom(el) {
  if (!el?.isConnected || document.hidden || calmly()) return null;
  const { width, height } = el.getBoundingClientRect();
  if (!height) return null;
  el.style.minWidth = `${width}px`;
  el.style.minHeight = `${height}px`;
  return { el, ghost: ghostOf(el) };
}

function fadeWhatChanged({ el, ghost }) {
  el.append(ghost);
  ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: "ease-out", fill: "forwards" }).finished.catch(() => {}).then(() => ghost.remove());
}

function letItSettle(room) {
  const el = room?.el;
  if (!el) return;
  keepsItsPlace(el, () => {
    const from = el.getBoundingClientRect();
    el.style.minWidth = "";
    el.style.minHeight = "";
    if (!el.isConnected || document.hidden) return;
    const to = el.getBoundingClientRect();
    const far = Math.abs(from.height - to.height);
    if (far < TINY && Math.abs(from.width - to.width) < TINY) return;
    el.animate([{ width: `${from.width}px`, height: `${from.height}px`, overflow: "hidden" }, { width: `${to.width}px`, height: `${to.height}px`, overflow: "hidden" }], { duration: Math.min(SETTLE_MOST_MS, SETTLE_MS + far), easing: EASE });
  });
}

export { fadeWhatChanged, keepItsRoom, letItSettle };
