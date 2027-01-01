import { detached } from "./blocks.js";
import { cellOn } from "./cell-on.js";
import { $, apiGet, paintHooks, phrase, st } from "./core.js";
import { liveTitle } from "./leader-key.js";
import { lucide } from "./lucide.js";
import { parkWhen, spanOf, waitsFor, workingFor } from "./mirror.js";

const WAIT_MS = 380;
const ASK_MS = 120;
const WARM_MS = 400;
const LEAVE_MS = 90;
const SWAP_MS = 240;
const FRESH_MS = 4000;
const GAP = 8;
const EDGE = 10;

const PEEK_ID = "chat-peek";
const ROWS = "#rail-sessions .item[data-name]";
const OWN_WORDS = "button, .rwatch, .rresume, .rkids-sum";

const held = { row: null, box: null, face: null, timer: 0, asks: 0, leaves: 0, shutAt: 0, drawn: "" };
const heard = new Map();

const seatNamed = (name) => (st.data?.sessions || []).find((one) => one.name === name);

const waitsOnCard = () => !$("relnotes").hidden || !!window.hiveDoctorPanelOn?.();

const seenAlready = (row) => row.classList.contains("sel") && !document.body.dataset.place;

const nodeOf = (tag, className, text = "") => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
};

const STANDS = { needs: "Waiting for you", working: "Working", stalled: "No news for a while", answered: "New reply", done: "Answered", ready: "Answered", idle: "Answered" };

function statusSaid(s, said, now) {
  if (detached.has(s.name)) return phrase("in a window of its own — click to bring it back");
  if (s.parked) {
    const who = waitsFor(s.parked);
    return who ? phrase("Waiting for {who}", { who }) : phrase("Parked until {when}", { when: parkWhen(s.parked.until) });
  }
  const busy = s.state === "working";
  const last = said.findLast((one) => one.by === "chat");
  const answered = STANDS[s.state] === "Answered";
  if (answered && !last) return phrase("Nothing here yet");
  const span = busy ? workingFor(s, now) : last?.at ? spanOf(now - last.at) : "";
  const parts = [phrase(STANDS[s.state] || "Answered"), span, liveTitle(s)];
  return parts.filter(Boolean).join(" · ");
}

function picturesSaid(n) {
  return n === 1 ? phrase("1 image") : phrase("{n} images", { n });
}

function faceOf(s, said, { brief = false, waits = false, now = Date.now() } = {}) {
  const face = nodeOf("div", "cp-face");
  const status = nodeOf("span", `cp-is ${s.state}`);
  const mark = nodeOf("i", `rc-dot ${s.state}`);
  mark.setAttribute("aria-hidden", "true");
  status.append(mark, nodeOf("span", "", statusSaid(s, said, now)));
  face.append(status, nodeOf("h4", "", s.anon ? phrase("anonymous") : s.title || s.name));
  if (brief) return face;
  if (s.parked) {
    const plan = nodeOf("p", "cp-plan");
    plan.innerHTML = lucide("clock");
    const words = nodeOf("span", "", s.parked.task || "");
    if (s.parked.reply?.length) words.append(nodeOf("small", "", phrase("If nobody answers, it comes back {when}", { when: parkWhen(s.parked.until) })));
    plan.append(words);
    face.append(plan);
    return face;
  }
  if (waits) {
    face.append(nodeOf("p", "cp-me cp-wait"), nodeOf("p", "cp-it cp-wait"));
    return face;
  }
  for (const one of said) {
    const bubble = nodeOf("p", one.by === "person" ? "cp-me" : "cp-it");
    bubble.append(nodeOf("span", "", one.text || picturesSaid(one.pictures)));
    face.append(bubble);
  }
  if (s.state === "working") {
    const typing = nodeOf("p", "cp-it cp-typing");
    typing.append(nodeOf("i"), nodeOf("i"), nodeOf("i"));
    typing.setAttribute("aria-hidden", "true");
    face.append(typing);
  }
  return face;
}

function boxOf() {
  if (held.box?.isConnected) return held.box;
  held.box = nodeOf("aside", "chat-peek");
  held.box.id = PEEK_ID;
  held.box.setAttribute("role", "tooltip");
  held.box.dataset.noT = "";
  document.body.append(held.box);
  return held.box;
}

function settle(row, box, face) {
  const at = row.getBoundingClientRect();
  const side = $("rail").getBoundingClientRect();
  const tall = document.documentElement.clientHeight || innerHeight;
  const height = face.offsetHeight;
  const y = Math.max(EDGE, Math.min(at.top - 14, tall - height - EDGE));
  box.style.setProperty("--x", `${Math.round(side.right + GAP)}px`);
  box.style.setProperty("--y", `${Math.round(y)}px`);
  box.style.setProperty("--from", `${Math.round(at.top - y + at.height / 2)}px`);
  box.style.height = `${height + 2}px`;
}

