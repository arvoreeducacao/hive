const HEX = /^#[0-9a-f]{6}$/i;
const INKS = ["bg", "txt", "txt2", "txt3"];
export const DRESS_TEXTURES = ["dots", "comb", "grain", "none"];
const SKY_STOPS = 4;
const SKY_GLOWS = 3;
const VEIL_MOST = 0.7;

const hexes = (raw, many) => (Array.isArray(raw) && raw.length === many && raw.every((one) => HEX.test(String(one))) ? raw.map((one) => String(one).toUpperCase()) : null);

function cleanSlot(raw) {
  if (!raw || typeof raw !== "object") return null;
  const slot = { light: raw.light === true };
  for (const ink of INKS) {
    if (!HEX.test(String(raw[ink] || ""))) return null;
    slot[ink] = String(raw[ink]).toUpperCase();
  }
  const sky = hexes(raw.sky, SKY_STOPS);
  const glow = hexes(raw.glow, SKY_GLOWS);
  if (!sky || !glow) return null;
  const veil = Number(raw.veil);
  return { ...slot, sky, glow, texture: DRESS_TEXTURES.includes(raw.texture) ? raw.texture : "dots", veil: Number.isFinite(veil) ? Math.min(VEIL_MOST, Math.max(0, veil)) : 0 };
}

export function cleanDress(raw) {
  const day = cleanSlot(raw?.day);
  const night = cleanSlot(raw?.night);
  return day && night ? { day, night } : null;
}

export const slotOf = (dress, light) => dress?.[light ? "day" : "night"] || null;

export function dressVars(slot) {
  return {
    "--bg": slot.bg,
    "--txt": slot.txt,
    "--txt2": slot.txt2,
    "--txt3": slot.txt3,
    "--sky-a": slot.sky[0],
    "--sky-b": slot.sky[1],
    "--sky-c": slot.sky[2],
    "--sky-d": slot.sky[3],
    "--glow-a": slot.glow[0],
    "--glow-b": slot.glow[1],
    "--glow-c": slot.glow[2],
    "--veil": String(slot.veil)
  };
}

export const DRESS_VARS = Object.keys(dressVars({ sky: [], glow: [] }));
