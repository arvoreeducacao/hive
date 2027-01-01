import { glassTurns, holdGlass, releaseGlass } from "./cell-backdrop.js";
import { isOpening } from "./cell-opening.js";
import { cellOn } from "./cell-on.js";
import { calmly } from "./pure-helpers.js";

const OUT = "cubic-bezier(.2, .8, .2, 1)";

const GROW_MS = 460;

const SHIFT_MS = 340;

const RISE_MS = 300;

const STAGGER_MS = 35;

const ROUND = "round 22px";

const PASSES = 2;

function unfold(from, to) {
  const right = Math.max(0, Math.round(to.width - from.width));
  const bottom = Math.max(0, Math.round(to.height - from.height));
  return [
    { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)`, clipPath: `inset(0 ${right}px ${bottom}px 0 ${ROUND})` },
    { transform: "none", clipPath: `inset(0 0 0 0 ${ROUND})` }
  ];
}

function settle(from, to) {
  return [
    { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)`, opacity: .7 },
    { transform: "none", opacity: 1 }
  ];
}

const rise = [{ transform: "translateY(14px) scale(.985)", opacity: 0 }, { transform: "none", opacity: 1 }];

const OPEN_MS = 560;

export function growStage(apply) {
  const stage = document.getElementById("stage");
  if (!cellOn() || calmly() || document.hidden || !document.startViewTransition || !stage?.offsetWidth) return false;
  const root = document.documentElement;
  const to = stage.getBoundingClientRect();
  const from = document.querySelector("#rail .rail-new")?.getBoundingClientRect();
  const x = Math.round((from?.width ? from.left + from.width / 2 : 0) - to.left);
  const y = Math.round((from?.width ? from.top + from.height / 2 : 60) - to.top);
  root.style.setProperty("--grow-at", `${x}px ${y}px`);
  root.style.setProperty("--grow-to", `${Math.round(Math.hypot(Math.max(x, to.width - x), Math.max(y, to.height - y)))}px`);
  root.style.setProperty("--grow-ms", `${OPEN_MS}ms`);
  root.classList.add("cell-growing");
  const run = document.startViewTransition(apply);
  run.ready.catch(() => {});
  run.finished.catch(() => {}).then(() => root.classList.remove("cell-growing"));
  return true;
}

const SWELL_MS = 420;

let swells = 0;

const SCROLLS = 1;

function wearSwell(tile) {
  const root = document.documentElement.style;
  const sheet = getComputedStyle((tile.classList.contains("arting") && tile.querySelector(".well")) || tile);
  const field = tile.querySelector(".sv-composer .sv-box");
  const box = field ? getComputedStyle(field) : null;
  const said = tile.querySelector(".sv-scroll");
  root.setProperty("--swell-sheet", sheet.backgroundColor);
  root.setProperty("--swell-line", sheet.borderLeftColor);
  root.setProperty("--swell-field", box?.backgroundColor || "transparent");
  root.setProperty("--swell-field-line", box?.borderLeftColor || "transparent");
  root.setProperty("--swell-at", !said || said.scrollHeight - said.clientHeight > SCROLLS ? "50% 100%" : "50% 0%");
}

const UNDER = new Set(["shell", "cell-rail", "top"]);

function liftWhatFloats() {
  const lifted = [...document.body.children].filter((el) => !UNDER.has(el.id) && el.offsetWidth && el.offsetHeight && getComputedStyle(el).position === "fixed");
  lifted.forEach((el, at) => { el.style.viewTransitionName = `cell-over-${at}`; });
  return () => { for (const el of lifted) el.style.viewTransitionName = ""; };
}

let drop = null;

export const swelling = () => swells > 0;

export function swell(tile, apply) {
  if (!cellOn() || calmly() || document.hidden || !document.startViewTransition || !tile?.offsetWidth) {
    apply();
    return false;
  }
  const root = document.documentElement;
  for (const one of document.querySelectorAll("[data-swells]")) delete one.dataset.swells;
  root.style.setProperty("--swell-ms", `${SWELL_MS}ms`);
  wearSwell(tile);
  drop?.();
  drop = liftWhatFloats();
  tile.dataset.swells = "leaving";
  root.classList.add("cell-swelling");
  swells += 1;
  const run = document.startViewTransition(() => {
    apply();
    if (tile.isConnected) tile.dataset.swells = "landed";
  });
  run.ready.catch(() => {});
  run.finished.catch(() => {}).then(() => {
    swells -= 1;
    if (swells) return;
    drop?.();
    drop = null;
    root.classList.remove("cell-swelling");
    for (const one of document.querySelectorAll("[data-swells]")) delete one.dataset.swells;
  });
  return true;
}

const WIDEN_MS = 380;

export function widen(panel, apply) {
  const before = panel?.getBoundingClientRect();
  apply();
  if (!cellOn() || calmly() || document.hidden || !before?.width || !panel.animate) return;
  const grown = Math.round(before.left - panel.getBoundingClientRect().left);
  const how = { duration: WIDEN_MS, easing: OUT };
  if (grown > 0) panel.animate([{ clipPath: `inset(0 0 0 ${grown}px ${ROUND})` }, { clipPath: `inset(0 0 0 0 ${ROUND})` }], how);
  if (grown >= 0) return;
  for (const part of panel.parentElement.querySelectorAll(":scope > :is(.side, .well)")) part.animate([{ opacity: 0, transform: "translateX(-24px)" }, { opacity: 1, transform: "none" }], how);
}

