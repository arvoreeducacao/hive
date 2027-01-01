import { attachmentIcon, fileIconName } from "./attachment-icons.js";
import { cellOn } from "./cell-on.js";
import { paintSaidChips } from "./context-chips.js";
import { esc, phrase } from "./core.js";
import { wordsWithPills } from "./link-pills.js";
import { knownFacts, learnFacts } from "./media-facts.js";
import { PLAY_MARK, durationSays, isMedia, kindSays, mediaItem } from "./media-face.js";
import { openMedia } from "./media-open.js";
import { showInMessage } from "./shown-media.js";
import { whenNear } from "./when-near.js";
import { formatAttachmentSize } from "/assets/drops.mjs";

const TAIL = 8;
const NAME_WHOLE = 16;

const pictured = (kind) => kind === "video" || kind === "image";

function nameHtml(name) {
  const chars = Array.from(String(name));
  if (chars.length <= NAME_WHOLE) return `<span class="mc-name"><span>${esc(name)}</span></span>`;
  return `<span class="mc-name"><span>${esc(chars.slice(0, -TAIL).join(""))}</span><span>${esc(chars.slice(-TAIL).join(""))}</span></span>`;
}

const detailSays = (item, facts, { long = true } = {}) => [
  item.kind === "video" || item.kind === "audio" ? durationSays(facts?.duration || Number.NaN) : long && item.kind !== "image" ? kindSays(item.kind, item.name) : "",
  facts?.size || item.size ? formatAttachmentSize(facts?.size || item.size) : ""
].filter(Boolean).join(" · ");

function labelSays(item, facts) {
  if (facts?.gone) return phrase("{name}, this file is no longer here", { name: item.name });
  const kind = kindSays(item.kind, item.name);
  return [`${kind} ${item.name}`, item.kind === "video" ? durationSays(facts?.duration || Number.NaN) : "", facts?.size ? formatAttachmentSize(facts.size) : "", phrase("opens beside the chat")].filter(Boolean).join(", ");
}

function stageHtml(item, facts) {
  const poster = facts?.gone ? "" : facts?.poster || "";
  return `<span class="mc-stage" aria-hidden="true">${attachmentIcon(facts?.gone ? "dashed" : fileIconName(item.name, item.kind))}`
    + `${poster ? `<img class="mc-img" alt="" decoding="sync" src="${esc(poster)}">` : ""}${item.kind === "video" ? PLAY_MARK : ""}</span>`;
}

function insideHtml(item, facts, size) {
  const time = item.kind === "video" ? durationSays(facts?.duration || Number.NaN) : "";
  if (size === "mini") return `${stageHtml(item, facts)}${time ? `<span class="mc-time">${time}</span>` : ""}`;
  const meta = facts?.gone ? phrase("no longer here") : detailSays(item, facts);
  return `${stageHtml(item, facts)}<span class="mc-foot">${nameHtml(item.name)}<span class="mc-meta">${esc(meta)}</span></span>`;
}

function cardHtml(item, size = "") {
  const facts = knownFacts(item);
  return `<button type="button" class="mc ${pictured(item.kind) ? "wide" : "row"}${size ? ` ${size}` : ""}" data-kind="${esc(item.kind)}" data-path="${esc(item.path)}" data-name="${esc(item.name)}" data-where="${item.where}" data-seat="${esc(item.seat)}" aria-label="${esc(labelSays(item, facts))}" title="${esc(item.name)}">${insideHtml(item, facts, size)}</button>`;
}

function fieldFaceHtml(item, { suffix = "", missing = false } = {}) {
  const facts = knownFacts(item);
  const meta = [missing ? "" : detailSays(item, facts, { long: false }), suffix].filter(Boolean).join(" · ");
  return `${stageHtml(item, facts)}<span class="mc-foot">${nameHtml(item.name)}<span class="mc-meta">${esc(meta)}</span></span>`;
}

const itemOfCard = (card) => mediaItem(card.dataset.path, { seat: card.dataset.seat, where: card.dataset.where, name: card.dataset.name });

function dress(card, facts) {
  const item = itemOfCard(card);
  card.classList.toggle("gone", !!facts.gone);
  card.setAttribute("aria-label", labelSays(item, facts));
  card.innerHTML = insideHtml(item, facts, card.classList.contains("mini") ? "mini" : "");
}

function look(card) {
  const item = itemOfCard(card);
  learnFacts(item).then((facts) => {
    dress(card, facts);
    card.querySelector(".mc-img")?.classList.add("arrives");
  });
}

function wireCard(card) {
  const facts = knownFacts(itemOfCard(card));
  if (facts) dress(card, facts);
  else whenNear(card, () => look(card));
  card.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.detail) card.blur();
    openMedia(card, itemOfCard(card));
  });
}

