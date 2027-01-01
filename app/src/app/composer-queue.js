import { cellOn } from "./cell-on.js";
import { wireLinks } from "./chat-and-panes.js";
import { IS_MAC, esc, phrase } from "./core.js";
import { composerIcon } from "./composer-icons.js";
import { refuseTooLong } from "./composer-length.js";
import { canSteer, onComposerMode, paintComposer } from "./composer-modes.js";
import { wordsWithPills } from "./link-pills.js";
import { minisHtml, wireMedia } from "./media-card.js";
import { mediaName, splitMedia } from "./media-face.js";
import { foldPastes, pasteLines } from "./pasted-text.js";
import { splitPeerHandle } from "./pure-helpers.js";

const QUEUE_VISIBLE_ROWS = 3;

const keysOf = (mac, other) => (IS_MAC ? mac : other);

function queuePreview(text, images) {
  const plain = foldPastes(String(text || ""), (words) => `[Pasted text +${pasteLines(words)} lines]`);
  return (images ? plain.replace(/\[Image #\d+\] ?/g, "") : plain).trim();
}

const userRows = (e) => (e.queuedEls || []).filter((el) => !el.dataset.system);

function rowSignature(e, item, at, total) {
  return JSON.stringify([item.dataset.text, item.dataset.images, item.dataset.route || "", item.dataset.routeTip || "", e.editing?.item === item, at, total, !!e.turnOpen, !!e.ask, canSteer(e), phrase("Send now")]);
}

function fillQueueRow(e, item, at, total) {
  const sig = rowSignature(e, item, at, total);
  if (item.dataset.sig === sig) return;
  item.dataset.sig = sig;
  const images = JSON.parse(item.dataset.images || "[]");
  const quotes = JSON.parse(item.dataset.quotes || "[]");
  item.className = "sv-qitem cp-q";
  const editing = e.editing?.item === item;
  const routeState = editing ? "" : (item.dataset.route || "");
  const routeTip = item.dataset.routeTip || "";
  const routeBadge = routeState === "checking"
    ? `<span class="cp-q-route checking" title="${esc(phrase("Checking whether this fits the active turn"))}">${composerIcon("sparkles")}<span>${esc(phrase("Checking fit…"))}</span></span>`
    : routeState === "queued"
      ? `<span class="cp-q-route queued" title="${esc(routeTip || phrase("Kept in queue for the next turn"))}"><span>${esc(phrase("Next turn"))}</span></span>`
      : "";
  const files = cellOn() ? splitMedia(splitPeerHandle(item.dataset.text || "").body) : { paths: [], text: splitPeerHandle(item.dataset.text || "").body };
  const thumbs = cellOn() ? minisHtml([...files.paths, ...images], e) : images.map((path) => `<span class="cp-q-thumb"><img alt="${esc(path.split("/").pop())}" src="/api/image?path=${encodeURIComponent(path)}&where=${e.where}&name=${encodeURIComponent(e.name)}"></span>`).join("");
  const text = queuePreview(files.text, images.length);
  const nowTip = !e.turnOpen ? phrase("Start a turn with this message") : canSteer(e) ? phrase("Send into the current turn") : phrase("Skip compaction and send this message");
  const firstKeys = at === 0 ? ` (${keysOf("⌘⇧↵", "Ctrl+Shift+Enter")})` : "";
  const lastKeys = at === total - 1 ? ` (${keysOf("⌥↑", "Alt+↑")})` : "";
  const blocked = e.ask ? phrase("Answer the question to edit queued messages") : "";
  const acts = editing
    ? `<span class="cp-q-editing">${esc(phrase("Editing in the composer"))}</span><button type="button" class="cp-q-btn" data-act="q-cancel" aria-label="${esc(phrase("Cancel editing queued message"))}">${esc(phrase("Cancel"))}</button>`
    : `${routeBadge}<button type="button" class="cp-q-btn cp-q-icon cp-q-now" data-act="q-now" aria-label="${esc(phrase("Send now"))}" title="${esc(`${phrase("Send now")} · ${nowTip}${firstKeys}`)}">${composerIcon("arrowUp")}</button>`
      + `<button type="button" class="cp-q-btn cp-q-icon" data-act="q-edit" aria-label="${esc(phrase("Edit queued message"))}" title="${esc(blocked || phrase("Edit in the composer") + lastKeys)}"${blocked ? " disabled" : ""}>${composerIcon("pencil")}</button>`
      + `<button type="button" class="cp-q-btn cp-q-icon" data-act="q-drop" aria-label="${esc(phrase("Remove queued message"))}" title="${esc(phrase("Remove from queue"))}">${composerIcon("x")}</button>`;
  item.setAttribute("aria-label", phrase("Queued message {n} of {total}, not sent", { n: at + 1, total }));
  const bubbleClass = `cp-q-bubble${editing ? " editing" : ""}${routeState === "checking" ? " checking" : ""}`;
  const grip = editing || total < 2 || blocked ? "" : `<button type="button" class="cp-q-grip" data-act="q-move" aria-label="${esc(phrase("Move queued message"))}" title="${esc(phrase("Drag to change the order"))}">${composerIcon("grip")}</button>`;
  item.innerHTML = `${grip}<div class="${bubbleClass}">${thumbs ? `<span class="cp-q-thumbs">${thumbs}</span>` : ""}<p class="cp-q-text"></p></div><div class="cp-q-acts">${acts}</div>`;
  const said = item.querySelector(".cp-q-text");
  said.textContent = text || quotes.map((one) => `“${one.said}”`).join(" ") || files.paths.map(mediaName).join(", ");
  if (text && cellOn()) {
    said.innerHTML = wordsWithPills(text);
    wireLinks(e.name, said);
  }
  said.classList.toggle("cp-q-quoted", !text && !!quotes.length);
  if (!said.textContent) said.remove();
  wireMedia(e, item);
}

function wireQueue(e, tray) {
  if (tray.dataset.wired) return;
  tray.dataset.wired = "1";
  tray.addEventListener("pointerdown", (ev) => {
    if (ev.target.closest(".cp-q-btn, .cp-q-more, .cp-q-grip")) ev.preventDefault();
    const grip = ev.button === 0 && ev.target.closest(".cp-q-grip");
    if (grip) dragQueued(e, grip.closest(".sv-qitem"), ev);
  });
  tray.addEventListener("keydown", (ev) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[ev.key];
    const item = step && ev.target.closest?.(".cp-q-grip")?.closest(".sv-qitem");
    if (!item) return;
    ev.preventDefault();
    ev.stopPropagation();
    const at = userRows(e).indexOf(item) + step;
    moveQueued(e, item, at).then((moved) => moved && userRows(e)[at]?.querySelector(".cp-q-grip")?.focus());
  });
  tray.addEventListener("click", (ev) => {
    if (ev.target.closest(".cp-q-more")) {
      e.queueAll = !e.queueAll;
      return paintQueue(e);
    }
    const hit = ev.target.closest(".cp-q-btn[data-act]");
    const item = hit?.closest(".sv-qitem");
    if (!hit || !item || hit.disabled) return;
    const act = hit.dataset.act;
    if (act === "q-now") return e.box?.sendNow(item);
    if (act === "q-edit") return beginEdit(e, item);
    if (act === "q-cancel") return cancelEdit(e, true);
    if (act === "q-drop") return e.box?.remove(item);
  });
}

function paintQueue(e) {
  const tray = e.host?.querySelector(".sv-queue");
  if (!tray) return;
  wireQueue(e, tray);
  const held = (e.queuedEls || []).filter((el) => el.parentElement === tray);
  if (e.editing && !held.includes(e.editing.item)) editLeft(e);
  const rows = held.filter((el) => !el.dataset.system);
  const gripped = rows.indexOf(document.activeElement?.closest?.(".cp-q-grip") && document.activeElement.closest(".sv-qitem"));
  rows.forEach((item, at) => fillQueueRow(e, item, at, rows.length));
  if (gripped >= 0) rows[gripped].querySelector(".cp-q-grip")?.focus();
  if ([...tray.children].filter((el) => held.includes(el)).some((el, at) => el !== held[at])) for (const item of held) tray.append(item);
  const folds = held.length > QUEUE_VISIBLE_ROWS;
  held.forEach((item, at) => { item.hidden = folds && !e.queueAll && at >= QUEUE_VISIBLE_ROWS - 1 && item !== e.editing?.item; });
  let more = tray.querySelector(":scope > .cp-q-more");
  if (!folds) more?.remove();
  else {
    if (!more) {
      more = document.createElement("button");
      more.type = "button";
      more.className = "cp-q-more";
    }
    tray.append(more);
    more.setAttribute("aria-expanded", String(!!e.queueAll));
    more.innerHTML = `<span>${esc(e.queueAll ? phrase("Show fewer") : phrase("Show all {n} queued", { n: held.length }))}</span>${composerIcon("chevronDown", e.queueAll ? "up" : "")}`;
  }
  tray.classList.toggle("on", held.length > 0);
}

const heldSaid = (item) => ({ text: item.dataset.text || "", images: JSON.parse(item.dataset.images || "[]"), quotes: JSON.parse(item.dataset.quotes || "[]") });

async function moveQueued(e, item, to) {
  const rows = userRows(e);
  const from = rows.indexOf(item);
  if (from < 0 || to < 0 || to >= rows.length || from === to || !e.box || e.editing || e.moving) return false;
  e.moving = true;
  try {
    const { refused, lost } = await walkQueued(rows.map(heldSaid), from, to, (at, said) => e.box.resay(rows[at], said, { route: false }));
    if (lost) e.box.merge({ text: lost.text, images: lost.images.map((path, at) => [at + 1, path]) });
    if (refused) e.box.warn(refused.error || phrase("The chat did not take the message"));
    return !refused;
  } finally {
    e.moving = false;
    paintQueue(e);
  }
}

async function walkQueued(held, from, to, write) {
  const way = Math.sign(to - from);
  for (let at = from; ; at += way) {
    const answer = await write(at, at === to ? held[from] : held[at + way]);
    if (answer?.ok && at === to) return {};
    if (answer?.ok) continue;
    const refused = answer || {};
    if (at === from) return { refused };
    const back = await write(at - way, held[from]);
    return back?.ok ? { refused } : { refused, lost: held[from] };
  }
}

function dragQueued(e, item, down) {
  const rows = userRows(e).filter((one) => !one.hidden);
  const from = rows.indexOf(item);
  if (from < 0 || rows.length < 2 || e.moving) return;
  const boxes = rows.map((one) => one.getBoundingClientRect());
  const step = boxes[1].top - boxes[0].top;
  let to = from;
  item.classList.add("moving");
  const move = (ev) => {
    const by = Math.max(boxes[0].top - boxes[from].top, Math.min(boxes.at(-1).top - boxes[from].top, ev.clientY - down.clientY));
    to = Math.max(0, Math.min(rows.length - 1, from + Math.round(by / step)));
    item.style.transform = `translateY(${by}px)`;
    rows.forEach((one, at) => {
      if (one === item) return;
      const shift = at > from && at <= to ? -step : at < from && at >= to ? step : 0;
      one.style.transform = shift ? `translateY(${shift}px)` : "";
    });
  };
  const stop = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
    window.removeEventListener("pointercancel", stop);
    item.classList.remove("moving");
    for (const one of rows) one.style.transform = "";
    if (to !== from) moveQueued(e, item, to);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", stop);
  window.addEventListener("pointercancel", stop);
}

function beginEdit(e, item) {
  if (!e.box || e.ask) return false;
  if (e.editing?.item === item) return true;
  if (e.editing) cancelEdit(e);
  e.editing = { item, saved: null, start: null, busy: false };
  e.holding = true;
  e.editing.saved = e.box.snapshot();
  e.box.restore({ text: "" });
  e.box.putBack(item);
  e.editing.start = e.box.snapshot();
  e.holding = false;
  paintQueue(e);
  paintComposer(e);
  e.box.textarea.focus();
  return true;
}

function giveBack(e, editing, keep = null) {
  if (!e.box || !editing?.saved) return;
  e.holding = true;
  e.box.restore(keep || editing.saved);
  e.holding = false;
}

function cancelEdit(e, focus = false) {
  const editing = e.editing;
  if (!editing) return;
  e.editing = null;
  giveBack(e, editing);
  paintQueue(e);
  paintComposer(e);
  if (focus) e.box?.textarea.focus();
}

function editLeft(e) {
  const editing = e.editing;
  e.editing = null;
  if (!editing?.saved || !e.box) return paintComposer(e);
  const now = e.box.snapshot();
  const changed = JSON.stringify(now) !== JSON.stringify(editing.start);
  const waiting = !!(editing.saved.text?.trim() || editing.saved.images?.length || editing.saved.quotes?.length);
  giveBack(e, editing, changed && !waiting ? now : null);
  paintComposer(e);
}

function updateEdit(e) {
  const editing = e.editing;
  if (!editing || editing.busy || !e.box) return;
  const out = e.box.outgoing();
  if (out.error) return void e.box.warn(out.error);
  if (!out.text && !out.images.length) return;
  if (refuseTooLong(e.host, out.text)) return;
  editing.busy = true;
  e.sending = true;
  paintComposer(e);
  e.box.resay(editing.item, out).then((r) => {
    editing.busy = false;
    e.sending = false;
    if (e.editing !== editing) return paintComposer(e);
    if (!r?.ok) {
      paintComposer(e);
      if (r?.gone) return editLeft(e);
      return void e.box.warn(r?.error || phrase("The chat did not take the message"));
    }
    cancelEdit(e, true);
  });
}

function editLatest(e) {
  if (e.ask || e.editing) return false;
  const last = userRows(e).at(-1);
  if (!last) return false;
  e.queueAll = true;
  return beginEdit(e, last);
}

function sendFirstQueued(e) {
  const first = userRows(e)[0];
  if (!first) return false;
  e.box?.sendNow(first);
  return true;
}

function editingBanner() {
  return `<section class="cp-ban"><div class="cp-brow"><span class="cp-bi">${composerIcon("pencil")}</span><span class="cp-bc"><span class="cp-bmuted">${esc(phrase("Editing queued message"))}</span></span><span class="cp-ba"><button type="button" class="cp-bbtn" data-act="edit-cancel">${esc(phrase("Cancel"))}</button></span></div></section>`;
}

onComposerMode({
  before(e, mode) {
    if (!e.holding && e.editing && mode !== "edit") cancelEdit(e);
  },
  repaint: paintQueue
});

export { QUEUE_VISIBLE_ROWS, beginEdit, cancelEdit, editLatest, editingBanner, moveQueued, paintQueue, queuePreview, sendFirstQueued, updateEdit, userRows, walkQueued };
