import { cellOn } from "./cell-on.js";
import { svRevealBlock } from "./chat-stretches.js";
import { svConvElements, svConvShown } from "./conversation-model.js";
import { phrase } from "./core.js";
import { fromThePerson } from "./message-changes.js";
import { calmly } from "./pure-helpers.js";

const MINIMAP_MIN_ITEMS = 2;

const MINIMAP_SPACING = 8;

const MINIMAP_PERSISTENT_GUTTER = 48;

const MINIMAP_HIT_LEFT = 12;

const MINIMAP_HIT_MAX = 40;

const MINIMAP_NAV_REACH = 14;

const MINIMAP_VIEW_OFFSET = 24;

const PREVIEW_CAP = 1500;

const PREVIEW_BREAKS = "address, article, aside, blockquote, br, dd, details, div, dl, dt, figcaption, figure, footer, h1, h2, h3, h4, h5, h6, header, hr, li, main, nav, ol, p, pre, section, summary, table, tbody, td, th, thead, tr, ul";

function minimapItems(blocks, onlyThePerson = false) {
  const items = [];
  for (const block of blocks) {
    if (block.kind === "bubble" && onlyThePerson && !fromThePerson(block)) continue;
    if (block.kind === "bubble") items.push({ key: block.key, user: block, answer: null });
    else if (block.kind === "said" && items.length) items.at(-1).answer = block;
  }
  return items;
}

const railHeight = (count) => `min(${Math.max(1, (count - 1) * MINIMAP_SPACING)}px, calc(100vh - 18rem))`;

const topPercent = (index, count) => (count <= 1 ? 0 : (Math.max(0, Math.min(index, count - 1)) / (count - 1)) * 100);

function indexFromPointer({ count, top, height, y }) {
  if (count <= 0 || height <= 0) return null;
  if (count === 1) return 0;
  const progress = Math.max(0, Math.min(1, (y - top) / height));
  return Math.max(0, Math.min(count - 1, Math.round(progress * (count - 1))));
}

const hitWidth = (gutter) => Math.max(0, Math.min(MINIMAP_HIT_MAX, Math.floor(gutter) - MINIMAP_HIT_LEFT));

const previewText = new WeakMap();

const refreshers = new WeakMap();

function plainText(block) {
  if (!block) return null;
  const html = block.kind === "bubble" ? block.body || "" : (block.parts || []).join("").slice(0, PREVIEW_CAP * 4);
  const held = previewText.get(block);
  if (held?.html === html) return held.text;
  const hold = document.createElement("template");
  hold.innerHTML = html;
  for (const one of hold.content.querySelectorAll("button, svg")) one.remove();
  for (const one of hold.content.querySelectorAll(PREVIEW_BREAKS)) one.after(" ");
  const text = hold.content.textContent.slice(0, PREVIEW_CAP).replace(/\s+/g, " ").trim() || null;
  previewText.set(block, { html, text });
  return text;
}

function paintedRows(e) {
  const els = svConvElements(e);
  const rows = new Map();
  for (const block of svConvShown(e.conv)) {
    if (block.kind !== "bubble") continue;
    const el = els.get(block.key);
    if (el) rows.set(block.key, el);
  }
  return rows;
}

function readingIndex(items, rows, view) {
  let before = null;
  for (const [index, item] of items.entries()) {
    const el = rows.get(item.key);
    const box = el?.getBoundingClientRect();
    if (box && box.bottom > view.top) return box.top < view.bottom ? index : before;
    before = index;
  }
  return before;
}

function jumpTo(e, item) {
  const revealed = svRevealBlock(e, item.key);
  const el = paintedRows(e).get(item.key);
  if (!el) return;
  const top = el.getBoundingClientRect().top - e.scroll.getBoundingClientRect().top + e.scroll.scrollTop - MINIMAP_VIEW_OFFSET;
  e.atBottom = false;
  e.scroll.scrollTo({ top, behavior: revealed || calmly() ? "auto" : "smooth" });
}

const glyph = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

