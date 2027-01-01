import { HEX, dockPath, kept, lies, meets, mix, orbitFrames, wingOf } from "./side-dock-shape.mjs";

const WIDTH = 58;
const OPEN = 320;
const FLARE = 25;
const ROUND = 22;
const PAD = 15;
const ROW = 44;
const MORE = 30;
const RING = 80;
const GAP = 8;
const MARK = 24;
const METERS = 2;
const ACCOUNTS = 4;
const ACCOUNT = 16;
const MORE_CELL = 38;
const RING_CELL = 94;
const RING_AT = 21;
const RING_SAYS = { across: 40, up: -29 };
const DROP = 20;
const DROP_SAYS = 92;
const TONGUE = { deep: 8, long: 64 };
const TOUCHES = 4;
const REACH = 24;

const OPENS_AFTER_MS = 90;
const TONGUE_OPENS_AFTER_MS = 250;
const SHUTS_AFTER_MS = 240;
const OPENS_IN_MS = 300;
const SHUTS_IN_MS = 240;
const SETTLES_IN_MS = 340;
const TRAVELS_IN_MS = 620;
const FADES_IN_MS = 160;
const SURE_AFTER_MS = 450;
const TIMES_EVERY_MS = 20_000;
const DRAG_FROM = 4;
const ORBIT_MS = 2400;
const ORBIT_STEPS = 72;
const SLIDES_FROM = { right: "64px 0", left: "-64px 0", top: "0 -64px", bottom: "0 64px" };
const OUT = "cubic-bezier(.2, .8, .2, 1)";
const SPRING = "cubic-bezier(.3, 1.28, .5, 1)";
const TRAVEL = "cubic-bezier(.45, .05, .15, 1)";
const SIZE_KEY = "hive.sideDock.size";

const CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const bridge = window.hiveSideDock;
const root = document.documentElement;
const dock = document.getElementById("dock");
const skin = dock.querySelector(".skin .bar");
const wide = dock.querySelector(".skin .wide");
const column = dock.querySelector(".column");
const chatsBox = dock.querySelector(".chats");
const ringsBox = dock.querySelector(".rings");
const drop = dock.querySelector(".drop");
const still = matchMedia("(prefers-reduced-motion: reduce)");

const state = {
  model: null,
  place: { spot: "", side: "right", share: 0.5, foot: 0 },
  front: null,
  calm: false,
  shown: false,
  open: false,
  all: false,
  spread: false,
  over: false,
  chosen: false,
  away: false,
  held: 0,
  point: 0,
  from: null,
  sureAt: 0,
  drag: null
};

const geo = { open: 0, tuck: 0, list: 0, bar: 0, at: 0 };

const words = () => state.model?.words || {};
const quiet = () => still.matches || state.calm;

function el(tag, className = "", text = "") {
  const made = document.createElement(tag);
  if (className) made.className = className;
  if (text) made.textContent = text;
  return made;
}

function move(node, frames, options) {
  if (quiet() || document.hidden) return null;
  return node.animate(frames, { easing: OUT, ...options });
}

function fade(node, from, to, options) {
  if (document.hidden) return null;
  return node.animate([{ opacity: from }, { opacity: to }], { duration: FADES_IN_MS, easing: "ease-out", ...options });
}

function choose(what) {
  bridge.act(what);
  state.chosen = state.over;
  shutList();
}

const hexSvg = (path, more = "") => `<svg class="hex" viewBox="0 0 100 100" aria-hidden="true"><path d="${path}"/>${more}</svg>`;

const DOTS = {
  needs: '<circle cx="80" cy="72" r="13"/>',
  answered: '<circle cx="80" cy="72" r="13"/>',
  failed: '<circle cx="50" cy="50" r="13"/>',
  working: ""
};

