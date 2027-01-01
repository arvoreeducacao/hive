import { cellOn } from "./cell-on.js";
import { saveConfig } from "./brand-face.js";
import { canClear, keepSky, paintBackdrop, skyNow } from "./cell-backdrop.js";
import { esc, phrase, st } from "./core.js";
import { calmly } from "./pure-helpers.js";
import { applyTheme } from "./shared.js";
import { SKY_TEXTURES } from "/assets/sky.mjs";

const READY = [
  ["Dawn", [12, 46], [62, 74]],
  ["Field", [196, 34], [128, 52]],
  ["Sea", [236, 62], [192, 46]],
  ["Dusk", [286, 52], [28, 66]],
  ["Berry", [352, 56], [306, 50]],
  ["Clay", [52, 34], [36, 64]],
  ["Stone", [250, 6], [250, 4]]
];

const TEXTURE_SAYS = { dots: "Dots", comb: "Honeycomb", grain: "Grain", none: "No texture" };

const HEX = "M83.8 40.5V59.5Q83.8 69.5 75.1 74.5L58.7 84Q50 89 41.3 84L24.9 74.5Q16.2 69.5 16.2 59.5V40.5Q16.2 30.5 24.9 25.5L41.3 16Q50 11 58.7 16L75.1 25.5Q83.8 30.5 83.8 40.5Z";

const EDGE = 12;

const SAVE_AFTER_MS = 350;

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

const IGNORES = ".item, input, textarea, .menu, .sk, .bn-pop, [contenteditable=true]";

const BACKDROP = "#cell-rail, #rail, #top, .pw-head, .pw-list";

let saving = 0;

function saveSoon() {
  clearTimeout(saving);
  st.skyHeld = true;
  saving = setTimeout(() => {
    saving = 0;
    saveConfig({ sky: st.sky }).catch(() => {}).finally(() => { if (!saving) st.skyHeld = false; });
  }, SAVE_AFTER_MS);
}

function change(patch) {
  keepSky(patch ? { ...(st.sky || {}), ...patch } : null);
  paintBackdrop();
  paintSheet();
  saveSoon();
}

let sheet = null;

const spotOf = ([hue, strength]) => ({ x: (hue / 360) * 100, y: 100 - strength });

const shadeAt = (x, y) => [Math.round(Math.max(0, Math.min(1, x)) * 360), Math.round((1 - Math.max(0, Math.min(1, y))) * 100)];

const shadeCss = ([hue, strength]) => `oklch(.72 ${(strength / 100) * 0.15} ${hue})`;

const isReady = ([, top, base], now) => String(top) === String(now.top) && String(base) === String(now.base);

function paintSheet() {
  if (!sheet) return;
  const now = skyNow();
  const own = !!(st.sky?.top || st.sky?.base);
  for (const end of ["top", "base"]) {
    const at = spotOf(now[end]);
    const dot = sheet.querySelector(`[data-end="${end}"]`);
    dot.style.left = `${at.x}%`;
    dot.style.top = `${at.y}%`;
    dot.style.color = shadeCss(now[end]);
    dot.setAttribute("aria-valuenow", String(now[end][0]));
    dot.setAttribute("aria-valuetext", phrase("hue {hue}, {n}% color", { hue: now[end][0], n: now[end][1] }));
  }
  const line = sheet.querySelector(".sk-line line");
  const [from, to] = [spotOf(now.top), spotOf(now.base)];
  for (const [name, value] of [["x1", from.x], ["y1", from.y], ["x2", to.x], ["y2", to.y]]) line.setAttribute(name, `${value}%`);
  for (const one of sheet.querySelectorAll("[data-ready]")) {
    const at = Number(one.dataset.ready);
    const on = at < 0 ? !own : own && isReady(READY[at], now);
    one.setAttribute("aria-checked", String(on));
  }
  for (const one of sheet.querySelectorAll("[data-texture]")) one.setAttribute("aria-checked", String(one.dataset.texture === now.texture));
  for (const field of ["clear", "strength", "motion"]) {
    const el = sheet.querySelector(`[data-range="${field}"]`);
    if (!el) continue;
    if (Number(el.value) !== now[field]) el.value = String(now[field]);
    el.style.setProperty("--v", String(now[field] / 100));
  }
  sheet.querySelector('[data-row="strength"]').toggleAttribute("inert", now.texture === "none");
  sheet.querySelector('[data-row="motion"]').toggleAttribute("inert", calmly());
  sheet.querySelector(".sk-reset").hidden = !st.sky;
}

function sheetHtml() {
  const dot = (end, label) => `<button type="button" class="sk-dot" data-end="${end}" role="slider" aria-label="${esc(phrase(label))}" aria-valuemin="0" aria-valuemax="360"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="${HEX}"/></svg></button>`;
  const ready = (at, label, top, base) => `<button type="button" role="radio" data-ready="${at}" title="${esc(phrase(label))}" aria-label="${esc(phrase(label))}"${top ? ` style="--a:${shadeCss(top)};--b:${shadeCss(base)}"` : ""}></button>`;
  const range = (field, label) => `<label class="sk-row" data-row="${field}"><span>${esc(phrase(label))}</span><input type="range" min="0" max="100" data-range="${field}" /></label>`;
  return `<div class="sk-field" data-no-t><svg class="sk-line" aria-hidden="true"><line /></svg>${dot("base", "Color at the bottom")}${dot("top", "Color at the top")}</div>
<div class="sk-ready" role="radiogroup" aria-label="${esc(phrase("Ready colors"))}">${ready(-1, "As in the theme")}${READY.map(([label, top, base], at) => ready(at, label, top, base)).join("")}</div>
${canClear() ? range("clear", "Transparency") : ""}
<div class="sk-row"><span id="sk-texture">${esc(phrase("Texture"))}</span><div class="sk-textures" role="radiogroup" aria-labelledby="sk-texture">${SKY_TEXTURES.map((one) => `<button type="button" role="radio" data-texture="${one}" title="${esc(phrase(TEXTURE_SAYS[one]))}" aria-label="${esc(phrase(TEXTURE_SAYS[one]))}"></button>`).join("")}</div></div>
${range("strength", "Texture strength")}
${range("motion", "Animation")}
<button type="button" class="sk-reset">${esc(phrase("Back to the theme"))}</button>`;
}

