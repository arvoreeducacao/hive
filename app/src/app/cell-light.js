import { skyNow } from "./cell-backdrop.js";
import { cellOn } from "./cell-on.js";
import { calmly } from "./pure-helpers.js";

const REST = 0.2;

const COOL_MS = 700;

const GLOW_MS = 1100;

const WAVE_MS = 1100;

const WAVES = 5;

const motionNow = () => skyNow().motion / 100;

const still = () => calmly() || motionNow() === 0;

const cooling = new WeakMap();

const greeted = new WeakSet();

function lightOf(box) {
  const had = box.querySelector(":scope > .cell-lit");
  if (had) return had;
  const light = document.createElement("div");
  light.className = "cell-lit";
  light.setAttribute("aria-hidden", "true");
  light.append(...["i", "i", "i"].map((tag) => document.createElement(tag)));
  box.prepend(light);
  return light;
}

function lift(box, level) {
  const light = lightOf(box);
  light.style.setProperty("--lv", String(level));
  box.classList.add("hot");
  clearTimeout(cooling.get(box));
  cooling.set(box, setTimeout(() => {
    light.style.setProperty("--lv", String(REST));
    box.classList.remove("hot");
  }, COOL_MS));
}

function wave(draft) {
  if (!draft) return;
  let sea = draft.querySelector(":scope > .cell-waves");
  if (!sea) {
    sea = document.createElement("i");
    sea.className = "cell-waves";
    sea.setAttribute("aria-hidden", "true");
    draft.prepend(sea);
  }
  if (sea.childElementCount >= Math.ceil(WAVES * motionNow())) return;
  const ring = document.createElement("b");
  sea.append(ring);
  setTimeout(() => ring.remove(), WAVE_MS);
}

const boxOf = (target) => (cellOn() && target?.matches?.(".sv-composer textarea") ? target.closest(".sv-box") : null);

function typed(event) {
  const box = boxOf(event.target);
  if (!box || still()) return;
  lift(box, (0.5 + Math.random() * 0.6 * motionNow()).toFixed(2));
  wave(box.closest(".sv-draft:not(.sending)"));
}

function arrived(event) {
  const box = boxOf(event.target);
  if (!box || greeted.has(box) || still()) return;
  greeted.add(box);
  lightOf(box).animate([{ opacity: 0 }, { opacity: motionNow(), offset: 0.3 }, { opacity: 0 }], { duration: GLOW_MS, easing: "ease-out" });
}

function voiceLight(host, level) {
  const box = cellOn() ? host?.querySelector(".sv-composer .sv-box") : null;
  if (box && !still()) lift(box, (REST + Math.min(1, level) * 1.1).toFixed(2));
}

document.addEventListener("input", typed, true);
document.addEventListener("focusin", arrived);

export { voiceLight };
