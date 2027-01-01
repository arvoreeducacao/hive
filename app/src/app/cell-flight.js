import { cellOn } from "./cell-on.js";
import { calmly } from "./pure-helpers.js";

const WIDTH_SLACK = 0.05;
const FLY_MS = 460;

const FRAMES_TO_WAIT = 12;

const LAND = "cubic-bezier(.2, .8, .2, 1)";

const stay = () => {};

const eased = (t) => 1 - (1 - t) ** 3;

export function between(from, to, t) {
  const k = eased(Math.min(1, Math.max(0, t)));
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
}

const still = () => !cellOn() || calmly() || document.hidden;

const inset = (el) => {
  const worn = getComputedStyle(el);
  return { x: Number.parseFloat(worn.paddingLeft) || 0, y: Number.parseFloat(worn.paddingTop) || 0 };
};

function follow(host, words, find) {
  let shadow = null;
  let hidden = null;
  let began = 0;
  let waited = 0;
  const show = () => {
    if (!hidden) return;
    hidden.style.visibility = "";
    hidden.style.contentVisibility = "";
  };
  const land = () => {
    shadow?.remove();
    show();
  };
  const step = (now) => {
    const el = find();
    if (!el?.offsetWidth || !host.isConnected) {
      waited += 1;
      return waited > FRAMES_TO_WAIT ? land() : void requestAnimationFrame(step);
    }
    if (hidden !== el) {
      show();
      hidden = el;
      el.style.visibility = "hidden";
      el.style.contentVisibility = "visible";
    }
    if (!shadow) {
      began = now;
      shadow = el.cloneNode(true);
      for (const name of ["data-cid", "data-uuid", "data-seq", "id"]) shadow.removeAttribute(name);
      shadow.setAttribute("aria-hidden", "true");
      shadow.classList.add("cell-flying");
      shadow.style.visibility = "";
      shadow.style.width = `${el.getBoundingClientRect().width + WIDTH_SLACK}px`;
      host.append(shadow);
      shadow.animate?.([{ backgroundColor: "transparent" }, {}], { duration: FLY_MS, easing: LAND });
    }
    const pad = inset(el);
    const base = host.getBoundingClientRect();
    const at = el.getBoundingClientRect();
    const spot = between({ x: words.x - pad.x, y: words.y - pad.y }, { x: at.left, y: at.top }, (now - began) / FLY_MS);
    shadow.style.transform = `translate(${spot.x - base.left}px, ${spot.y - base.top}px)`;
    if (now - began >= FLY_MS) return land();
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export const saidEl = (e, cid) => e.scroll?.querySelector(`.sv-user[data-cid="${CSS.escape(cid)}"]`);

export function takeOff(host, from) {
  if (still() || !from?.offsetWidth) return stay;
  const box = from.getBoundingClientRect();
  const pad = inset(from);
  const words = { x: box.left + pad.x, y: box.top + pad.y };
  return (find) => follow(host, words, find);
}

export function joinLine(row, from) {
  if (still() || !row?.offsetWidth || !from?.offsetWidth) return;
  const down = from.getBoundingClientRect().top - row.getBoundingClientRect().top;
  row.animate?.([{ opacity: 0, transform: `translateY(${Math.round(down)}px)` }, { opacity: 1, transform: "none" }], { duration: FLY_MS, easing: LAND });
}

export function nameLands(slot) {
  if (still() || !slot?.offsetWidth) return;
  slot.animate?.([{ clipPath: "inset(0 100% 0 0)", opacity: .3 }, { clipPath: "inset(0 0 0 0)", opacity: 1 }], { duration: FLY_MS, easing: LAND });
}
