import { esc, phrase } from "./core.js";
import { accountDisplayName } from "./providers.js";
import { whenBack } from "./when-back.js";

const MINUTE = 60_000;

const DAYS_FROM_HOURS = 48;

const dayOf = (at) => new Date(at).setHours(0, 0, 0, 0);

const isTomorrow = (at, now) => Math.round((dayOf(at) - dayOf(now)) / 86_400_000) === 1;

const clockOf = (at) => whenBack(at, new Date(at));

const saysWhen = (at, now, today, tomorrow) => (isTomorrow(at, now) ? phrase(tomorrow, { when: clockOf(at) }) : phrase(today, { when: whenBack(at, new Date(now)) }));

const goesOutSays = (at, now = Date.now()) => saysWhen(at, now, "Your message goes out at {when}", "Your message goes out tomorrow at {when}");

function leftSays(ms) {
  const minutes = Math.ceil(ms / MINUTE);
  if (minutes < 1) return phrase("any moment now");
  if (minutes < 60) return phrase("in {n} min", { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours >= DAYS_FROM_HOURS) return phrase("in {n} days", { n: Math.round(hours / 24) });
  return hours < 24 && minutes % 60 ? phrase("in {h} h {m} min", { h: hours, m: minutes % 60 }) : phrase("in {n} h", { n: hours });
}

function accountHours(accounts, now) {
  const known = accounts
    .filter((one) => one.loggedIn && !one.paused && one.spent?.why !== "login" && Number(one.spent?.until) > now)
    .sort((a, b) => a.spent.until - b.spent.until)
    .map((one) => ({ name: accountDisplayName(one), when: isTomorrow(one.spent.until, now) ? phrase("tomorrow, {when}", { when: clockOf(one.spent.until) }) : whenBack(one.spent.until, new Date(now)) }));
  return known.length > 1 ? known : [];
}

function limitFace({ back, from = 0, armed = false, accounts = [] }, now = Date.now()) {
  const says = armed ? ["No account has room left"] : ["No account has room left", "After that, send a message"];
  return {
    title: saysWhen(back, now, "Back at {when}", "Back tomorrow at {when}"),
    left: leftSays(back - now),
    why: says.map((one) => `${phrase(one)}.`).join(" "),
    armed,
    full: from > 0 && back > from ? `${(Math.min(1, Math.max(0, (now - from) / (back - from))) * 100).toFixed(1)}%` : "",
    accounts: accountHours(accounts, now)
  };
}

const hoursHtml = (accounts) => accounts.map((one) => `<li><b>${esc(one.name)}</b>${esc(one.when)}</li>`).join("");

function limitCardHtml(face, { aside = true } = {}) {
  return `<section class="cp-ban cp-limit"><div class="cp-limit-top"><div class="cp-limit-say" role="status">`
    + `<p class="cp-limit-line"><b class="cp-limit-title">${esc(face.title)}</b><span class="cp-limit-left" aria-live="off">${esc(face.left)}</span></p>`
    + `<p class="cp-limit-why">${esc(face.why)}</p></div>`
    + `<div class="cp-limit-end"><button type="button" class="cp-limit-turn" role="switch" aria-checked="${face.armed}" data-act="limit-turn"><span>${esc(phrase("Go on by itself"))}</span><i aria-hidden="true"></i></button>`
    + `${aside ? `<button type="button" class="cp-limit-aside" data-act="limit-snooze">${esc(phrase("Leave it aside until then"))}</button>` : ""}</div></div>`
    + `<div class="cp-limit-bar" aria-hidden="true" style="--full:${face.full || "0%"}"${face.full ? "" : " hidden"}><i></i></div>`
    + `<ul class="cp-limit-hours" aria-label="${esc(phrase("When each account comes back"))}"${face.accounts.length ? "" : " hidden"}>${hoursHtml(face.accounts)}</ul></section>`;
}

function sayIn(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

function fillLimitCard(card, face) {
  sayIn(card.querySelector(".cp-limit-title"), face.title);
  sayIn(card.querySelector(".cp-limit-left"), face.left);
  sayIn(card.querySelector(".cp-limit-why"), face.why);
  const turn = card.querySelector(".cp-limit-turn");
  if (turn.getAttribute("aria-checked") !== String(face.armed)) turn.setAttribute("aria-checked", String(face.armed));
  const bar = card.querySelector(".cp-limit-bar");
  bar.hidden = !face.full;
  if (face.full && bar.style.getPropertyValue("--full") !== face.full) bar.style.setProperty("--full", face.full);
  const hours = card.querySelector(".cp-limit-hours");
  const known = face.accounts.map((one) => `${one.name} ${one.when}`).join("\n");
  if (hours.dataset.known !== known) {
    hours.dataset.known = known;
    hours.innerHTML = hoursHtml(face.accounts);
  }
  hours.hidden = !face.accounts.length;
}

export { fillLimitCard, goesOutSays, leftSays, limitCardHtml, limitFace };
