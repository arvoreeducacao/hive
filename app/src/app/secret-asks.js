import { firstWordsOf } from "./cell-opening.js";
import { codeFieldHtml, drawCode, listenToCodes } from "./code-field.js";
import { apiGet, esc, paintHooks, phrase, st } from "./core.js";
import { placeAtChat } from "./cell-say.js";
import { render } from "./arrange.js";

const POLL_MS = 2000;
const LAST_SEEN_MS = 260;
const ONE_TIME_CODE = "one-time code";

st.secretAsks = [];

let host = null;
let typed = new Map();
let plain = new Set();
const pasting = new Set();
const picks = new Map();
let polling = 0;
const settledHere = new Map();
const SETTLED_HOLD_MS = 10000;

const KEY_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/></svg>';

const siteOf = (url) => { try { return new URL(url).host; } catch { return ""; } };

function openOutside(url) {
  if (!/^https?:/i.test(url || "")) return;
  if (window.seatBrowser?.openExternal) window.seatBrowser.openExternal(url);
  else window.open(url, "_blank", "noopener,noreferrer");
}

function placeHtml(ask) {
  if (!ask.envKey) return `<div class="sa-note">${esc(phrase("It never enters the conversation: the chat only gets the path of a private file, deleted in 24 hours."))}</div>`;
  return `<div class="sa-note">${esc(phrase("It never enters the conversation: the Hive writes it as {key} in the .env of the hub, and the chat never gets the value.", { key: ask.envKey }))}</div>
    ${ask.replaces ? `<div class="sa-note sa-warn">${esc(phrase("{key} already has a value in the .env. This one replaces it.", { key: ask.envKey }))}</div>` : ""}
    ${ask.vault ? `<label class="sa-vault"><input type="checkbox" name="vault"${plain.has(ask.id) ? "" : " checked"}><span>${esc(phrase("Keep the value in 1Password; the .env gets only the reference"))}</span></label>` : ""}`;
}

const FIELD_NAMES = ["card number", "expiry", "expiry month", "expiry year", "security code", "cardholder name", "username", "password", "one-time code"];

const fieldSaid = (name) => (FIELD_NAMES.includes(name) ? phrase(name) : name);

const isCode = (field) => !!field.code || field.name === ONE_TIME_CODE;

const onlyCode = (ask) => byHand(ask) && ask.fill.fields.length === 1 && isCode(ask.fill.fields[0]);

function fieldHtml(field, at) {
  if (isCode(field)) return `<label class="sa-field"><span>${esc(fieldSaid(field.name))}</span>${codeFieldHtml({ size: field.code, at, label: fieldSaid(field.name) })}</label>`;
  return `<label class="sa-field"><span>${esc(fieldSaid(field.name))}</span><input class="sa-input" type="password" data-at="${at}" spellcheck="false" autocomplete="new-password"></label>`;
}

const byHand = (ask) => !ask.fill.item || pasting.has(ask.id);

function choicesHtml(ask) {
  if (byHand(ask) || !ask.fill.choices.length) return "";
  const chosen = picks.get(ask.id) ?? 0;
  return `<div class="sa-choices" role="radiogroup" aria-label="${esc(phrase("Which item is it?"))}">${ask.fill.choices.map((one, at) => `<label class="sa-choice"><input type="radio" name="pick" value="${at}"${at === chosen ? " checked" : ""}><span class="sa-choice-said"><b>${esc(one.title)}</b><small>${esc([one.hint, one.vault].filter(Boolean).join(" · "))}</small></span></label>`).join("")}</div>`;
}

