import { phrase } from "./core.js";
import { calmly } from "./pure-helpers.js";

const OUT = "cubic-bezier(.2, .8, .2, 1)";

const SPRING = "cubic-bezier(.34, 1.45, .5, 1)";

const HEX = "M83.8 40.5V59.5Q83.8 69.5 75.1 74.5L58.7 84Q50 89 41.3 84L24.9 74.5Q16.2 69.5 16.2 59.5V40.5Q16.2 30.5 24.9 25.5L41.3 16Q50 11 58.7 16L75.1 25.5Q83.8 30.5 83.8 40.5Z";

const ARROW = "M4.3 2.9C3.4 2.5 2.5 3.4 2.9 4.3L9 20.3C9.4 21.3 10.8 21.3 11.1 20.3L13.3 13.9C13.4 13.6 13.6 13.4 13.9 13.3L20.3 11.1C21.3 10.8 21.3 9.4 20.3 9Z";

const TRAVEL = { least: 200, most: 480, perPixel: .4, still: 90 };

const SPARK_MS = 460;

const TAG_REST_MS = 1900;

const HAND_REST_MS = 20000;

const BEAM_MS = 950;

const SHOT_MS = 680;

const PIECES = 40;

const TYPING = { perLetter: 26, least: 160, most: 900 };

const SPOTS = 40;

const TAG_ROOM = { right: 210, bottom: 76 };

const KEY_FACES = { ENTER: "\u21b5", BACK: "\u25c1", HOME: "\u25cb", TAB: "\u21e5", DEL: "\u232b", Enter: "\u21b5", Tab: "\u21e5", Escape: "esc", Backspace: "\u232b", Delete: "\u2326", ArrowUp: "\u2191", ArrowDown: "\u2193", ArrowLeft: "\u2190", ArrowRight: "\u2192", PageUp: "\u21de", PageDown: "\u21df", Home: "\u21f1", End: "\u21f2" };

const hands = new Map();

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const eased = (t) => t * t * t * (10 + t * (6 * t - 15));

export function pathBetween(from, to, bow = .16, steps = 14) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const side = dx < 0 ? -1 : 1;
  const mid = { x: (from.x + to.x) / 2 + dy * bow * side, y: (from.y + to.y) / 2 - dx * bow * side };
  return Array.from({ length: steps + 1 }, (_, step) => {
    const t = eased(step / steps);
    const u = 1 - t;
    return { x: u * u * from.x + 2 * u * t * mid.x + t * t * to.x, y: u * u * from.y + 2 * u * t * mid.y + t * t * to.y };
  });
}

export const travelTime = (from, to) => {
  const far = Math.hypot(to.x - from.x, to.y - from.y);
  return far < 4 ? TRAVEL.still : Math.round(Math.min(TRAVEL.most, Math.max(TRAVEL.least, TRAVEL.least + far * TRAVEL.perPixel)));
};

export function typingPieces(text) {
  const letters = [...String(text || "")];
  if (!letters.length) return [];
  const size = Math.ceil(letters.length / PIECES);
  const count = Math.ceil(letters.length / size);
  const pause = Math.round(Math.min(TYPING.most, Math.max(TYPING.least, letters.length * TYPING.perLetter)) / count);
  return Array.from({ length: count }, (_, at) => ({ text: letters.slice(at * size, (at + 1) * size).join(""), pause: Math.round(pause * (at % 3 ? 1.15 : .7)) }));
}

const shown = (stage) => !!stage && !document.hidden && stage.yard.isConnected && typeof stage.yard.animate === "function";

const at = (point) => `translate(${point.x.toFixed(1)}px, ${point.y.toFixed(1)}px)`;

const over = (flight, ms) => Promise.race([Promise.resolve(flight?.finished).catch(() => {}), wait(ms + 90)]);

function piece(tag, name, into) {
  const el = document.createElement(tag);
  el.className = name;
  into.appendChild(el);
  return el;
}

