import { wornCss } from "./appearance.js";
import { soloSeat } from "./blocks.js";
import { configSeen } from "./brand-face.js";
import { cellOn } from "./cell-on.js";
import { $, fontsLoaded, paintHooks, phrase, st } from "./core.js";
import { entering } from "./entering.js";
import { pictureOf } from "./entry-picture.js";
import { keepWorn } from "./shared.js";
import { calmly } from "./pure-helpers.js";
import { hexIsLight } from "/assets/theme-css.mjs";

const { KEY, VERSION, lift, veil = () => null } = window.hiveEntry || {};

const KEEP_AFTER_MS = 2500;

const LEAVE_MS = 160;

const NOTE_AFTER_MS = 4000;

const CONFIG_PATIENCE_MS = 1500;

const SETTLE_MOST_MS = 500;

const SETTLE_STEP_MS = 40;

const FRAME_MOST_MS = 100;

const PLAN_MOST = 400_000;

const BODY_CLASSES = ["experience-raycast", "look-cell", "lean", "no-motion", "no-dim"];

const root = document.documentElement;

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const nextFrame = () => Promise.race([new Promise((done) => requestAnimationFrame(done)), wait(FRAME_MOST_MS)]);

const picture = () => pictureOf({ rails: [$("cell-rail"), $("rail")], wall: $("canvas"), width: innerWidth, height: innerHeight });

const moving = () => $("canvas").getAnimations({ subtree: true }).some((one) => one.playState === "running" && one.effect?.target?.matches?.(".tile"));

const onTheWall = () => [...$("canvas").querySelectorAll(":scope > .tile")];

const opensLikeThis = (tiles) => !!tiles.length && (!st.open || (tiles.length === 1 && tiles[0].matches(".draft")));

const wallAlone = () => cellOn() && !st.mirrorDev && !document.body.dataset.place && opensLikeThis(onTheWall()) && !moving();

const same = ({ x, y, w, h, css, text, svg }) => JSON.stringify([...[x, y, w, h].map(Math.round), css, text, svg]);

function planNow() {
  const data = {};
  for (const { name, value } of root.attributes) if (name.startsWith("data-") && name !== "data-entering") data[name] = value;
  return {
    v: VERSION,
    page: { style: root.style.cssText, data },
    body: { style: document.body.style.cssText, classes: BODY_CLASSES.filter((one) => document.body.classList.contains(one) && !(one === "no-motion" && st.away)) },
    css: wornCss(),
    ...picture()
  };
}

function paperNow() {
  const probe = getComputedStyle(document.body).getPropertyValue("--bg").trim();
  return /^#[0-9a-f]{6}$/i.test(probe) ? probe : "";
}

let toldWindow = "";

function tellWindow() {
  if (!window.hiveWindow?.keepEntry) return;
  const paper = paperNow();
  const clear = root.hasAttribute("data-sky-clear");
  const tone = st.appearance === "system" ? "system" : hexIsLight(paper) ? "light" : "dark";
  const said = cellOn() ? { look: "cell", paper, clear, tone } : { look: "classic" };
  const now = JSON.stringify(said);
  if (now === toldWindow) return;
  toldWindow = now;
  window.hiveWindow.keepEntry(said);
}

let keptPlan = "";

function keepEntry() {
  if (!KEY || !st.seatsKnown || entering() || st.themePreview || soloSeat) return;
  tellWindow();
  if (cellOn()) keepWorn();
  if (!wallAlone()) return;
  const plan = JSON.stringify(planNow());
  if (plan === keptPlan || plan.length > PLAN_MOST) return;
  keptPlan = plan;
  try { localStorage.setItem(KEY, plan); } catch {}
}

let keepDue = 0;

function keepSoon() {
  if (!KEY || keepDue || entering()) return;
  keepDue = setTimeout(() => {
    const go = () => { keepDue = 0; keepEntry(); };
    if (window.requestIdleCallback) requestIdleCallback(go, { timeout: KEEP_AFTER_MS });
    else go();
  }, KEEP_AFTER_MS);
}

function gone(cover) {
  const now = picture();
  const stays = new Set([...now.marks, ...now.sheets.flatMap((one) => one.marks.map((each) => ({ ...each, x: each.x - one.x, y: each.y - one.y })))].map(same));
  const left = [...cover.querySelectorAll(".entry-mark")].filter((el) => !stays.has(same(el.entryMark)));
  const railsSame = now.marks.length === cover.querySelectorAll(":scope > .entry-mark").length && !left.some((el) => el.parentElement === cover);
  return { left, railsSame };
}

const chatsWait = () => !!document.querySelector("#canvas > .tile .well > .sv:not(.filled) > .sv-wait");

async function settled(cover) {
  const until = performance.now() + SETTLE_MOST_MS;
  while (performance.now() < until && (chatsWait() || gone(cover).left.length)) await wait(SETTLE_STEP_MS);
}

async function reveal() {
  const cover = veil();
  if (!cover) return;
  await settled(cover);
  const { left, railsSame } = gone(cover);
  for (const el of left) el.classList.add("leaves");
  for (const tile of onTheWall()) if (tile.matches(".draft")) tile.classList.add("arrived");
  root.dataset.entering = railsSame ? "out same" : "out";
  if (!calmly()) await wait(LEAVE_MS + 40);
}

async function enter() {
  if (!entering()) return;
  try {
    await seatsKnown();
    await Promise.race([Promise.all([configSeen, fontsLoaded]), wait(CONFIG_PATIENCE_MS)]);
    await nextFrame();
    await nextFrame();
    await reveal();
  } finally {
    lift?.();
    keepSoon();
  }
}

let seatsSeen = null;

const seatsKnown = () => (seatsSeen ||= new Promise((done) => {
  const look = () => (st.seatsKnown ? done() : setTimeout(look, 16));
  look();
}));

let step = "";

const sayingNow = () => (step === "node" || step === "server" ? phrase("Starting the Hive") : phrase("Loading your chats"));

function sayStep() {
  const cover = veil();
  if (!cover || !entering()) return;
  let note = cover.querySelector(".entry-note");
  if (!note) {
    note = document.createElement("p");
    note.className = "entry-note";
    cover.append(note);
    cover.removeAttribute("aria-hidden");
    cover.setAttribute("role", "status");
  }
  note.textContent = sayingNow();
}

window.hiveBoot = (view) => {
  step = (view?.steps || []).find((one) => one.situation === "now")?.name || "";
  if (veil()?.querySelector(".entry-note")) sayStep();
};

if (entering()) setTimeout(sayStep, Math.max(0, NOTE_AFTER_MS - performance.now()));

paintHooks.push(keepSoon);

document.addEventListener("visibilitychange", () => { if (document.hidden) keepEntry(); });

window.addEventListener("pagehide", keepEntry);

export { enter, planNow };
