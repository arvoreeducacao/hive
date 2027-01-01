import { deflateSync } from "node:zlib";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const MASTER = 1024;
const PLATE_SHARE = 824 / MASTER;
const CORNER_N = 2.8;
const CORNER_SHARE = 185.4 / 824;
const PLATE_SAMPLES = 4;

const SHADOW_OFFSET = 14;
const SHADOW_BLUR = 10;
const SHADOW_PASSES = 3;
const SHADOW_ALPHA = 0.3;

const CURVE_STEPS = 24;

const mark = markOf(readFileSync(join(ROOT, "server/phone/icon.svg"), "utf8"));

function markOf(svg) {
  const pick = (pattern) => {
    const found = pattern.exec(svg);
    if (!found) throw new Error(`server/phone/icon.svg no longer says ${pattern}`);
    return found.slice(1);
  };
  const rgb = (hex) => [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const [ground] = pick(/<rect [^>]*fill="#(\w{6})"/);
  const [shiftX, shiftY, scale] = pick(/translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+)\)/).map(Number);
  const [line, ink, width] = pick(/<path d="([^"]+)"[^>]*stroke="#(\w{6})" stroke-width="([\d.]+)"/);
  const [cx, cy, r, lit] = pick(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)" fill="#(\w{6})"/);
  const place = ([x, y]) => [(shiftX + x * scale) / 100, (shiftY + y * scale) / 100];
  return {
    ground: rgb(ground),
    ink: rgb(ink),
    lit: rgb(lit),
    points: pointsOf(line).map(place),
    half: (Number(width) * scale) / 200,
    dot: place([Number(cx), Number(cy)]),
    reach: (Number(r) * scale) / 100
  };
}

function pointsOf(line) {
  const points = [];
  for (const [, verb, rest] of line.matchAll(/([MLQ])([^MLQ]+)/g)) {
    const at = rest.trim().split(/[\s,]+/).map(Number);
    if (verb !== "Q") {
      points.push(at);
      continue;
    }
    const [fromX, fromY] = points.at(-1);
    for (let step = 1; step <= CURVE_STEPS; step++) {
      const t = step / CURVE_STEPS;
      const u = 1 - t;
      points.push([
        u * u * fromX + 2 * u * t * at[0] + t * t * at[2],
        u * u * fromY + 2 * u * t * at[1] + t * t * at[3]
      ]);
    }
  }
  return points;
}

function segmentDistance(px, py, [ax, ay], [bx, by]) {
  const vx = bx - ax;
  const vy = by - ay;
  const len = vx * vx + vy * vy;
  const t = len ? Math.min(1, Math.max(0, ((px - ax) * vx + (py - ay) * vy) / len)) : 0;
  return Math.hypot(px - ax - t * vx, py - ay - t * vy);
}

const covered = (distance) => Math.min(1, Math.max(0, 0.5 - distance));

const blend = (under, over, amount) => under.map((value, k) => value + (over[k] - value) * amount);

function colorAt(x, y, side, plate) {
  const unit = side * plate;
  const px = (x + 0.5 - (side - unit) / 2) / unit;
  const py = (y + 0.5 - (side - unit) / 2) / unit;
  let line = Infinity;
  for (let k = 1; k < mark.points.length; k++) line = Math.min(line, segmentDistance(px, py, mark.points[k - 1], mark.points[k]));
  const inked = blend(mark.ground, mark.ink, covered((line - mark.half) * unit));
  return blend(inked, mark.lit, covered((Math.hypot(px - mark.dot[0], py - mark.dot[1]) - mark.reach) * unit));
}

function insidePlate(x, y, side) {
  const half = (side * PLATE_SHARE) / 2;
  const corner = side * PLATE_SHARE * CORNER_SHARE;
  const dx = Math.abs(x - side / 2);
  const dy = Math.abs(y - side / 2);
  if (dx > half || dy > half) return false;
  const flat = half - corner;
  if (dx <= flat || dy <= flat) return true;
  return ((dx - flat) / corner) ** CORNER_N + ((dy - flat) / corner) ** CORNER_N <= 1;
}

function plateCover(side) {
  const cover = new Float32Array(side * side);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    let hits = 0;
    for (let sy = 0; sy < PLATE_SAMPLES; sy++) for (let sx = 0; sx < PLATE_SAMPLES; sx++) {
      if (insidePlate(x + (sx + 0.5) / PLATE_SAMPLES, y + (sy + 0.5) / PLATE_SAMPLES, side)) hits++;
    }
    cover[y * side + x] = hits / PLATE_SAMPLES ** 2;
  }
  return cover;
}

