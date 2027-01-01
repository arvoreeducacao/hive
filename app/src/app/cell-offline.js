import { cellOn } from "./cell-on.js";
import { $, phrase } from "./core.js";
import { hoverCard } from "./hover-card.js";
import { netOff, whenNetMoves } from "./net-state.js";
import { BALL, GAP, GAP_R, SEEK_FROM, fallFilm, homeFilm, snapFilm } from "../../../server/phone/offline-flight.mjs";
import { calmly } from "./pure-helpers.js";

const OPEN_HEX = "M83.8 49.3L83.8 39.9Q83.8 30.5 75.1 25.5L58.7 16Q50 11 41.3 16L24.9 25.5Q16.2 30.5 16.2 40.5L16.2 59.5Q16.2 69.5 24.9 74.5L41.3 84Q50 89 58.2 84.3L66.3 79.6";

const WHOLE_HEX = "M83.8 40.5V59.5Q83.8 69.5 75.1 74.5L58.7 84Q50 89 41.3 84L24.9 74.5Q16.2 69.5 16.2 59.5V40.5Q16.2 30.5 24.9 25.5L41.3 16Q50 11 58.7 16L75.1 25.5Q83.8 30.5 83.8 40.5Z";

const SEAL = { x: 8, y: 6, wide: 88 };

const STAGES = ["no-net", "net-loose", "net-open", "net-seek", "net-dry", "net-return"];

const FEATHER = 170;

const HOME_AFTER_MS = 2350;

const stage = { run: 0, ball: null, block: null, sky: null, moving: [] };

const root = document.body.classList;

const seal = () => document.querySelector("#cell-rail .cell-seal");

const listOnScreen = () => !$("shell").classList.contains("rail-min") && !document.body.dataset.place && $("rail").offsetWidth > 0;

const middleOf = (box) => ({ x: box.left + box.width / 2, y: box.top + box.height / 2 });

function wordsOf(kind, title, text) {
  const say = document.createElement("div");
  say.className = `net-say ${kind}`;
  const head = document.createElement("h3");
  const line = document.createElement("p");
  head.textContent = phrase(title);
  line.textContent = phrase(text);
  say.append(head, line);
  return say;
}

const LOST = ["No internet", "The chats on this computer wait and go on by themselves when it returns."];

const RETURNED = ["Back online", "The chats went on from where they had stopped."];

function blockHere() {
  if (stage.block?.isConnected) return stage.block;
  const block = document.createElement("section");
  block.id = "rail-net";
  block.dataset.noT = "";
  block.innerHTML = `<div class="net-fold"><div class="net-in"><div class="net-hex" aria-hidden="true"><svg viewBox="0 0 100 100"><path pathLength="1" d="${OPEN_HEX}"/></svg><div class="net-track"><i class="net-dot"></i></div></div><div class="net-says" role="status"></div></div></div>`;
  $("rail").append(block);
  stage.block = block;
  return block;
}

function sayBlock() {
  blockHere().querySelector(".net-says").replaceChildren(wordsOf("lost", ...LOST), wordsOf("back", ...RETURNED));
}

function pointOn(share) {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", WHOLE_HEX);
  return path.getPointAtLength(path.getTotalLength() * share);
}

