import { attachmentIcon, fileIconName } from "./attachment-icons.js";
import { mountPreview, openAttachmentPreview } from "./attachment-preview.js";
import { cellOn } from "./cell-on.js";
import { esc, phrase } from "./core.js";
import { mediaItem } from "./media-face.js";
import { knownFacts, learnFacts } from "./media-facts.js";
import { markedMedia, onOpenMedia } from "./media-open.js";
import { onPictureBeside, openShot } from "./picture-preview.js";
import { calmly } from "./pure-helpers.js";
import { kindedTabOn, openKindedTab, registerTabKind } from "./side-panel.js";

const KIND = "media";
const PREFIX = "media:";
const KEY = "view";
const STATE_KEY = "hive.media.beside";
const CHATS_KEPT = 40;
const FLY_MS = 420;
const FRAMES_TO_WAIT = 30;
const LAND = (t) => 1 - (1 - t) ** 3;

const TOGETHER = ".sv-attach, .sv-qitem, .sv-msg, .sv-user, .sv-tool";
const PIECES = "button.mc[data-path], .ms[data-path], a.md-shot[data-path], .ctx-chip[data-kind=image][data-path], img[data-path], .uatt[data-path], .att";

const shown = new Map();
const mounts = new WeakMap();
let kept = null;

function keptRows() {
  if (!kept) { try { kept = JSON.parse(localStorage.getItem(STATE_KEY)) || {}; } catch { kept = {}; } }
  return kept;
}

function keepRow(name, row) {
  const rows = keptRows();
  const items = row.items.filter((item) => item.path).map(({ path, name: said, where, size }) => ({ path, name: said, where, size }));
  delete rows[name];
  if (items.length) rows[name] = { items, at: Math.max(0, items.findIndex((item) => item.path === row.items[row.at].path)) };
  for (const old of Object.keys(rows).slice(0, -CHATS_KEPT)) delete rows[old];
  try { localStorage.setItem(STATE_KEY, JSON.stringify(rows)); } catch {}
}

function rowOf(name) {
  if (shown.has(name)) return shown.get(name);
  const row = keptRows()[name];
  if (!row?.items?.length) return null;
  shown.set(name, { items: row.items.map((one) => mediaItem(one.path, { ...one, seat: name })), at: Math.min(row.at || 0, row.items.length - 1), play: false });
  return shown.get(name);
}

const itemNow = (name) => {
  const row = rowOf(name);
  return row ? row.items[row.at] : null;
};

function itemOf(el, seat, where) {
  const marked = markedMedia(el);
  if (marked) return marked;
  return el.dataset.path ? mediaItem(el.dataset.path, { seat, where, name: el.dataset.name }) : null;
}

const same = (a, b) => (a.path && b.path ? a.path === b.path : !!a.blob && a.blob === b.blob);

const sameRow = (some, others) => some.length === others.length && some.every((one, at) => same(one, others[at]));

function around(el, item) {
  const group = el?.closest?.(TOGETHER);
  const found = group ? [...group.querySelectorAll(PIECES)].map((one) => itemOf(one, item.seat, item.where)).filter(Boolean) : [];
  const items = found.filter((one, at) => found.findIndex((other) => same(one, other)) === at);
  const at = items.findIndex((one) => same(one, item));
  return at < 0 ? { items: [item, ...items], at: 0 } : { items, at };
}

function askedOf(item, play) {
  const facts = knownFacts(item);
  return { fileName: item.name, size: item.size || facts?.size || 0, type: item.type || "", blob: item.blob || null, path: item.path, seat: item.seat, where: item.where, remove: item.remove || null, play, poster: facts?.poster || "" };
}

function stepsHtml(row) {
  if (row.items.length < 2) return "";
  const button = (act, icon, says) => `<button type="button" class="cp-pv-act" data-act="${act}" aria-label="${esc(says)}" title="${esc(says)}">${attachmentIcon(icon)}</button>`;
  return `<span class="mb-steps">${button("prev", "chevronLeft", phrase("Previous"))}<span class="mb-at">${row.at + 1}/${row.items.length}</span>${button("next", "chevronRight", phrase("Next"))}</span>`;
}

function restWhenHidden(pane, view) {
  const played = pane.querySelector("video, audio");
  if (!played || typeof IntersectionObserver !== "function") return;
  let seen = false;
  const watch = new IntersectionObserver((rows) => {
    if (!view.alive) return watch.disconnect();
    const there = rows.at(-1).isIntersecting;
    if (seen && !there) played.pause();
    seen ||= there;
  });
  watch.observe(played);
}

