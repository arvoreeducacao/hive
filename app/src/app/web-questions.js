import { esc, phrase } from "./core.js";
import { passkeyCard } from "./web-passkey.js";

const MANY = 2;

const open = new Map();
const asked = new Map();
let desk = null;

const bridge = () => window.seatBrowser || null;

const questionOn = (name, wcId = 0) => [...open.values()].find((one) => one.name === name && (!wcId || one.wcId === wcId)) || null;

const KINDS = { alert: "an alert", confirm: "a question with OK and Cancel", prompt: "a question that wants a text" };

const sayQuestion = (one) => one.kind === "passkey" ? `the page asked for a passkey of ${one.host}: a card on it shows a QR code for the person to scan with their phone, and only the person can do that — ask them to open this page in the Hive, or cancel it with browser_dialog and accept false` : `the page stopped on ${KINDS[one.kind]}: "${one.text}" — nothing else on it moves until browser_dialog answers`;

async function answerQuestion(one, said) {
  if (!open.has(one.id)) return { error: "that question was already answered" };
  if (one.kind === "passkey" && said.ok) return { error: sayQuestion(one) };
  return (await bridge()?.answer(one.id, said)) || { error: "answering a page needs the desktop app" };
}

function cardOf(one) {
  if (one.kind === "passkey") return document.body.appendChild(passkeyCard(one, (said) => answerQuestion(one, said)));
  const many = (asked.get(one.wcId) || 0) >= MANY;
  const el = document.createElement("section");
  el.className = "web-ask";
  el.innerHTML = `<form class="web-ask-card" role="alertdialog" aria-labelledby="${one.id}-who" aria-describedby="${one.id}-text"><h3 class="web-ask-who" id="${one.id}-who">${esc(one.host ? phrase("{host} says", { host: one.host }) : phrase("This page says"))}</h3><p class="web-ask-text" id="${one.id}-text">${esc(one.text)}</p>${one.kind === "prompt" ? `<input type="text" class="web-ask-field" aria-label="${esc(one.text || phrase("Your answer"))}">` : ""}${many ? `<label class="web-ask-hush"><input type="checkbox"><span>${esc(phrase("Do not let this page ask again"))}</span></label>` : ""}<div class="web-ask-do">${one.kind === "alert" ? "" : `<button type="button" class="web-ask-no">${esc(phrase("Cancel"))}</button>`}<button type="submit" class="web-ask-yes">${esc(phrase("OK"))}</button></div></form>`;
  const field = el.querySelector(".web-ask-field");
  if (field) field.value = one.value || "";
  const send = (ok) => answerQuestion(one, { ok, text: field?.value || "", hush: !!el.querySelector(".web-ask-hush input")?.checked });
  el.addEventListener("click", (event) => event.stopPropagation());
  el.querySelector("form").addEventListener("submit", (event) => { event.preventDefault(); send(true); });
  el.querySelector(".web-ask-no")?.addEventListener("click", () => send(false));
  el.leave = () => send(false);
  document.body.appendChild(el);
  return el;
}

function paintQuestions() {
  if (!open.size || !desk) return;
  for (const one of open.values()) {
    const stage = desk.stageOf(one.name);
    const shown = !!stage && stage.tab === one.tab && questionOn(one.name) === one;
    if (!shown) {
      if (one.el) one.el.hidden = true;
      continue;
    }
    const arrives = !one.el;
    one.el ||= cardOf(one);
    one.el.hidden = false;
    one.el.classList.toggle("lift", !!stage.lift);
    one.el.style.left = `${Math.round(stage.left)}px`;
    one.el.style.top = `${Math.round(stage.top)}px`;
    one.el.style.width = `${Math.round(stage.width)}px`;
    one.el.style.height = `${Math.round(stage.height)}px`;
    if (!arrives || !desk.mayFocus(one.name)) continue;
    const first = one.el.querySelector(".web-ask-field") || one.el.querySelector(".web-ask-yes:not([hidden])") || one.el.querySelector(".web-ask-card");
    first.focus();
    first.select?.();
  }
}

function questionSaid(said) {
  if (!said?.id) return;
  if (said.over) {
    const one = open.get(said.id);
    open.delete(said.id);
    if (!one) return;
    const back = one.el?.contains(document.activeElement);
    one.el?.remove();
    if (back) desk.giveBack(one.name);
    paintQuestions();
    return;
  }
  const known = open.get(said.id);
  if (known) {
    Object.assign(known, said);
    known.el?.refresh?.();
    return;
  }
  const page = desk.pageOf(said.wcId);
  if (!page) return bridge()?.answer(said.id, { ok: false });
  if (said.kind !== "passkey") asked.set(said.wcId, (asked.get(said.wcId) || 0) + 1);
  const one = { ...said, name: page.name, tab: page.tab.id, el: null };
  open.set(one.id, one);
  if (desk.tabDriven(one.name) === one.tab) desk.stopped(one.name, sayQuestion(one));
  paintQuestions();
}

function startWebQuestions(deps) {
  desk = deps;
  bridge()?.onQuestion?.(questionSaid);
}

window.addEventListener("keydown", (event) => {
  const el = document.activeElement?.closest?.(".web-ask");
  if (!el) return;
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopImmediatePropagation();
    el.leave();
    return;
  }
  if (event.key !== "Tab") return;
  const all = [...el.querySelectorAll("input, button")].filter((one) => !one.hidden);
  const at = all.indexOf(document.activeElement);
  event.preventDefault();
  event.stopImmediatePropagation();
  all[(at + (event.shiftKey ? -1 : 1) + all.length) % all.length].focus();
}, true);

export { answerQuestion, paintQuestions, questionOn, questionSaid, sayQuestion, startWebQuestions };