function spots() {
  const box = seal()?.getBoundingClientRect();
  if (!box?.width) return null;
  const onSeal = ({ x, y }) => ({ x: box.left + ((x - SEAL.x) / SEAL.wide) * box.width, y: box.top + ((y - SEAL.y) / SEAL.wide) * box.height });
  const small = ((GAP_R / SEAL.wide) * box.width) / BALL;
  const home = onSeal(GAP);
  if (!listOnScreen()) return { home, small, size: small, on: onSeal, middle: middleOf(box), wide: box.width, floor: { x: box.left + box.width * 0.86, y: box.bottom + box.height * 0.24 }, leap: 7 };
  const inner = blockHere().querySelector(".net-in");
  const hex = inner.querySelector(".net-hex");
  const rail = $("rail");
  const top = rail.getBoundingClientRect().bottom - (Number.parseFloat(getComputedStyle(rail).paddingBottom) || 0) - inner.offsetHeight + hex.offsetTop;
  const left = inner.getBoundingClientRect().left + hex.offsetLeft;
  const wide = hex.offsetWidth;
  const on = ({ x, y }) => ({ x: left + (x / 100) * wide, y: top + (y / 100) * wide });
  return { home, small, size: 1, on, middle: { x: left + wide / 2, y: top + wide / 2 }, wide, floor: { x: left + wide * 0.92, y: top + wide * 0.93 }, leap: 26 };
}

function play(el, frames, timing) {
  const one = el.animate(frames, { fill: "both", ...timing });
  stage.moving.push(one);
  return one;
}

function clearMotion() {
  for (const one of stage.moving.splice(0)) one.cancel();
  stage.ball?.remove();
  stage.ball = null;
  stage.sky?.remove();
  for (const one of document.querySelectorAll(".net-wave")) one.remove();
}

function ballHere() {
  if (stage.ball?.isConnected) return stage.ball;
  const ball = document.createElement("i");
  ball.id = "net-ball";
  ball.setAttribute("aria-hidden", "true");
  document.body.append(ball);
  stage.ball = ball;
  return ball;
}

const farthest = ({ x, y }) => Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 40;

const clearSky = () => document.documentElement.hasAttribute("data-sky-clear");

function drain(middle, { back = false } = {}) {
  if (clearSky()) return null;
  stage.sky?.remove();
  const sky = document.createElement("div");
  sky.id = "net-sky";
  sky.setAttribute("aria-hidden", "true");
  sky.style.setProperty("--net-x", `${Math.round(middle.x)}px`);
  sky.style.setProperty("--net-y", `${Math.round(middle.y)}px`);
  document.body.prepend(sky);
  stage.sky = sky;
  const near = { "--net-r": `${-FEATHER}px` };
  const far = { "--net-r": `${Math.round(farthest(middle))}px` };
  return play(sky, back ? [near, far] : [far, near], back ? { duration: 1480, delay: 220, easing: "cubic-bezier(.25,.6,.3,1)" } : { duration: 1200, delay: 150, easing: "cubic-bezier(.5,0,.6,1)" });
}

function waves(at, size) {
  for (const [delay, lasts] of [[120, 1030], [300, 1200]]) {
    const wave = document.createElement("i");
    wave.className = "net-wave";
    wave.setAttribute("aria-hidden", "true");
    wave.style.left = `${at.x}px`;
    wave.style.top = `${at.y}px`;
    document.body.append(wave);
    play(wave, [{ opacity: 0.9, transform: `scale(${0.14 * size})` }, { opacity: 0, transform: `scale(${2.6 * size})` }], { duration: lasts, delay, easing: "cubic-bezier(.15,.6,.3,1)", fill: "forwards" }).finished.then(() => wave.remove(), () => {});
  }
}

const over = (one) => one?.finished.then(() => true, () => false) ?? Promise.resolve(true);

const rest = (ms) => new Promise((done) => setTimeout(done, ms));

function wear(...names) {
  for (const name of STAGES) root.toggle(name, names.includes(name));
}

function settleLost() {
  clearMotion();
  root.add("net-still");
  wear("no-net", "net-loose", "net-open", "net-seek", "net-dry");
  void document.body.offsetWidth;
  root.remove("net-still");
}

function settleUp() {
  clearMotion();
  wear();
}

const plain = () => calmly() || document.hidden;

