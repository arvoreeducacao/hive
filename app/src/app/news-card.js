import { cellOn } from "./cell-on.js";
import { $, phrase, solidMounts, st } from "./core.js";
import { hoverCard } from "./hover-card.js";
import { applyUpdate, closeRelnotes, notesIn, openRelnotes, versionOf } from "./tour.js";

const SEEN_KEY = "hive.newsSeen";
const SEEN_KEPT = 80;
const SEEN_AFTER_MS = 1500;

const card = { view: null, shown: [], arrived: false, byKeys: false, sees: 0 };

const hover = hoverCard({ shown: () => !$("relnotes").hidden, open: () => openRelnotes(), close: () => closeRelnotes(), stays: () => !!st.updating || !!st.held });

const inWords = (said) => said?.[st.language] || said?.en || "";

function seenNews() {
  try {
    const read = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
    return Array.isArray(read) ? read : [];
  } catch {
    return [];
  }
}

function markSeen(slugs) {
  const seen = seenNews();
  const fresh = slugs.filter((slug) => slug && !seen.includes(slug));
  if (!fresh.length) return;
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, ...fresh].slice(-SEEN_KEPT))); } catch {}
}

const newsArrived = () => st.updateState?.mine?.news || [];

function newsWaiting() {
  const seen = seenNews();
  return newsArrived().filter((one) => !seen.includes(one.slug));
}

const updateWaits = () => (st.updateState?.behind || 0) > 0 || !!st.held || !!st.updating;

const newsHoldsOpen = () => cellOn() && card.arrived && !$("relnotes").hidden;

const askedStill = () => document.body.classList.contains("no-motion");

const escaped = (text) => String(text).replace(/[&<>"]/g, (one) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[one]);

const drawingOf = (item) => String(item.scene || "").replace(/\{\{(\w+)\}\}/g, (_, key) => escaped(inWords(item.words?.[key])));

function slidesOf(items) {
  return items.map((one) => ({ key: one.slug, title: inWords(one.title), text: inWords(one.text), scene: drawingOf(one) }));
}

function plainSlide(d) {
  const many = d.behind || notesIn(d).length;
  return { key: "plain", title: phrase("A new version of the Hive"), text: many === 1 ? phrase("One improvement since yours.") : phrase("{n} improvements since yours.", { n: many }), scene: "" };
}

function moreSaid(n) {
  if (!n) return "";
  return n === 1 ? phrase("1 more improvement") : phrase("{n} more improvements", { n });
}

function newsCardModel(said, open = true) {
  const d = st.updateState || {};
  const items = card.arrived ? newsArrived().filter((one) => card.shown.includes(one.slug)) : d.news || [];
  const told = new Set(items.map((one) => one.pr).filter(Boolean));
  const rest = card.arrived ? [] : notesIn(d).filter((note) => !told.has(note.pr)).map((note, at) => ({ key: `${at}:${note.text}`, text: note.text }));
  const slides = slidesOf(items);
  const mine = d.mine || {};
  const about = card.arrived ? [versionOf(mine.tag, mine.number)] : [said.ver, said.size];
  return {
    key: "news-card",
    open,
    still: askedStill(),
    slides: slides.length ? slides : [plainSlide(d)],
    plain: !slides.length,
    rest,
    more: slides.length ? moreSaid(rest.length) : "",
    news: phrase("News"),
    why: card.arrived ? null : said.why,
    go: card.arrived ? phrase("Got it") : said.go,
    busy: !card.arrived && said.busy,
    share: !card.arrived && said.busy && st.updateWork?.step === "downloading" ? Number(st.updateWork.share) || 0 : 0,
    how: card.arrived ? phrase("Already in your Hive.") : said.sub,
    about: about.filter(Boolean).join(" · ")
  };
}

let saidLast = null;

function paintNews(said = saidLast) {
  saidLast = said;
  if (!cellOn() || !card.view || !said) return;
  card.view.show(newsCardModel(said, !$("relnotes").hidden));
}

function newsOpens({ all = false } = {}) {
  if (!cellOn()) return;
  hover.rest();
  card.arrived = !updateWaits();
  if (card.arrived) {
    const waiting = newsWaiting();
    card.shown = (all || !waiting.length ? newsArrived() : waiting).map((one) => one.slug);
  }
  $("relnotes").setAttribute("aria-label", phrase("What's new in the Hive"));
  document.dispatchEvent(new CustomEvent("hive:news-card"));
}

function newsCloses() {
  if (!cellOn()) return;
  hover.rest();
  hover.pin(false);
  clearTimeout(card.sees);
  const back = card.byKeys && $("relnotes").contains(document.activeElement);
  card.byKeys = false;
  if (back) document.querySelector('#cell-rail [data-go="update"]')?.focus();
  paintNews();
}

function slideShown(slug) {
  clearTimeout(card.sees);
  card.sees = setTimeout(() => { if (!$("relnotes").hidden) markSeen([slug]); }, SEEN_AFTER_MS);
}

function pressNews(byKeys = false) {
  hover.rest();
  if (!$("relnotes").hidden && hover.isPinned()) return closeRelnotes();
  if ($("relnotes").hidden) openRelnotes();
  hover.pin();
  card.byKeys = byKeys;
  if (byKeys) $("news-card")?.querySelector(".nc-go")?.focus();
}

function showAllNews() {
  openRelnotes({ all: true });
  hover.pin();
}

function act() {
  if (!card.arrived) return applyUpdate();
  markSeen(card.shown);
  closeRelnotes();
}

const newsHover = { came: hover.came, left: hover.left, press: pressNews };

const offersAll = () => cellOn() && newsArrived().length > 0;

solidMounts.push((hive) => {
  const host = $("news-card");
  if (!host) return;
  card.view = hive.mountNewsCard(host, { act, shown: slideShown });
  host.addEventListener("pointerenter", hover.keep);
  host.addEventListener("pointerleave", (ev) => { if (ev.pointerType !== "touch") hover.left(); });
});

export { markSeen, newsArrived, newsCardModel, newsCloses, newsHoldsOpen, newsHover, newsOpens, newsWaiting, offersAll, paintNews, pressNews, seenNews, showAllNews, updateWaits };