function wireChip(chip, e) {
  if (!isMedia(chip.dataset.path)) return;
  const open = (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    openMedia(chip, mediaItem(chip.dataset.path, { seat: e.name, where: e.where }));
  };
  chip.setAttribute("role", "button");
  chip.tabIndex = 0;
  chip.classList.add("opens");
  chip.addEventListener("click", open);
  chip.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") open(ev); });
}

function stripIn(host) {
  const doc = host.ownerDocument;
  let strip = host.querySelector(":scope > .mc-strip");
  if (strip) return strip;
  strip = doc.createElement("div");
  strip.className = "mc-strip";
  host.prepend(strip);
  return strip;
}

function putCard(strip, item) {
  const hold = strip.ownerDocument.createElement("template");
  hold.innerHTML = cardHtml(item);
  const card = hold.content.firstElementChild;
  strip.insertBefore(card, pictured(item.kind) ? strip.querySelector(":scope > .mc.row") : null);
  return card;
}

const isBlank = (range) => !range.toString().replace(/[\s\u200b]+/g, "");

function atAnEdge(chip, host) {
  const range = host.ownerDocument.createRange();
  const strip = host.querySelector(":scope > .mc-strip");
  range.selectNodeContents(host);
  if (strip) range.setStartAfter(strip);
  range.setEndBefore(chip);
  if (isBlank(range)) return true;
  range.selectNodeContents(host);
  range.setStartAfter(chip);
  return isBlank(range);
}

function trimEdges(host) {
  const walker = host.ownerDocument.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const texts = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) if (!node.parentElement.closest(".mc-strip")) texts.push(node);
  for (const node of texts) {
    node.nodeValue = node.nodeValue.replace(/^\s+/, "");
    if (node.nodeValue) break;
  }
  for (const node of texts.reverse()) {
    node.nodeValue = node.nodeValue.replace(/\s+$/, "");
    if (node.nodeValue) break;
  }
}

function liftChips(host, chips) {
  let left = chips;
  for (let took = true; took;) {
    took = false;
    left = left.filter((chip) => {
      if (!atAnEdge(chip, host)) return true;
      chip.remove();
      took = true;
      return false;
    });
  }
  if (left.length < chips.length) trimEdges(host);
}

function setWordsApart(host) {
  const strip = host.querySelector(":scope > .mc-strip");
  const range = host.ownerDocument.createRange();
  range.selectNodeContents(host);
  range.setStartAfter(strip);
  const alone = isBlank(range);
  strip.classList.toggle("alone", alone);
  if (alone || host.querySelector(":scope > .mc-words")) return;
  const words = Object.assign(host.ownerDocument.createElement("div"), { className: "mc-words" });
  words.append(...[...host.childNodes].filter((node) => node !== strip));
  host.append(words);
}

function liftMedia(hold, e) {
  if (!cellOn() || !e?.name) return hold;
  const host = hold.querySelector(":scope > .sv-said-body") || hold;
  const chips = [...host.querySelectorAll(".ctx-chip[data-kind=file][data-path]")].filter((chip) => isMedia(chip.dataset.path) && !chip.closest(".sv-said-quotes, pre, code"));
  if (!chips.length) return hold;
  const paths = [...new Set(chips.map((chip) => chip.dataset.path))];
  liftChips(host, chips);
  for (const path of paths) putCard(stripIn(host), mediaItem(path, { seat: e.name, where: e.where }));
  setWordsApart(host);
  return hold;
}

function liftImage(body, n, path, e) {
  if (!cellOn() || !e?.name) return null;
  const hold = document.createElement("div");
  hold.innerHTML = body;
  const host = hold.querySelector(":scope > .sv-said-body") || hold;
  const chip = hold.querySelector(`.ctx-chip[data-kind="image"][data-n="${n}"]`);
  if (chip) liftChips(host, [chip]);
  putCard(stripIn(host), mediaItem(path, { seat: e.name, where: e.where }));
  setWordsApart(host);
  return hold.innerHTML;
}

const minisHtml = (paths, e) => paths.map((path) => cardHtml(mediaItem(path, { seat: e.name, where: e.where }), "mini")).join("");

function wireMedia(e, root) {
  if (!cellOn() || !root?.querySelectorAll || !e?.name) return;
  for (const card of root.querySelectorAll("button.mc[data-path]")) wireCard(card);
  for (const chip of root.querySelectorAll(".ctx-chip[data-kind=file][data-path]")) wireChip(chip, e);
  showInMessage(e, root);
}

document.addEventListener("error", (ev) => { if (ev.target?.matches?.(".mc-img")) ev.target.remove(); }, true);

function openingBubble(el, e, said, images = []) {
  el.innerHTML = wordsWithPills(said);
  liftMedia(paintSaidChips(el), e);
  images.forEach((path, at) => { el.innerHTML = liftImage(el.innerHTML, at + 1, path, e) ?? el.innerHTML; });
  wireMedia(e, el);
}

export { cardHtml, fieldFaceHtml, liftImage, liftMedia, minisHtml, openingBubble, wireMedia };