function paint(pane, s, key, render) {
  const row = rowOf(s.name);
  const item = row?.items[row.at];
  const had = mounts.get(pane);
  if (had && item && had.items === row.items && had.at === row.at) return;
  had?.view?.drop();
  mounts.delete(pane);
  if (!item) {
    pane.innerHTML = `<div class="mb"><p class="mb-none">${esc(phrase("Click a file in the chat to see it here."))}</p></div>`;
    return;
  }
  if (!pane.querySelector(":scope > .mb > .mb-hold")) {
    pane.innerHTML = '<div class="mb"><p class="mb-said" role="status"></p><div class="mb-hold"></div></div>';
  }
  const step = (by) => {
    row.at = (row.at + by + row.items.length) % row.items.length;
    row.play = true;
    keepRow(s.name, row);
    paint(pane, s, key, render);
    pane.querySelector(`[data-act="${by > 0 ? "next" : "prev"}"]`)?.focus({ preventScroll: true });
    render?.();
  };
  pane.hiveStep = step;
  const view = mountPreview(pane.querySelector(".mb-hold"), askedOf(item, row.play), { steps: () => stepsHtml(row), step });
  mounts.set(pane, { view, items: row.items, at: row.at });
  pane.querySelector(".mb-said").textContent = row.play ? phrase("{name} is open beside the chat", { name: item.name }) : "";
  row.play = false;
  view.ready.then(() => { if (view.alive) restWhenHidden(pane, view); });
  if (!view.size) learnFacts(item).then((facts) => {
    if (!view.alive || !facts.size) return;
    view.size = facts.size;
    const crumb = view.root.querySelector(".cp-pv-crumb");
    if (crumb && !crumb.querySelector(".cp-pv-size")) crumb.insertAdjacentHTML("beforeend", view.sizeHtml());
  });
}

function tabFace(key, s) {
  const item = s ? itemNow(s.name) : null;
  const label = item?.name || phrase("File");
  return { label, title: label, face: `<span class="sp-ti">${attachmentIcon(fileIconName(label, item?.kind))}</span>` };
}

const paneOf = (name) => document.querySelector(`.art.sp[data-name="${CSS.escape(name)}"] .sp-pane[data-surface="${KIND}"]`);

function keys(event, name) {
  const pane = paneOf(name);
  if (!pane?.contains(event.target) || event.shiftKey) return false;
  const row = event.key === "Enter" && event.target.closest(".cp-zip-list tr[data-path]");
  if (row) {
    row.click();
    return true;
  }
  if ((event.key !== "ArrowLeft" && event.key !== "ArrowRight") || event.target.closest("video, audio, table, pre, .cp-pv-media.full") || !(rowOf(name)?.items.length > 1)) return false;
  pane.hiveStep?.(event.key === "ArrowRight" ? 1 : -1);
  return true;
}

registerTabKind({ kind: KIND, prefix: PREFIX, tab: tabFace, paint, keys });

function fitted(box, width, height) {
  const scale = Math.min(box.width / width, box.height / height, 1e9);
  const w = width * scale;
  const h = height * scale;
  return { left: box.left + (box.width - w) / 2, top: box.top + (box.height - h) / 2, width: w, height: h };
}

function fly(from, name) {
  const picture = from?.matches?.("img") ? from : from?.querySelector?.("img");
  const start = picture?.getBoundingClientRect();
  if (!start?.width || !picture.naturalWidth || calmly() || document.hidden) return;
  const ghost = Object.assign(document.createElement("img"), { src: picture.currentSrc || picture.src, alt: "", className: "mb-ghost" });
  ghost.setAttribute("aria-hidden", "true");
  let began = 0;
  let waited = 0;
  let stage = null;
  const land = () => {
    ghost.remove();
    stage?.classList.remove("landing");
  };
  const step = (now) => {
    const at = paneOf(name)?.querySelector(".cp-pv-media:is(.video, .picture) > :is(video, img)");
    const box = at?.getBoundingClientRect();
    if (!box?.width || at.complete === false) {
      waited += 1;
      return waited > FRAMES_TO_WAIT ? land() : void requestAnimationFrame(step);
    }
    if (!stage) {
      stage = at.parentElement;
      stage.classList.add("landing");
      began = now;
      document.body.append(ghost);
    }
    const t = Math.min(1, (now - began) / FLY_MS);
    const to = fitted(box, picture.naturalWidth, picture.naturalHeight);
    for (const side of ["left", "top", "width", "height"]) ghost.style[side] = `${start[side] + (to[side] - start[side]) * LAND(t)}px`;
    if (t >= 1 || !stage.isConnected) return land();
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function openBeside(from, item) {
  const { items, at } = around(from, item);
  const name = item.seat;
  const row = { items, at, play: true };
  const now = shown.get(name);
  if (cellOn() && name && now && kindedTabOn(name, KIND, KEY) && same(now.items[now.at], item) && sameRow(now.items, items)) {
    paneOf(name)?.querySelector("video, audio")?.play?.()?.catch?.(() => {});
    return true;
  }
  if (cellOn() && name) {
    shown.set(name, row);
    if (openKindedTab(name, KIND, KEY)) {
      keepRow(name, row);
      fly(from, name);
      return true;
    }
    shown.delete(name);
  }
  if (item.kind === "image" && item.path) openShot(item.path, item.where, item.seat, items.filter((one) => one.kind === "image").map((one) => one.path), from);
  else openAttachmentPreview({ ...askedOf(item, true), origin: item.remove ? "draft" : "attachment" });
  return true;
}

onOpenMedia(openBeside);

onPictureBeside((el, path, where, name) => {
  if (!cellOn() || !name || el?.closest?.(".art.sp")) return false;
  return openBeside(el, mediaItem(path, { seat: name, where }));
});

export { openBeside };
