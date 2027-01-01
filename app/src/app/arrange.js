import { avatarPulse } from "./avatars.js";
import { cellOn } from "./cell-on.js";
import { comesBack } from "./cell-return.js";
import { sentence } from "./sentence.js";
import { activeItems, blockNumber, blockTitle, itemOf, stripItems, labelOf, landOnBlock, moveToNewBlock, ofBlock, seatsOf, soloSeat, subchatOpen, tidy } from "./blocks.js";
import { keyLabel } from "./brand-face.js";
import { paintYards } from "./chat-and-panes.js";
import { healStructuredScroll } from "./chat-stretches.js";
import { $, LABEL, batch, every, paintHooks, paneOfSeat, perf, phrase, raycastOn, solidMounts, st, stateColor, statusFolded } from "./core.js";
import { createFileTile, dropEditor, updateFile } from "./files-editor.js";
import { createDraftTile, dropLeftLandings, landOnADraft, updateDraft } from "./draft-seat.js";
import { goTo, releaseKeyboard } from "./focus-navigation.js";
import { keyHint, pool, tiles } from "./leader-key.js";
import { blockKey, seatsSaid } from "./mirror.js";
import { palOn, palPaint } from "./palette.js";
import { paintPlane, planeShown, planeSlot } from "./plane.js";
import { pullThreads } from "./prs.js";
import { born, flipEnd, flipStart, inARow, inAStrip, inFocusMode, vanish, watchFocusClicks } from "./seat-layout.js";
import { dressOpening } from "./cell-opening.js";
import { handWaitOver } from "./waiting.js";
import { closeSeatMenu, createJobTile, createOpeningTile, createTile, update, updateJob, updateOpening } from "./seat-menu.js";
import { followInStrip, forgetFollow, paintStripEdges, watchStripScroll } from "./strip.js";
import { forgetStruct, structPool } from "./structured-seats.js";
import { mirrorRow } from "./team.js";
import { movePrPanel, moveThreadPanel } from "./thread.js";
import { emptyWallModel, swapSeats } from "./tiles.js";
import { followFocusedChat } from "./screen-reader.js";
import { putAttr, putHidden, putText, putTitle } from "./dom-writes.js";

st.arrangeCursor = { i: 0, j: 0 };

st.arrangeHeld = null;

st.arrangeDragging = false;

st.arrangeScrim = false;

/* the lane the pointer is over, so the highlight follows the mouse and not the keyboard cursor */
st.arrangeOver = -1;

let deckOpen = false;

let deckRise = 0;

let deckModel = null;

let deckSolid = null;

const arrangeOn = () => deckOpen;

const canArrange = () => !soloSeat && !st.mirrorDev;

const arrangeNewCard = () => st.blocks.length;

const floorCards = () => st.blocks.map((b, i) => i);

function openArrange() {
  if (!canArrange() || arrangeOn()) return;
  releaseKeyboard();
  st.arrangeHeld = null;
  st.arrangeDragging = false;
  st.arrangeOver = -1;
  const here = activeItems()[st.focus]?.key;
  const j = here ? st.blocks[st.block]?.keys.indexOf(here) : -1;
  st.arrangeCursor = { i: Math.max(0, st.block), j: Math.max(0, j) };
  deckOpen = true;
  deckRise += 1;
  paintArrange();
  showCursor();
}

function closeArrange() {
  if (!arrangeOn()) return;
  st.arrangeHeld = null;
  st.arrangeDragging = false;
  st.arrangeOver = -1;
  deckOpen = false;
  deckModel = null;
  deckSolid?.show({ ...DECK_SHUT, rise: deckRise });
}

function boardSay() {
  if (!st.arrangeHeld) return { lead: "", em: "", rest: phrase("Drag a chat to another block.") };
  const it = itemOf(st.arrangeHeld);
  return { lead: `${sentence(phrase("moving"))} `, em: it?.title || it?.name || st.arrangeHeld, rest: "" };
}

function boardNote(i) {
  const b = st.blocks[i];
  if (!b) return "";
  if (!st.arrangeHeld) return i === st.block ? phrase("The block on the screen") : "";
  const full = b.keys.length >= st.LIMIT && !b.keys.includes(st.arrangeHeld);
  return full ? phrase("No room left. Drop it on the chat that leaves.") : "";
}

