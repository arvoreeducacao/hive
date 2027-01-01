import { cellOn } from "./cell-on.js";
import { phrase } from "./core.js";
import { calmly } from "./pure-helpers.js";

const WAIT_MS = 450;

const WARM_MS = 400;

const GAP = 8;

const EDGE = 8;

const TIP_ID = "cell-tip";

const OWN_CARD = ".ctx-chip[data-kind=chat]";

const OPEN_MENU = ".sv-menu:not(.leaving)";

const ON_THE_SIDE = "#cell-rail, #rail";

const STILL_RISING = "[data-rising]";

const KEYED = /^(.*?)\s*\(([^()\s]{1,12}|[^()]*[⌘⌥⇧⌃][^()]{0,8})\)(.*)$/s;

const KEY_LIKE = /[⌘⌥⇧⌃↵⌫]|^(?:ctrl|alt|shift|enter|esc|tab)\b|^[/#~@]$/i;

const held = { el: null, spent: null, tip: null, timer: 0, closedAt: 0, quieted: [], watch: null };

const trimmed = (text) => String(text || "").replace(/^[\s—·-]+|[\s—·-]+$/g, "");

function tipParts(raw) {
  const text = String(raw || "").trim();
  if (!text) return { head: "", key: "", more: "" };
  const keyed = KEYED.exec(text);
  const key = keyed && KEY_LIKE.test(keyed[2]) ? keyed[2] : "";
  const rest = key ? `${keyed[1]}${keyed[3]}` : text;
  const cut = rest.search(/\s—\s|\n/);
  return { head: trimmed(cut < 0 ? rest : rest.slice(0, cut)), key, more: cut < 0 ? "" : trimmed(rest.slice(cut)) };
}

const folded = (text) => String(text || "").replace(/\s+/g, " ").trim().toLowerCase();

const clipped = (el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== "visible";

const cutShort = (el) => clipped(el) || [...el.querySelectorAll("*")].some((one) => !one.childElementCount && one.clientWidth > 0 && clipped(one));

function withoutTheSeen(parts, el) {
  const said = folded(el.textContent);
  if (!parts.head || !said.includes(folded(parts.head)) || cutShort(el)) return parts;
  return { head: parts.more, key: parts.key, more: "" };
}

function saysOf(el) {
  const own = el.getAttribute("title");
  if (own) return own;
  const drawn = el.querySelector(":scope > title");
  return drawn ? drawn.textContent : "";
}

const hasSay = (el) => el.hasAttribute?.("title") || (el.tagName === "svg" && !!el.querySelector(":scope > title"));

function sayingAt(target) {
  for (let el = target; el && el !== document.body && el.nodeType === 1; el = el.parentElement) {
    if (el.matches(OWN_CARD)) return null;
    if (el === held.el || (hasSay(el) && saysOf(el).trim())) return el;
  }
  return null;
}

function quiet(from) {
  for (let el = from; el && el !== document.body; el = el.parentElement) {
    const title = el.getAttribute("title");
    if (title) {
      el.removeAttribute("title");
      held.quieted.push(() => { if (!el.hasAttribute("title")) el.setAttribute("title", title); });
    }
    const drawn = el.tagName === "svg" ? el.querySelector(":scope > title") : null;
    if (drawn) {
      const words = drawn.textContent;
      drawn.textContent = "";
      held.quieted.push(() => { if (!drawn.textContent) drawn.textContent = words; });
    }
  }
}

function speakAgain() {
  for (const back of held.quieted.splice(0)) back();
}

function sideOf(box, el) {
  if (el.closest(ON_THE_SIDE)) return "right";
  return box.top > 96 ? "top" : "bottom";
}

function placeOf(tip, el) {
  const box = el.getBoundingClientRect();
  const wide = document.documentElement.clientWidth || innerWidth;
  const tall = document.documentElement.clientHeight || innerHeight;
  const { offsetWidth: w, offsetHeight: h } = tip;
  const side = sideOf(box, el);
  const at = side === "right"
    ? { x: box.right + GAP, y: box.top + (box.height - h) / 2 }
    : { x: box.left + (box.width - w) / 2, y: side === "top" ? box.top - h - GAP : box.bottom + GAP };
  return { side, x: Math.round(Math.max(EDGE, Math.min(at.x, wide - w - EDGE))), y: Math.round(Math.max(EDGE, Math.min(at.y, tall - h - EDGE))) };
}

function drawTip() {
  const tip = document.createElement("div");
  tip.id = TIP_ID;
  tip.className = "cell-tip";
  tip.setAttribute("role", "tooltip");
  tip.innerHTML = '<div class="cell-tip-in"><b></b><kbd></kbd><span></span></div>';
  document.body.append(tip);
  return tip;
}

function hideTip() {
  clearTimeout(held.timer);
  held.timer = 0;
  held.watch?.disconnect();
  held.watch = null;
  speakAgain();
  held.el = null;
  if (!held.tip) return;
  held.closedAt = Date.now();
  held.tip.classList.remove("on");
}

function showTip(el, parts) {
  if (!el.isConnected || !cellOn()) return void hideTip();
  held.tip = held.tip?.isConnected ? held.tip : drawTip();
  const { tip } = held;
  const glides = tip.classList.contains("on") || Date.now() - held.closedAt < WARM_MS;
  const [head, key, more] = tip.firstElementChild.children;
  head.textContent = phrase(parts.head);
  key.textContent = parts.key;
  key.hidden = !parts.key;
  more.textContent = parts.more;
  more.hidden = !parts.more;
  const { side, x, y } = placeOf(tip, el);
  tip.classList.toggle("glides", glides && tip.dataset.side === side && !calmly());
  tip.dataset.side = side;
  tip.style.transform = `translate(${x}px, ${y}px)`;
  tip.classList.add("on");
}

function arm(el, { hush = true } = {}) {
  if (el === held.el) return;
  const parts = withoutTheSeen(tipParts(saysOf(el)), el);
  const warm = !el.closest(STILL_RISING) && (!!held.tip?.classList.contains("on") || Date.now() - held.closedAt < WARM_MS);
  const { tip } = held;
  held.tip = null;
  hideTip();
  held.tip = tip;
  held.el = el;
  if (hush) {
    quiet(el);
    held.watch = new MutationObserver(() => {
      if (held.el !== el || !el.getAttribute("title")) return;
      quiet(el);
    });
    held.watch.observe(el, { attributes: true, attributeFilter: ["title"] });
  }
  if (!parts.head) return void tip?.classList.remove("on");
  if (!warm) tip?.classList.remove("on");
  held.timer = setTimeout(() => showTip(el, parts), warm ? 0 : WAIT_MS);
}

const besideAMenu = (el) => !el.closest(OPEN_MENU) && !!el.closest(".sv-composer")?.querySelector(OPEN_MENU);

function onOver(ev) {
  if (!cellOn() || ev.pointerType === "touch" || ev.buttons) return;
  const el = sayingAt(ev.target);
  if (el && (el === held.spent || besideAMenu(el))) return void (held.el && el !== held.el && hideTip());
  held.spent = null;
  if (!el) return void (held.el && hideTip());
  arm(el);
}

function onFocus(ev) {
  if (!cellOn() || !hasSay(ev.target) || !ev.target.matches(":focus-visible") || ev.target.matches(OWN_CARD)) return;
  arm(ev.target, { hush: false });
}

document.addEventListener("pointerover", onOver, true);

document.addEventListener("focusin", onFocus);

document.addEventListener("focusout", () => { if (held.el) hideTip(); });

document.documentElement.addEventListener("pointerleave", () => { if (held.el) hideTip(); });

function putAway() {
  if (!held.el && !held.tip?.classList.contains("on")) return;
  held.spent = held.el;
  hideTip();
}

for (const away of ["pointerdown", "keydown", "wheel"]) document.addEventListener(away, putAway, { capture: true, passive: true });

window.addEventListener("blur", () => { if (held.el) hideTip(); });

export { hideTip, tipParts, withoutTheSeen };
