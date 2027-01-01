import { SKY_PLAIN, VEIL_FULL, skyColors, tintOf } from "./sky.mjs";
import { hexIsLight, mixHex } from "./theme-css.mjs";

const STEPS = 24;

const COVERS = { dots: 0.2, comb: 0.26, grain: 0.34, none: 0 };

const VOID_OVER_SKY = [0.2, 0.36, 1];

const BEHIND = { light: ["#F4F4F4", "#B4B4B4"], dark: ["#141414", "#4C4C4C"] };

const PICKED = 0.13;

const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

const luminance = (hex) => [1, 3, 5].map((at) => linear(parseInt(hex.slice(at, at + 2), 16) / 255)).reduce((sum, v, at) => sum + v * [0.2126, 0.7152, 0.0722][at], 0);

export function contrastOf(one, other) {
  const [a, b] = [luminance(one), luminance(other)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export const worstOn = (hex, grounds) => Math.min(...grounds.map((ground) => contrastOf(hex, ground)));

export function reach(hex, toward, grounds, need, pole) {
  for (const [from, to] of [[hex, toward], [toward, pole]]) {
    for (let step = 0; step <= STEPS; step++) {
      const now = mixHex(from, to, step / STEPS);
      if (worstOn(now, grounds) >= need) return now;
    }
  }
  return pole;
}

export function surfacesOf({ bg, txt }, light) {
  const white = "#FFFFFF";
  return light
    ? { plain: mixHex(bg, txt, 0.06), sheet: mixHex(bg, white, 0.62), sheet2: mixHex(bg, white, 0.9), raise: mixHex(bg, txt, 0.08) }
    : { plain: mixHex(bg, txt, 0.03), sheet: mixHex(bg, txt, 0.055), sheet2: mixHex(bg, txt, 0.09), raise: mixHex(bg, txt, 0.14) };
}

export function railGrounds(ui, { sky = null, clear = 0, systemLight } = {}) {
  const light = hexIsLight(ui.bg);
  const { plain } = surfacesOf(ui, light);
  const { stops, glow } = skyColors(sky, light);
  const texture = sky?.texture || SKY_PLAIN.texture;
  const veil = (sky?.strength === undefined ? 0.34 : (sky.strength / 100) * VEIL_FULL) * COVERS[texture];
  const painted = stops.flatMap((stop) => VOID_OVER_SKY.map((amount) => mixHex(stop, plain, amount)));
  const system = systemLight ?? light;
  const tint = tintOf(clear, light, system);
  const seen = tint < 1 ? BEHIND[system ? "light" : "dark"].flatMap((behind) => painted.map((one) => mixHex(behind, one, tint))) : painted;
  return [...seen, ...seen.map((one) => mixHex(one, glow[0], veil))];
}

export function inkFor(ui, backdrop) {
  const light = hexIsLight(ui.bg);
  const pole = light ? "#000000" : "#FFFFFF";
  const { sheet, sheet2, raise } = surfacesOf(ui, light);
  const sheets = [ui.bg, sheet, sheet2, raise];
  const txt = reach(ui.txt, pole, sheets, 5.6, pole);
  const rail = railGrounds(ui, backdrop);
  const railTxt = reach(txt, pole, [...rail, ...rail.map((one) => mixHex(one, txt, PICKED))], 6.4, pole);
  const picked = rail.map((one) => mixHex(one, railTxt, PICKED));
  return {
    txt,
    txt2: reach(ui.txt2, txt, sheets, 5, pole),
    txt3: reach(ui.txt3, txt, sheets, 4.8, pole),
    railTxt,
    railTxt2: reach(ui.txt2, railTxt, [...rail, ...picked], 4.6, pole)
  };
}
