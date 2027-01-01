import { inkFor } from "../assets/ink.mjs";
import { SKY_PLAIN, VEIL_FULL, skyColors } from "../assets/sky.mjs";
import { hexIsLight } from "../assets/theme-css.mjs";
import { BUILTIN_THEMES, HIVE_CLASSIC_THEME, hex6 } from "../assets/themes.mjs";

const PHONE_VEIL = 0.42;
const HIVE = BUILTIN_THEMES[0];

const defOf = (name, themes) => [...BUILTIN_THEMES, HIVE_CLASSIC_THEME].find((one) => one.name === name)?.def || themes?.[name] || null;

function slotFor(def, sky) {
  const full = { ...HIVE.def.ui, ...(def?.ui || {}) };
  const ui = { bg: hex6(full.bg), txt: hex6(full.txt), txt2: hex6(full.txt2), txt3: hex6(full.txt3) };
  const light = hexIsLight(ui.bg);
  const { stops, glow } = skyColors(sky, light);
  const { txt, txt2, txt3 } = inkFor(ui, { sky });
  return {
    light,
    bg: ui.bg,
    txt,
    txt2,
    txt3,
    sky: stops,
    glow,
    texture: sky?.texture || SKY_PLAIN.texture,
    veil: sky?.strength === undefined ? PHONE_VEIL : Number(((sky.strength / 100) * VEIL_FULL).toFixed(3))
  };
}

export function phoneDress(config) {
  if (config?.look !== "cell") return null;
  const night = defOf(config.theme, config.themes) || HIVE.def;
  const day = (config.appearance === "system" && defOf(config.themeLight, config.themes)) || night;
  return { day: slotFor(day, config.sky), night: slotFor(night, config.sky) };
}
