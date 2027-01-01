import { spokenNow } from "/assets/i18n.mjs";
import { fillLimitCard, goesOutSays, limitCardHtml, limitFace } from "./cell-limit.js";
import { cellOn } from "./cell-on.js";
import { svCmd } from "./chat-stretches.js";
import { esc, every, phrase, st } from "./core.js";
import { addPlaceholder } from "./composer-actions.js";
import { addDrawerBanner, onDrawerAct } from "./composer-drawer.js";
import { composerIcon } from "./composer-icons.js";
import { onComposerDriver, onComposerMode, paintComposer } from "./composer-modes.js";
import { providerAccounts } from "./providers.js";
import { snoozeSeats } from "./seat-marks.js";
import { structPool } from "./structured-seats.js";
import { whenBack } from "./when-back.js";

const LIMIT_BEAT = 10_000;

const atOf = (value) => Date.parse(value || "") || Number(value) || 0;

const limited = (e, now = Date.now()) => (e.limitedUntil || 0) > now;

const resumeArmed = (e, now = Date.now()) => (e.resumeAt || 0) > now;

const backAt = (e) => e.resumeAt || e.limitBackAt || e.limitedUntil || 0;

const asideHere = (e) => e.where === "local";

const faceOf = (e, now) => limitFace({
  back: backAt(e),
  from: e.limitFrom || 0,
  armed: e.limitTurning ? e.limitTurning.on : resumeArmed(e, now),
  accounts: asideHere(e) ? providerAccounts(e.agent || "claude") : []
}, now);

function limitBanner(e, now = Date.now()) {
  if (!limited(e, now) || e.ask || e.editing) return "";
  if (cellOn()) return limitCardHtml(faceOf(e, now), { aside: asideHere(e) });
  const when = whenBack(backAt(e));
  const why = phrase("No account has room left. It comes back at {when}", { when });
  const resume = resumeArmed(e, now)
    ? `<span class="cp-limit-split"><span class="cp-limit-on">${composerIcon("check")}${esc(phrase("Goes on by itself at {when}", { when }))}</span>`
      + `<button type="button" class="cp-bbtn" data-act="limit-cancel">${esc(phrase("Cancel"))}</button></span>`
    : `<button type="button" class="cp-bbtn cp-limit-again" data-act="limit-resume">${esc(phrase("Go on by itself at {when}", { when }))}</button>`;
  return `<section class="cp-ban cp-limit" role="status"><div class="cp-brow"><span class="cp-bi">${composerIcon("triangleAlert")}</span>`
    + `<span class="cp-bc"><span class="cp-bstrong">${esc(phrase("Usage limit reached"))}</span><span class="cp-bmuted cp-limit-why">${esc(why)}</span></span></div>`
    + `<div class="cp-limit-acts">${resume}<button type="button" class="cp-bbtn cp-limit-snooze" data-act="limit-snooze">${composerIcon("alarm")}${esc(phrase("Set aside until then"))}</button></div></section>`;
}

function heldBanner(e) {
  const html = limitBanner(e);
  if (!html || !cellOn()) {
    e.limitCard = null;
    return html;
  }
  if (e.limitCard?.tongue !== spokenNow()) e.limitCard = { html, tongue: spokenNow() };
  return e.limitCard.html;
}

const cardOf = (e) => (cellOn() ? e.host?.querySelector(":scope > .sv-drawer .cp-limit") : null);

function fillCard(e, now = Date.now()) {
  const card = cardOf(e);
  if (card && limited(e, now)) fillLimitCard(card, faceOf(e, now));
}

function snoozeUntilReset(e) {
  const until = backAt(e);
  if (!until || !asideHere(e)) return;
  snoozeSeats([e.name], until);
}

async function cancelResume(e) {
  const said = await svCmd(e, { type: "control", op: "cancelResume" });
  if (said?.ok) { e.resumeAt = 0; paintComposer(e); }
}

async function resumeAgain(e) {
  const said = await svCmd(e, { type: "control", op: "planResume" });
  if (said?.ok && said.data?.at) { e.resumeAt = said.data.at; paintComposer(e); }
}

async function turnLimit(e, hit) {
  if (e.limitTurning) return;
  e.limitTurning = { on: hit.getAttribute("aria-checked") !== "true" };
  fillCard(e);
  await (e.limitTurning.on ? resumeAgain(e) : cancelResume(e));
  e.limitTurning = null;
  fillCard(e);
}

function limitStart(e, ev) {
  const until = atOf(ev.until);
  return until && until === e.limitBackAt && e.limitFrom ? e.limitFrom : atOf(ev.ts) || Date.now();
}

function noteLimit(e, ev, live) {
  if (ev.subtype === "every_account_spent" && ev.why !== "login") {
    e.limitFrom = limitStart(e, ev);
    e.limitedUntil = atOf(ev.until) || Date.now();
    e.limitBackAt = atOf(ev.until);
    if (live && st.threadRules?.limitReached === "snooze") queueMicrotask(() => snoozeUntilReset(e));
  } else if (ev.subtype === "resume_planned") {
    e.resumeAt = atOf(ev.at);
    if (e.resumeAt > (e.limitedUntil || 0)) e.limitedUntil = e.resumeAt;
  } else if (ev.subtype === "resume_cancelled") {
    e.resumeAt = 0;
  } else if (ev.subtype === "resumed_after_limit") {
    e.limitedUntil = 0;
    e.resumeAt = 0;
  } else return false;
  if (live) paintComposer(e);
  return false;
}

onComposerDriver({
  note: noteLimit,
  saw(e, ev, live) {
    if (ev.type !== "result" || ev.is_error || !limited(e)) return;
    e.limitedUntil = 0;
    e.resumeAt = 0;
    if (live) paintComposer(e);
  }
});

addDrawerBanner({ order: 35, html: (e) => heldBanner(e) });

onComposerMode({ paint: (e) => fillCard(e) });

every("limit-clock", LIMIT_BEAT, () => {
  if (!cellOn()) return;
  for (const e of structPool.values()) {
    if (!e.host?.isConnected || !cardOf(e)) continue;
    if (limited(e)) fillCard(e);
    else paintComposer(e);
  }
});

onDrawerAct("limit-turn", (e, hit) => turnLimit(e, hit));

onDrawerAct("limit-cancel", (e) => cancelResume(e));

onDrawerAct("limit-resume", (e) => resumeAgain(e));

onDrawerAct("limit-snooze", (e) => snoozeUntilReset(e));

addPlaceholder((e) => {
  if (!limited(e)) return "";
  return cellOn() && resumeArmed(e) ? goesOutSays(backAt(e)) : phrase("The message waits for the limit to come back");
});

export { limitBanner, noteLimit, snoozeUntilReset };
