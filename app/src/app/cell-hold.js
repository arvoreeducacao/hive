import { cellOn } from "./cell-on.js";
import { st } from "./core.js";
import { closeTile, openTile } from "./focus-navigation.js";

const HEAD = ".tile > .side > .t-head";

const ITS_OWN = "button, a, input, textarea, [contenteditable], .t-dot";

const FAR = 4;

const TWICE_MS = 350;

const canHold = () => cellOn() && !!window.hiveWindow?.hold;

const holdsTheWindow = (el) => canHold() && !!el?.closest?.(HEAD) && !el.closest(ITS_OWN);

let press = null;

let clicked = null;

let swallows = false;

const awayFrom = (ev, at) => Math.max(Math.abs(ev.screenX - at.x), Math.abs(ev.screenY - at.y));

function stop(ev) {
  ev.preventDefault();
  ev.stopImmediatePropagation();
}

function wallAsItWas(open) {
  if (st.open === open) return;
  if (open) openTile(open);
  else closeTile();
}

function forget() {
  clicked = null;
  document.body.classList.remove("head-clicked");
}

function letGo() {
  if (press?.carried) window.hiveWindow.drop();
  press = null;
}

const secondOf = (first, ev) => !!first && ev.timeStamp - first.at < TWICE_MS && awayFrom(ev, first) <= FAR
  && (st.open !== first.open || holdsTheWindow(ev.target));

function pressed(ev) {
  if (ev.button) return;
  swallows = false;
  const first = clicked;
  if (secondOf(first, ev)) {
    forget();
    swallows = true;
    stop(ev);
    wallAsItWas(first.open);
    window.hiveWindow.twice();
    return;
  }
  press = holdsTheWindow(ev.target) ? { x: ev.screenX, y: ev.screenY, open: st.open, id: ev.pointerId, el: ev.target } : null;
}

function moved(ev) {
  if (!press || press.carried || press.id !== ev.pointerId || awayFrom(ev, press) <= FAR) return;
  press.carried = true;
  swallows = true;
  try { press.el.setPointerCapture(ev.pointerId); } catch {}
  window.hiveWindow.hold({ x: ev.screenX - press.x, y: ev.screenY - press.y });
}

function released(ev) {
  if (press?.id === ev.pointerId && !press.carried && ev.type === "pointerup") {
    const one = clicked = { x: press.x, y: press.y, open: press.open, at: ev.timeStamp };
    document.body.classList.add("head-clicked");
    setTimeout(() => { if (clicked === one) forget(); }, TWICE_MS);
  }
  letGo();
  if (swallows) setTimeout(() => { swallows = false; });
}

function heard(ev) {
  if (swallows) stop(ev);
}

document.addEventListener("pointerdown", pressed, true);
document.addEventListener("pointermove", moved, true);
document.addEventListener("pointerup", released, true);
document.addEventListener("pointercancel", released, true);
window.addEventListener("blur", letGo);
document.addEventListener("click", heard, true);
document.addEventListener("dblclick", heard, true);

export { TWICE_MS, holdsTheWindow };