function blurAxis(src, dst, r, side) {
  const norm = 1 / (2 * r + 1);
  for (let y = 0; y < side; y++) {
    const row = y * side;
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += src[row + Math.min(side - 1, Math.max(0, i))];
    for (let x = 0; x < side; x++) {
      dst[x * side + y] = sum * norm;
      sum += src[row + Math.min(side - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
}

function droppedShadow(cover, side) {
  const shadow = new Float32Array(side * side);
  shadow.set(cover.subarray(0, (side - SHADOW_OFFSET) * side), SHADOW_OFFSET * side);
  const scratch = new Float32Array(side * side);
  for (let pass = 0; pass < SHADOW_PASSES; pass++) {
    blurAxis(shadow, scratch, SHADOW_BLUR, side);
    blurAxis(scratch, shadow, SHADOW_BLUR, side);
  }
  return shadow;
}

function plated() {
  const side = MASTER;
  const cover = plateCover(side);
  const shadow = droppedShadow(cover, side);
  const pixels = Buffer.alloc(side * side * 4);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const i = y * side + x;
    const front = cover[i];
    const out = front + shadow[i] * SHADOW_ALPHA * (1 - front);
    if (!out) continue;
    const color = front ? colorAt(x, y, side, PLATE_SHARE) : [0, 0, 0];
    for (let k = 0; k < 3; k++) pixels[i * 4 + k] = Math.round((color[k] * front) / out);
    pixels[i * 4 + 3] = Math.round(out * 255);
  }
  return { side, channels: 4, pixels };
}

function bled(side) {
  const pixels = Buffer.alloc(side * side * 3);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const color = colorAt(x, y, side, 1);
    for (let k = 0; k < 3; k++) pixels[(y * side + x) * 3 + k] = Math.round(color[k]);
  }
  return { side, channels: 3, pixels };
}

function shrunk(picture, side) {
  const step = picture.side / side;
  const pixels = Buffer.alloc(side * side * 4);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const sum = [0, 0, 0, 0];
    for (let sy = 0; sy < step; sy++) for (let sx = 0; sx < step; sx++) {
      const from = ((y * step + sy) * picture.side + x * step + sx) * 4;
      const alpha = picture.pixels[from + 3];
      for (let k = 0; k < 3; k++) sum[k] += picture.pixels[from + k] * alpha;
      sum[3] += alpha;
    }
    const to = (y * side + x) * 4;
    if (!sum[3]) continue;
    for (let k = 0; k < 3; k++) pixels[to + k] = Math.round(sum[k] / sum[3]);
    pixels[to + 3] = Math.round(sum[3] / step ** 2);
  }
  return { side, channels: 4, pixels };
}

const table = Int32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const word = (value) => {
  const four = Buffer.alloc(4);
  four.writeUInt32BE(value);
  return four;
};

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  return Buffer.concat([word(data.length), body, word(crc(body))]);
}

function png({ side, channels, pixels }) {
  const stride = side * channels;
  const rows = Buffer.alloc(side * (stride + 1));
  for (let y = 0; y < side; y++) pixels.copy(rows, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", Buffer.concat([word(side), word(side), Buffer.from([8, channels === 4 ? 6 : 2, 0, 0, 0])])),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

function packed(plane) {
  const out = [];
  let at = 0;
  const runAt = (from) => {
    let to = from + 1;
    while (to < plane.length && to - from < 130 && plane[to] === plane[from]) to++;
    return to - from;
  };
  while (at < plane.length) {
    const run = runAt(at);
    if (run >= 3) {
      out.push(run + 125, plane[at]);
      at += run;
      continue;
    }
    const from = at;
    while (at < plane.length && at - from < 128 && runAt(at) < 3) at++;
    out.push(at - from - 1, ...plane.subarray(from, at));
  }
  return Buffer.from(out);
}

function argb({ side, pixels }) {
  const plane = (channel) => Buffer.from(Array.from({ length: side * side }, (_, i) => pixels[i * 4 + channel]));
  return Buffer.concat([Buffer.from("ARGB", "ascii"), ...[3, 0, 1, 2].map((channel) => packed(plane(channel)))]);
}

function icns(master) {
  const sized = (side) => (side === master.side ? master : shrunk(master, side));
  const entries = [
    ["ic04", argb(sized(16))],
    ["ic05", argb(sized(32))],
    ...[["ic11", 32], ["ic12", 64], ["ic07", 128], ["ic13", 256], ["ic08", 256], ["ic14", 512], ["ic09", 512], ["ic10", 1024]]
      .map(([type, side]) => [type, png(sized(side))])
  ].map(([type, data]) => Buffer.concat([Buffer.from(type, "ascii"), word(data.length + 8), data]));
  const body = Buffer.concat(entries);
  return Buffer.concat([Buffer.from("icns", "ascii"), word(body.length + 8), body]);
}

const master = plated();
const drawn = {
  "app/assets/icon.png": png(master),
  "app/assets/icon.icns": icns(master),
  "raycast/assets/icon.png": png(shrunk(master, 512)),
  "server/phone/icon-512.png": png(bled(512)),
  "server/phone/icon-180.png": png(bled(180))
};

for (const [path, data] of Object.entries(drawn)) {
  writeFileSync(join(ROOT, path), data);
  console.log(`${path} · ${(data.length / 1024).toFixed(1)} KB`);
}
