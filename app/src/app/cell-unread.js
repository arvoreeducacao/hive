import { cellOn } from "./cell-on.js";
import { phrase } from "./core.js";
import { fromThePerson } from "./message-changes.js";

const READ_KEY = "hive.readUpTo";

const KEPT_CHATS = 300;

const DWELL_MS = 700;

const EDGE = 36;

const readUpTo = new Map();

const chats = new WeakMap();

let repaint = () => {};

let onScreen = null;

function loadRead() {
  try {
    const kept = JSON.parse(localStorage.getItem(READ_KEY) || "{}");
    for (const [name, at] of Object.entries(kept)) if (Number(at) > 0) readUpTo.set(name, Number(at));
  } catch {}
}

function saveRead() {
  const kept = [...readUpTo].sort((a, b) => b[1] - a[1]).slice(0, KEPT_CHATS);
  try { localStorage.setItem(READ_KEY, JSON.stringify(Object.fromEntries(kept))); } catch {}
}

const windowHere = () => document.visibilityState === "visible" && document.hasFocus();

function stateOf(e) {
  return (e.reading ||= { shown: false, since: 0, seen: new Set(), looked: false, line: null, timer: 0, up: null });
}

const isMessage = (row) => row.kind === "block" && row.block?.kind === "said" && !row.hidden && !row.block.streaming;

const atOf = (row) => Number(row.block?.at) || 0;

const seenAs = (row) => `${row.block.key}@${atOf(row)}`;

function unreadOf(e, rows) {
  const upTo = readUpTo.get(e.name) || 0;
  const { seen } = stateOf(e);
  return rows.filter((row) => isMessage(row) && atOf(row) > upTo && !seen.has(seenAs(row)));
}

function shownNow(e) {
  if (!e.scroll?.isConnected) return false;
  return onScreen ? stateOf(e).shown : e.scroll.clientHeight > 0;
}

function hereNow(e) {
  const reading = stateOf(e);
  const here = windowHere() && shownNow(e);
  if (here && !reading.since) {
    reading.since = Date.now();
    reading.looked = false;
  }
  if (!here) reading.since = 0;
  return here;
}

function readTo(e, at) {
  if (!(at > (readUpTo.get(e.name) || 0))) return;
  readUpTo.set(e.name, at);
  saveRead();
}

function answeredSince(e, rows) {
  const last = rows.findLast((row) => row.kind === "block" && row.block && fromThePerson(row.block));
  if (!last) return -1;
  readTo(e, atOf(last));
  return rows.indexOf(last);
}

const unreadSays = (n) => (n === 1 ? phrase("1 new message") : phrase("{n} new messages", { n }));

function lineOf(e, rows) {
  const reading = stateOf(e);
  const answered = answeredSince(e, rows);
  if (reading.line && rows.findIndex((row) => row.block?.key === reading.line.key) <= answered) reading.line = null;
  const here = hereNow(e);
  if (here && reading.looked) return reading.line;
  const waiting = unreadOf(e, rows).filter((row) => !here || atOf(row) <= reading.since);
  if (!waiting.length) return (reading.line = null);
  return (reading.line = { key: waiting[0].block.key, n: waiting.length });
}

function withUnread(e, given) {
  const rows = given.filter((row) => row.kind !== "unread");
  if (!cellOn() || e.mirror || !rows.length) return rows;
  watch(e);
  if (!readUpTo.has(e.name)) readTo(e, Date.now());
  if (!e.scroll?.clientHeight) return rows;
  const line = lineOf(e, rows);
  if (!line) return rows;
  const at = rows.findIndex((row) => row.block?.key === line.key);
  return [...rows.slice(0, at), { kind: "unread", key: "unread", label: unreadSays(line.n) }, ...rows.slice(at)];
}

function unreadBelow(e) {
  if (!cellOn() || e.mirror || e.atBottom || !e.convRows) return 0;
  const since = stateOf(e).since || Infinity;
  return unreadOf(e, e.convRows).filter((row) => atOf(row) > since).length;
}

const wasRead = (box, view, cameWhileHere) => (cameWhileHere ? box.bottom > view.top && box.top < view.bottom - EDGE : box.top >= view.top - EDGE && box.top < view.bottom - EDGE);