function whenButtonsUp(then) {
  const check = (ev) => {
    if (ev.buttons !== 0) return;
    stop();
    then();
  };
  const stop = () => {
    window.removeEventListener("mouseup", check);
    window.removeEventListener("mousemove", check);
  };
  window.addEventListener("mouseup", check);
  window.addEventListener("mousemove", check);
}

function mountMinimap(e) {
  const box = document.createElement("div");
  box.className = "sv-minimap";
  box.innerHTML = `<div class="sv-mm-rail">`
    + `<span class="sv-mm-nav prev"><button type="button">${glyph("m18 15-6-6-6 6")}</button></span>`
    + `<button type="button" class="sv-mm-hit"><span class="sv-mm-line"></span><span class="sv-mm-strips"></span>`
    + `<span class="sv-mm-preview" data-minimap-preview hidden><span class="sv-mm-card"><span class="sv-mm-ask"></span><span class="sv-mm-answer"></span></span></span></button>`
    + `<span class="sv-mm-nav next"><button type="button">${glyph("m6 9 6 6 6-6")}</button></span></div>`;
  const rail = box.querySelector(".sv-mm-rail");
  const hit = box.querySelector(".sv-mm-hit");
  const strips = box.querySelector(".sv-mm-strips");
  const preview = box.querySelector(".sv-mm-preview");
  const ask = box.querySelector(".sv-mm-ask");
  const answer = box.querySelector(".sv-mm-answer");
  const prev = box.querySelector(".sv-mm-nav.prev button");
  const next = box.querySelector(".sv-mm-nav.next button");
  for (const [button, label] of [[prev, phrase("Previous turn")], [next, phrase("Next turn")]]) {
    button.title = label;
    button.setAttribute("aria-label", label);
  }
  const state = { items: [], keys: "", active: null, current: null, width: 0, pressed: false, passing: false, frame: 0 };

  const paintActive = () => {
    const { items, active } = state;
    const shown = active !== null && active < items.length ? items[active] : null;
    strips.childNodes.forEach((strip, index) => {
      strip.dataset.near = shown ? String(Math.min(3, Math.abs(index - active))) : "";
    });
    hit.setAttribute("aria-label", phrase("Jump to message: {text}", { text: plainText(shown?.user) || phrase("User message") }));
    rail.style.width = shown ? "22rem" : `${state.width}px`;
    preview.hidden = !shown;
    if (!shown) return;
    ask.textContent = plainText(shown.user) || phrase("User message");
    const said = plainText(shown.answer);
    answer.textContent = said || "";
    answer.hidden = !said;
    preview.style.top = `${topPercent(active, items.length)}%`;
    preview.style.transform = `translateY(${active === 0 ? "0%" : active === items.length - 1 ? "-100%" : "-50%"})`;
  };

  const setActive = (index) => {
    if (state.active === index) return;
    state.active = index;
    paintActive();
  };

  const paintItems = () => {
    const items = minimapItems(e.conv.blocks, cellOn());
    const keys = items.map((one) => one.key).join(" ");
    state.items = items;
    box.hidden = items.length < MINIMAP_MIN_ITEMS;
    if (keys === state.keys) return;
    state.keys = keys;
    strips.replaceChildren(...items.map((item, index) => {
      const strip = document.createElement("span");
      strip.className = "sv-mm-strip";
      strip.dataset.inView = "false";
      strip.style.top = `${topPercent(index, items.length)}%`;
      strip.append(document.createElement("i"));
      return strip;
    }));
    rail.style.height = railHeight(items.length);
    if (state.active !== null && state.active >= items.length) state.active = null;
    paintActive();
  };

  const paintView = () => {
    const rows = paintedRows(e);
    const view = e.scroll.getBoundingClientRect();
    state.items.forEach((item, index) => {
      const el = rows.get(item.key);
      const boxOf = el?.getBoundingClientRect();
      const seen = boxOf && boxOf.bottom > view.top && boxOf.top < view.bottom ? "true" : "false";
      const strip = strips.childNodes[index];
      if (strip && strip.dataset.inView !== seen) strip.dataset.inView = seen;
    });
    state.current = readingIndex(state.items, rows, view);
    prev.disabled = state.current === null || state.current <= 0;
    next.disabled = state.current === null || state.current >= state.items.length - 1;
  };

  const measure = () => {
    const gutter = parseFloat(getComputedStyle(e.scroll).paddingLeft) || 0;
    state.width = hitWidth(gutter);
    box.dataset.gutter = gutter >= MINIMAP_PERSISTENT_GUTTER ? "persistent" : "hover";
    rail.classList.toggle("live", state.width > 0 && !state.passing);
    box.classList.toggle("navigable", state.width >= MINIMAP_NAV_REACH && !state.passing);
    paintActive();
  };

  const refresh = () => {
    if (state.frame) return;
    state.frame = requestAnimationFrame(() => {
      state.frame = 0;
      if (!e.conv) return;
      paintItems();
      paintView();
    });
  };

  const pointerIndex = (ev) => {
    const at = hit.getBoundingClientRect();
    return indexFromPointer({ count: state.items.length, top: at.top, height: at.height, y: ev.clientY });
  };

  const choose = (item) => { if (item) jumpTo(e, item); };

  const onWheel = (ev) => {
    if (ev.defaultPrevented || ev.ctrlKey || ev.deltaY === 0) return;
    ev.preventDefault();
    const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? e.scroll.clientHeight : 1;
    e.scroll.scrollBy({ top: ev.deltaY * unit });
  };

  rail.addEventListener("mousedown", () => {
    if (state.pressed) return;
    state.pressed = true;
    whenButtonsUp(() => { state.pressed = false; });
  });
  rail.addEventListener("mousemove", (ev) => {
    if (ev.buttons === 0 || state.pressed || state.passing) return;
    state.passing = true;
    measure();
    whenButtonsUp(() => { state.passing = false; measure(); });
  });
  hit.addEventListener("mousemove", (ev) => {
    if (ev.buttons !== 0 && !state.pressed) return;
    setActive(pointerIndex(ev));
  });
  hit.addEventListener("mouseleave", () => setActive(null));
  hit.addEventListener("mousedown", (ev) => { if (!ev.target.closest("[data-minimap-preview]")) ev.preventDefault(); });
  hit.addEventListener("click", (ev) => {
    if (ev.target.closest("[data-minimap-preview]")) return;
    const index = pointerIndex(ev);
    choose(index === null ? null : state.items[index]);
    hit.blur();
  });
  hit.addEventListener("focus", () => setActive(state.active ?? state.current ?? 0));
  hit.addEventListener("blur", () => setActive(null));
  hit.addEventListener("keydown", (ev) => {
    const last = state.items.length - 1;
    const moves = { ArrowDown: (state.active ?? 0) + 1, ArrowUp: (state.active ?? 0) - 1, Home: 0, End: last };
    if (ev.key in moves) {
      ev.preventDefault();
      ev.stopPropagation();
      setActive(Math.max(0, Math.min(last, moves[ev.key])));
    } else if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      ev.stopPropagation();
      choose(state.items[state.active]);
    }
  });
  preview.addEventListener("mousemove", (ev) => ev.stopPropagation());
  prev.addEventListener("click", () => choose(state.items[state.current - 1]));
  next.addEventListener("click", () => choose(state.items[state.current + 1]));
  box.addEventListener("wheel", onWheel, { passive: false });
  e.scroll.addEventListener("scroll", refresh, { passive: true });
  new MutationObserver(refresh).observe(e.scroll, { childList: true });
  new ResizeObserver(() => { measure(); refresh(); }).observe(e.scroll);
  e.host.append(box);
  refreshers.set(box, refresh);
  measure();
  refresh();
  return { refresh, box };
}

document.addEventListener("hive:look", () => {
  for (const box of document.querySelectorAll(".sv-minimap")) refreshers.get(box)?.();
});

export { hitWidth, indexFromPointer, minimapItems, mountMinimap, plainText, railHeight, readingIndex, topPercent };