function arrangeSay() {
  if (cellOn()) return boardSay();
  if (st.arrangeHeld) {
    const it = itemOf(st.arrangeHeld);
    const takers = st.blocks.filter((b) => !b.keys.includes(st.arrangeHeld)).length + 1;
    return { lead: `${phrase("moving")} `, em: it?.title || it?.name || st.arrangeHeld, rest: ` — ${phrase("{n} blocks take it", { n: takers })}` };
  }
  const cards = st.blocks.length;
  return { lead: "", em: "", rest: `${cards === 1 ? phrase("1 block") : phrase("{n} blocks", { n: cards })} · ${phrase("{n} seats", { n: seatsOf() })}` };
}

function arrangeChip(key, i, j) {
  const it = itemOf(key);
  const state = it?.state || "idle";
  return {
    key: `chip:${key}`, seat: key, i, j, state,
    color: stateColor(state),
    label: cellOn() ? sentence(phrase(LABEL[state] || state)) : phrase(LABEL[state] || state),
    title: it?.title || key,
    name: it?.title || it?.name || key,
    errand: it?.errand || "",
    at: st.arrangeCursor.i === i && st.arrangeCursor.j === j,
    lifting: false,
    swap: false
  };
}

function arrangeSlot(i, j) {
  return { key: `slot:${i}:${j}`, i, j, at: st.arrangeCursor.i === i && st.arrangeCursor.j === j, hot: false, text: "" };
}

/* the mouse wins while it is over a lane; the keyboard cursor answers when it is not */
function takingLane(i) {
  if (!st.arrangeHeld || st.blocks[i]?.keys.includes(st.arrangeHeld)) return false;
  return st.arrangeOver >= 0 ? st.arrangeOver === i : st.arrangeCursor.i === i;
}

function arrangeNote(i) {
  if (cellOn()) return boardNote(i);
  const b = st.blocks[i];
  if (!b) return "";
  const room = st.LIMIT - b.keys.length;
  if (st.arrangeHeld) {
    if (b.keys.includes(st.arrangeHeld)) return phrase("where it came from");
    return room > 0
      ? phrase("becomes {n}/{limit}", { n: b.keys.length + 1, limit: st.LIMIT })
      : phrase("full — on a name, or the last one leaves");
  }
  if (i === st.block) return phrase("where you are");
  if (!room) return phrase("full");
  return room === 1 ? phrase("1 free seat") : phrase("{n} free seats", { n: room });
}

function floorInner() {
  const cards = floorCards().map((i) => {
    const b = st.blocks[i];
    const items = ofBlock(b);
    const cells = [];
    for (let j = 0; j < st.LIMIT; j++) cells.push(j < b.keys.length ? arrangeChip(b.keys[j], i, j) : arrangeSlot(i, j));
    return {
      key: `card:${i}`, i,
      n: i + 1,
      name: labelOf(b, items).txt || (cellOn() ? phrase("Block {n}", { n: i + 1 }) : phrase("unnamed")),
      count: cellOn() ? phrase("{n} of {m}", { n: b.keys.length, m: st.LIMIT }) : `${b.keys.length}/${st.LIMIT}`,
      here: i === st.block,
      full: b.keys.length >= st.LIMIT,
      taking: false,
      note: "",
      cells
    };
  });
  return dressInner({
    cards,
    room: { at: st.arrangeCursor.i === arrangeNewCard(), hot: false, say: cellOn() ? sentence(phrase("new block")) : phrase("new block") }
  });
}

function dressInner(inner) {
  if (!inner?.cards) return inner;
  const held = st.arrangeHeld;
  return {
    ...inner,
    cards: inner.cards.map((card) => ({
      ...card,
      taking: takingLane(card.i),
      note: arrangeNote(card.i),
      cells: card.cells.map((cell) => {
        if (cell.seat) {
          const mine = cell.seat === held;
          return { ...cell, lifting: mine, swap: !mine && st.blocks[cell.i]?.keys.length >= st.LIMIT && takingLane(cell.i) };
        }
        const hot = !!held && !st.blocks[cell.i]?.keys.includes(held);
        return { ...cell, hot, text: cellOn() ? (hot ? sentence(phrase("drop here")) : "") : hot ? phrase("drop here") : phrase("free") };
      })
    })),
    room: inner.room && { ...inner.room, hot: !!held }
  };
}