function look(e) {
  const reading = stateOf(e);
  if (!hereNow(e)) return;
  if (Date.now() - reading.since < DWELL_MS) return lookSoon(e);
  const rows = e.convRows || [];
  const view = e.scroll.getBoundingClientRect();
  if (!view.height) return;
  const waiting = unreadOf(e, rows);
  for (const row of waiting) {
    const box = e.scroll.children[rows.indexOf(row)]?.getBoundingClientRect();
    if (box?.height && wasRead(box, view, atOf(row) > reading.since)) reading.seen.add(seenAs(row));
  }
  reading.looked = true;
  const missed = waiting.findIndex((row) => !reading.seen.has(seenAs(row)));
  const read = missed < 0 ? waiting : waiting.slice(0, missed);
  if (read.length) readTo(e, atOf(read.at(-1)));
  if (missed < 0) reading.seen.clear();
  paintWayUp(e);
}

function lookSoon(e) {
  if (!cellOn() || e.mirror) return;
  const reading = stateOf(e);
  if (reading.timer) return;
  reading.timer = setTimeout(() => {
    reading.timer = 0;
    look(e);
  }, DWELL_MS);
}

function lineEl(e) {
  const at = (e.convRows || []).findIndex((row) => row.kind === "unread");
  return at < 0 ? null : e.scroll.children[at];
}

function goToLine(e) {
  const el = lineEl(e);
  if (!el) return;
  e.atBottom = false;
  const top = el.getBoundingClientRect().top - e.scroll.getBoundingClientRect().top + e.scroll.scrollTop - 16;
  e.scroll.scrollTo?.({ top, behavior: document.body.classList.contains("no-motion") ? "auto" : "smooth" });
}

function wayUpOf(e) {
  const reading = stateOf(e);
  if (reading.up?.isConnected) return reading.up;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "cell-unread-up";
  button.hidden = true;
  button.addEventListener("click", () => goToLine(e));
  e.host.append(button);
  reading.up = button;
  return button;
}

function paintWayUp(e) {
  const reading = stateOf(e);
  const el = reading.line && lineEl(e);
  const above = !!el && el.getBoundingClientRect().bottom < e.scroll.getBoundingClientRect().top;
  if (el && !above && reading.since) reading.line.visited = true;
  const shows = above && !reading.line.visited;
  if (!shows && !reading.up) return;
  const button = wayUpOf(e);
  button.hidden = !shows;
  if (shows) button.textContent = `↑ ${unreadSays(reading.line.n)}`;
}

const watched = new Set();

function watch(e) {
  if (chats.has(e.scroll)) return;
  chats.set(e.scroll, e);
  watched.add(new WeakRef(e));
  if (typeof IntersectionObserver === "function") {
    onScreen ||= new IntersectionObserver((seen) => {
      for (const one of seen) turned(chats.get(one.target), one.isIntersecting);
    });
    onScreen.observe(e.scroll);
  }
  e.scroll.addEventListener("scroll", () => lookSoon(e), { passive: true });
}

function turned(e, shown) {
  if (!e) return;
  const reading = stateOf(e);
  if (reading.shown === shown) return;
  reading.shown = shown;
  cameOrWent(e);
}

function cameOrWent(e) {
  const reading = stateOf(e);
  const was = !!reading.since;
  const here = hereNow(e);
  if (was === here) return;
  if (here) lookSoon(e);
  if (reading.line || unreadOf(e, e.convRows || []).length) repaint(e);
}

function windowTurned() {
  for (const ref of watched) {
    const e = ref.deref();
    if (e) cameOrWent(e);
    else watched.delete(ref);
  }
}

function painted(e) {
  if (!cellOn() || e.mirror || !e.scroll?.clientHeight) return;
  paintWayUp(e);
  lookSoon(e);
}

function onUnread(then) {
  repaint = then;
}

loadRead();
window.addEventListener("focus", windowTurned);
window.addEventListener("blur", windowTurned);
document.addEventListener("visibilitychange", windowTurned);

export { onUnread, painted as unreadPainted, unreadBelow, unreadSays, withUnread };