function flash(el, frames, how) {
  const flight = el.animate(frames, { easing: OUT, fill: "both", ...how });
  over(flight, (how.duration || 0) + (how.delay || 0)).then(() => el.remove());
  return flight;
}

function homeOf(stage) {
  const el = stage.home?.();
  const box = el?.getBoundingClientRect();
  if (!box?.height || box.bottom < 0 || box.top > innerHeight) return null;
  return { x: box.left + 13, y: box.top + box.height / 2 + 3, el };
}

function sparkFlies(from, to, ms = SPARK_MS) {
  const path = pathBetween(from, to, .22);
  for (const [n, size] of [[2, .5], [1, .75]]) {
    const ghost = piece("i", "hand-spark hand-tail", document.body);
    flash(ghost, path.map((p) => ({ transform: `${at(p)} scale(${size})`, opacity: .5 / n })), { duration: ms, delay: n * 30, easing: "linear" });
  }
  const spark = piece("i", "hand-spark", document.body);
  return over(flash(spark, path.map((p, step) => ({ transform: `${at(p)} scale(${1 + Math.sin(step / (path.length - 1) * Math.PI) * .8})` })), { duration: ms, easing: "linear" }), ms);
}

function bornHand(stage) {
  const layer = piece("div", "hand-layer", stage.yard);
  layer.dataset.noT = "";
  layer.innerHTML = `<span class="hand-edge"><b></b></span><span class="hand-halo"></span><span class="hand-aim"></span><div class="hand"><svg class="hand-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="${ARROW}"/></svg><span class="hand-tag" hidden><span></span></span></div>`;
  const hand = {
    seat: stage.seat, yard: stage.yard, home: stage.home, layer,
    el: layer.querySelector(".hand"), aim: layer.querySelector(".hand-aim"), tag: layer.querySelector(".hand-tag"),
    at: null, said: "", tagRest: 0, rest: 0
  };
  hands.set(stage.seat, hand);
  return hand;
}

const roomOf = (yard) => ({ width: yard.clientWidth, height: yard.clientHeight });

function within(stage, point) {
  const room = roomOf(stage.yard);
  const zoom = stage.zoom || 1;
  return { x: Math.max(4, Math.min(room.width - 4, point.x * zoom)), y: Math.max(4, Math.min(room.height - 4, point.y * zoom)) };
}

function restLater(hand) {
  clearTimeout(hand.rest);
  hand.layer.classList.remove("resting");
  hand.rest = setTimeout(() => handLeaves(hand.seat), HAND_REST_MS);
}