const DECK_SHUT = { key: "arrange", on: false, rise: 0, inner: null, say: { lead: "", em: "", rest: "" }, keys: { seat: "", pickUp: "", close: "" } };

/* carrying a seat, a click on the floor puts it back where it was; otherwise it closes the deck */
function floorClick(ev) {
  if (ev.target.closest(".a-chip, .a-slot, .a-new")) return;
  if (st.arrangeHeld) {
    const key = st.arrangeHeld;
    st.arrangeHeld = null;
    st.arrangeDragging = false;
    st.arrangeOver = -1;
    arrangeFollow(key);
    return;
  }
  closeArrange();
}

function laneDragOver(ev, i) {
  if (!st.arrangeHeld || st.blocks[i]?.keys.includes(st.arrangeHeld)) return;
  ev.preventDefault();
  ev.stopPropagation();
  ev.dataTransfer.dropEffect = "move";
  if (st.arrangeOver === i) return;
  st.arrangeOver = i;
  dressDrag();
}

function laneDragLeave(ev, i) {
  if (ev.currentTarget.contains(ev.relatedTarget) || st.arrangeOver !== i) return;
  st.arrangeOver = -1;
  dressDrag();
}

/* the whole lane takes the seat: on a name it says who leaves, anywhere else the last one does */
function laneDrop(ev, i) {
  if (!st.arrangeHeld) return;
  ev.preventDefault();
  ev.stopPropagation();
  arrangeDrop(st.arrangeHeld, i, ev.target.closest(".a-chip")?.dataset.key || null);
}

function chipClick(ev, key, i, j) {
  ev.stopPropagation();
  if (!st.arrangeDragging) arrangeTake(key, i, j);
}

/* nothing is rebuilt while the gesture is alive: this element is the one in the person's
   hand, and taking it out of the page mid-drag is what used to lose the drop */
function chipDragStart(ev, key) {
  st.arrangeDragging = true;
  st.arrangeHeld = key;
  st.arrangeOver = -1;
  ev.dataTransfer.effectAllowed = "move";
  ev.dataTransfer.setData("text/plain", key);
  dressDrag();
}

function chipDragEnd() {
  st.arrangeDragging = false;
  st.arrangeOver = -1;
  if (!st.arrangeHeld) return;
  st.arrangeHeld = null;
  if (arrangeOn()) paintArrange();
}

function slotClick(ev, i) {
  ev.stopPropagation();
  if (st.arrangeHeld) arrangeDrop(st.arrangeHeld, i, null);
}

function newClick(ev) {
  ev.stopPropagation();
  if (st.arrangeHeld) arrangeDrop(st.arrangeHeld, arrangeNewCard(), null);
}

function newDragOver(ev) {
  if (!st.arrangeHeld) return;
  ev.preventDefault();
  ev.dataTransfer.dropEffect = "move";
}

function newDrop(ev) {
  if (!st.arrangeHeld) return;
  ev.preventDefault();
  ev.stopPropagation();
  arrangeDrop(st.arrangeHeld, arrangeNewCard(), null);
}

/* everything the drag changes on screen is a class or a line of text, so it is written straight
   onto the elements already there. paintArrange rebuilds the deck, which a live gesture cannot take. */
function dressDrag() {
  if (!deckModel || !arrangeOn()) return;
  deckModel = { ...deckModel, inner: dressInner(deckModel.inner), say: arrangeSay() };
  deckSolid?.show(deckModel);
}

function paintArrange() {
  deckModel = {
    key: "arrange",
    head: cellOn() ? phrase("Blocks") : "",
    on: deckOpen,
    rise: deckRise,
    inner: st.arrangeDragging && deckModel?.inner ? deckModel.inner : floorInner(),
    say: arrangeSay(),
    keys: { seat: phrase("seat"), pickUp: phrase("pick up"), close: phrase("close") }
  };
  deckSolid?.show(deckModel);
}

