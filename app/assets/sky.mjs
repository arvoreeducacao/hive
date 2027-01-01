export const SKY_TEXTURES = ["dots", "comb", "grain", "none"];

export const SKY_THEME = null;

const within = (value, low, high) => typeof value === "number" && Number.isFinite(value) && value >= low && value <= high;

const isShade = (raw) => Array.isArray(raw) && raw.length === 2 && within(raw[0], 0, 360) && within(raw[1], 0, 100);

const shade = (raw) => raw.map(Math.round);

const READS = {
  top: [isShade, shade, "a hue from 0 to 360 and a strength from 0 to 100, like [228, 30]"],
  base: [isShade, shade, "a hue from 0 to 360 and a strength from 0 to 100, like [74, 50]"],
  clear: [(raw) => within(raw, 0, 100), Math.round, "a number between 0 and 100"],
  texture: [(raw) => SKY_TEXTURES.includes(raw), (raw) => raw, SKY_TEXTURES.join(", ")],
  strength: [(raw) => within(raw, 0, 100), Math.round, "a number between 0 and 100"],
  motion: [(raw) => within(raw, 0, 100), Math.round, "a number between 0 and 100"]
};

export function readSky(raw) {
  if (raw === undefined || raw === SKY_THEME) return { sky: SKY_THEME, wrong: [] };
  if (typeof raw !== "object" || Array.isArray(raw)) return { sky: SKY_THEME, wrong: ["sky should be an object with top, base, clear, texture, strength and motion"] };
  const sky = {};
  const wrong = [];
  for (const [field, [fits, keep, says]] of Object.entries(READS)) {
    if (raw[field] === undefined) continue;
    if (fits(raw[field])) sky[field] = keep(raw[field]);
    else wrong.push(`sky.${field} should be ${says}`);
  }
  return { sky: Object.keys(sky).length ? sky : SKY_THEME, wrong };
}

export const SKY_PLAIN = { top: [228, 28], base: [74, 52], clear: 35, texture: "dots", strength: 40, motion: 100 };

const THEME_SKY = {
  dark: { stops: ["#2C3C46", "#30363A", "#4A3822", "#20170D"], glow: ["#E2A04A", "#C67B31", "#7FA3B3"] },
  light: { stops: ["#BFD4DE", "#D5DCDB", "#F0D6A9", "#E8B878"], glow: ["#E2A04A", "#C67B31", "#7FA3B3"] }
};

const MADE_SKY = {
  dark: { top: [[0.345, 0.11], [0.335, 0.055]], base: [[0.355, 0.1], [0.215, 0.05]] },
  light: { top: [[0.86, 0.09], [0.89, 0.04]], base: [[0.9, 0.09], [0.83, 0.15]] }
};

const GLOW = [["base", 0.75, 0.2], ["base", 0.66, 0.2], ["top", 0.7, 0.16]];

const STOPS_AT = ["0%", "34%", "67%", "100%"];

const channel = (v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)));

export function oklchHex(light, chroma, hue) {
  const turn = (hue * Math.PI) / 180;
  const [a, b] = [chroma * Math.cos(turn), chroma * Math.sin(turn)];
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
  ];
  return `#${rgb.map((v) => channel(v).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

export function skyColors(sky, light) {
  const tone = light ? "light" : "dark";
  if (!sky?.top && !sky?.base) return THEME_SKY[tone];
  const ends = { top: sky.top || SKY_PLAIN.top, base: sky.base || SKY_PLAIN.base };
  const made = (end, [l, c]) => oklchHex(l, (ends[end][1] / 100) * c, ends[end][0]);
  return {
    stops: [...MADE_SKY[tone].top.map((one) => made("top", one)), ...MADE_SKY[tone].base.map((one) => made("base", one))],
    glow: GLOW.map(([end, l, c]) => made(end, [l, c]))
  };
}

export const skyCss = (stops) => `linear-gradient(in oklab 180deg, ${stops.map((one, at) => `${one} ${STOPS_AT[at]}`).join(", ")})`;

export const VEIL_FULL = 0.7;

const clearest = (light, systemLight) => {
  if (light === systemLight) return 0.92;
  return light ? 0.34 : 0.06;
};

const CLEARS_EARLY = 0.65;

export const tintOf = (clear, light, systemLight) => 1 - (clear / 100) ** CLEARS_EARLY * clearest(light, systemLight);
