const SHOWS_AFTER_MS = 150;

const ARRIVES_MS = 1000;

const SHIMMER_MS = 1600;

const HANDED_WITHIN_MS = 400;

const began = new Map();

const handed = new Map();

const quoted = (text) => String(text ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const bar = (width, kind = "") => `<i class="kp-sk${kind ? ` ${kind}` : ""}" style="width:${width}%"></i>`;

const bars = (widths, kind) => widths.map((width) => bar(width, kind)).join("");

const CODE = [[0, 34], [0, 58], [4, 46], [4, 62], [8, 38], [8, 51], [4, 22], [0, 12], [0, 44], [4, 57], [4, 33], [0, 18]];

const HOURS = [18, 26, 40, 34, 58, 72, 64, 88, 76, 52, 60, 44, 30, 22];

const names = (widths) => widths.map((width) => `<span class="wait-row"><i class="kp-sk wait-dot"></i>${bar(width)}</span>`).join("");

const SHAPES = {
  list: () => names([72, 54, 81, 63, 46, 70, 58]),
  few: () => names([64, 48, 71]),
  text: () => `<span class="wait-said">${bars([92, 86, 95, 64])}</span>`,
  talk: () => `<i class="kp-sk wait-mine"></i><span class="wait-said">${bars([88, 94, 52])}</span><i class="kp-sk wait-mine short"></i><span class="wait-said">${bars([76, 91, 61])}</span>`,
  head: () => `${bar(46, "wait-title")}${bar(28, "low")}`,
  read: () => `${bar(46, "wait-title")}${bar(28, "low")}<span class="wait-said">${bars([92, 86, 95, 64])}</span><span class="wait-said">${bars([84, 90, 41])}</span>`,
  code: () => CODE.map(([indent, width]) => `<i class="kp-sk wait-bit" style="margin-left:${indent}%;width:${width}%"></i>`).join(""),
  rows: () => [[38, 62], [52, 44], [31, 70], [46, 55], [40, 36]].map(([name, more]) => `<span class="wait-line"><span class="wait-two">${bar(name)}${bar(more, "low")}</span><i class="kp-sk pill"></i></span>`).join(""),
  people: () => [[24, 40], [31, 52], [20, 35], [28, 46]].map(([name, more]) => `<span class="wait-line"><i class="kp-sk wait-face"></i><span class="wait-two">${bar(name)}${bar(more, "low")}</span><i class="kp-sk pill"></i></span>`).join(""),
  notes: () => [[22, [91, 84, 47]], [16, [78, 36]]].map(([name, lines]) => `<span class="wait-note"><span class="wait-by"><i class="kp-sk wait-face"></i>${bar(name)}</span><span class="wait-said">${bars(lines)}</span></span>`).join(""),
  report: () => `<span class="wait-stats">${[1, 2, 3, 4].map(() => `<span class="wait-two">${bar(62, "low")}${bar(84, "wait-title")}</span>`).join("")}</span><span class="wait-chart">${HOURS.map((height) => `<i class="kp-sk" style="height:${height}%"></i>`).join("")}</span><span class="wait-said">${bars([58, 72, 40])}</span>`
};

const drawnBefore = (shape) => !!document.querySelector(`#entry .kp-wait[data-wait="${shape}"]`);

const onScreen = (shape) => [...document.querySelectorAll(`.kp-wait[data-wait="${shape}"]`)].some((one) => one.checkVisibility?.() ?? true);

function arrival(shape) {
  const now = performance.now();
  if (!began.has(shape) && drawnBefore(shape)) began.set(shape, now - SHOWS_AFTER_MS - ARRIVES_MS);
  const goesOn = began.has(shape) && (now - (handed.get(shape) ?? -HANDED_WITHIN_MS) < HANDED_WITHIN_MS || onScreen(shape));
  if (!goesOn) began.set(shape, now);
  return { delay: Math.round(SHOWS_AFTER_MS - (now - began.get(shape))), phase: -Math.round(now % SHIMMER_MS) };
}

export const handWaitOver = (shape) => { if (onScreen(shape)) handed.set(shape, performance.now()); };

export function waitHtml(shape, say = "") {
  const { delay, phase } = arrival(shape);
  return `<div class="kp-wait wait-${shape}" data-wait="${shape}" role="status" aria-label="${quoted(say)}" style="--wait-in:${delay}ms;--wait-at:${phase}ms">${SHAPES[shape]()}</div>`;
}

const percent = (part, whole) => Math.round((part / whole) * 1000) / 10;

export function wallShapeOf(frame, tiles) {
  if (!frame?.width || !frame?.height) return [];
  return tiles.filter((one) => one.width > 40 && one.height > 40)
    .map((one) => [percent(one.left - frame.left, frame.width), percent(one.top - frame.top, frame.height), percent(one.width, frame.width), percent(one.height, frame.height)])
    .filter(([left, top]) => left < 100 && top < 100 && left > -1 && top > -1)
    .slice(0, 12);
}

export function wallShapeFrom(saved) {
  let shape;
  try { shape = JSON.parse(saved || "[]"); } catch { return []; }
  if (!Array.isArray(shape)) return [];
  return shape.filter((one) => Array.isArray(one) && one.length === 4 && one.every((n) => Number.isFinite(n) && n >= -1 && n <= 400)).slice(0, 12);
}

export function wallHtml(shape, say) {
  return `<div class="wait-wall" role="status" aria-label="${quoted(say)}">${shape.map(([left, top, width, height]) => `<div class="wait-sheet" style="left:${left}%;top:${top}%;width:${width}%;height:${height}%">${waitHtml("talk")}</div>`).join("")}</div>`;
}
