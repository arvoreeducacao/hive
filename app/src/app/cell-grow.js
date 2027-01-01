import { cellOn } from "./cell-on.js";
import { svConvShowNow } from "./conversation-model.js";
import { holdStill, keepsItsPlace } from "./cell-still.js";
import { calmly } from "./pure-helpers.js";

const GROW = { duration: 260, easing: "cubic-bezier(.3, 0, .2, 1)" };

const stays = (el) => !cellOn() || calmly() || document.hidden || !el?.isConnected || !el.animate;

const px = (value) => `${value}px`;

const marginUnder = (el) => parseFloat(getComputedStyle(el).marginBottom) || 0;

function growTo(e, el, change) {
  if (stays(el)) return change();
  keepsItsPlace(el, () => {
    const was = el.offsetHeight;
    change();
    const now = el.offsetHeight;
    if (now === was) return;
    holdStill(e);
    el.classList.add("grows");
    const done = () => el.classList.remove("grows");
    el.animate([{ height: px(was) }, { height: px(now) }], GROW).finished.then(done, done);
  });
}

function reachOf(el) {
  let next = el.nextElementSibling;
  while (next && !next.offsetHeight) next = next.nextElementSibling;
  const box = el.getBoundingClientRect();
  const scale = box.width / (el.offsetWidth || box.width) || 1;
  return next ? (next.getBoundingClientRect().top - box.top) / scale : box.height / scale + marginUnder(el);
}

function measured(el, read) {
  el.style.contentVisibility = "visible";
  const said = read();
  requestAnimationFrame(() => requestAnimationFrame(() => { el.style.contentVisibility = ""; }));
  return said;
}

const beingEdited = (e) => e.scroll?.querySelector?.(":scope > .sv-edit");

const boxOf = (edit) => edit.querySelector(".sv-edit-box");

function openEdit(e, bubble, change) {
  if (stays(bubble)) return change();
  const reach = reachOf(bubble);
  const wide = bubble.offsetWidth;
  const block = change();
  svConvShowNow(e);
  const edit = beingEdited(e);
  if (!edit) return block;
  const box = boxOf(edit);
  edit.style.setProperty("--was-wide", px(wide));
  if (box.offsetWidth !== wide) box.animate([{ minWidth: px(wide), width: px(wide) }, { width: px(box.offsetWidth) }], GROW);
  const tall = edit.offsetHeight;
  const grown = reachOf(edit) - reach;
  if (!grown) return block;
  holdStill(e);
  edit.animate([{ height: px(Math.max(0, tall - grown)) }, { height: px(tall) }], GROW);
  return block;
}

function editPlace(e) {
  const edit = beingEdited(e);
  return stays(edit) ? null : { reach: reachOf(edit), wide: boxOf(edit).offsetWidth };
}

function bubbleLands(e, bubble, place) {
  const { under, shrunk, wide } = measured(bubble, () => ({ under: marginUnder(bubble), shrunk: place.reach - reachOf(bubble), wide: bubble.offsetWidth }));
  bubble.animate([{ boxShadow: "0 0 0 1.5px var(--k-ink-2)", minWidth: px(place.wide) }, { boxShadow: "0 0 0 1.5px transparent", minWidth: px(wide) }], GROW);
  if (!shrunk) return;
  holdStill(e);
  bubble.animate([{ marginBottom: px(under + shrunk) }, { marginBottom: px(under) }], GROW);
}

function lightBack(e) {
  e.scroll.classList.add("edit-ends");
  setTimeout(() => e.scroll.classList.remove("edit-ends"), GROW.duration);
}

function closeEdit(e, change) {
  const place = editPlace(e);
  if (!place) return change();
  const after = beingEdited(e).nextElementSibling;
  if (after) lightBack(e);
  change();
  svConvShowNow(e);
  const bubble = after ? after.previousElementSibling : e.scroll.lastElementChild;
  if (bubble?.matches(".sv-user")) bubbleLands(e, bubble, place);
}

function landEdited(e, place) {
  if (!place) return;
  svConvShowNow(e);
  const bubble = [...e.scroll.querySelectorAll(":scope > .sv-user")].at(-1);
  if (bubble) bubbleLands(e, bubble, place);
}

export { closeEdit, editPlace, growTo, landEdited, openEdit };