document.addEventListener("hive:look", () => { if (arrangeOn()) paintArrange(); });

solidMounts.push((hive) => {
  deckSolid = hive.mountArrangeDeck($("arrange"), {
    close: () => closeArrange(),
    floorClick,
    laneDragOver, laneDragLeave, laneDrop,
    slotClick, chipClick, chipDragStart, chipDragEnd,
    newClick, newDragOver, newDrop
  });
  if (deckModel) deckSolid.show(deckModel);
});

function showCursor() {
  if (cellOn()) $("arrange").querySelector(".at")?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}

function arrangeTake(key, i, j) {
  if (!st.arrangeHeld) {
    st.arrangeHeld = key;
    st.arrangeCursor = { i, j };
    paintArrange();
    return;
  }
  if (st.arrangeHeld === key) { st.arrangeHeld = null; paintArrange(); return; }
  arrangeDrop(st.arrangeHeld, i, key);
}

function arrangeDrop(key, i, onto) {
  const from = st.blocks.findIndex((b) => b.keys.includes(key));
  st.arrangeHeld = null;
  st.arrangeDragging = false;
  st.arrangeOver = -1;
  if (i === arrangeNewCard()) moveToNewBlock(key);
  else if (i === from) { if (onto && onto !== key) swapSeats(key, onto); }
  else landOnBlock(key, i, onto);
  arrangeFollow(key);
}

function arrangeFollow(key) {
  const i = st.blocks.findIndex((b) => b.keys.includes(key));
  if (i >= 0) {
    st.arrangeCursor = { i, j: Math.max(0, st.blocks[i].keys.indexOf(key)) };
  } else st.arrangeCursor = { i: Math.min(st.arrangeCursor.i, Math.max(0, st.blocks.length - 1)), j: 0 };
  if (!arrangeOn()) return;
  paintArrange();
  showCursor();
}

function lastRow(i) {
  if (!cellOn()) return st.LIMIT - 1;
  const keys = st.blocks[i]?.keys || [];
  const free = st.arrangeHeld && !keys.includes(st.arrangeHeld) ? 1 : 0;
  return Math.max(0, Math.min(st.LIMIT, keys.length + free) - 1);
}

function arrangeStep(di, dj) {
  const last = arrangeNewCard();
  const lane = [...floorCards(), last];
  let { i, j } = st.arrangeCursor;
  if (di) {
    const at = lane.indexOf(i);
    const to = at < 0 ? (di > 0 ? 0 : lane.length - 1) : Math.max(0, Math.min(lane.length - 1, at + di));
    i = lane[to];
    if (i === last) j = 0;
    else j = Math.min(j, lastRow(i));
  }
  if (dj && i !== last) j = Math.max(0, Math.min(lastRow(i), j + dj));
  st.arrangeCursor = { i, j };
  paintArrange();
  showCursor();
}

function arrangeKeys(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return false;
  const { i, j } = st.arrangeCursor;
  const b = st.blocks[i];
  if (e.key === "Escape") {
    e.preventDefault();
    if (st.arrangeHeld) { st.arrangeHeld = null; paintArrange(); } else closeArrange();
    return true;
  }
  const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (step) { e.preventDefault(); arrangeStep(step[0], step[1]); return true; }
  if (e.key === " " || e.code === "Space") {
    e.preventDefault();
    const key = b?.keys[j];
    if (!st.arrangeHeld) {
      if (key) { st.arrangeHeld = key; paintArrange(); }
      return true;
    }
    arrangeDrop(st.arrangeHeld, i, key || null);
    return true;
  }
  if (e.key === "Enter") {
    e.preventDefault();
    const key = b?.keys[j];
    closeArrange();
    if (key) goTo(key);
    return true;
  }
  return true;
}

