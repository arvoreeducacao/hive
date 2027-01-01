import { cellOn } from "./cell-on.js";

const PRESS_COUNTS_MS = 2500;

const TICK_STAYS_MS = 1400;

const pressed = { el: null, at: 0 };

document.addEventListener("click", (event) => {
  pressed.el = event.target?.closest?.("button, [role='button']") || null;
  pressed.at = Date.now();
}, true);

const onScreen = (el) => {
  if (!el?.isConnected) return false;
  const box = el.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
};

function tickWhereItWasPressed() {
  const el = pressed.el;
  if (!cellOn() || Date.now() - pressed.at > PRESS_COUNTS_MS || !onScreen(el) || !el.querySelector("svg")) return false;
  clearTimeout(el._cellTick);
  el.classList.add("cell-ticked");
  el._cellTick = setTimeout(() => el.classList.remove("cell-ticked"), TICK_STAYS_MS);
  return true;
}

function composerOf(name = "") {
  const at = name ? `[data-name="${CSS.escape(name)}"]` : ":is(.open, .focused)";
  return document.querySelector(`#canvas > .tile${at} .sv-composer`);
}

const chatAround = () => (cellOn() && composerOf()?.closest(".sv")) || null;

function placeAtChat(el, name = "") {
  const form = cellOn() ? composerOf(name) : null;
  el.classList.toggle("at-chat", !!form);
  if (form) {
    if (form.previousElementSibling !== el) form.before(el);
  } else if (el.parentElement !== document.body) document.body.append(el);
}

export { chatAround, placeAtChat, tickWhereItWasPressed };