function markOf(size) {
  const node = el("span", "mark");
  let runner = null;
  let orbit = null;
  return {
    node,
    paint(chat, awake) {
      const shape = chat.state === "needs" || chat.state === "answered" ? "open" : "shut";
      if (node.dataset.state !== chat.state) {
        node.dataset.state = chat.state;
        node.innerHTML = `${hexSvg(HEX[shape], DOTS[chat.state])}<svg class="beat" viewBox="0 0 100 100" aria-hidden="true"><path d="${HEX.shut}"/></svg><span class="count"></span>`;
        orbit?.cancel();
        orbit = null;
        runner = null;
        if (chat.state === "working") {
          runner = el("i", "runner");
          node.append(runner);
        }
      }
      node.querySelector(".count").textContent = chat.kids ? String(chat.kids) : "";
      if (!runner) return;
      if (!orbit && !quiet()) {
        orbit = runner.animate(orbitFrames(size, ORBIT_STEPS), { duration: ORBIT_MS, iterations: Infinity, easing: `steps(${ORBIT_STEPS})` });
        orbit.currentTime = Date.now() % ORBIT_MS;
      }
      if (!orbit) runner.style.transform = orbitFrames(size, ORBIT_STEPS)[ORBIT_STEPS / 6].transform;
      if (orbit && quiet()) { orbit.cancel(); orbit = null; }
      if (awake) orbit?.play();
      else orbit?.pause();
    },
    pulse(delay) {
      move(node.querySelector(".beat"), [{ opacity: 0.9, transform: "scale(.96)" }, { opacity: 0, transform: "scale(1.75)" }], { duration: 760, delay });
      move(node.querySelector(".hex"), [{ transform: "scale(1)" }, { transform: "scale(1.14)" }, { transform: "scale(1)" }], { duration: 420, delay });
    }
  };
}

function rowOf(className, key, act) {
  const node = el("button", `row ${className}`);
  node.type = "button";
  node.dataset.key = key;
  const slot = el("span", "slot");
  const text = el("span", "text");
  const top = el("span", "top");
  const title = el("b");
  const side = el("time", "side");
  top.append(title, side);
  text.append(top);
  node.append(slot, text);
  node.addEventListener("click", () => { if (!state.drag?.moved) act(); });
  return { node, slot, text, top, title, side, act };
}

function sayLine(box, said) {
  const now = box.lastElementChild;
  if (now?.textContent === said) return;
  const next = el("span", "", said);
  if (!now || !state.open) return void box.replaceChildren(next);
  for (const old of [...box.children].slice(0, -1)) old.remove();
  box.append(next);
  fade(next, 0, 1);
  const gone = fade(now, 1, 0, { fill: "forwards" });
  if (!gone) return void now.remove();
  gone.finished.then(() => now.remove(), () => now.remove());
}

const undotted = (text) => text.replace(/\.(?=,|$)/g, "");

function agoOf(at) {
  const ms = Date.now() - Date.parse(at || "");
  if (!Number.isFinite(ms)) return "";
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return words().now || "";
  const say = new Intl.RelativeTimeFormat(state.model?.language || "en", { numeric: "always", style: "short" });
  if (minutes < 60) return undotted(say.format(-minutes, "minute"));
  if (minutes < 60 * 24) return undotted(say.format(-Math.floor(minutes / 60), "hour"));
  return undotted(say.format(-Math.floor(minutes / (60 * 24)), "day"));
}

const unitOf = (value, name) => new Intl.NumberFormat(state.model?.language || "en", { style: "unit", unit: name, unitDisplay: "short" }).format(value);

function spanOf(minutes) {
  if (minutes < 60) return unitOf(minutes, "minute");
  return [unitOf(Math.floor(minutes / 60), "hour"), minutes % 60 ? unitOf(minutes % 60, "minute") : ""].filter(Boolean).join(" ");
}

function lastingOf(at) {
  const ms = Date.now() - Date.parse(at || "");
  if (!Number.isFinite(ms)) return "";
  const minutes = Math.floor(ms / 60000);
  return minutes < 1 ? words().now || "" : spanOf(minutes);
}