function paintStrip(b, list) {
  const inp = $("f-label");
  stripSolid.show(stripViewModel(b, list));
  if (st.mirrorDev) {
    inp.disabled = true;
    inp.value = phrase("{dev}'s hive", { dev: st.mirrorDev });
    inp.title = phrase("another hive — the label is theirs to write");
    return;
  }
  if (!b) {
    inp.disabled = true;
    if (document.activeElement !== inp) inp.value = "";
    return;
  }
  const sub = subchatOpen();
  if (sub) {
    const opener = st.data.sessions.find((one) => one.name === sub.by);
    inp.disabled = true;
    const head = opener?.title || sub.by;
    inp.value = `${head.length > 24 ? `${head.slice(0, 23).trimEnd()}…` : head} / ${sub.title || sub.name}`;
    inp.title = subchatAway();
    return;
  }
  inp.disabled = false;
  if (document.activeElement !== inp) inp.value = labelOf(b, list).txt;
  inp.title = phrase("click to name the block");
}

const subchatAway = () => phrase("outside the blocks · Esc goes back to {block}", { block: phrase("block {n}", { n: blockNumber(st.block) }) });

let stripSolid = null;

function stripViewModel(b, list) {
  if (raycastOn()) return raycastStrip(b, list);
  if (st.mirrorDev) {
    const row = mirrorRow();
    const needs = (row?.seats || []).filter((seat) => seat.state === "needs").length;
    return {
      key: "strip", mirrorOf: true,
      num: phrase("mirror · {server}", { server: row?.dev || st.mirrorDev }),
      seats: `${phrase("{n} seats · read-only", { n: (row?.seats || []).length })}${needs ? " · " : ""}`,
      bold: needs ? phrase("{n} need {dev}", { n: needs, dev: st.mirrorDev }) : ""
    };
  }
  if (!b) return { key: "strip", mirrorOf: false, num: "—", seats: "", bold: "" };
  const mine = st.blocks;
  const needs = list.filter((i) => i.state === "needs").length;
  const errands = new Set(list.map((i) => i.errand).filter(Boolean)).size;
  const askedFor = errands ? ` · ${errands === 1 ? phrase("1 errand of yours") : phrase("{n} errands of yours", { n: errands })}` : "";
  return {
    key: "strip", mirrorOf: false,
    num: phrase("block {n} of {total}", { n: mine.indexOf(b) + 1, total: mine.length }),
    seats: `${phrase("{n} of {total} seats", { n: list.length, total: st.LIMIT })}${askedFor}${needs ? " · " : ""}`,
    bold: needs ? phrase("{n} waiting on you", { n: needs }) : ""
  };
}

function raycastStrip(b, list) {
  if (st.mirrorDev) {
    const row = mirrorRow();
    const needs = (row?.seats || []).filter((seat) => seat.state === "needs").length;
    return {
      key: "strip", mirrorOf: true, rc: true, title: "",
      num: phrase("mirror · {server}", { server: row?.dev || st.mirrorDev }),
      seats: `${phrase("{n} seats · read-only", { n: (row?.seats || []).length })}${needs ? " · " : ""}`,
      bold: needs ? phrase("{n} need {dev}", { n: needs, dev: st.mirrorDev }) : ""
    };
  }
  if (!b) return { key: "strip", mirrorOf: false, num: "—", seats: "", bold: "", rc: true, title: "" };
  const errands = new Set(list.map((i) => i.errand).filter(Boolean)).size;
  const askedFor = errands ? ` · ${errands === 1 ? phrase("1 errand of yours") : phrase("{n} errands of yours", { n: errands })}` : "";
  const num = blockKey(st.blocks.indexOf(b) + 1);
  return {
    key: "strip", mirrorOf: false, rc: true, at: 3 + st.blocks.indexOf(b),
    num,
    seats: "",
    bold: "",
    title: `${blockTitle(b, list)} · ${seatsSaid(list.length)}${askedFor} · ${num}`
  };
}

solidMounts.push((hive) => {
  stripSolid = hive.mountStrip($("strip"));
});

function render({ animate = true } = {}) {
  const from = perf.start("render");
  try {
    batch(() => {
      try { paintEverything({ animate }); }
      catch (err) { console.warn("the render could not finish — the screen keeps what it had", err); }
    });
  }
  finally { perf.end("render", from); }
  followFocusedChat();
}

let layoutSeen = "";

let blockSeen = "";