function fillHtml(ask, who) {
  const { fields, item, page } = ask.fill;
  const site = siteOf(page) || page;
  const others = [...new Set(fields.map((one) => one.host))].filter((host) => host && host !== site);
  const code = onlyCode(ask);
  const rows = code
    ? codeFieldHtml({ size: fields[0].code, at: 0, label: fieldSaid(ONE_TIME_CODE) })
    : byHand(ask)
    ? fields.map(fieldHtml).join("")
    : `<div class="sa-fields">${fields.map((one) => `<span class="sa-chip">${esc(fieldSaid(one.name))}</span>`).join("")}</div>`;
  const from = byHand(ask) ? "" : ask.fill.choices.length ? phrase("Which item is it?") : phrase("From 1Password: {item}", { item });
  return `<form class="sa-card sa-fill" data-id="${esc(ask.id)}" autocomplete="off">
    <div class="sa-head"><span class="sa-icon">${KEY_ICON}</span><span class="sa-title">${esc(phrase("{seat} wants to fill in a page", { seat: who }))}</span></div>
    <div class="sa-label">${esc(code ? phrase("Code for {site}", { site }) : phrase("Fill in {site}", { site }))}</div>
    ${ask.why ? `<div class="sa-why">${esc(ask.why)}</div>` : ""}
    ${from ? `<div class="sa-from">${esc(from)}</div>` : ""}
    ${choicesHtml(ask)}
    ${rows}
    ${others.length ? `<div class="sa-note">${esc(phrase("The fields belong to {host}.", { host: others.join(", ") }))}</div>` : ""}
    <div class="sa-note">${esc(code ? phrase("You can paste the whole message. The chat never sees the code.") : phrase("The chat never sees the values."))}</div>
    <div class="sa-acts">${item ? `<button type="button" class="sa-page" data-hand="1">${esc(byHand(ask) ? phrase("Use 1Password") : phrase("Paste instead"))}</button>` : ""}<button type="button" class="sa-no" data-decline="1">${esc(phrase("Decline"))}</button><button type="submit" class="sa-yes">${esc(phrase("Fill in"))}</button></div>
    <div class="sa-err" role="alert" hidden></div>
  </form>`;
}

function cardHtml(ask) {
  const seat = (st.data?.sessions || []).find((one) => one.name === ask.seat);
  const who = firstWordsOf(seat) || seat?.title || ask.seat;
  if (ask.fill) return fillHtml(ask, who);
  const site = siteOf(ask.url);
  return `<form class="sa-card" data-id="${esc(ask.id)}" autocomplete="off">
    <div class="sa-head"><span class="sa-icon">${KEY_ICON}</span><span class="sa-title">${esc(phrase("{seat} needs a secret", { seat: who }))}</span></div>
    <div class="sa-label">${esc(ask.label)}</div>
    ${ask.why ? `<div class="sa-why">${esc(ask.why)}</div>` : ""}
    ${ask.code ? codeFieldHtml({ size: ask.code, label: ask.label }) : `<input class="sa-input" type="password" name="value" placeholder="${esc(phrase("Paste the secret"))}" spellcheck="false" autocomplete="new-password">`}
    ${placeHtml(ask)}
    <div class="sa-acts">${site ? `<button type="button" class="sa-page" data-page="${esc(ask.url)}" title="${esc(ask.url)}">${esc(phrase("Open {site}", { site }))}</button>` : ""}<button type="button" class="sa-no" data-decline="1">${esc(phrase("Decline"))}</button><button type="submit" class="sa-yes">${esc(phrase("Save secret"))}</button></div>
    <div class="sa-err" hidden></div>
  </form>`;
}

const shapeOf = (ask) => (ask.fill ? `${ask.id}:${byHand(ask) ? "hand" : ask.fill.choices.length}` : ask.id);

function paint() {
  if (!host) {
    host = document.createElement("div");
    host.id = "secret-asks";
    listenToCodes(host, { full: sendWhole });
    host.addEventListener("submit", (event) => { event.preventDefault(); event.stopPropagation(); send(event.target, false); });
    host.addEventListener("click", (event) => {
      const page = event.target.closest("[data-page]");
      if (page) return openOutside(page.dataset.page);
      const hand = event.target.closest("[data-hand]")?.closest(".sa-card");
      if (hand) {
        if (hand.dataset.busy) return;
        if (!pasting.delete(hand.dataset.id)) pasting.add(hand.dataset.id);
        return paint();
      }
      if (event.target.closest("[data-decline]")) send(event.target.closest(".sa-card"), true);
    });
    host.addEventListener("input", (event) => {
      const card = event.target.closest(".sa-card");
      if (!card) return;
      if (event.target.name === "pick") return void picks.set(card.dataset.id, Number(event.target.value));
      if (event.target.dataset.at) return void typed.set(card.dataset.id, [...card.querySelectorAll("[data-at]")].map((one) => one.value));
      if (event.target.name !== "vault") return void typed.set(card.dataset.id, event.target.value);
      if (event.target.checked) plain.delete(card.dataset.id);
      else plain.add(card.dataset.id);
    });
  }
  placeAtChat(host, st.secretAsks[0]?.seat || "");
  const ids = `${st.secretAsks.map(shapeOf).join(",")}|${phrase("Save secret")}`;
  if (host.dataset.ids === ids) return;
  host.dataset.ids = ids;
  host.innerHTML = st.secretAsks.map(cardHtml).join("");
  for (const card of host.querySelectorAll(".sa-card")) {
    const kept = typed.get(card.dataset.id);
    for (const [at, input] of [...card.querySelectorAll(".sa-input")].entries()) {
      input.value = (Array.isArray(kept) ? kept[at] : kept) || "";
      if (input.dataset.code) drawCode(input);
    }
  }
  host.querySelector(".sa-input, .sa-fill .sa-yes")?.focus({ preventScroll: true });
}

