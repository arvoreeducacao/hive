import { esc, phrase, st } from "./core.js";
import { faceIcon, faceOfLink, parsed } from "./link-face.js";
import { TIP_DELAY, TIP_WARM } from "./seat-card-html.js";
import { recentPages } from "./web-pane-extras.js";

const CHIP = ".ctx-chip[data-link]";
const CARD_ID = "link-card";
const GAP = 8;
const EDGE = 8;
const LEAVE_MS = 110;
const MOVE_MS = 180;
const URL_SHOWN = 220;

const STATE_WORDS = { open: "still open", draft: "Draft", merged: "Merged", closed: "Closed" };

const held = { card: null, anchor: null, url: "", hint: "", timer: 0, closedAt: 0 };
const facts = new Map();

const asksServer = (face) => (face.service === "github" && !!face.kind && face.kind !== "file") || face.service === "named";

function prefetchLink(url) {
  const face = faceOfLink(url);
  if (!face || !asksServer(face) || !/^https:/i.test(url) || facts.has(url)) return facts.get(url)?.asked || null;
  const row = { said: null, asked: null };
  facts.set(url, row);
  row.asked = fetch(`/api/links/about?url=${encodeURIComponent(url)}`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((said) => {
      row.said = said || {};
      if (face.kind === "pr" && said?.state) (st.prSeen ||= new Map()).set(face.key, { state: said.state, title: said.title });
      if (!said?.title) setTimeout(() => facts.delete(url), 60_000);
      if (held.card && held.url === url) paintCard();
    });
  return row.asked;
}

function knownAbout(url, face) {
  const said = facts.get(url)?.said;
  if (face.kind === "pr") {
    const pr = (st.prs || []).find((one) => one.key === face.key) || st.prSeen?.get(face.key);
    if (pr?.title) return { title: pr.title, state: pr.state || said?.state || "" };
  }
  if (face.thread) {
    const thread = (st.threads || []).find((one) => one.key === face.thread);
    if (thread) return { title: String(thread.ask || "").replace(/\s+/g, " ").trim(), place: thread.channel ? `#${String(thread.channel).replace(/^#/, "")}` : "" };
  }
  if (said?.title) return said;
  const page = recentPages().find((one) => one.url === url);
  return { title: page?.title || face.title || "", state: said?.state || "", waits: asksServer(face) && !facts.get(url)?.said && /^https:/i.test(url) };
}

function urlLines(url) {
  const at = parsed(url);
  const host = at?.host || "";
  const from = host ? url.toLowerCase().indexOf(host.toLowerCase()) : -1;
  if (from < 0) return esc(url.slice(0, URL_SHOWN));
  const rest = url.slice(from + host.length);
  return `${/^http:/i.test(url) ? "http://" : ""}<b>${esc(host)}</b>${esc(rest === "/" ? "" : rest.slice(0, URL_SHOWN))}${rest.length > URL_SHOWN ? "…" : ""}`;
}

function cardHtml(url, hint = "") {
  const face = faceOfLink(url);
  const about = knownAbout(url, face);
  const state = STATE_WORDS[about.state] ? `<span class="lc-state" data-state="${about.state}">${esc(phrase(STATE_WORDS[about.state]))}</span>` : "";
  const place = about.place || face.place || "";
  const title = about.title
    ? `<p class="lc-title">${esc(about.title)}</p>`
    : about.waits ? `<p class="lc-title lc-waits" aria-hidden="true"><i></i><i></i></p>` : "";
  const foot = hint ? `<p class="lc-hint">${esc(hint)}</p>` : "";
  if (face.service === "site" && !title) return `<div class="lc-bare">${faceIcon(face)}<p class="lc-url">${urlLines(url)}</p></div>${foot}`;
  return `<div class="lc-head">${faceIcon(face)}<span class="lc-name">${esc(face.name)}</span>${place ? `<span class="lc-place">${esc(place)}</span>` : ""}${state}</div>${title}<p class="lc-url">${urlLines(url)}</p>${foot}`;
}

function place(card, anchor) {
  const box = anchor.getClientRects()[0] || anchor.getBoundingClientRect();
  const wide = document.documentElement.clientWidth || innerWidth || 0;
  const tall = document.documentElement.clientHeight || innerHeight || 0;
  const over = box.top - GAP - EDGE >= card.offsetHeight;
  const left = Math.round(Math.max(EDGE, Math.min(box.left - 4, wide - card.offsetWidth - EDGE)));
  card.dataset.side = over ? "over" : "under";
  card.style.left = `${left}px`;
  card.style.top = over ? "auto" : `${Math.round(box.bottom + GAP)}px`;
  card.style.bottom = over ? `${Math.round(tall - box.top + GAP)}px` : "auto";
  card.style.setProperty("--from", `${Math.round(box.left + box.width / 2 - left)}px`);
}

function paintCard() {
  held.card.innerHTML = cardHtml(held.url, held.hint);
  place(held.card, held.anchor);
}

const calm = () => document.body.classList.contains("no-motion") || matchMedia("(prefers-reduced-motion: reduce)").matches;

function showCard() {
  held.timer = 0;
  if (!held.anchor?.isConnected) return void hideLinkCard();
  const from = held.card?.getBoundingClientRect();
  if (!held.card) {
    held.card = document.createElement("div");
    held.card.id = CARD_ID;
    held.card.className = "link-card";
    held.card.setAttribute("role", "tooltip");
    document.body.append(held.card);
  }
  paintCard();
  if (held.anchor.matches(CHIP)) held.anchor.setAttribute("aria-describedby", CARD_ID);
  if (!from || calm()) return;
  const to = held.card.getBoundingClientRect();
  held.card.animate?.([{ transform: `translate(${from.left - to.left}px, ${from.bottom - to.bottom}px)` }, { transform: "none" }], { duration: MOVE_MS, easing: "cubic-bezier(.2, .8, .2, 1)" });
}

function hideLinkCard() {
  clearTimeout(held.timer);
  held.timer = 0;
  const { card, anchor } = held;
  anchor?.removeAttribute("aria-describedby");
  held.card = held.anchor = null;
  held.url = "";
  if (!card) return false;
  held.closedAt = Date.now();
  card.removeAttribute("id");
  card.setAttribute("aria-hidden", "true");
  card.classList.add("leaving");
  setTimeout(() => card.remove(), calm() ? 0 : LEAVE_MS);
  return true;
}

function armLinkCard({ anchor, url, hint = "" }) {
  clearTimeout(held.timer);
  if (held.card && held.url === url && held.anchor === anchor) return;
  const warm = !!held.card || Date.now() - held.closedAt < TIP_WARM;
  held.anchor?.removeAttribute("aria-describedby");
  Object.assign(held, { anchor, url, hint });
  prefetchLink(url);
  held.timer = setTimeout(showCard, warm ? 0 : TIP_DELAY * 0.6);
}

const chipOf = (target) => target?.closest?.(CHIP) || null;

function armChip(chip) {
  chip.removeAttribute("title");
  armLinkCard({ anchor: chip, url: chip.dataset.link });
}

if (typeof document !== "undefined") {
  document.addEventListener("mouseover", (ev) => {
    const chip = chipOf(ev.target);
    if (chip && chip !== held.anchor) armChip(chip);
  }, true);
  document.addEventListener("mouseout", (ev) => {
    const chip = chipOf(ev.target);
    if (chip && chip === held.anchor && !chip.contains(ev.relatedTarget)) hideLinkCard();
  }, true);
  document.addEventListener("focusin", (ev) => {
    const chip = chipOf(ev.target);
    if (chip && chip === ev.target && chip.matches(":focus-visible")) armChip(chip);
  }, true);
  document.addEventListener("focusout", (ev) => { if (held.anchor && ev.target === held.anchor) hideLinkCard(); }, true);
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || !held.card || !chipOf(ev.target)) return;
    ev.preventDefault();
    ev.stopPropagation();
    hideLinkCard();
  }, true);
  document.addEventListener("pointerdown", hideLinkCard, true);
  document.addEventListener("scroll", () => { if (held.anchor) hideLinkCard(); }, { capture: true, passive: true });
}

export { armLinkCard, cardHtml, hideLinkCard, prefetchLink };