function untilOf(at) {
  const ms = Date.parse(at || "") - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const minutes = Math.max(1, Math.round(ms / 60000));
  if (minutes < 60 * 12) return (words().renewsIn || "{when}").replace("{when}", spanOf(minutes));
  const when = new Date(at).toLocaleString(state.model?.language || "en", { weekday: "short", hour: "2-digit", minute: "2-digit", ...(state.model?.clock ? { hourCycle: state.model.clock } : {}) });
  return (words().renewsAt || "{when}").replace("{when}", undotted(when));
}

const planOf = (plan) => (plan ? (words().plan || "{done}/{total}").replace("{done}", String(plan.done)).replace("{total}", String(plan.total)) : "");

function chatRow(first) {
  let chat = first;
  const row = rowOf("chat", `chat:${first.name}`, () => choose({ do: "open", chat: chat.to || chat.name }));
  const mark = markOf(MARK);
  const foot = el("span", "foot");
  const line = el("span", "line");
  const plan = el("span", "side");
  row.slot.append(mark.node);
  foot.append(line, plan);
  row.text.append(foot);
  let was = "";
  return {
    node: row.node,
    act: row.act,
    high: ROW,
    middle: ROW / 2,
    cell: ROW,
    paint(next) {
      chat = next;
      const turned = !!was && was !== chat.state;
      was = chat.state;
      row.node.dataset.state = chat.state;
      row.node.setAttribute("aria-label", [chat.title, words()[chat.state], chat.line].filter(Boolean).join(". "));
      row.title.textContent = chat.title;
      plan.textContent = planOf(chat.plan);
      sayLine(line, chat.line || "");
      mark.paint(chat, !state.away);
      this.tick();
      return turned;
    },
    tick() { row.side.textContent = chat.state === "working" ? lastingOf(chat.at) : agoOf(chat.at); },
    calls(delay) { if (chat.state === "needs") mark.pulse(delay); }
  };
}

function moreRow() {
  const row = rowOf("more", "more", () => showAll(!(state.open && state.all)));
  const turns = el("i", "turns");
  turns.innerHTML = CHEVRON;
  row.top.append(turns);
  return {
    node: row.node,
    act: row.act,
    high: MORE,
    middle: MORE / 2,
    cell: MORE_CELL,
    paint(rest) {
      row.slot.textContent = `+${rest.length}`;
      row.title.textContent = words().off || "";
      row.node.setAttribute("aria-label", `${rest.length} ${words().off || ""}`);
      row.node.setAttribute("aria-expanded", String(state.all));
      return false;
    },
    tick() {},
    calls() {}
  };
}

const ARC = 2 * Math.PI * 15.5;

const brandSvg = (brand) => `<svg class="brand" viewBox="${brand.box}" aria-hidden="true">${brand.art}</svg>`;

function metersShown(meters) {
  if (meters.length <= METERS) return meters;
  const tightest = meters.reduce((one, other) => (other.percent > one.percent ? other : one));
  const kept = [tightest, ...meters.filter((one) => one !== tightest)].slice(0, METERS);
  return meters.filter((one) => kept.includes(one));
}

function meterLine({ meter, hot }) {
  const line = el("span", `meter${hot ? " hot" : ""}`);
  const said = el("span", "", `${meter.name} `);
  const end = el("time", "side");
  said.append(el("i", "", `${meter.percent}%`));
  line.append(said, end);
  return { line, end, at: meter.resets };
}

function accountLine(account, first) {
  const line = el("span", `meter account${first ? " first" : ""}`);
  const end = el("time", "side");
  line.append(el("span", "", account.name), el("i", "", `${account.percent}%`), end);
  return { line, end, at: account.resets };
}

