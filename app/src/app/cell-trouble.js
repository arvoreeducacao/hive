import { esc, phrase } from "./core.js";

const CHEVRON = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;

const seeSays = (open) => phrase(open ? "Hide the error" : "See the error");

function troubleHtml({ title, text, raw = "", acts = [] }) {
  const see = raw ? `<button type="button" class="cell-bt txt trb-see" data-trouble="see" aria-expanded="false"><span>${esc(seeSays(false))}</span>${CHEVRON}</button>` : "";
  return `<section class="cell-trouble" role="status"><p class="trb-title">${esc(title)}</p><p class="trb-why">${esc(text)}</p>`
    + `<div class="trb-acts">${acts.map(([act, label, main]) => `<button type="button" class="cell-bt${main ? " main" : ""}" data-trouble="${esc(act)}">${esc(label)}</button>`).join("")}${see}</div>`
    + `${raw ? `<div class="trb-raw" hidden><pre>${esc(raw)}</pre><button type="button" class="cell-bt txt" data-trouble="copy">${esc(phrase("Copy"))}</button></div>` : ""}</section>`;
}

async function copyError(button, raw) {
  const said = await navigator.clipboard.writeText(raw).then(() => true, () => false);
  button.textContent = phrase(said ? "Copied" : "Copy");
}

function troubleAct(ev) {
  const button = ev.target.closest?.("[data-trouble]");
  if (!button) return "";
  const act = button.dataset.trouble;
  const box = button.closest(".cell-trouble").querySelector(".trb-raw");
  if (act === "see") {
    box.hidden = !box.hidden;
    button.setAttribute("aria-expanded", String(!box.hidden));
    button.firstChild.textContent = seeSays(!box.hidden);
    return "";
  }
  if (act === "copy") {
    copyError(button, box.querySelector("pre").textContent);
    return "";
  }
  return act;
}

export { troubleAct, troubleHtml };