async function lose({ first }) {
  const run = ++stage.run;
  sayBlock();
  const at = first || plain() ? null : spots();
  if (!at) return settleLost();
  clearMotion();
  const ball = ballHere();
  const { frames, ms } = fallFilm({ home: at.home, floor: at.floor, start: at.on(pointOn(SEEK_FROM)), small: at.small, size: at.size, leap: at.leap });
  play(ball, [{ backgroundColor: "var(--k-dot)" }, { backgroundColor: "var(--net-gray)" }], { duration: ms * 0.55 });
  wear("no-net", "net-loose", "net-open");
  drain(at.middle)?.finished.then(() => {
    if (run !== stage.run) return;
    root.add("net-dry");
    stage.sky?.remove();
  }, () => {});
  if (clearSky()) root.add("net-dry");
  const landed = await over(play(ball, frames, { duration: ms }));
  if (!landed || run !== stage.run) return;
  root.add("net-seek");
  ball.remove();
}

function dotNow() {
  if (stage.ball?.isConnected) return middleOf(stage.ball.getBoundingClientRect());
  const dot = listOnScreen() ? stage.block?.querySelector(".net-dot") : document.querySelector("#cell-rail .cell-seek");
  const box = dot?.getBoundingClientRect();
  return box?.width ? middleOf(box) : null;
}

async function regain() {
  const run = ++stage.run;
  closeTip();
  const at = plain() ? null : spots();
  const from = at && dotNow();
  if (!from) return settleUp();
  clearMotion();
  const gap = at.on(GAP);
  const ball = ballHere();
  wear("net-loose", "net-open", "net-return");
  drain(at.middle, { back: true })?.finished.then(() => { if (run === stage.run) stage.sky?.remove(); }, () => {});
  play(ball, [{ backgroundColor: "var(--net-gray)" }, { backgroundColor: "var(--k-dot)" }], { duration: 170 });
  const snap = snapFilm({ from, gap, size: at.size });
  const snapped = play(ball, snap.frames, { duration: snap.ms });
  waves(gap, at.size);
  await Promise.all([over(snapped), rest(HOME_AFTER_MS)]);
  if (run !== stage.run) return;
  root.remove("net-open", "net-return");
  const now = spots() || at;
  const flight = homeFilm({ gap: dotNow() || gap, home: now.home, small: now.small, size: at.size });
  await over(play(ball, flight.frames, { duration: flight.ms }));
  if (run !== stage.run) return;
  seal()?.animate([{ transform: "none" }, { transform: "scale(1.14)" }, { transform: "none" }], { duration: 520, easing: "cubic-bezier(.34,1.45,.5,1)" });
  settleUp();
}

const tip = { el: null };

const tipHover = hoverCard({
  shown: () => !!tip.el,
  open() {
    const box = seal()?.getBoundingClientRect();
    if (!box?.width || !netOff() || !cellOn() || listOnScreen()) return;
    tip.el = document.createElement("div");
    tip.el.id = "net-card";
    tip.el.dataset.noT = "";
    tip.el.setAttribute("role", "tooltip");
    tip.el.append(...wordsOf("lost", ...LOST).children);
    Object.assign(tip.el.style, { left: `${Math.round(box.right + 14)}px`, top: `${Math.round(box.top - 6)}px` });
    document.body.append(tip.el);
  },
  close() {
    tip.el?.remove();
    tip.el = null;
  }
});

function closeTip() {
  tipHover.rest();
  tip.el?.remove();
  tip.el = null;
}

document.addEventListener("pointerover", (ev) => {
  if (!netOff()) return;
  if (ev.target.closest?.("#cell-rail .cell-seal, #net-card")) return void (tip.el ? tipHover.keep() : tipHover.came());
  if (tip.el) tipHover.left();
  else tipHover.rest();
});

whenNetMoves(({ off, first }) => {
  if (!cellOn()) return;
  if (off) lose({ first });
  else regain();
});

document.addEventListener("hive:look", () => {
  stage.run += 1;
  if (!cellOn() || !netOff()) return void settleUp();
  sayBlock();
  settleLost();
});
