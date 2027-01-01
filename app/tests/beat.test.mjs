import assert from "node:assert/strict";
import { test } from "node:test";
import { app } from "./dom.mjs";

const { restWhileAway, toTheBeat } = await app("beat");
const { st } = await app("core");

const turning = (animationName, startTime) => ({ animationName, startTime });

test("marks that started at different moments move together", () => {
  const [one, two] = [turning("cell-orbit", 120), turning("cell-orbit", 487)];
  for (const mark of [one, two]) toTheBeat({ animationName: "cell-orbit", target: { getAnimations: () => [mark] } });
  assert.deepEqual([one.startTime, two.startTime], [0, 0]);
});

test("an animation with a beginning keeps its own start", () => {
  const [entrance, mark] = [turning("cell-in", 90), turning("cell-orbit", 90)];
  toTheBeat({ animationName: "cell-in", target: { getAnimations: () => [entrance, mark] } });
  assert.deepEqual([entrance.startTime, mark.startTime], [90, 90]);
  toTheBeat({ animationName: "cell-orbit", target: { getAnimations: () => [entrance, mark] } });
  assert.deepEqual([entrance.startTime, mark.startTime], [90, 0]);
});

test("a browser that cannot list its animations loses nothing", () => {
  assert.doesNotThrow(() => toTheBeat({ animationName: "cell-orbit", target: {} }));
});

function endless(animationName, { duration = 1600, easing = "linear", startTime = 1234.5 } = {}) {
  const timing = { duration, iterations: Infinity, easing: "linear" };
  return {
    animationName, startTime, playState: "running", ready: Promise.resolve(),
    effect: { getTiming: () => ({ ...timing }), updateTiming: (given) => Object.assign(timing, given), getKeyframes: () => [{ easing }] },
    pause() { this.playState = "paused"; },
    play() { this.playState = "running"; }
  };
}

const born = (one) => toTheBeat({ animationName: one.animationName, target: { getAnimations: () => [one] } });

test("a mark that never ends is smooth at first and then moves thirty times a second", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const one = endless("hand-ping");
  born(one);
  t.mock.timers.tick(2900);
  assert.equal(one.effect.getTiming().easing, "linear");
  t.mock.timers.tick(200);
  assert.equal(one.effect.getTiming().easing, "steps(48)");
  const beats = one.startTime / (1000 / 30);
  assert.ok(Math.abs(beats - Math.round(beats)) < 1e-6, "marks of different lengths step at the same moments");
});

test("a mark already in steps, one that ended and one that ends on its own are left alone", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const [stepped, gone, short] = [endless("tl-shine", { easing: "steps(30)" }), endless("sp-pulse"), endless("cell-in")];
  const { getTiming } = short.effect;
  short.effect.getTiming = () => ({ ...getTiming(), iterations: 1 });
  for (const one of [stepped, gone, short]) born(one);
  gone.playState = "idle";
  t.mock.timers.tick(5000);
  assert.deepEqual([stepped, gone, short].map((one) => one.effect.getTiming().easing), ["linear", "linear", "linear"]);
});

test("nothing keeps moving while nobody is at the computer", async () => {
  const [turning, entering] = [endless("hand-turn"), endless("cell-in")];
  const { getTiming } = entering.effect;
  entering.effect.getTiming = () => ({ ...getTiming(), iterations: 1 });
  document.getAnimations = () => [turning, entering];
  try {
    st.away = true;
    restWhileAway();
    assert.deepEqual([turning.playState, entering.playState], ["paused", "running"]);
    const late = endless("hand-ping");
    born(late);
    assert.equal(late.playState, "paused", "one that arrives while they are away waits too");
    st.away = false;
    restWhileAway();
    assert.deepEqual([turning.playState, late.playState], ["running", "running"]);
  } finally {
    st.away = false;
    delete document.getAnimations;
  }
});
