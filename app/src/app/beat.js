import { st } from "./core.js";
import { whenMotionChanges } from "./pure-helpers.js";

const TOGETHER = new Set(["cell-orbit", "cell-breathe", "cell-dim", "cell-ping"]);

const STEP_MS = 1000 / 30;

const SMOOTH_MS = 3000;

const held = new Set();

const timingOf = (one) => one.effect?.getTiming?.() || {};

const isEndless = (one) => timingOf(one).iterations === Infinity;

const isStepped = (one) => one.effect.getKeyframes().some((frame) => frame.easing?.startsWith("step"));

function toTheGrid(one) {
  if (typeof one.startTime === "number") one.startTime = Math.round(one.startTime / STEP_MS) * STEP_MS;
}

function hold(one) {
  if (one.playState !== "running") return;
  one.pause();
  held.add(one);
}

function settle(one) {
  if (one.playState !== "running" && !held.has(one)) return;
  const { duration } = timingOf(one);
  if (!(duration > STEP_MS) || isStepped(one)) return;
  one.effect.updateTiming({ easing: `steps(${Math.max(2, Math.round(duration / STEP_MS))})` });
  toTheGrid(one);
}

export function toTheBeat(ev) {
  for (const one of ev.target.getAnimations?.({ subtree: true }) || []) {
    if (one.animationName !== ev.animationName) continue;
    if (TOGETHER.has(ev.animationName)) one.startTime = 0;
    else if (isEndless(one)) setTimeout(settle, SMOOTH_MS, one);
    if (st.away && isEndless(one)) hold(one);
  }
}

export function restWhileAway() {
  if (st.away) {
    for (const one of document.getAnimations?.() || []) if (isEndless(one)) hold(one);
    return;
  }
  for (const one of held) if (one.playState === "paused") {
    one.play();
    one.ready?.then(() => toTheGrid(one), () => {});
  }
  held.clear();
}

document.addEventListener("animationstart", toTheBeat);
whenMotionChanges.push(restWhileAway);