const isShort = (input) => !input.value || (input.dataset.code && input.value.length < Number(input.dataset.code));

function sendWhole(input) {
  const card = input.closest(".sa-card");
  if (card.querySelectorAll(".sa-input").length > 1) return;
  setTimeout(() => { if (input.isConnected && !isShort(input)) send(card, false); }, LAST_SEEN_MS);
}

const askOf = (card) => st.secretAsks.find((one) => one.id === card.dataset.id);

function answerOf(card, ask) {
  if (!ask?.fill) {
    const vault = card.querySelector('[name="vault"]');
    const input = card.querySelector(".sa-input");
    const { value } = input;
    return !isShort(input) ? { value, ...(vault ? { vault: vault.checked } : {}) } : null;
  }
  if (!byHand(ask)) return ask.fill.choices.length ? { pick: Number(card.querySelector('[name="pick"]:checked')?.value ?? 0) } : {};
  const boxes = [...card.querySelectorAll("[data-at]")];
  return boxes.some(isShort) ? null : { values: boxes.map((one) => one.value) };
}

async function send(card, decline) {
  if (!card) return;
  const id = card.dataset.id;
  const ask = askOf(card);
  const answer = decline ? { decline: true } : answerOf(card, ask);
  if (!answer) return [...card.querySelectorAll(".sa-input")].find(isShort)?.focus();
  if (card.dataset.busy) return;
  const save = card.querySelector(".sa-yes");
  const before = save.textContent;
  card.dataset.busy = "1";
  card.querySelector(".sa-err").hidden = true;
  if (!decline) save.textContent = !ask?.fill ? phrase("Saving…") : byHand(ask) ? phrase("Filling in…") : phrase("Waiting for 1Password…");
  const said = await fetch("/api/secrets/answer", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, ...answer })
  }).then((r) => r.json()).catch((wrong) => ({ error: String(wrong?.message || wrong) }));
  delete card.dataset.busy;
  save.textContent = before;
  if (said?.error) {
    const err = card.querySelector(".sa-err");
    err.hidden = false;
    err.textContent = said.error;
    return;
  }
  if (said?.ask?.state === "pending") return pull();
  typed.delete(id);
  plain.delete(id);
  settledHere.set(id, Date.now());
  await pull();
}

function stillOpen(ask) {
  const at = settledHere.get(ask.id);
  if (at === undefined) return true;
  if (Date.now() - at < SETTLED_HOLD_MS) return false;
  settledHere.delete(ask.id);
  return true;
}

function take(listed) {
  const asks = listed.filter(stillOpen);
  const changed = asks.map(shapeOf).join(",") !== st.secretAsks.map(shapeOf).join(",");
  st.secretAsks = asks;
  for (const id of [...typed.keys()]) if (!asks.some((one) => one.id === id)) typed.delete(id);
  for (const kept of [plain, pasting, picks]) for (const id of [...kept.keys()]) if (!asks.some((one) => one.id === id)) kept.delete(id);
  paint();
  if (changed && st.seatsKnown) render({ animate: false });
}

async function pull() {
  const said = await apiGet("/api/secrets/pending").catch(() => null);
  take(Array.isArray(said?.asks) ? said.asks : []);
}

function startSecretAsks() {
  if (polling) return;
  pull();
  polling = setInterval(pull, POLL_MS);
}

function stopSecretAsks() {
  clearInterval(polling);
  polling = 0;
}

function takeSecretAsks(carried) {
  if (!Array.isArray(carried)) return startSecretAsks();
  stopSecretAsks();
  take(carried);
}

paintHooks.push(() => { if (host && st.secretAsks.length) placeAtChat(host, st.secretAsks[0].seat); });

pull();

export { startSecretAsks, takeSecretAsks };
