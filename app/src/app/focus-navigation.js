import { render } from "./arrange.js";
import { activeItems, attachSeat, bringSeatIn, bringShelvedIn, blocksOf, detached, forgetSeat, landOnBlock, moveToNewBlock, saveBlockAt, saveBlocks, saveSpaceAt, spaceAt, subchatOf, subchatOpen } from "./blocks.js";
import { reloadConfig } from "./brand-face.js";
import { driveBrowsers, openBrowser, openCockpit, openDevice, stopDeviceFrames } from "./chat-and-panes.js";
import { keepStructuredUp, soakDrafts } from "./chat-stretches.js";
import { announceCanopy, announceChange, announceSeatPages } from "./chimes-and-notices.js";
import { $, GLYPH, LABEL, ORDER, PILL_LABEL, apiGet, batch, fontsLoaded, markFinishSeen, paneOfSeat, perf, phrase, raycastOn, st } from "./core.js";
import { takePagePreviews } from "./html-pages.js";
import { disarmLeader, markSeatRead, pool, receiving, stateOf, tiles } from "./leader-key.js";
import { markHiveReach, paintLimitChip } from "./limit-chip.js";
import { noteOpen } from "./palette-search.js";
import { calmly } from "./pure-helpers.js";
import { inARow, inAStrip, inFocusMode } from "./seat-layout.js";
import { isShelved, seenSeat } from "./seat-marks.js";
import { markSeatLandedSeen, threadsOfChat } from "./seat-menu.js";
import { takeSecretAsks } from "./secret-asks.js";
import { takeShelfThumbs } from "./shelf-thumbs.js";
import { stepAcrossLanes } from "./strip.js";
import { structPool } from "./structured-seats.js";
import { keepTerminalsUp } from "./terminal-history.js";
import { exitReview, openThreadOf, pullPrs, reviewInChat } from "./thread.js";
import { swapSeats } from "./tiles.js";
import { clockOptions } from "./clock-format.js";
import { followFocusedChat } from "./screen-reader.js";
import { svConvLetGo } from "./conversation-model.js";
import { putAttr, putText } from "./dom-writes.js";

