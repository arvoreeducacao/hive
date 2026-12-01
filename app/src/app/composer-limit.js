import { svCmd } from "./chat-stretches.js";
import { esc, phrase, st } from "./core.js";
import { addPlaceholder } from "./composer-actions.js";
import { addDrawerBanner, onDrawerAct } from "./composer-drawer.js";
import { composerIcon } from "./composer-icons.js";
import { onComposerDriver, paintComposer } from "./composer-modes.js";
import { snoozeSeats } from "./seat-marks.js";

const clockOf = (at) => (at ? new Date(at).toTimeString().slice(0, 5) : "");

const atOf = (value) => Date.parse(value || "") || Number(value) || 0;

const limited = (e, now = Date.now()) => (e.limitedUntil || 0) > now;

const resumeArmed = (e, now = Date.now()) => (e.resumeAt || 0) > now;

const backAt = (e) => e.resumeAt || e.limitBackAt || e.limitedUntil || 0;

function limitBanner(e, now = Date.now()) {
  if (!limited(e, now) || e.ask || e.planAsk || e.editing) return "";
  const when = clockOf(backAt(e));
  const resume = resumeArmed(e, now)
    ? `<span class="cp-limit-split"><span class="cp-limit-on">${composerIcon("check")}${esc(phrase("Resumes by itself at {when}", { when }))}</span>`
      + `<button type="button" class="cp-bbtn" data-act="limit-cancel">${esc(phrase("Cancel"))}</button></span>`
    : `<button type="button" class="cp-bbtn cp-limit-again" data-act="limit-resume">${esc(phrase("Resume at {when}", { when }))}</button>`;
  return `<section class="cp-ban cp-limit" role="status"><div class="cp-brow"><span class="cp-bi">${composerIcon("triangleAlert")}</span>`
    + `<span class="cp-bc"><span class="cp-bstrong">${esc(phrase("Usage limit reached"))}</span><span class="cp-bmuted cp-limit-why">${esc(phrase("every login on this machine is out of room · back at {when}", { when }))}</span></span></div>`
    + `<div class="cp-limit-acts">${resume}<button type="button" class="cp-bbtn cp-limit-snooze" data-act="limit-snooze">${composerIcon("alarm")}${esc(phrase("Snooze until the reset"))}</button></div></section>`;
}

function snoozeUntilReset(e) {
  const until = backAt(e);
  if (!until || e.where !== "local") return;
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

function noteLimit(e, ev, live) {
  if (ev.subtype === "every_account_spent" && ev.why !== "login") {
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

addDrawerBanner({ order: 35, html: (e) => limitBanner(e) });

onDrawerAct("limit-cancel", (e) => cancelResume(e));

onDrawerAct("limit-resume", (e) => resumeAgain(e));

onDrawerAct("limit-snooze", (e) => snoozeUntilReset(e));

addPlaceholder((e) => (limited(e) ? phrase("The message waits for the limit to come back") : ""));

export { limitBanner, noteLimit, snoozeUntilReset };
