const TAIL = ".tl-working, .tl-status";

const NEAR = 24;

const TINY = 0.5;

const drifts = new WeakMap();

const newborn = new WeakSet();

const worn = new WeakMap();

function comesIn(el) {
  drifts.delete(el);
  newborn.add(el);
}

const isTail = (el) => el.matches(TAIL);

const tailsOf = (s) => [...s.children].filter(isTail);

function planTail(s) {
  const shown = tailsOf(s).filter((el) => el.offsetHeight);
  for (let at = s.children.length - 1; at >= 0 && shown.length < NEAR; at -= 1) {
    const el = s.children[at];
    if (!el.hidden && el.offsetHeight && !isTail(el)) shown.push(el);
  }
  return shown.map((el) => ({ el, tail: isTail(el), top: el.offsetTop, end: el.offsetTop + el.offsetHeight })).sort((a, b) => b.end - a.end);
}

function driftOf(el, far) {
  if (!drifts.has(el)) drifts.set(el, newborn.has(el) ? far : 0);
  return Math.min(far, drifts.get(el));
}

export function layersOf(shown, far) {
  let floor = Infinity;
  let atEnd = true;
  return shown.map((one, at) => {
    atEnd &&= one.drift !== undefined;
    const off = atEnd ? one.drift : far;
    const cut = Math.max(0, one.end + off - floor);
    const above = shown[at + 1];
    floor = Math.min(floor, (above ? Math.min(above.end, one.top) : one.top) + off);
    return { el: one.el, shift: off - far, cut };
  });
}

function put(el, shift, cut, side) {
  el.style.translate = Math.abs(shift) > TINY ? `0 ${shift.toFixed(2)}px` : "";
  const rises = cut > TINY || side > TINY;
  el.toggleAttribute("data-rises", rises);
  if (!rises) return void (el.style.clipPath = "");
  el.style.clipPath = `inset(0 ${Math.max(0, side).toFixed(2)}px ${Math.max(0, cut).toFixed(2)}px 0 round ${getComputedStyle(el).borderRadius})`;
}

function wearTail(s, rows, far, wide) {
  const shown = rows.map((one) => (one.tail ? { ...one, drift: driftOf(one.el, far) } : one));
  const now = new Set();
  for (const { el, shift, cut } of layersOf(shown, far)) {
    const side = wide?.el === el ? wide.left : 0;
    if (Math.abs(shift) <= TINY && cut <= TINY && side <= TINY) continue;
    put(el, shift, cut, side);
    now.add(el);
  }
  for (const el of worn.get(s) || []) if (!now.has(el)) put(el, 0, 0, 0);
  worn.set(s, now);
}

function easeTail(rows, keep) {
  for (const { el, tail } of rows) if (tail && drifts.get(el)) drifts.set(el, drifts.get(el) * keep);
}

function dropTail(s, rows) {
  for (const el of worn.get(s) || []) put(el, 0, 0, 0);
  worn.delete(s);
  for (const { el, tail } of rows) if (tail) drifts.set(el, 0);
}

export { comesIn, dropTail, easeTail, planTail, tailsOf, wearTail };