const RAYCAST_CLOCK = { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" };

function focusSeat(name) {
  markSeatRead(name);
  const i = st.blocks.findIndex((b) => b.keys.includes(name));
  if (i < 0) return false;
  const at = Math.max(0, st.blocks[i].keys.indexOf(name));
  if (st.block === i && st.focus === at) return false;
  st.block = i;
  st.focus = at;
  saveBlockAt(i);
  return true;
}

function takeKeyboard(name, callIt) {
  st.typing = name;
  markSeatRead(name);
  focusSeat(name);
  render();
  const se = structPool.get(name);
  if (se) se.host.querySelector("textarea")?.focus();
  else pool.get(name)?.term.focus();
}

function markSays(mark, said) {
  if (!mark) return;
  putAttr(mark, "aria-label", said);
  const title = mark.querySelector("title");
  if (title) putText(title, said);
  else putAttr(mark, "title", said);
}

function releaseKeyboard(focusBody = true) {
  if (!st.typing) return;
  const name = st.typing;
  const e = pool.get(name);
  const se = structPool.get(name);
  st.typing = null;
  try { e?.term.blur(); } catch {}
  try { se?.host.querySelector("textarea")?.blur(); } catch {}
  if (focusBody) document.body.focus();
  document.body.classList.remove("typing-on");
  const el = tiles.get(name);
  if (!el) return;
  el.classList.remove("typing");
  const s = st.data.sessions.find((one) => one.name === name);
  if (!s) return;
  if (raycastOn()) markSays(el.querySelector(".t-dot"), phrase(LABEL[s.state]));
  else {
    el.querySelector(".t-pill .label").textContent = phrase(PILL_LABEL[s.state]);
    for (const use of el.querySelectorAll(".t-pill use, .t-glyph use")) use.setAttribute("href", `#${GLYPH[s.state]}`);
    markSays(el.querySelector(".t-glyph"), phrase(PILL_LABEL[s.state]));
  }
  el.querySelector(".badge").textContent = receiving.get(name) || (s.verb ? `${s.verb}… ${s.measure}` : phrase("live terminal"));
}

function keyboardHome() {
  if (!st.typing) return null;
  return tiles.get(st.typing) || null;
}

function clickLeavesKeyboard(target) {
  const home = keyboardHome();
  return !!home && !home.contains(target);
}

document.addEventListener("click", (ev) => {
  disarmLeader();
  if (clickLeavesKeyboard(ev.target)) releaseKeyboard(false);
}, true);

function goToBlock(i) {
  if (i < 0 || i >= st.blocks.length) return;
  releaseKeyboard();
  keepPane();
  st.mirrorDev = "";
  const sideways = st.blocks[i].ws === st.space && i !== st.block;
  const lift = st.blocks[i].ws !== st.space ? (st.spaces.findIndex((x) => x.id === st.blocks[i].ws) > spaceAt() ? 1 : -1) : 0;
  st.block = i; st.focus = 0; st.open = null;
  if (st.blocks[i].ws !== st.space) { st.space = st.blocks[i].ws; saveSpaceAt(); }
  saveBlockAt(i);
  render();
  if (sideways) slideCanvas();
  if (lift) liftCanvas(lift > 0);
}

let canvasSlide = 0;

function slideCanvas() {
  const c = $("canvas");
  if (!c || calmly()) return;
  clearTimeout(canvasSlide);
  c.classList.remove("slid");
  void c.offsetWidth;
  c.classList.add("slid");
  canvasSlide = setTimeout(() => c.classList.remove("slid"), 260);
}

let canvasLift = 0;

function liftCanvas(up) {
  const c = $("canvas");
  if (!c || calmly()) return;
  clearTimeout(canvasLift);
  c.classList.remove("rose", "sank");
  void c.offsetWidth;
  c.classList.add(up ? "rose" : "sank");
  canvasLift = setTimeout(() => c.classList.remove("rose", "sank"), 300);
}

function goToSpace(id) {
  const w = st.spaces.find((x) => x.id === id);
  if (!w || w.id === st.space) return;
  const up = st.spaces.findIndex((x) => x.id === w.id) > spaceAt();
  releaseKeyboard();
  keepPane();
  st.mirrorDev = "";
  st.space = w.id;
  st.focus = 0;
  st.open = null;
  st.block = st.blocks.findIndex((b) => b.ws === st.space);
  saveSpaceAt();
  saveBlockAt(st.block);
  render();
  liftCanvas(up);
}

function reclaimSeat(name) {
  if (!detached.has(name)) return false;
  window.hiveSeatWindow?.close?.(name);
  attachSeat(name);
  return true;
}

function goTo(name) {
  if (!detached.has(name) && subchatOf(name) && !st.blocks.some((b) => b.keys.includes(name))) {
    st.peek = "";
    seenSeat(name);
    noteOpen(globalThis.localStorage, name, Date.now(), "");
    releaseKeyboard();
    st.mirrorDev = "";
    return openTile(name);
  }
  st.peek = isShelved(name) ? name : "";
  if (st.peek) bringShelvedIn(name);
  seenSeat(name);
  let i = st.blocks.findIndex((b) => b.keys.includes(name));
  if (i < 0 && (reclaimSeat(name) || bringSeatIn(name))) i = st.blocks.findIndex((b) => b.keys.includes(name));
  if (i < 0) return;
  noteOpen(globalThis.localStorage, name, Date.now(), "");
  releaseKeyboard();
  st.mirrorDev = "";
  if (st.blocks[i].ws !== st.space) { st.space = st.blocks[i].ws; saveSpaceAt(); }
  st.block = i;
  st.focus = Math.max(0, st.blocks[i].keys.indexOf(name));
  saveSpaceAt();
  saveBlockAt(i);
  if (st.open && st.open !== name) {
    keepPane();
    st.open = name;
    render();
    return restorePane(name);
  }
  render();
}

function openBeside(name) {
  if (!detached.has(name) && subchatOf(name)) return goTo(name);
  const here = st.blocks[st.block];
  if (!here || here.ws !== st.space) return goTo(name);
  if (here.keys.includes(name)) return render();
  const roomy = here.keys.length < st.LIMIT;
  if (!roomy) return goTo(name);
  for (const b of st.blocks) {
    const at = b.keys.indexOf(name);
    if (at >= 0) b.keys.splice(at, 1);
  }
  if (isShelved(name)) st.peek = name;
  seenSeat(name);
  here.keys.splice(Math.min(st.focus + 1, here.keys.length), 0, name);
  saveBlocks();
  render();
}

const openFromList = (name, { beside = st.threadRules.listClick === "beside" } = {}) => (beside ? openBeside(name) : goTo(name));

function goToBlockAt(i) {
  const mine = blocksOf(st.space);
  if (!(i >= 0 && i < mine.length)) return;
  goToBlock(st.blocks.indexOf(mine[i]));
}

function goToSpaceAt(i) {
  if (!(i >= 0 && i < st.spaces.length)) return;
  goToSpace(st.spaces[i].id);
}

function goToSeat(i) {
  const list = activeItems();
  if (i < 0 || i >= list.length) return;
  releaseKeyboard();
  st.focus = i;
  if (st.open) {
    keepPane();
    st.open = list[i].kind === "session" ? list[i].name : null;
    render();
    return st.open ? restorePane(st.open) : undefined;
  }
  render();
}

const GRID_ROWS = { 1: [[0]], 2: [[0, 1]], 3: [[0, 2], [1, 2]], 4: [[0, 1], [2, 3]], 5: [[0, 1, 2], [3, 4]], 6: [[0, 1, 2], [3, 4, 5]] };

const gridRows = (n) => (inARow() || inAStrip() || inFocusMode() ? [Array.from({ length: n }, (_, i) => i)] : GRID_ROWS[n]);

function stepFocus(dx, dy) {
  const list = activeItems();
  const rows = gridRows(Math.min(st.LIMIT, list.length));
  if (!rows) return;
  const r = rows.findIndex((row) => row.includes(st.focus));
  if (r < 0) return;
  const y = r + dy, x = rows[r].indexOf(st.focus) + dx;
  if (inAStrip() && !inFocusMode() && dy === 0 && (x < 0 || x >= rows[r].length)) {
    if (stepAcrossLanes(dx)) render();
    return;
  }
  if (dy === 0 && (x < 0 || x >= rows[r].length)) return stepAcrossBlocks(dx, r);
  if (y < 0 || y >= rows.length || x < 0 || x >= rows[y].length) return;
  const target = rows[y][x];
  if (target === st.focus) return;
  goToSeat(target);
  if (st.moveMode === "type" && list[target]?.kind === "session") takeKeyboard(list[target].name);
}

/* past the side edge the focus goes on to the block beside it, on the seat facing the one it
   left; past the last block of the space it stops. a held key never crosses, so holding it to
   run to the edge still stops at the edge. */
function stepAcrossBlocks(dx, r) {
  if (st.keyHeld) return;
  const mine = blocksOf(st.space);
  const at = mine.indexOf(st.blocks[st.block]);
  const next = at < 0 ? null : mine[at + dx];
  if (!next) return;
  goToBlock(st.blocks.indexOf(next));
  const list = activeItems();
  const rows = gridRows(Math.min(st.LIMIT, list.length));
  if (!rows) return;
  const row = rows[Math.min(r, rows.length - 1)];
  const target = dx > 0 ? row[0] : row[row.length - 1];
  if (target !== st.focus) goToSeat(target);
  if (st.moveMode === "type" && list[target]?.kind === "session") takeKeyboard(list[target].name);
}

function stepBlock(d) {
  const mine = blocksOf(st.space);
  const at = mine.indexOf(st.blocks[st.block]);
  const to = at + d;
  if (at >= 0 && to >= 0 && to < mine.length) return goToBlock(st.blocks.indexOf(mine[to]));
  const w = spaceAt() + d;
  if (w < 0 || w >= st.spaces.length) {
    if (mine.length < 2 || at < 0) return;
    return goToBlock(st.blocks.indexOf(mine[(at + d + mine.length) % mine.length]));
  }
  const next = blocksOf(st.spaces[w].id);
  const target = d < 0 ? next[next.length - 1] : next[0];
  if (target) return goToBlock(st.blocks.indexOf(target));
  goToSpace(st.spaces[w].id);
}

function focusedSeatName() {
  const it = st.open ? { kind: "session", name: st.open } : activeItems()[st.focus];
  return it?.kind === "session" ? it.name : null;
}

function scrollFocusedChat(d) {
  const seat = structPool.get(focusedSeatName());
  const scroll = seat?.scroll;
  if (!scroll?.isConnected) return;
  if (d < 0) svConvLetGo(seat);
  scroll.scrollBy({ top: d * Math.round(scroll.clientHeight / 2) });
}

function sendSeatToBlockAt(i) {
  const name = focusedSeatName();
  const mine = blocksOf(st.space);
  if (!name || !(i >= 0 && i < mine.length)) return;
  if (landOnBlock(name, st.blocks.indexOf(mine[i]))) goTo(name);
}

function stepSendSeat(d) {
  const name = focusedSeatName();
  if (!name) return;
  const mine = blocksOf(st.space);
  const at = mine.findIndex((b) => b.keys.includes(name));
  if (at < 0) return;
  const to = at + d;
  if (to >= mine.length) {
    moveToNewBlock(name);
    return goTo(name);
  }
  sendSeatToBlockAt(to);
}

function stepMove(dx, dy) {
  const list = activeItems();
  const it = list[st.focus];
  if (!it) return;
  const rows = gridRows(Math.min(st.LIMIT, list.length));
  const r = rows ? rows.findIndex((row) => row.includes(st.focus)) : -1;
  if (r >= 0) {
    const y = r + dy, x = rows[r].indexOf(st.focus) + dx;
    if (y >= 0 && y < rows.length && x >= 0 && x < rows[y].length && rows[y][x] !== st.focus) {
      const target = list[rows[y][x]];
      if (target) swapSeats(it.key, target.key);
      return;
    }
  }
  if (dy !== 0) return;
  const neighbor = st.blocks[st.block + dx];
  const edge = neighbor && (dx < 0 ? neighbor.keys[neighbor.keys.length - 1] : neighbor.keys[0]);
  if (edge) swapSeats(it.key, edge);
}

function openTile(name, restore = true) {
  markSeatRead(name);
  markFinishSeen(name);
  markSeatLandedSeen(name);
  let i = st.blocks.findIndex((b) => b.keys.includes(name));
  const alone = i < 0 && !detached.has(name) && !!subchatOf(name);
  if (i < 0 && !alone && (reclaimSeat(name) || bringSeatIn(name))) i = st.blocks.findIndex((b) => b.keys.includes(name));
  if (i < 0 && !alone) return;
  keepPane();
  if (st.cockChat && st.cockChat !== name) st.cockChat = null;
  if (st.webChat && st.webChat !== name) st.webChat = null;
  if (st.deviceChat && st.deviceChat !== name) { st.deviceChat = null; stopDeviceFrames(); }
  if (alone && !subchatOpen()) st.blockFocus = st.focus;
  st.open = name;
  if (alone) st.focus = 0;
  else {
    st.block = i;
    st.focus = Math.max(0, st.blocks[i].keys.indexOf(name));
  }
  render();
  if (restore) restorePane(name);
}

function closeTile() {
  keepPane();
  st.cockChat = null;
  st.webChat = null;
  if (st.deviceChat) { st.deviceChat = null; stopDeviceFrames(); }
  if (st.reviewChat) exitReview();
  const fromSubchat = !!subchatOpen();
  st.open = null;
  if (fromSubchat) st.focus = st.blockFocus || 0;
  render();
}

function keepPane() {
  const name = st.open;
  if (!name) return;
  if (st.cockChat === name) paneOfSeat.set(name, { kind: "cockpit" });
  else if (st.webChat === name) paneOfSeat.set(name, { kind: "browser" });
  else if (st.deviceChat === name) paneOfSeat.set(name, { kind: "device" });
  else if (st.threadChat === name) paneOfSeat.set(name, { kind: "thread", key: st.openThread });
  else if (st.reviewChat === name) paneOfSeat.set(name, { kind: "review", key: st.openPr });
  else paneOfSeat.delete(name);
}

const paneHere = (name) => st.cockChat === name || st.webChat === name || st.deviceChat === name || st.threadChat === name || st.reviewChat === name;

function restorePane(name) {
  const pane = paneOfSeat.get(name);
  if (!pane || paneHere(name)) return;
  if (pane.kind === "cockpit") return openCockpit(name);
  if (pane.kind === "browser") return openBrowser(name);
  if (pane.kind === "device") return openDevice(name);
  if (pane.kind === "thread") return threadsOfChat(name).some((t) => t.key === pane.key) ? openThreadOf(name, pane.key) : undefined;
  if (pane.kind === "review") return st.prs.some((p) => p.key === pane.key) ? reviewInChat(name, pane.key) : undefined;
}

async function pull() {
  try {
    const [raw] = await Promise.all([apiGet("/api/hive"), fontsLoaded]);
    raw.sessions = withoutClosingSeats(raw.sessions);
    for (const s of raw.sessions) { s.raw = s.state; s.state = stateOf(s); }
    raw.sessions.sort((a, b) => (ORDER[a.state] - ORDER[b.state]) || a.name.localeCompare(b.name));
    const hive = withoutClock(raw);
    const shape = JSON.stringify(hive);
    batch(() => {
      if (shape !== hiveShape) st.data = hive;
      hiveShape = shape;
      st.seatsKnown = true;
    });
    soakDrafts();
    const linksMoved = prLinksMoved(raw.sessions);
    if (prsMoved(raw.prsAt) || linksMoved) pullPrs();
    takeSecretAsks(raw.secretAsks);
    takeShelfThumbs(raw.thumbs);
    takePagePreviews(raw.renderShots);
    if (raw.configAt !== undefined && raw.configAt !== st.cfgStamp && !st.capturing) {
      const first = st.cfgStamp === "";
      st.cfgStamp = raw.configAt;
      if (!first) reloadConfig();
    }
    if (!document.hidden) {
      $("clock").textContent = new Date().toLocaleTimeString(undefined, clockOptions(raycastOn() ? RAYCAST_CLOCK : { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
      const firstPages = driveBrowsers();
      const seen = pollKey(raw, Date.now());
      if (seen === pollSeen) perf.skip("poll");
      else {
        pollSeen = seen;
        render();
      }
      announceSeatPages(firstPages);
      paintLimitChip();
    }
    markHiveReach(true);
    announceChange();
    announceCanopy();
    followFocusedChat();
  } catch {
    $("clock").textContent = phrase("no connection");
    markHiveReach(false);
  }
  keepTerminalsUp();
  keepStructuredUp();
}

let pollSeen = "";

let prLinksSeen = null;

function prLinksMoved(sessions) {
  const now = sessions.filter((one) => one.prLink).map((one) => `${one.name}=${one.prLink}`).sort().join("|");
  const moved = prLinksSeen !== null && now !== prLinksSeen;
  prLinksSeen = now;
  return moved;
}

let prsSeenAt = null;

function prsMoved(at) {
  const moved = prsSeenAt !== null && at !== prsSeenAt;
  prsSeenAt = at;
  return moved;
}

let hiveShape = "";

const CLOSED_SEAT_HIDDEN_MS = 10000;

const seatsClosing = new Map();

function withoutClosingSeats(sessions, now = Date.now()) {
  const listed = new Set(sessions.map((one) => one.name));
  for (const [name, closing] of seatsClosing) {
    if (closing.closedAt && (!listed.has(name) || now - closing.closedAt > CLOSED_SEAT_HIDDEN_MS)) seatsClosing.delete(name);
  }
  return sessions.filter((one) => !seatsClosing.has(one.name));
}

function hideClosingSeats(names) {
  if (names.includes(st.typing)) releaseKeyboard();
  for (const name of names) {
    const block = st.blocks.find((b) => b.keys.includes(name));
    seatsClosing.set(name, { closedAt: 0, blockId: block?.id || "", at: block ? block.keys.indexOf(name) : -1 });
    forgetSeat(name);
  }
  hiveShape = "";
  batch(() => { st.data = { ...st.data, sessions: st.data.sessions.filter((one) => !seatsClosing.has(one.name)) }; });
  if (names.includes(st.open)) closeTile();
  else render();
}

function giveSlotBack(name, { blockId, at }) {
  const block = st.blocks.find((b) => b.id === blockId);
  if (!block || block.keys.length >= st.LIMIT || st.blocks.some((b) => b.keys.includes(name))) return;
  block.keys.splice(Math.max(0, Math.min(at, block.keys.length)), 0, name);
  saveBlocks();
}

function releaseClosingSeats(names, { closed }) {
  for (const name of names) {
    const closing = seatsClosing.get(name);
    if (!closing) continue;
    if (closed) {
      closing.closedAt = Date.now();
      continue;
    }
    seatsClosing.delete(name);
    giveSlotBack(name, closing);
    hiveShape = "";
    pollSeen = "";
  }
}

const POLL_STILL = 30000;

const withoutClock = ({ at, prsAt, ...answered }) => answered;

function pollKey(raw, now) {
  const beat = (raw.spawning || []).length ? 1 : POLL_STILL;
  return `${Math.floor(now / beat)}|${JSON.stringify(withoutClock(raw))}`;
}

export { GRID_ROWS, POLL_STILL, prLinksMoved, prsMoved, canvasLift, canvasSlide, clickLeavesKeyboard, closeTile, focusSeat, goTo, hideClosingSeats, openBeside, openFromList, goToBlock, goToBlockAt, goToSeat, goToSpace, goToSpaceAt, keepPane, keyboardHome, liftCanvas, openTile, paneHere, pollKey, pollSeen, pull, reclaimSeat, releaseClosingSeats, releaseKeyboard, restorePane, scrollFocusedChat, sendSeatToBlockAt, slideCanvas, stepBlock, stepSendSeat, stepFocus, stepMove, takeKeyboard };
