import { cellOn } from "./cell-on.js";
import { st } from "./core.js";
import { inkFor } from "/assets/ink.mjs";
import { SKY_PLAIN, VEIL_FULL, readSky, skyColors, skyCss, tintOf } from "/assets/sky.mjs";
import { hexIsLight } from "/assets/theme-css.mjs";

const KEPT = "hive.sky";

const GLOWS = ["--k-glow-a", "--k-glow-b", "--k-glow-c"];

const SPARKS = ["--k-spark-b", "--k-spark-a", "--k-spark-c"];

const MIDDLE_FULL = 1.375;

const INKS = { txt: ["--txt"], txt2: ["--txt-2"], txt3: ["--txt-3"], railTxt: ["--k-rail-txt"], railTxt2: ["--k-rail-txt-2"] };

const SKY_VARS = ["--k-sky", "--k-tint", "--sky-veil", "--k-rail-txt", "--k-rail-txt-2", "--k-middle", "--k-motion", ...GLOWS, ...SPARKS];

const systemDark = matchMedia("(prefers-color-scheme: dark)");

const plainWanted = matchMedia("(prefers-reduced-transparency: reduce)");

const canClear = () => !!window.hiveWindow?.glass && !plainWanted.matches;

const skyNow = () => ({ ...SKY_PLAIN, ...(st.sky || {}) });

let glassWas = "";

let glassHeld = false;

let glassNext = null;

const glassKey = ({ on, tone }) => (on ? tone : "");

function turnGlass(next) {
  if (glassWas === glassKey(next)) return;
  glassWas = glassKey(next);
  window.hiveWindow.glass(next.on, next.tone);
}

function seeThrough(on, light) {
  if (!window.hiveWindow?.glass) return;
  const next = { on, tone: on && st.appearance !== "system" ? (light ? "light" : "dark") : "system" };
  if (glassHeld) glassNext = next;
  else turnGlass(next);
}

const holdGlass = () => { glassHeld = true; };

const glassTurns = () => !!glassNext && glassKey(glassNext) !== glassWas;

function releaseGlass() {
  const next = glassNext;
  glassHeld = false;
  glassNext = null;
  if (next && window.hiveWindow?.glass) turnGlass(next);
}

function hexOf(value) {
  const said = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(said)) return said;
  const probe = document.createElement("i");
  probe.style.color = said;
  document.body.append(probe);
  const seen = getComputedStyle(probe).color;
  probe.remove();
  const parts = (seen.match(/-?[\d.]+(?:e-?\d+)?/g) || []).slice(0, 3).map(Number);
  if (parts.length < 3) return "";
  const rgb = seen.startsWith("color(") ? parts.map((v) => v * 255) : parts;
  return `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
}

let worn = null;

function readTheme() {
  const seen = getComputedStyle(document.body);
  const read = (name) => hexOf(seen.getPropertyValue(name));
  const ui = { bg: read("--bg"), txt: read("--txt"), txt2: read("--txt-2"), txt3: read("--txt-3") };
  worn = Object.values(ui).every(Boolean) ? ui : null;
}

function paintBackdrop(themeMoved = false) {
  const page = document.documentElement;
  const { style } = document.body;
  if (!cellOn()) {
    for (const name of SKY_VARS) style.removeProperty(name);
    page.removeAttribute("data-sky-clear");
    page.removeAttribute("data-sky-still");
    delete page.dataset.skyTexture;
    seeThrough(false);
    return;
  }
  if (themeMoved) readTheme();
  if (!worn) return;
  const now = skyNow();
  const light = hexIsLight(worn.bg);
  const clear = canClear() ? now.clear : 0;
  const systemLight = st.appearance === "system" ? !systemDark.matches : light;
  const { stops, glow } = skyColors(st.sky, light);
  const ink = inkFor(worn, { sky: st.sky, clear, systemLight });
  style.setProperty("--k-sky", skyCss(stops));
  GLOWS.forEach((name, at) => style.setProperty(name, glow[at]));
  const own = !!(st.sky?.top || st.sky?.base);
  SPARKS.forEach((name, at) => (own ? style.setProperty(name, glow[at]) : style.removeProperty(name)));
  for (const [field, names] of Object.entries(INKS)) for (const name of names) style.setProperty(name, ink[field]);
  style.setProperty("--k-tint", tintOf(clear, light, systemLight).toFixed(3));
  if (st.sky?.strength === undefined) for (const name of ["--sky-veil", "--k-middle"]) style.removeProperty(name);
  else {
    style.setProperty("--sky-veil", ((now.strength / 100) * VEIL_FULL).toFixed(3));
    style.setProperty("--k-middle", Math.min(1, (now.strength / 100) * MIDDLE_FULL).toFixed(3));
  }
  if (now.motion === 100) style.removeProperty("--k-motion");
  else style.setProperty("--k-motion", (now.motion / 100).toFixed(2));
  page.toggleAttribute("data-sky-still", now.motion === 0);
  page.dataset.skyTexture = now.texture;
  page.toggleAttribute("data-sky-clear", clear > 0);
  seeThrough(clear > 0, light);
}

function keepSky(sky) {
  st.sky = readSky(sky).sky;
  try { localStorage.setItem(KEPT, st.sky ? JSON.stringify(st.sky) : ""); } catch {}
}

function adoptSky(config) {
  if (st.skyHeld) return;
  keepSky(config?.sky);
}

st.skyHeld = false;

try { keepSky(JSON.parse(localStorage.getItem(KEPT) || "null")); } catch { keepSky(null); }

for (const media of [systemDark, plainWanted]) media.addEventListener?.("change", () => paintBackdrop());

export { adoptSky, canClear, glassTurns, holdGlass, keepSky, paintBackdrop, releaseGlass, skyNow };
