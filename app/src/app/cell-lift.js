import { cellOn } from "./cell-on.js";
import { calmly } from "./pure-helpers.js";

const UP = { duration: 280, easing: "cubic-bezier(.2, .8, .2, 1)" };

const DOWN = { duration: 190, easing: "cubic-bezier(.4, 0, .7, .3)", fill: "forwards" };

const FOLD = { duration: 220, easing: "cubic-bezier(.3, 0, .2, 1)", fill: "forwards" };

const SMALLEST = 0.2;

const FROM_NOWHERE = "translateY(10px) scale(.98)";

const ORIGINS = "button, a, img, [role=button]";

const stays = (el) => !cellOn() || calmly() || document.hidden || !el?.isConnected || !el.animate;

const originOf = (el) => el?.closest?.(ORIGINS) || null;

function boxOf(el) {
  const box = el?.isConnected ? el.getBoundingClientRect() : null;
  const seen = box && box.width > 0 && box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth;
  return seen ? box : null;
}

function wayFrom(to, origin) {
  const from = boxOf(origin);
  if (!from || !to.width) return FROM_NOWHERE;
  const x = from.left + from.width / 2 - (to.left + to.width / 2);
  const y = from.top + from.height / 2 - (to.top + to.height / 2);
  return `translate(${Math.round(x)}px, ${Math.round(y)}px) scale(${Math.max(SMALLEST, Math.min(1, from.width / to.width)).toFixed(3)})`;
}

function play(el, frames, how, done) {
  const run = el.animate(frames, how);
  const end = () => { done(); run.cancel(); };
  run.finished.then(end, done);
}

function lift(el, origin) {
  if (stays(el)) return;
  const settle = () => { delete el.dataset.rising; };
  el.dataset.rising = "1";
  el.animate([{ transform: wayFrom(el.getBoundingClientRect(), origin), opacity: 0 }, { opacity: 1, offset: 0.45 }, { transform: "none", opacity: 1 }], UP).finished.then(settle, settle);
}

function putDown(el, origin, done) {
  if (stays(el)) return done();
  const { transform, opacity } = getComputedStyle(el);
  for (const one of el.getAnimations()) one.cancel();
  play(el, [{ transform, opacity }, { transform: wayFrom(el.getBoundingClientRect(), origin), opacity: 0 }], DOWN, done);
}

function resize(el, change) {
  if (stays(el)) return change();
  const was = el.offsetHeight;
  change();
  const now = el.offsetHeight;
  if (now !== was) el.animate([{ height: `${was}px` }, { height: `${now}px` }], UP);
}

function foldAway(el, done) {
  if (stays(el)) return done();
  play(el, [{ height: `${el.offsetHeight}px`, opacity: 1 }, { height: "0px", opacity: 0 }], FOLD, done);
}

export { foldAway, lift, originOf, putDown, resize };