function drag(event, end) {
  const field = sheet.querySelector(".sk-field");
  const box = field.getBoundingClientRect();
  const move = (at) => change({ top: skyNow().top, base: skyNow().base, [end]: shadeAt((at.clientX - box.left) / box.width, (at.clientY - box.top) / box.height) });
  event.preventDefault();
  sheet.querySelector(`[data-end="${end}"]`).focus({ preventScroll: true });
  field.setPointerCapture(event.pointerId);
  field.classList.add("held");
  move(event);
  const stop = () => {
    field.classList.remove("held");
    field.removeEventListener("pointermove", move);
    field.removeEventListener("pointerup", stop);
    field.removeEventListener("pointercancel", stop);
  };
  field.addEventListener("pointermove", move);
  field.addEventListener("pointerup", stop);
  field.addEventListener("pointercancel", stop);
}

function nearest(event) {
  const held = event.target.closest?.("[data-end]");
  if (held) return held.dataset.end;
  const far = (end) => {
    const box = sheet.querySelector(`[data-end="${end}"]`).getBoundingClientRect();
    return Math.hypot(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2);
  };
  return far("top") <= far("base") ? "top" : "base";
}

function nudge(event) {
  const end = event.target.dataset?.end;
  const by = ARROWS[event.key];
  if (!end || !by) return;
  event.preventDefault();
  const now = skyNow();
  const [wide, tall] = event.shiftKey ? [30, 20] : [5, 5];
  const next = [(now[end][0] + by[0] * wide + 360) % 360, Math.max(0, Math.min(100, now[end][1] + by[1] * tall))];
  change({ top: now.top, base: now.base, [end]: next });
}

function pick(event) {
  const ready = event.target.closest("[data-ready]");
  const texture = event.target.closest("[data-texture]");
  if (ready) {
    const at = Number(ready.dataset.ready);
    change({ top: at < 0 ? undefined : READY[at][1], base: at < 0 ? undefined : READY[at][2] });
  } else if (texture) change({ texture: texture.dataset.texture });
  else if (event.target.closest(".sk-reset")) change(null);
}

function closeSky() {
  if (!sheet) return;
  sheet.remove();
  sheet = null;
  removeEventListener("pointerdown", outside, true);
  removeEventListener("keydown", escape, true);
  removeEventListener("blur", closeSky);
}

function outside(event) {
  if (sheet && !sheet.contains(event.target)) closeSky();
}

function escape(event) {
  if (event.key !== "Escape") return;
  event.preventDefault();
  event.stopPropagation();
  closeSky();
}

function tallest() {
  const reset = sheet.querySelector(".sk-reset");
  const { hidden } = reset;
  reset.hidden = false;
  const tall = sheet.offsetHeight;
  reset.hidden = hidden;
  return tall;
}

function openSky(x, y) {
  closeSky();
  sheet = document.createElement("div");
  sheet.className = "sk";
  sheet.tabIndex = -1;
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-label", phrase("Color, texture and animation"));
  sheet.innerHTML = sheetHtml();
  document.body.append(sheet);
  sheet.querySelector(".sk-field").addEventListener("pointerdown", (event) => { if (event.button === 0) drag(event, nearest(event)); });
  sheet.addEventListener("keydown", nudge);
  sheet.addEventListener("click", pick);
  sheet.addEventListener("input", (event) => {
    const field = event.target.dataset?.range;
    if (field) change({ [field]: Number(event.target.value) });
  });
  paintSheet();
  sheet.style.left = `${Math.round(Math.max(EDGE, Math.min(x, innerWidth - sheet.offsetWidth - EDGE)))}px`;
  sheet.style.top = `${Math.round(Math.max(EDGE, Math.min(y, innerHeight - tallest() - EDGE)))}px`;
  sheet.focus({ preventScroll: true });
  addEventListener("pointerdown", outside, true);
  addEventListener("keydown", escape, true);
  addEventListener("blur", closeSky);
}

const onBackdrop = (target) => cellOn() && !target.closest?.(IGNORES) && (target.id === "canvas" || !!target.closest?.(BACKDROP));

document.addEventListener("contextmenu", (event) => {
  if (sheet?.contains(event.target)) return event.preventDefault();
  if (event.defaultPrevented || !onBackdrop(event.target)) return;
  event.preventDefault();
  openSky(event.clientX, event.clientY);
});

document.getElementById("t-sky")?.addEventListener("click", (event) => {
  const box = event.currentTarget.getBoundingClientRect();
  openSky(box.left, box.bottom + 8);
});

document.addEventListener("hive:look", () => {
  closeSky();
  applyTheme();
});

export { onBackdrop, openSky, shadeAt };