function ringRow() {
  const row = rowOf("ring", "", () => choose({ do: "usage" }));
  row.slot.innerHTML = `<svg class="arc" viewBox="0 0 34 34" aria-hidden="true"><circle class="track" cx="17" cy="17" r="15.5"/><circle class="part" cx="17" cy="17" r="15.5" stroke-dasharray="${ARC}" stroke-dashoffset="${ARC}"/></svg><span class="brand"></span><b></b>`;
  const number = row.slot.querySelector("b");
  let brand = "";
  let plan = null;
  let ends = [];
  return {
    node: row.node,
    act: row.act,
    number,
    high: RING,
    get middle() { return this.high / 2 - 9.5; },
    paint(next) {
      plan = next;
      row.node.classList.toggle("blank", !plan);
      if (!plan) return;
      const accounts = plan.accounts || [];
      this.high = RING + Math.max(0, accounts.length - ACCOUNTS) * ACCOUNT;
      row.node.style.height = `${this.high}px`;
      row.node.dataset.key = `plan:${plan.key}`;
      row.node.classList.toggle("hot", !!plan.hot);
      row.node.style.setProperty("--paint", plan.color);
      row.node.setAttribute("aria-label", `${plan.name} ${plan.percent}%`);
      if (brand !== plan.key) {
        brand = plan.key;
        row.slot.querySelector(".brand").outerHTML = brandSvg(plan.brand);
      }
      number.textContent = `${plan.percent}%`;
      row.slot.querySelector(".part").style.strokeDashoffset = String(ARC * (1 - Math.min(100, plan.percent) / 100));
      row.title.textContent = plan.name;
      row.top.hidden = accounts.length > 0;
      for (const old of row.text.querySelectorAll(".meter")) old.remove();
      ends = accounts.length ? accounts.map((one, at) => accountLine(one, at === 0)) : metersShown(plan.meters).map((meter) => meterLine({ meter, hot: meter.hot }));
      row.text.append(...ends.map((one) => one.line));
      this.tick();
    },
    tick() { for (const { end, at } of ends) end.textContent = untilOf(at); }
  };
}

const rows = new Map();
const rings = [];

function wantedRows({ chats, rest }) {
  const rowFor = (chat, off) => ({ key: chat.name, said: chat, off, make: () => chatRow(chat) });
  const shown = chats.map((chat) => rowFor(chat, false));
  if (!rest.length) return shown;
  return [...shown, { key: "+", said: rest, off: false, make: moreRow }, ...(state.spread ? rest.map((chat) => rowFor(chat, true)) : [])];
}

function travel(node, from) {
  node.classList.add("travel");
  const going = move(node, [{ translate: from }, { translate: "0 0" }], { duration: TRAVELS_IN_MS, easing: TRAVEL }) || fade(node, 0, 1, { duration: 200 });
  const land = () => node.classList.remove("travel");
  if (going) going.finished.then(land, land);
  else land();
}

function wayFrom(was, row) {
  if (!was) return "";
  const x = flat() && !state.open ? was.x - row.x : 0;
  const y = flat() && !state.open ? 0 : was.y - row.y;
  return x || y ? `${x}px ${y}px` : "";
}