function layoutKey(onPlane) {
  const seats = activeItems().map((it) => `${it.key}${statusFolded(it.key) ? "-" : "+"}`).join(",");
  return [st.blocks[st.block]?.id, st.open, onPlane ? "plane" : "canvas", inFocusMode() ? "focus" : inAStrip() ? "strip" : inARow() ? "row" : "grid", seats].join("|");
}

function paintCalls() {
  const calling = st.data.sessions.filter((s) => s.state === "needs");
  const said = `${calling.length} ${calling.length === 1 ? phrase("needs you") : phrase("need you")}`;
  const btn = $("btn-calls");
  putTitle(btn, [said, ...calling.map((s) => s.title || s.name), keyHint("calls")].join(" · "));
  putAttr(btn, "aria-label", said);
}

function paintEverything({ animate = true } = {}) {
  for (const hook of paintHooks) hook();
  dropLeftLandings();
  tidy();
  landOnADraft();
  avatarPulse();
  document.body.classList.toggle("typing-on", !!st.typing);
  const onPlane = planeShown();
  putHidden($("canvas"), !!st.mirrorDev || onPlane);
  putHidden($("plane"), !onPlane);
  for (const id of ["btn-plane", "btn-plane-top"]) putAttr($(id), "aria-pressed", st.planeOn ? "true" : "false");
  putHidden($("mirror"), !st.mirrorDev);
  if (st.mirrorDev) {
    paintStripEdges();
    paintYards();
    return;
  }
  const focusing = !onPlane && inFocusMode();
  if (focusing && !st.open) animate = false;
  const b = st.blocks[st.block];
  const turned = cellOn() && !inAStrip() && !!blockSeen && b?.id !== blockSeen;
  if (turned) animate = false;
  blockSeen = b?.id || "";
  const layout = layoutKey(onPlane);
  if (layout === layoutSeen) animate = false;
  layoutSeen = layout;
  const moved = onPlane || !animate ? null : flipStart();
  const back = [];
  const c = $("canvas");
  const list = activeItems();
  const strip = !onPlane && !st.open && !focusing && inAStrip();
  document.body.classList.toggle("strip-on", !onPlane && !focusing && inAStrip());
  const shown = strip ? stripItems() : list.map((it, at) => ({ it, lane: 0, at, here: true }));
  if (st.focus >= list.length) st.focus = Math.max(0, list.length - 1);
  if (st.seatMenuFor && !st.data.sessions.some((i) => i.name === st.seatMenuFor)) closeSeatMenu();
  if (st.reviewChat && (st.open !== st.reviewChat || !list.some((i) => i.name === st.reviewChat))) st.reviewChat = null;
  if (!st.reviewChat) movePrPanel($("prs"));
  if (st.threadChat && (st.open !== st.threadChat || !list.some((i) => i.name === st.threadChat))) st.threadChat = null;
  if (!st.threadChat && !$("thread").hidden) {
    $("thread").hidden = true;
    every("threads", 45000, () => pullThreads(false));
  }
  if (!st.threadChat) moveThreadPanel(document.body);
  const live = new Set(st.blocks.flatMap((x) => x.keys));
  if (subchatOpen()) live.add(st.open);
  const liveEls = new Set([...live].map((key) => tiles.get(key)).filter(Boolean));
  for (const [key, el] of tiles) {
    if (!live.has(key) && !liveEls.has(el)) {
      paneOfSeat.delete(key);
      const e = pool.get(key);
      if (e) { try { e.ws?.close(); e.term.dispose(); e.hist?.term.dispose(); } catch {} pool.delete(key); }
      const se = structPool.get(key);
      if (se) { try { se.ws?.close(); } catch {} forgetStruct(key); }
      dropEditor(key);
      vanish(el); tiles.delete(key);
    }
  }

  c.className = st.open ? "zoom" : focusing ? "focus-mode" : strip ? "strip" : `g${Math.min(st.LIMIT, Math.max(1, list.length))}${inARow() ? " row" : ""}`;

  if (!shown.length) {
    for (const kid of [...c.children]) if (!kid.dataset.gone && !kid.classList.contains("blank")) kid.remove();
    let blank = c.querySelector(".blank");
    if (!blank) { blank = document.createElement("div"); blank.className = "blank"; c.appendChild(blank); }
    let side = blankSides.get(blank);
    if (!side) blankSides.set(blank, (side = st.blankSide(blank, wallModel())));
    side.show(wallModel());
  } else {
    const blank = c.querySelector(".blank");
    if (blank) { handWaitOver("talk"); blank.remove(); }
    for (const [key, el] of tiles) {
      if (!shown.some(({ it: i }) => i.key === key || tiles.get(i.key) === el) && el.isConnected) el.remove();
    }
    shown.forEach(({ it, lane, at, here }) => {
      const pos = here ? at : -1;
      let el = tiles.get(it.key);
      if (el && it.kind === "job" && it.name && !el.classList.contains("opening")) {
        el.remove();
        el = null;
      }
      if (!el) {
        el = it.kind === "job" ? (it.name ? tiles.get(it.name) || createOpeningTile(it) : createJobTile(it)) : it.kind === "file" ? createFileTile(it) : it.kind === "draft" ? createDraftTile(it) : createTile(it);
        tiles.set(it.key, el);
      }
      if (it.kind === "job" && it.name && tiles.get(it.name) !== el) tiles.set(it.name, el);
      const host = onPlane ? planeSlot(it.key) : c;
      const fresh = !el.isConnected;
      if (el.parentElement !== host) host.appendChild(el);
      if (fresh) back.push(it.name);
      if (fresh && !turned && !el.classList.contains("opening")) born(el);
      el.classList.toggle("lane-start", strip && lane > 0 && at === 0);
      if (focusing && here) el.style.setProperty("--from-focus", String(at - st.focus));
      else el.style.removeProperty("--from-focus");
      el.classList.toggle("focus-aside", focusing && pos !== st.focus);
      if (it.kind === "job") (el.classList.contains("opening") ? updateOpening : updateJob)(el, it, pos);
      else if (it.kind === "file") updateFile(el, it, pos);
      else if (it.kind === "draft") updateDraft(el, it, pos);
      else update(el, it, pos);
      dressOpening(el, it);
    });
    if (!onPlane) {
      const wanted = shown.map(({ it: i }) => tiles.get(i.key));
      const onScreen = [...c.children].filter((x) => x.dataset.key && !x.dataset.gone);
      if (wanted.length !== onScreen.length || wanted.some((el, at) => el !== onScreen[at])) wanted.forEach((el) => c.appendChild(el));
    }
  }

  if (strip) {
    watchStripScroll(c);
    followInStrip(c);
  } else forgetFollow();
  if (focusing) watchFocusClicks(c);
  paintStripEdges();

  const flights = flipEnd(moved);
  for (const name of back) comesBack(structPool.get(name));
  healStructuredScroll();
  const calls = st.data.sessions.filter((s) => s.state === "needs").length;
  putText($("n-calls"), String(calls));
  paintCalls();
  putHidden($("btn-calls"), calls === 0);
  if (palOn()) palPaint();
  paintYards();
  if (flights.length) Promise.allSettled(flights.map((flight) => flight.finished)).then(paintYards);
  if (onPlane) paintPlane();
}

st.blankSide = null;

const blankSides = new WeakMap();

const wallModel = () => (raycastOn() ? emptyWallModel() : blankViewModel());

function blankViewModel() {
  return {
    head: phrase("No worker alive"),
    server: st.data.pod.up ? phrase("server {name} up", { name: st.data.pod.name }) : phrase("server asleep"),
    nothing: phrase("nothing in"),
    home: phrase("hive-local"),
    opens: phrase("{n} opens a new chat", { n: keyLabel(st.keys.new) })
  };
}

export { arrangeChip, arrangeDrop, arrangeFollow, arrangeKeys, arrangeNewCard, arrangeNote, arrangeOn, arrangeSay, arrangeSlot, arrangeStep, arrangeTake, blankSides, dressDrag, takingLane, blankViewModel, canArrange, closeArrange, floorCards, floorInner, layoutKey, layoutSeen, openArrange, paintArrange, paintEverything, paintStrip, render, stripSolid, stripViewModel, dressInner, floorClick, laneDragOver, chipDragStart, chipDragEnd };
