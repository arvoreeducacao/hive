export const HUSH_MS = 60 * 60 * 1000;
export const HUSHED = "••••••••";
const SHORT = 6;
const CARD_DIGITS = 12;

const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const jsonInside = (text) => JSON.stringify(text).slice(1, -1);

export function patternsOf(secret) {
  const text = String(secret || "");
  if (!text.trim()) return [];
  if (text.length < SHORT) return [new RegExp(`(?<![\\p{L}\\p{N}])${literal(text)}(?![\\p{L}\\p{N}])`, "gu")];
  const digits = text.replace(/[\s.-]/g, "");
  if (/^\d+$/.test(digits) && digits.length >= CARD_DIGITS) return [new RegExp(digits.split("").join("[\\s.\\-]*"), "g")];
  const once = jsonInside(text);
  const html = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const shapes = new Set([text, once, jsonInside(once), html, encodeURIComponent(text), Buffer.from(text).toString("base64")]);
  return [...shapes].sort((one, other) => other.length - one.length).map((shape) => new RegExp(literal(shape), "g"));
}

export function createHush({ now = () => Date.now() } = {}) {
  const held = new Map();

  const alive = (seat) => {
    const kept = (held.get(seat) || []).filter((one) => now() - one.at < HUSH_MS);
    if (kept.length) held.set(seat, kept);
    else held.delete(seat);
    return kept;
  };

  function hold(seat, secrets) {
    held.set(seat, [...alive(seat), ...secrets.map((secret) => ({ at: now(), patterns: patternsOf(secret) }))]);
  }

  function hush(seat, said) {
    if (typeof said !== "string") return said;
    return alive(seat).reduce((text, one) => one.patterns.reduce((left, pattern) => left.replace(pattern, HUSHED), text), said);
  }

  const sweep = () => { for (const seat of [...held.keys()]) alive(seat); };

  return { hold, hush, sweep };
}