function sayOnTag(hand, say) {
  clearTimeout(hand.tagRest);
  hand.tagRest = setTimeout(() => {
    hand.said = "";
    hand.tag.classList.remove("on");
    hand.layer.classList.add("resting");
  }, TAG_REST_MS);
  if (!say || hand.said === say) return;
  const words = hand.tag.firstElementChild;
  const before = hand.said ? hand.tag.getBoundingClientRect().width : 0;
  hand.said = say;
  hand.tag.hidden = false;
  words.textContent = say;
  hand.tag.classList.add("on");
  if (calmly() || !before) return;
  const after = hand.tag.getBoundingClientRect().width;
  hand.tag.animate([{ width: `${before}px` }, { width: `${after}px` }], { duration: 220, easing: OUT });
  words.animate([{ opacity: 0, transform: "translateY(7px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: OUT });
}

function placeTag(hand, point) {
  const room = roomOf(hand.yard);
  hand.tag.classList.toggle("to-left", point.x > room.width - TAG_ROOM.right);
  hand.tag.classList.toggle("to-top", point.y > room.height - TAG_ROOM.bottom);
}

function ignite(hand, from) {
  const how = { duration: 620, easing: OUT };
  hand.layer.querySelector(".hand-edge").animate([{ clipPath: `circle(0px at ${from.x}px ${from.y}px)` }, { clipPath: `circle(150% at ${from.x}px ${from.y}px)` }], how);
  hand.layer.querySelector(".hand-halo").animate([{ opacity: 0 }, {}], how);
}

function bringHand(stage, to) {
  const hand = bornHand(stage);
  hand.born = comeIn(hand, stage, to);
  return hand.born;
}

async function comeIn(hand, stage, to) {
  hand.at = to;
  hand.el.style.transform = at(to);
  placeTag(hand, to);
  if (calmly()) return hand;
  const from = homeOf(stage);
  const corner = stage.yard.getBoundingClientRect();
  hand.layer.classList.add("coming");
  if (from) await sparkFlies(from, { x: corner.left + to.x, y: corner.top + to.y });
  hand.layer.classList.remove("coming");
  if (!hand.layer.isConnected) return hand;
  ignite(hand, to);
  over(hand.el.querySelector(".hand-arrow").animate([{ transform: "scale(.1) rotate(-30deg)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 300, easing: SPRING }), 300);
  await wait(110);
  return hand;
}

async function moveHand(hand, to) {
  const from = hand.at;
  hand.at = to;
  hand.el.style.transform = at(to);
  if (calmly() || !from) return placeTag(hand, to);
  const ms = travelTime(from, to);
  setTimeout(() => placeTag(hand, hand.at), ms * .6);
  const lean = Math.max(-14, Math.min(14, (to.x - from.x) / 34));
  hand.el.animate(pathBetween(from, to).map((p) => ({ transform: at(p) })), { duration: ms, easing: "linear" });
  hand.el.querySelector(".hand-arrow").animate([{ transform: "none" }, { transform: `rotate(${lean}deg)`, offset: .45 }, { transform: "none" }], { duration: ms, easing: "ease-in-out" });
  await wait(ms);
}

function aimAt(hand, stage, box) {
  if (!box || box.w * (stage.zoom || 1) > stage.yard.clientWidth * .96) {
    hand.aim.classList.remove("on", "typing");
    return;
  }
  const zoom = stage.zoom || 1;
  const pad = 5;
  Object.assign(hand.aim.style, { left: `${box.x * zoom - pad}px`, top: `${box.y * zoom - pad}px`, width: `${box.w * zoom + pad * 2}px`, height: `${box.h * zoom + pad * 2}px`, borderRadius: `${Math.min(18, (box.r || 0) * zoom + pad)}px` });
  hand.aim.classList.remove("typing");
  hand.aim.classList.add("on");
  if (!calmly()) hand.aim.animate([{ transform: "scale(1.14)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 300, easing: SPRING });
}

export function handLetsGo(stage) {
  hands.get(stage?.seat)?.aim.classList.remove("on", "typing");
}

async function safely(stage, most, work) {
  if (!shown(stage)) return;
  try { await Promise.race([work(), wait(most)]); } catch {}
}

export const handTo = (stage, point, say = "") => safely(stage, 1100, async () => {
  const to = within(stage, point);
  const known = hands.get(stage.seat);
  const held = known?.layer.isConnected && known.yard === stage.yard && !known.leaving ? known : null;
  if (known && !held) known.layer.remove();
  if (held) held.home = stage.home;
  if (held) {
    await held.born;
    restLater(held);
    held.layer.classList.toggle("touch", !!stage.touch);
    sayOnTag(held, say);
    const going = moveHand(held, to);
    aimAt(held, stage, point.box);
    return going;
  }
  const hand = await bringHand(stage, to);
  hand.layer.classList.toggle("touch", !!stage.touch);
  restLater(hand);
  sayOnTag(hand, say);
  aimAt(hand, stage, point.box);
});

export function handPresses(stage) {
  const hand = shown(stage) ? hands.get(stage.seat) : null;
  if (!hand?.at || calmly()) return;
  const spot = piece("span", "hand-press", hand.layer);
  Object.assign(spot.style, { left: `${hand.at.x}px`, top: `${hand.at.y}px` });
  const rings = [0, 90].map((delay, n) => {
    const holder = piece("span", "hand-ring", spot);
    holder.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${HEX}" vector-effect="non-scaling-stroke"/></svg>`;
    return holder.animate([{ transform: "scale(.2) rotate(-18deg)", opacity: n ? .5 : 1 }, { transform: `scale(${n ? 1.5 : 1.05}) rotate(0deg)`, opacity: 0 }], { duration: 560, delay, easing: OUT, fill: "both" });
  });
  for (let n = 0; n < 6; n += 1) {
    const turn = (n * 60 - 90) * Math.PI / 180;
    const far = `translate(${(Math.cos(turn) * 36).toFixed(1)}px, ${(Math.sin(turn) * 36).toFixed(1)}px)`;
    piece("i", "hand-bit", spot).animate([{ transform: "translate(0, 0) scale(1.2)", opacity: 1 }, { transform: `${far} scale(.2)`, opacity: 0 }], { duration: 480, delay: 40, easing: OUT, fill: "both" });
  }
  Promise.all(rings.map((ring) => over(ring, 650))).then(() => spot.remove());
  hand.el.querySelector(".hand-arrow").animate([{ transform: "none" }, { transform: "scale(.76)", offset: .3 }, { transform: "none" }], { duration: 260, easing: SPRING });
  hand.aim.animate([{ transform: "none" }, { transform: "scale(.965)", offset: .35 }, { transform: "none" }], { duration: 260, easing: OUT });
}

export const handSwipes = (stage, point, ms) => safely(stage, 1300, async () => {
  const hand = hands.get(stage.seat);
  if (!hand?.at || hand.leaving) return;
  const from = hand.at;
  const to = within(stage, point);
  const time = Math.min(1100, Math.max(220, ms || 300));
  hand.at = to;
  hand.el.style.transform = at(to);
  placeTag(hand, to);
  if (calmly()) return;
  const far = Math.hypot(to.x - from.x, to.y - from.y);
  const trail = piece("span", "hand-trail", hand.layer);
  const turn = Math.atan2(to.y - from.y, to.x - from.x);
  Object.assign(trail.style, { left: `${from.x}px`, top: `${from.y}px`, width: `${far}px`, rotate: `${turn}rad` });
  flash(trail, [{ clipPath: "inset(0 100% 0 0 round 13px)", opacity: 1 }, { clipPath: "inset(0 0 0 0 round 13px)", opacity: 1, offset: .62 }, { clipPath: "inset(0 0 0 60% round 13px)", opacity: 0 }], { duration: Math.round(time * 1.6), easing: "linear" });
  hand.el.querySelector(".hand-arrow").animate([{ transform: "none" }, { transform: "scale(.78)", offset: .12 }, { transform: "scale(.78)", offset: .88 }, { transform: "none" }], { duration: time });
  await over(hand.el.animate([{ transform: at(from) }, { transform: at(to) }], { duration: time, easing: "cubic-bezier(.3, 0, .3, 1)" }), time);
});

export function handTypes(stage, say) {
  const hand = shown(stage) ? hands.get(stage.seat) : null;
  if (!hand) return () => {};
  sayOnTag(hand, say);
  hand.aim.classList.add("typing");
  hand.tag.classList.add("typing");
  const beat = setInterval(() => sayOnTag(hand, say), 600);
  return () => {
    clearInterval(beat);
    hand.aim.classList.remove("typing");
    hand.tag.classList.remove("typing");
  };
}

export function handKeys(stage, key) {
  const hand = shown(stage) ? hands.get(stage.seat) : null;
  if (!hand?.at || calmly()) return;
  restLater(hand);
  const cap = piece("kbd", "hand-cap", hand.layer);
  cap.textContent = KEY_FACES[key] || key;
  Object.assign(cap.style, { left: `${hand.at.x + 20}px`, top: `${hand.at.y - 40}px` });
  flash(cap, [{ transform: "translateY(8px) scale(.8)", opacity: 0 }, { transform: "none", opacity: 1, offset: .25 }, { transform: "translateY(3px) scale(.94)", opacity: 1, offset: .42 }, { transform: "none", opacity: 1, offset: .6 }, { transform: "translateY(-6px)", opacity: 0 }], { duration: 760 });
}

const middle = (stage) => {
  const room = roomOf(stage.yard);
  const zoom = stage.zoom || 1;
  return { x: room.width * .5 / zoom, y: room.height * .42 / zoom };
};

export const handSays = (stage, say) => safely(stage, 700, async () => {
  const hand = hands.get(stage.seat);
  if (!hand?.layer.isConnected || hand.leaving) return handTo(stage, middle(stage), say);
  restLater(hand);
  sayOnTag(hand, say);
});

export function handReads(stage, boxes = []) {
  if (!shown(stage) || calmly()) return;
  const hand = hands.get(stage.seat);
  if (!hand) return;
  const { height } = roomOf(stage.yard);
  const zoom = stage.zoom || 1;
  const beam = piece("span", "hand-beam", hand.layer);
  const tall = Math.round(height * .4);
  beam.style.height = `${tall}px`;
  flash(beam, [{ transform: `translateY(${-tall}px)` }, { transform: `translateY(${height}px)` }], { duration: BEAM_MS, easing: "cubic-bezier(.45, .05, .55, .95)" });
  for (const [x, y, w, h] of boxes.slice(0, SPOTS)) {
    const spot = piece("span", "hand-spot", hand.layer);
    Object.assign(spot.style, { left: `${x * zoom - 2}px`, top: `${y * zoom - 2}px`, width: `${w * zoom + 4}px`, height: `${h * zoom + 4}px` });
    const reached = (y * zoom + tall) / (height + tall);
    flash(spot, [{ opacity: 0, transform: "scale(1.05)" }, { opacity: 1, transform: "none", offset: .25 }, { opacity: 0, transform: "none" }], { duration: 720, delay: Math.max(0, Math.round(reached * BEAM_MS - 120)) });
  }
}

export function handShoots(stage, src) {
  if (!shown(stage) || calmly()) return;
  const hand = hands.get(stage.seat);
  const layer = hand?.layer || stage.yard;
  flash(piece("span", "hand-lens", layer), [{ transform: "scale(1.05)", opacity: 0 }, { transform: "none", opacity: 1, offset: .3 }, { transform: "scale(.975)", opacity: 1, offset: .6 }, { transform: "scale(.975)", opacity: 0 }], { duration: 520 });
  flash(piece("span", "hand-flash", layer), [{ opacity: 0 }, { opacity: .7, offset: .3 }, { opacity: 0 }], { duration: 340, delay: 120, easing: "ease-out" });
  const to = homeOf(stage);
  if (!src || !to) return;
  const from = stage.yard.getBoundingClientRect();
  const shot = piece("img", "hand-shot", document.body);
  shot.alt = "";
  shot.src = src;
  Object.assign(shot.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
  const goal = { x: to.x - from.left - from.width / 2, y: to.y - from.top - from.height / 2 };
  const path = pathBetween({ x: 0, y: 0 }, goal, .12);
  const last = path.length - 1;
  flash(shot, path.map((p, step) => {
    const gone = Math.min(1, eased(step / last) * 1.12);
    return { transform: `${at(p)} scale(${(1 - gone * .955).toFixed(4)})`, borderRadius: `${Math.round(12 + gone * 140)}px`, opacity: step === 0 ? 0 : step > last - 2 ? .85 : 1 };
  }), { duration: SHOT_MS, delay: 260, easing: "linear" }).finished.then(() => swallow(to.el)).catch(() => {});
}

function swallow(el) {
  if (!el?.isConnected) return;
  el.animate([{ transform: "none" }, { transform: "scale(1.08)", offset: .35 }, { transform: "none" }], { duration: 320, easing: SPRING });
}

export function handOpens(stage, say) {
  if (!shown(stage)) return () => {};
  handSays(stage, say);
  if (calmly()) return () => {};
  const line = piece("span", "hand-load", stage.yard);
  const run = line.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(.55)", offset: .3 }, { transform: "scaleX(.92)" }], { duration: 9000, easing: OUT, fill: "both" });
  return () => {
    const now = getComputedStyle(line).transform;
    run.cancel();
    flash(line, [{ transform: now === "none" ? "scaleX(.5)" : now, opacity: 1 }, { transform: "scaleX(1)", opacity: 1, offset: .6 }, { transform: "scaleX(1)", opacity: 0 }], { duration: 420 });
  };
}

export async function handLeaves(seat, atOnce = false) {
  const hand = hands.get(seat);
  if (!hand || (hand.leaving && !atOnce)) return;
  clearTimeout(hand.rest);
  clearTimeout(hand.tagRest);
  const drop = () => { hand.layer.remove(); if (hands.get(seat) === hand) hands.delete(seat); };
  if (atOnce || !hand.at || !shown(hand) || calmly()) return drop();
  hand.leaving = true;
  hand.tag.classList.remove("on");
  hand.aim.classList.remove("on", "typing");
  const how = { duration: 300, easing: OUT, fill: "both" };
  hand.layer.querySelector(".hand-halo").animate([{}, { opacity: 0 }], how);
  hand.layer.querySelector(".hand-edge").animate([{ clipPath: `circle(150% at ${hand.at.x}px ${hand.at.y}px)` }, { clipPath: `circle(0px at ${hand.at.x}px ${hand.at.y}px)` }], how);
  await over(hand.el.querySelector(".hand-arrow").animate([{ transform: "none", opacity: 1 }, { transform: "scale(.15)", opacity: 0 }], { ...how, duration: 200 }), 200);
  const corner = hand.yard.getBoundingClientRect();
  const from = { x: corner.left + hand.at.x, y: corner.top + hand.at.y };
  const to = homeOf(hand) || { x: from.x, y: from.y - 60 };
  if (hand.layer.isConnected && corner.width) await sparkFlies(from, to, 420);
  drop();
}

export function handFollows(seat, { seen, running }) {
  if (!hands.has(seat)) return;
  if (!seen) return void handLeaves(seat, true);
  if (!running) handLeaves(seat);
}

export const handIsOut = (seat) => hands.has(seat);

const SHORT = 30;

export const inShort = (said) => {
  const words = String(said || "").replace(/\s+/g, " ").trim();
  return words.length > SHORT ? `${words.slice(0, SHORT - 1).trimEnd()}\u2026` : words;
};

export const sayClick = (said) => (inShort(said) ? phrase("Clicking “{what}”", { what: inShort(said) }) : phrase("Clicking"));

export const sayPoint = (said) => (inShort(said) ? phrase("Pointing at “{what}”", { what: inShort(said) }) : phrase("Pointing"));

export const sayTyping = (said) => (inShort(said) ? phrase("Typing in “{what}”", { what: inShort(said) }) : phrase("Typing"));

export const sayChoice = (said) => phrase("Choosing “{what}”", { what: inShort(said) });

export const sayWait = (said) => phrase("Waiting for “{what}”", { what: inShort(said) });

const KEY_WORDS = { BACK: "Back", HOME: "Home button" };

export const sayKey = (key) => phrase("Pressing {key}", { key: KEY_WORDS[key] ? phrase(KEY_WORDS[key]) : key });

export const sayOpen = (url) => {
  let place = "";
  try { place = new URL(url).host.replace(/^www\./, ""); } catch {}
  return place ? phrase("Opening {what}", { what: inShort(place) }) : phrase("Opening the page");
};