function paintChats({ grown = false } = {}) {
  if (!state.model.rest.length) state.spread = state.all = false;
  const wanted = wantedRows(state.model);
  const keys = new Set(wanted.map((one) => one.key));
  for (const [key, one] of rows) {
    if (keys.has(key)) continue;
    one.node.remove();
    rows.delete(key);
  }
  let x = 0;
  let y = 0;
  wanted.forEach(({ key, said, off, make }, at) => {
    const known = rows.get(key);
    const row = known || make();
    const was = known ? { x: row.x, y: row.y } : null;
    if (!known) rows.set(key, row);
    if (chatsBox.children[at] !== row.node) chatsBox.insertBefore(row.node, chatsBox.children[at] || null);
    const turned = row.paint(said);
    row.off = off;
    row.x = off ? x - MORE_CELL / 2 : x + row.cell / 2;
    row.y = y;
    y += row.high;
    if (!off) x += row.cell;
    const from = wayFrom(was, row);
    if (!known) {
      if (state.shown && !grown) move(row.node.firstElementChild, [{ opacity: 0, transform: "scale(.4)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: SPRING });
    } else if (from && turned) travel(row.node, from);
    else if (from) move(row.node, [{ translate: from }, { translate: "0 0" }], { duration: 460 });
    if (turned) row.calls(from ? TRAVELS_IN_MS - 200 : 0);
  });
  ringsBox.classList.toggle("alone", !wanted.length);
}

function paintRings(plans) {
  while (rings.length > plans.length) rings.pop().node.remove();
  while (rings.length < plans.length) {
    const made = ringRow();
    rings.push(made);
    ringsBox.append(made.node);
  }
  plans.forEach((plan, at) => rings[at].paint(plan));
}

function tick() {
  for (const one of rows.values()) one.tick();
  for (const one of rings) one.tick();
}

const flat = () => lies(state.place.side);
const along = () => (flat() ? root.clientWidth : root.clientHeight);
const ringsHigh = () => rings.reduce((sum, one) => sum + one.high, 0);
const gapNow = () => (rows.size && rings.length ? GAP : 0);
const restOf = () => gapNow() + ringsHigh() + 2 * PAD;
const bodyOf = (list) => Math.max(2 * ROUND + 8, list + restOf());
const longOf = ({ open, bar, list }) => (flat() ? mix(bar, OPEN, open) : bodyOf(list));
const deepOf = ({ open, list }) => mix(WIDTH, flat() ? bodyOf(list) : OPEN, open);
const mostAt = (long) => along() - (flat() ? 0 : state.place.foot) - long - 2 * FLARE - DROP;
const homeAt = (long) => kept(Math.round(along() * state.place.share - long / 2 - FLARE), 0, mostAt(long));

function listOf(all) {
  if (!state.model) return geo.list;
  const { chats, rest } = state.model;
  return chats.length * ROW + (rest.length ? MORE : 0) + (all ? rest.length * ROW : 0);
}

function barOf() {
  if (!state.model) return geo.bar;
  const { chats, rest } = state.model;
  return chats.length * ROW + (rest.length ? MORE_CELL : 0) + gapNow() + rings.length * RING_CELL + 2 * PAD;
}

function barBox() {
  const closed = { open: 0, bar: barOf(), list: listOf(false) };
  const body = longOf(closed);
  const at = homeAt(body) + FLARE;
  const long = body + FLARE + DROP;
  const deep = WIDTH - TOUCHES;
  const { side } = state.place;
  if (flat()) return { x: at, y: side === "top" ? 0 : root.clientHeight - deep, width: long, height: deep };
  return { x: side === "left" ? 0 : root.clientWidth - deep, y: at, width: deep, height: long };
}

const tucked = () => !!state.model && !state.drag?.moved && meets(barBox(), state.front);

function lay(node, { x, y, atX = WIDTH / 2, atY, share, fades = false }) {
  const far = 1 - share;
  const deep = state.place.side === "top" ? WIDTH / 2 : bodyOf(geo.list) - WIDTH / 2;
  node.style.transform = far ? `translate(${(x - atX + OPEN / 2) * far}px, ${(deep - y - atY) * far}px)` : "";
  node.style.opacity = fades && far ? String(share) : "";
}

function layFlat(share) {
  column.style.setProperty("--told", String(share));
  const start = PAD - geo.bar / 2;
  const end = geo.bar / 2 - PAD;
  for (const row of rows.values()) lay(row.node, { x: start + row.x, y: PAD + row.y, atY: row.middle, share, fades: row.off });
  let y = PAD + geo.list;
  const ringsFrom = end - rings.length * RING_CELL;
  y += gapNow();
  rings.forEach((ring, at) => {
    lay(ring.node, { x: ringsFrom + at * RING_CELL + RING_AT, y, atY: ring.middle, share });
    ring.number.style.translate = share < 1 ? `${RING_SAYS.across * (1 - share)}px ${RING_SAYS.up * (1 - share)}px` : "";
    y += ring.high;
  });
}

let laid = false;

function layRows() {
  if (flat()) layFlat(geo.open);
  else if (laid) {
    for (const one of [...rows.values(), ...rings].map((row) => row.node)) one.style.transform = one.style.opacity = "";
    for (const ring of rings) ring.number.style.translate = "";
  }
  laid = flat();
}

function dropAt(long, most) {
  const past = long + 2 * FLARE;
  const { side } = state.place;
  if (flat()) return `translate(${past}px, ${side === "top" ? FLARE : most - FLARE}px)`;
  return `translate(${side === "left" ? FLARE : OPEN - FLARE}px, ${past}px)`;
}

function draw() {
  const { side } = state.place;
  const lying = flat();
  const soft = quiet();
  const drawn = soft && !lying ? { ...geo, open: 0 } : geo;
  const long = longOf(geo);
  const deep = mix(deepOf(drawn), TONGUE.deep, geo.tuck);
  const span = mix(long, TONGUE.long, geo.tuck);
  const most = lying ? bodyOf(geo.list) : OPEN;
  const shape = { deep, long: span, flare: FLARE, round: ROUND };
  const aside = FLARE - wingOf(shape) + (long - span) / 2;
  const far = side === "right" || side === "bottom" ? most - deep : 0;
  const at = state.drag?.moved ? homeAt(long) : geo.at;
  const cut = most - mix(deepOf(geo), TONGUE.deep, geo.tuck);
  const ends = lying ? (OPEN - span) / 2 : FLARE + (long - span) / 2;
  dock.style.width = lying ? `${long + 2 * FLARE}px` : "";
  dock.style.height = `${lying ? most : long + 2 * FLARE}px`;
  dock.style.transform = lying ? `translateX(${at}px)` : `translateY(${at}px)`;
  chatsBox.style.height = `${geo.list}px`;
  column.style.clipPath = {
    right: `inset(${ends}px 0 ${ends}px ${cut}px)`,
    left: `inset(${ends}px ${cut}px ${ends}px 0)`,
    top: `inset(0 ${ends}px ${cut}px ${ends}px)`,
    bottom: `inset(${cut}px ${ends}px 0 ${ends}px)`
  }[side];
  skin.setAttribute("d", dockPath({ ...shape, side }));
  skin.setAttribute("transform", lying ? `translate(${aside} ${far})` : `translate(${far} ${aside})`);
  dock.classList.toggle("flying", lying && geo.open < 1);
  dock.classList.toggle("soft", soft);
  wide.setAttribute("d", soft && !lying ? dockPath({ deep: OPEN, long, flare: FLARE, round: ROUND, side }) : "");
  drop.style.transform = dropAt(long, most);
  dock.classList.toggle("mute", lying && at + long + 2 * FLARE + DROP + DROP_SAYS > along());
  layRows();
}

let aim = "";
let running = 0;
let busy = false;

function landed() {
  busy = false;
  keepSize();
  if (state.all || !state.spread) return;
  state.spread = false;
  chatsBox.classList.remove("long");
  if (state.model) paintChats({ grown: true });
  if (flat()) draw();
}

function settle(ms = SETTLES_IN_MS) {
  const natural = listOf(state.open && state.all);
  const room = root.clientHeight - restOf() - (flat() ? 0 : state.place.foot + 2 * FLARE + DROP);
  const list = flat() && !state.open ? natural : Math.min(natural, Math.max(ROW, room));
  const to = { open: state.open ? 1 : 0, tuck: !state.open && tucked() ? 1 : 0, list, bar: barOf() };
  const long = longOf(to);
  to.at = state.open ? kept(state.held, 0, mostAt(long)) : homeAt(long);
  const wanted = JSON.stringify(to);
  chatsBox.classList.toggle("long", state.open && natural > list);
  dock.classList.toggle("tucked", to.tuck === 1);
  if (wanted === aim && ms) return void (busy || landed());
  aim = wanted;
  const mine = running += 1;
  busy = true;
  const arrive = () => {
    if (mine !== running) return;
    Object.assign(geo, to);
    draw();
    landed();
  };
  if (!ms || document.hidden) return void arrive();
  if (quiet()) {
    if (flat() && to.open !== geo.open) fade(dock, 0, 1);
    return void (to.open < geo.open && !flat() ? setTimeout(arrive, FADES_IN_MS) : arrive());
  }
  const from = { ...geo };
  const began = performance.now();
  const step = (now) => {
    if (mine !== running) return;
    const t = Math.max(0, Math.min(1, (now - began) / ms));
    if (t === 1) return void arrive();
    const eased = 1 - (1 - t) ** 3;
    for (const key of Object.keys(to)) geo[key] = mix(from[key], to[key], eased);
    draw();
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function keepSize() {
  if (!state.model || state.open) return;
  try { localStorage.setItem(SIZE_KEY, JSON.stringify({ list: Math.round(geo.list), bar: Math.round(geo.bar), rings: rings.length })); } catch {}
}

function lastSize() {
  try {
    const last = JSON.parse(localStorage.getItem(SIZE_KEY) || "null");
    if (last && last.list >= 0 && last.list < 900) return { list: last.list, bar: Number(last.bar) || 0, rings: Math.min(2, Number(last.rings) || 0) };
  } catch {}
  return { list: 0, bar: 0, rings: 0 };
}

let opening = 0;
let shutting = 0;
let ticking = 0;

function heldAt() {
  if (!flat()) return geo.at;
  const middle = geo.at + longOf(geo) / 2 - OPEN / 2;
  return kept(middle, state.point - FLARE - OPEN + REACH, state.point - FLARE - REACH);
}

function openList() {
  clearTimeout(opening);
  opening = 0;
  if (state.open || state.drag?.moved || !state.model) return;
  state.open = true;
  state.held = heldAt();
  state.from = geo.tuck ? null : { at: geo.at, bar: geo.bar };
  state.sureAt = performance.now() + SURE_AFTER_MS;
  tick();
  dock.classList.add("open");
  ticking = setInterval(tick, TIMES_EVERY_MS);
  settle(OPENS_IN_MS);
}

function shutList() {
  shutting = 0;
  if (!state.open) return;
  state.open = false;
  state.all = false;
  clearInterval(ticking);
  dock.classList.remove("open");
  chatsBox.scrollTop = 0;
  settle(SHUTS_IN_MS);
}

function showAll(on) {
  if (!state.model?.rest.length) return;
  openList();
  state.all = on;
  if (on) state.spread = true;
  paintChats({ grown: true });
  if (flat()) layRows();
  settle();
}

function markAt(point, { at, bar }) {
  const x = point - at - FLARE - PAD;
  const row = [...rows.values()].find((one) => !one.off && x >= one.x - one.cell / 2 && x < one.x + one.cell / 2);
  if (row) return row;
  const end = point - at - FLARE - bar + PAD;
  return rings[Math.floor(end / RING_CELL) + rings.length] || null;
}

function meantAt(ev) {
  if (!ev.detail || drop.contains(ev.target)) return null;
  if (!state.open) return geo.tuck ? { act: openList } : flat() ? markAt(ev.clientX, geo) || {} : null;
  if (!flat() || performance.now() > state.sureAt) return null;
  return (state.from && markAt(ev.clientX, state.from)) || {};
}

dock.addEventListener("click", (ev) => {
  const meant = meantAt(ev);
  if (!meant) return;
  ev.stopPropagation();
  if (!state.drag?.moved) meant.act?.();
}, true);

function hold(over) {
  if (state.over === over) return;
  state.over = over;
  bridge.over(over);
}

function pointAt(ev) {
  if (state.drag) return;
  const at = document.elementFromPoint(ev.clientX, ev.clientY);
  const inside = !!at && dock.contains(at);
  const near = inside && drop.contains(at);
  drop.classList.toggle("near", near);
  dock.classList.toggle("held", inside);
  state.point = flat() ? ev.clientX : ev.clientY;
  hold(inside);
  if (!inside) return void leave();
  clearTimeout(shutting);
  shutting = 0;
  if (near && !state.open) {
    clearTimeout(opening);
    opening = 0;
    return;
  }
  if (!state.open && !opening && !state.chosen) opening = setTimeout(openList, geo.tuck ? TONGUE_OPENS_AFTER_MS : OPENS_AFTER_MS);
}

function leave() {
  drop.classList.remove("near");
  dock.classList.remove("held");
  clearTimeout(opening);
  opening = 0;
  state.chosen = false;
  if (state.open && !shutting) shutting = setTimeout(shutList, SHUTS_AFTER_MS);
}

document.addEventListener("mousemove", pointAt);
document.addEventListener("mouseleave", () => { if (!state.drag) { hold(false); leave(); } });

dock.addEventListener("pointerdown", (ev) => {
  if (ev.button !== 0) return;
  state.drag = { id: ev.pointerId, x: ev.screenX, y: ev.screenY, share: 0, moved: false };
});

window.addEventListener("pointermove", (ev) => {
  const drag = state.drag;
  if (!drag || drag.id !== ev.pointerId) return;
  if (!drag.moved) {
    if (Math.hypot(ev.screenX - drag.x, ev.screenY - drag.y) < DRAG_FROM) return;
    drag.moved = true;
    drag.share = (geo.at + FLARE + longOf(geo) / 2) / along();
    clearTimeout(opening);
    opening = 0;
    dock.setPointerCapture(ev.pointerId);
    shutList();
    settle();
  }
  drag.at = { x: ev.screenX, y: ev.screenY };
  const gone = flat() ? ev.screenX - drag.x : ev.screenY - drag.y;
  state.place = { ...state.place, share: drag.share + gone / along() };
  draw();
  bridge.drag({ x: ev.screenX, y: ev.screenY });
});

function dropDock(ev) {
  const drag = state.drag;
  if (!drag || drag.id !== ev.pointerId) return;
  if (!drag.moved) {
    state.drag = null;
    return;
  }
  const long = longOf(geo);
  geo.at = homeAt(long);
  state.place = { ...state.place, share: (geo.at + FLARE + long / 2) / along() };
  bridge.drop({ share: state.place.share });
  setTimeout(() => {
    state.drag = null;
    settle();
    pointAt(ev);
  }, 0);
}

window.addEventListener("pointerup", dropDock);
window.addEventListener("pointercancel", dropDock);
dock.addEventListener("contextmenu", (ev) => { ev.preventDefault(); shutList(); bridge.menu(); });
window.addEventListener("resize", () => settle(0));
still.addEventListener?.("change", draw);

function slideIn() {
  move(dock, [{ translate: SLIDES_FROM[state.place.side] }, { translate: "0 0" }], { duration: 520 });
}

function takePlace(place) {
  const turned = place.side !== state.place.side || place.spot !== state.place.spot;
  if (state.drag && !turned) return;
  state.place = { ...state.place, ...place };
  root.dataset.side = state.place.side;
  if (state.drag) Object.assign(state.drag, { share: state.place.share, ...state.drag.at });
  if (turned) shutList();
  settle(0);
  if (turned && state.shown) slideIn();
}

function takeFront(front) {
  state.front = front;
  settle();
}

function takeModel(model) {
  const known = model.plans || (state.model?.plans ? state.model.plans : Array.from({ length: rings.length || lastSize().rings }, () => null));
  state.model = { ...model, plans: known };
  const turned = state.calm !== !!model.calm;
  state.calm = !!model.calm;
  root.lang = model.language || "en";
  chatsBox.setAttribute("aria-label", words().chats || "");
  ringsBox.setAttribute("aria-label", words().usage || "");
  drop.setAttribute("aria-label", words().newChat || "");
  drop.querySelector("b").textContent = words().newChat || "";
  paintChats();
  paintRings(known);
  if (turned) draw();
  else if (flat()) layRows();
  settle(!state.shown && tucked() ? 0 : SETTLES_IN_MS);
  state.shown = true;
}

function takeAway(away) {
  state.away = away;
  if (state.model) paintChats();
}

function startNew() {
  if (!state.drag?.moved) choose({ do: "new" });
}

drop.addEventListener("click", startNew);

root.dataset.side = state.place.side;
const last = lastSize();
geo.list = last.list;
geo.bar = last.bar;
paintRings(Array.from({ length: last.rings }, () => null));
bridge.hear({
  place: (place) => {
    const first = dock.hidden;
    dock.hidden = false;
    takePlace(place);
    if (first) slideIn();
  },
  model: takeModel,
  away: takeAway,
  front: takeFront
});
bridge.ready();