function patchFace(face, next) {
  const fresh = [...next.childNodes];
  fresh.forEach((node, at) => {
    const old = face.childNodes[at];
    if (!old) return void face.append(node);
    if (old.outerHTML === node.outerHTML) return;
    if (node.classList.contains("cp-is") && old.className === node.className) old.lastChild.textContent = node.lastChild.textContent;
    else old.replaceWith(node);
  });
  while (face.childNodes.length > fresh.length) face.lastChild.remove();
}

function swapFace(box, face) {
  const old = held.face;
  held.face = face;
  box.append(face);
  if (!old) return;
  old.classList.remove("on");
  setTimeout(() => old.remove(), SWAP_MS);
}

function draw(row, { fresh = false } = {}) {
  const s = seatNamed(row.dataset.name);
  if (!s || s.anon || !row.isConnected || !cellOn()) return void hidePeek();
  const brief = seenAlready(row);
  const known = heard.get(s.name);
  const waits = !brief && !s.parked && !known;
  const said = known?.said || [];
  const face = faceOf(s, said, { brief, waits });
  const drawn = `${s.name}|${face.innerHTML}`;
  if (!fresh && drawn === held.drawn) return;
  const same = !fresh && held.drawn.startsWith(`${s.name}|`);
  held.drawn = drawn;
  const box = boxOf();
  const open = box.classList.contains("open");
  if (same && held.face) {
    patchFace(held.face, face);
    return void settle(row, box, held.face);
  }
  if (!open) {
    box.replaceChildren();
    held.face = null;
    box.classList.add("still");
  }
  swapFace(box, face);
  settle(row, box, face);
  if (!open) {
    void box.offsetWidth;
    box.classList.remove("still");
  }
  face.classList.add("on");
  box.classList.add("open");
}

async function ask(s) {
  const known = heard.get(s.name);
  if (known && Date.now() - known.at < FRESH_MS) return;
  try {
    const { said } = await apiGet(`/api/seat/glance?name=${encodeURIComponent(s.name)}&where=${s.where === "cloud" ? "cloud" : "local"}`);
    heard.set(s.name, { at: Date.now(), said: Array.isArray(said) ? said : [] });
  } catch {
    heard.set(s.name, { at: Date.now(), said: known?.said || [] });
  }
  if (held.row?.dataset.name === s.name && held.box?.classList.contains("open")) draw(held.row);
}

function hidePeek() {
  clearTimeout(held.timer);
  clearTimeout(held.asks);
  clearTimeout(held.leaves);
  held.row?.removeAttribute("aria-describedby");
  held.row = null;
  held.drawn = "";
  if (!held.box?.classList.contains("open")) return;
  held.shutAt = Date.now();
  held.box.classList.remove("open");
}

function comeTo(row) {
  clearTimeout(held.leaves);
  if (row === held.row) return;
  const s = seatNamed(row.dataset.name);
  if (!s || s.anon || waitsOnCard()) return void hidePeek();
  clearTimeout(held.timer);
  clearTimeout(held.asks);
  held.row?.removeAttribute("aria-describedby");
  held.row = row;
  const warm = held.box?.classList.contains("open") || Date.now() - held.shutAt < WARM_MS;
  if (!s.parked && !seenAlready(row)) held.asks = setTimeout(() => ask(s), warm ? 0 : ASK_MS);
  held.timer = setTimeout(() => {
    if (held.row !== row || waitsOnCard()) return;
    draw(row, { fresh: true });
    row.setAttribute("aria-describedby", PEEK_ID);
  }, warm ? 0 : WAIT_MS);
}

function leave() {
  clearTimeout(held.leaves);
  held.leaves = setTimeout(hidePeek, LEAVE_MS);
}

document.addEventListener("pointerover", (ev) => {
  if (!cellOn() || ev.pointerType === "touch" || ev.buttons) return;
  const row = ev.target.closest?.(ROWS);
  if (!row) return void (held.row && leave());
  if (ev.target.closest(OWN_WORDS)) return void hidePeek();
  comeTo(row);
});

document.addEventListener("focusin", (ev) => {
  if (cellOn() && ev.target.matches?.(ROWS) && ev.target.matches(":focus-visible")) comeTo(ev.target);
});

document.addEventListener("focusout", (ev) => { if (held.row && ev.target === held.row) leave(); });

document.documentElement.addEventListener("pointerleave", () => { if (held.row) hidePeek(); });

for (const away of ["pointerdown", "keydown", "wheel", "dragstart", "contextmenu"]) document.addEventListener(away, () => { if (held.row) hidePeek(); }, { capture: true, passive: true });

window.addEventListener("blur", () => { if (held.row) hidePeek(); });

document.addEventListener("hive:news-card", hidePeek);

document.addEventListener("hive:alerts-card", hidePeek);

document.addEventListener("hive:look", hidePeek);

paintHooks.push(() => {
  if (!held.row || !held.box?.classList.contains("open")) return;
  const s = seatNamed(held.row.dataset.name);
  if (!s || !held.row.isConnected) return void hidePeek();
  if (!s.parked && !seenAlready(held.row)) ask(s);
  draw(held.row);
});

export { faceOf, hidePeek, statusSaid };
