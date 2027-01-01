const n = (value) => Math.round(value * 100) / 100;

const BEND = 0.6;

export const lies = (side) => side === "top" || side === "bottom";

function putOn(side, deep) {
  const far = side === "left" || side === "top" ? (x) => n(deep - x) : n;
  return lies(side) ? (x, y) => `${n(y)} ${far(x)}` : (x, y) => `${far(x)} ${n(y)}`;
}

export function dockPath({ deep, long, flare, round, side = "right" }) {
  const p = putOn(side, deep);
  const small = Math.min(1, deep / (flare + round), long / (2 * round));
  const wing = flare * small;
  const curve = round * small;
  const top = wing;
  const foot = wing + long;
  const inner = deep - wing;
  const bent = wing * BEND;
  const corner = curve * BEND;
  return [
    `M${p(deep, 0)}`,
    `C${p(deep, bent)} ${p(inner + wing - bent, top)} ${p(inner, top)}`,
    `L${p(curve, top)}`,
    `C${p(curve - corner, top)} ${p(0, top + curve - corner)} ${p(0, top + curve)}`,
    `L${p(0, foot - curve)}`,
    `C${p(0, foot - curve + corner)} ${p(curve - corner, foot)} ${p(curve, foot)}`,
    `L${p(inner, foot)}`,
    `C${p(inner + wing - bent, foot)} ${p(deep, foot + wing - bent)} ${p(deep, foot + wing)}`,
    "Z"
  ].join("");
}

export const wingOf = ({ deep, long, flare, round }) => flare * Math.min(1, deep / (flare + round), long / (2 * round));

export const mix = (from, to, share) => from + (to - from) * share;

export const kept = (value, least, most) => Math.max(least, Math.min(Math.max(least, most), value));

export function meets(one, other) {
  if (!one || !other) return false;
  return one.x < other.x + other.width && other.x < one.x + one.width && one.y < other.y + other.height && other.y < one.y + one.height;
}

const HEXAGON = "M83.8 40.5V59.5Q83.8 69.5 75.1 74.5L58.7 84Q50 89 41.3 84L24.9 74.5Q16.2 69.5 16.2 59.5V40.5Q16.2 30.5 24.9 25.5L41.3 16Q50 11 58.7 16L75.1 25.5Q83.8 30.5 83.8 40.5Z";

const OPEN_HEXAGON = "M83.8 45V39.9Q83.8 30.5 75.1 25.5L58.7 16Q50 11 41.3 16L24.9 25.5Q16.2 30.5 16.2 40.5V59.5Q16.2 69.5 24.9 74.5L41.3 84Q50 89 58.2 84.3L62 82";

export const HEX = { shut: HEXAGON, open: OPEN_HEXAGON };

const CORNERS = [[83.8, 30.5], [50, 11], [16.2, 30.5], [16.2, 69.5], [50, 89], [83.8, 69.5]];

export function orbitFrames(size, steps = 48) {
  const sides = CORNERS.length;
  const frames = [];
  for (let step = 0; step <= steps; step += 1) {
    const along = (step / steps) * sides;
    const at = Math.floor(along) % sides;
    const share = along - Math.floor(along);
    const [fromX, fromY] = CORNERS[at];
    const [toX, toY] = CORNERS[(at + 1) % sides];
    const x = fromX + (toX - fromX) * share - 50;
    const y = fromY + (toY - fromY) * share - 50;
    const far = Math.hypot(x, y);
    const pulled = Math.min(1, 37.4 / far);
    frames.push({ transform: `translate(${n((x * pulled * size) / 100)}px, ${n((y * pulled * size) / 100)}px)` });
  }
  return frames;
}
