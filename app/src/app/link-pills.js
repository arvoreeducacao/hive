import { cellOn } from "./cell-on.js";
import { editBox } from "./composer-editing.js";
import { IS_MAC, esc, phrase } from "./core.js";
import { armLinkCard, hideLinkCard, prefetchLink } from "./link-card.js";
import { faceIcon, faceOfLink, learnLinkServices, linksIn, parsed, stateOfPr } from "./link-face.js";

const ROOM = "\u00a0";
const END = "\u2060";
const GLUE = "\ufeff";
const ID = "(?:\\udb40[\\udd00-\\udd7f]){3}";
const WHOLE = new RegExp(`${ROOM}(${ID})[^ \\n${END}]*${END}${ROOM}`, "g");
const ANY = new RegExp(`${ROOM}?(${ID})[^ \\n${END}]*(?:${END}${ROOM}?)?`, "g");
const WORD_BEFORE = /[\p{L}\p{N}]$/u;
const WORD_AFTER = /^(?:[\p{L}\p{N}/_@#%&=+~-]|\u00a0\udb40)/u;
const CODE = /```[\s\S]*?(?:```|$)|`[^`\n]+`/g;
const IN_PLACE = /(?:\]\(|[<"'=])$/;
const ICON_EM = 1.74;
const FRESH_MS = 260;
const DRAG_SLOP = 5;

const urls = [];
const ids = new Map();
const born = new Map();
const fields = new WeakMap();
let room = 6;
let roomEm = 0;

function idOf(url) {
  if (!ids.has(url)) ids.set(url, urls.push(url) - 1);
  const n = ids.get(url);
  return [14, 7, 0].map((shift) => String.fromCodePoint(0xe0100 + ((n >> shift) & 127))).join("");
}

function urlOf(id) {
  let n = 0;
  for (const char of id) n = n * 128 + (char.codePointAt(0) - 0xe0100);
  return urls[n] || "";
}

const labelText = (label) => label.replace(/\s+/g, ROOM).replace(/([-/?|…–:])(?=.)/g, `$1${GLUE}`);

const plainLabel = (mark) => mark.replace(new RegExp(`${ID}|[${END}${GLUE}]`, "g"), "").replace(/\u00a0+/g, " ").trim();

const markOf = (url, face = faceOfLink(url)) => `${ROOM}${idOf(url)}${ROOM.repeat(room)}${labelText(face.label)}${END}${ROOM}`;

function linksOut(text) {
  const said = String(text ?? "");
  if (!said.includes("\udb40")) return said;
  return said.replace(ANY, (mark, id, at) => {
    const url = urlOf(id);
    if (!url) return plainLabel(mark);
    const before = WORD_BEFORE.test(said.slice(Math.max(0, at - 2), at)) ? " " : "";
    const after = WORD_AFTER.test(said.slice(at + mark.length, at + mark.length + 2)) ? " " : "";
    return `${before}${url}${after}`;
  });
}

function foldLinks(text) {
  const said = String(text ?? "");
  if (!cellOn() || !/https?:\/\//i.test(said) || said.startsWith("!")) return said;
  const code = [...said.matchAll(CODE)].map((m) => [m.index, m.index + m[0].length]);
  let out = "";
  let last = 0;
  for (const one of linksIn(said)) {
    if (code.some(([start, end]) => one.start >= start && one.start < end) || IN_PLACE.test(said.slice(0, one.start))) continue;
    out += said.slice(last, one.start) + markOf(one.url);
    last = one.end;
  }
  return out + said.slice(last);
}

const spotsIn = (value) => (value.includes("\udb40") ? [...value.matchAll(WHOLE)] : [])
  .map((m) => ({ start: m.index, end: m.index + m[0].length, url: urlOf(m[1]) }))
  .filter((one) => one.url);

const spacesOf = (value, spot) => value.slice(spot.start, spot.end).replace(new RegExp(ID), "").match(/^\u00a0+/)[0].length;

const prClass = (face) => (face.kind === "pr" ? ` ink-pr-${stateOfPr(face.key)}` : "");

function linkInk(value) {
  return spotsIn(value).map((spot) => {
    const face = faceOfLink(spot.url);
    return {
      ...spot,
      cls: `ink-link${prClass(face)}`,
      dress(token) {
        token.dataset.link = spot.url;
        token.insertAdjacentHTML("afterbegin", faceIcon(face));
        if (roomEm) token.style.setProperty("--lead", `${Math.max(0.3, (spacesOf(value, spot) * roomEm - 1) / 2 + 0.02).toFixed(3)}em`);
        const age = performance.now() - (born.get(spot.url) ?? -FRESH_MS);
        if (age >= FRESH_MS) return;
        token.classList.add("fresh");
        token.style.setProperty("--born", `${-Math.round(age)}ms`);
      }
    };
  });
}

function wearState(url) {
  const face = faceOfLink(url);
  if (face.kind !== "pr") return;
  const cls = `ink-link${prClass(face)}`;
  for (const token of document.querySelectorAll(".sv-ink .ink-link")) if (token.dataset.link === url) token.className = cls;
  for (const chip of document.querySelectorAll("a.ctx-chip[data-pr]")) if (chip.dataset.pr === face.key) chip.dataset.state = stateOfPr(face.key);
}

function insideCode(head) {
  if (((head.match(/```/g) || []).length) % 2) return true;
  return ((head.slice(head.lastIndexOf("\n") + 1).match(/`/g) || []).length) % 2 === 1;
}

function quietly(box, run) {
  const hush = (ev) => ev.stopImmediatePropagation();
  box.addEventListener("input", hush, { capture: true });
  try { run(); } finally { box.removeEventListener("input", hush, { capture: true }); }
}

function pasteLinks(box, pasted) {
  const words = String(pasted ?? "").replace(/\r\n?/g, "\n");
  const start = box.selectionStart ?? box.value.length;
  const end = box.selectionEnd ?? start;
  const head = linksOut(box.value.slice(0, start));
  if (head.startsWith("!") || insideCode(head) || IN_PLACE.test(head) || WORD_BEFORE.test(head)) return false;
  measureRoom(box);
  const folded = foldLinks(words);
  if (folded === words) return false;
  for (const one of linksIn(words)) {
    born.set(one.url, performance.now());
    prefetchLink(one.url)?.then(() => wearState(one.url));
  }
  quietly(box, () => editBox(box, start, end, words));
  editBox(box, start, start + words.length, folded);
  if (box.selectionEnd === box.value.length) box.scrollTop = box.scrollHeight;
  return true;
}

function measureRoom(box) {
  const look = getComputedStyle(box);
  const size = parseFloat(look.fontSize) || 0;
  const pen = size && document.createElement("canvas").getContext?.("2d");
  if (!pen) return;
  pen.font = `${look.fontWeight} ${look.fontSize} ${look.fontFamily}`;
  const wide = pen.measureText(ROOM.repeat(20)).width / 20;
  if (!(wide > 0)) return;
  roomEm = wide / size;
  room = Math.max(2, Math.min(12, Math.ceil(ICON_EM / roomEm - 0.15) - 1));
}

const touching = (box) => {
  if (box.selectionStart !== box.selectionEnd) return null;
  const at = box.selectionStart;
  const spots = spotsIn(box.value);
  return spots.find((one) => one.end === at) || spots.find((one) => one.start === at) || null;
};

const erasesBack = (kev) => (kev.key === "Backspace" && !kev.metaKey && !kev.ctrlKey) || (IS_MAC && kev.ctrlKey && !kev.metaKey && !kev.altKey && ["h", "w"].includes(kev.key));

const erasesOn = (kev) => (kev.key === "Delete" && !kev.metaKey && !kev.ctrlKey) || (IS_MAC && kev.ctrlKey && !kev.metaKey && !kev.altKey && kev.key === "d");

function stepOver(box, right, extend) {
  const { selectionStart: a, selectionEnd: b } = box;
  if (a !== b && !extend) return false;
  const back = a !== b && box.selectionDirection === "backward";
  const from = back ? a : b;
  const anchor = back ? b : a;
  const spot = spotsIn(box.value).find((one) => (right ? from >= one.start && from < one.end : from > one.start && from <= one.end));
  if (!spot) return false;
  const to = right ? spot.end : spot.start;
  if (!extend) box.setSelectionRange(to, to);
  else box.setSelectionRange(Math.min(anchor, to), Math.max(anchor, to), to < anchor ? "backward" : "forward");
  return true;
}

function settleSelection(box) {
  const spots = spotsIn(box.value);
  if (!spots.length) return;
  const { selectionStart: a, selectionEnd: b } = box;
  const within = (at) => spots.find((one) => at > one.start && at < one.end);
  const left = within(a);
  const right = a === b ? left : within(b);
  if (!left && !right) return;
  if (a === b) {
    const to = a - left.start < left.end - a ? left.start : left.end;
    return void box.setSelectionRange(to, to);
  }
  box.setSelectionRange(left ? left.start : a, right ? right.end : b, box.selectionDirection);
}

const speaker = () => {
  let say = document.getElementById("link-said");
  if (!say) {
    say = Object.assign(document.createElement("div"), { id: "link-said", className: "lk-said" });
    say.setAttribute("role", "status");
    say.setAttribute("aria-live", "polite");
    document.body.append(say);
  }
  return say;
};

const openKeys = () => (IS_MAC ? "⌥↓" : "Alt+↓");

function wireLinkPills(box, ink, open) {
  const own = { down: false, hit: null, press: null };
  fields.set(box, own);
  learnLinkServices();
  requestAnimationFrame(() => { if (box.isConnected) measureRoom(box); });

  const tokenAt = (x, y) => [...ink.querySelectorAll(".ink-link")].find((token) => [...token.getClientRects()].some((r) => x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2)) || null;
  const tokenOf = (spot) => ink.querySelectorAll(".ink-link")[spotsIn(box.value).findIndex((one) => one.start === spot.start)] || null;
  const leave = () => {
    own.hit?.classList.remove("over");
    own.hit = null;
    box.style.cursor = "";
  };
  const point = (ev) => {
    const hit = ev.buttons ? null : tokenAt(ev.clientX, ev.clientY);
    if (hit === own.hit && (!hit || hit.isConnected)) return;
    leave();
    if (!hit) return hideLinkCard();
    own.hit = hit;
    hit.classList.add("over");
    box.style.cursor = "pointer";
    armLinkCard({ anchor: hit, url: hit.dataset.link });
  };
  const caretMoved = () => {
    const spot = touching(box);
    const token = spot && tokenOf(spot);
    if (!token) return hideLinkCard();
    const face = faceOfLink(spot.url);
    armLinkCard({ anchor: token, url: spot.url, hint: phrase("{keys} opens the link", { keys: openKeys() }) });
    speaker().textContent = phrase("Link, {name}. {keys} opens it.", { name: face.label === face.name ? face.name : `${face.name}, ${face.label}`, keys: openKeys() });
  };

  box.addEventListener("pointermove", point);
  box.addEventListener("pointerleave", () => { leave(); hideLinkCard(); });
  box.addEventListener("pointerdown", (ev) => {
    own.down = true;
    own.press = { x: ev.clientX, y: ev.clientY, url: tokenAt(ev.clientX, ev.clientY)?.dataset.link || "" };
    hideLinkCard();
    addEventListener("pointerup", () => { own.down = false; settleSelection(box); }, { once: true, capture: true });
  });
  const press = (ev) => {
    if (ev.type === "auxclick" && ev.button !== 1) return;
    const { press: from } = own;
    const url = from?.url && Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < DRAG_SLOP ? from.url : "";
    if (!url || tokenAt(ev.clientX, ev.clientY)?.dataset.link !== url) return;
    ev.preventDefault();
    settleSelection(box);
    hideLinkCard();
    open(url, ev);
  };
  box.addEventListener("click", press);
  box.addEventListener("auxclick", press);
  box.addEventListener("keydown", (kev) => {
    if (kev.isComposing || kev.keyCode === 229) return;
    const eat = () => { kev.preventDefault(); kev.stopImmediatePropagation(); };
    if (kev.key === "Escape" && hideLinkCard()) return eat();
    const spots = spotsIn(box.value);
    if (!spots.length) return;
    const at = box.selectionStart;
    if (at === box.selectionEnd && (erasesBack(kev) || erasesOn(kev))) {
      const on = erasesOn(kev);
      const spot = spots.find((one) => (on ? at >= one.start && at < one.end : at > one.start && at <= one.end));
      hideLinkCard();
      if (!spot) return;
      eat();
      return editBox(box, spot.start, spot.end, "");
    }
    if (kev.key === "ArrowDown" && kev.altKey && !kev.metaKey && !kev.ctrlKey && !kev.shiftKey) {
      const spot = touching(box);
      if (!spot) return;
      eat();
      hideLinkCard();
      return open(spot.url, kev);
    }
    if ((kev.key === "ArrowLeft" || kev.key === "ArrowRight") && !kev.metaKey && !kev.ctrlKey && stepOver(box, kev.key === "ArrowRight", kev.shiftKey)) eat();
  }, { capture: true });
  box.addEventListener("keyup", (kev) => {
    if (/^(?:Arrow|Home$|End$)/.test(kev.key) && !kev.shiftKey && !kev.altKey) caretMoved();
    else if (!["Alt", "Shift", "Meta", "Control", "Escape"].includes(kev.key)) hideLinkCard();
  });
  box.addEventListener("blur", hideLinkCard);
  box.addEventListener("dragstart", (ev) => {
    const picked = box.value.slice(box.selectionStart, box.selectionEnd);
    const plain = linksOut(picked);
    if (plain !== picked) ev.dataTransfer?.setData("text/plain", plain);
  });
  box.addEventListener("input", (ev) => {
    if (ev.inputType !== "insertFromDrop") return;
    const { selectionStart: a, selectionEnd: b } = box;
    const dropped = box.value.slice(a, b);
    const folded = foldLinks(dropped);
    if (folded !== dropped) editBox(box, a, b, folded);
  });
}

if (typeof document !== "undefined") {
  document.addEventListener("selectionchange", () => {
    const box = document.activeElement;
    const own = box && fields.get(box);
    if (own && !own.down) settleSelection(box);
  });
}

function linkChip(url, face = faceOfLink(url)) {
  const pr = face.kind === "pr" ? ` data-pr="${esc(face.key)}" data-state="${stateOfPr(face.key)}"` : "";
  const named = face.label === face.name ? face.name : `${face.name}, ${face.label}`;
  return `<a class="ctx-chip" data-kind="${face.kind === "pr" ? "pr" : "link"}"${pr} data-link="${esc(url)}" href="${esc(url)}" aria-label="${esc(named)}">${faceIcon(face)}<span class="cl">${esc(face.label)}</span></a>`;
}

function wordsWithPills(text) {
  const said = String(text ?? "");
  let out = "";
  let last = 0;
  for (const one of linksIn(said)) {
    out += esc(said.slice(last, one.start)) + linkChip(one.url);
    last = one.end;
  }
  return out + esc(said.slice(last));
}

const chipOfLink = (href) => (cellOn() && parsed(href) ? linkChip(href) : "");

function pillBareLinks(root) {
  for (const a of root.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href");
    const chip = a.textContent === href && !a.closest("pre, code") ? chipOfLink(href) : "";
    if (!chip) continue;
    const hold = a.ownerDocument.createElement("template");
    hold.innerHTML = chip;
    a.replaceWith(hold.content);
  }
}

export { chipOfLink, foldLinks, linkInk, linksOut, pasteLinks, pillBareLinks, settleSelection, spotsIn, wireLinkPills, wordsWithPills };