const SPREAD_MS = 640;

let pressed = null;

globalThis.document?.addEventListener?.("pointerdown", (ev) => { pressed = { x: ev.clientX, y: ev.clientY, at: performance.now() }; }, true);

const PRESS_LASTS_MS = 1500;

const GLASS_TURNS_MS = 120;

const GLASS_CLEARS_MS = 320;

let spreads = 0;

function clearGlass(mine) {
  const { classList } = document.documentElement;
  releaseGlass();
  if (!classList.contains("cell-glass-shut")) return;
  setTimeout(() => {
    if (mine !== spreads) return;
    classList.replace("cell-glass-shut", "cell-glass-clearing");
    setTimeout(() => { if (mine === spreads) classList.remove("cell-glass-clearing"); }, GLASS_CLEARS_MS);
  }, GLASS_TURNS_MS);
}

export function spread(apply) {
  if (!cellOn() || calmly() || document.hidden || !document.startViewTransition) {
    apply();
    return false;
  }
  const root = document.documentElement;
  const near = pressed && performance.now() - pressed.at < PRESS_LASTS_MS ? pressed : { x: innerWidth / 2, y: innerHeight / 2 };
  root.style.setProperty("--grow-x", `${Math.round(near.x)}px`);
  root.style.setProperty("--grow-y", `${Math.round(near.y)}px`);
  root.style.setProperty("--grow-far", `${Math.round(Math.hypot(Math.max(near.x, innerWidth - near.x), Math.max(near.y, innerHeight - near.y)))}px`);
  root.style.setProperty("--grow-ms", `${SPREAD_MS}ms`);
  root.style.setProperty("--glass-ms", `${GLASS_CLEARS_MS}ms`);
  root.classList.add("cell-spreading");
  const mine = ++spreads;
  holdGlass();
  const run = document.startViewTransition(() => {
    apply();
    root.classList.remove("cell-glass-clearing");
    root.classList.toggle("cell-glass-shut", glassTurns());
  });
  run.ready.catch(() => {});
  run.finished.catch(() => {}).then(() => {
    if (mine !== spreads) return;
    root.classList.remove("cell-spreading");
    clearGlass(mine);
  });
  return true;
}

export function cellFlights(before, tiles) {
  const flights = [];
  let fresh = 0;
  for (const [key, el] of tiles) {
    if (!el.isConnected || el.dataset.gone) continue;
    const to = el.getBoundingClientRect();
    if (!to.width || !to.height || (isOpening(el) && !before.get(key))) continue;
    const from = before.get(key);
    let frames = rise;
    let timing = { duration: RISE_MS, delay: STAGGER_MS * fresh, easing: OUT, fill: "backwards" };
    if (from?.width && from.height) {
      const dx = Math.abs(from.left - to.left);
      const dy = Math.abs(from.top - to.top);
      const grew = to.width - from.width > PASSES || to.height - from.height > PASSES;
      const shrank = from.width - to.width > PASSES || from.height - to.height > PASSES;
      if (dx < PASSES && dy < PASSES && !grew && !shrank) continue;
      frames = grew && !shrank ? unfold(from, to) : settle(from, to);
      timing = { duration: grew && !shrank ? GROW_MS : SHIFT_MS, easing: OUT };
    } else fresh += 1;
    const flight = el.animate(frames, timing);
    if (flight) flights.push(flight);
  }
  return flights;
}

const FOLD_OUT_MS = 170;

const FOLD_IN_MS = 280;

const slidAway = { opacity: 0, transform: "translateX(-18px)" };

const atRest = { opacity: 1, transform: "none" };

let folding = null;

export function foldRail(min, apply) {
  folding?.();
  const shell = document.getElementById("shell");
  const rail = document.getElementById("rail");
  const icons = document.getElementById("cell-rail");
  const seen = [...document.querySelectorAll("#canvas > .tile")].map((el) => [el, el.getBoundingClientRect()]).filter(([, box]) => box.width && box.height);
  const wide = icons?.getBoundingClientRect().width || 0;
  apply();
  shell.classList.toggle("rail-leaving", min);
  const flights = [rail.animate(min ? [atRest, slidAway] : [slidAway, atRest], { duration: min ? FOLD_OUT_MS : FOLD_IN_MS, easing: OUT, fill: "both" })];
  const leaned = icons ? (wide - icons.getBoundingClientRect().width) / 2 : 0;
  if (leaned) for (const one of icons.children) flights.push(one.animate([{ transform: `translateX(${leaned}px)` }, { transform: "none" }], { duration: SHIFT_MS, easing: OUT }));
  for (const [el, from] of seen) {
    const to = el.getBoundingClientRect();
    if (!to.width || (Math.abs(from.left - to.left) < PASSES && Math.abs(from.width - to.width) < PASSES)) continue;
    const frames = to.width > from.width ? unfold(from, to) : [{ transform: `translateX(${from.left - to.left}px)` }, { transform: "none" }];
    flights.push(el.animate(frames, { duration: SHIFT_MS, easing: OUT }));
  }
  const mine = folding = () => {
    if (folding !== mine) return;
    folding = null;
    shell.classList.remove("rail-leaving");
    for (const flight of flights) flight?.cancel();
  };
  Promise.allSettled(flights.map((flight) => flight?.finished)).then(mine);
}
