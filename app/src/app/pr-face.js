import { esc } from "./core.js";

const lost = new Set();

const letterOf = (who) => `<span class="tp-av tp-letter" aria-hidden="true">${esc(who.slice(0, 1).toUpperCase())}</span>`;

function faceHtml(who) {
  if (!who) return "";
  if (lost.has(who)) return letterOf(who);
  return `<img class="tp-av" data-face="${esc(who)}" src="https://github.com/${encodeURIComponent(who)}.png?size=40" alt="" loading="lazy">`;
}

document.addEventListener("error", (event) => {
  const who = event.target?.matches?.("img.tp-av[data-face]") ? event.target.dataset.face : "";
  if (!who) return;
  lost.add(who);
  event.target.outerHTML = letterOf(who);
}, true);

export { faceHtml };
