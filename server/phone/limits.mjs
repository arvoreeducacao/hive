const SAYS_SPENT = /^\s*you'?ve hit your [\w' -]{0,40}limit\b[^\n]{0,160}\s*$/i;
const GOES_ON = new Set(["user", "assistant", "tool", "question", "shot", "page"]);

export const LIMIT_SETTLES_MS = 10 * 1000;
export const LIMIT_LATE_MS = 2 * 60 * 1000;

const MINUTE_MS = 60 * 1000;
const DAYS_FROM_HOURS = 48;

export const isSpent = (value) => !!value && (value.type === "assistant" ? value.spent === true || SAYS_SPENT.test(String(value.text || "")) : value.type === "result" && (value.spent === true || SAYS_SPENT.test(String(value.error || ""))));

export const isLimitNote = (value) => value?.type === "note" && value.subtype === "limit";

export const tookOver = (value) => value?.type === "note" && value.subtype === "account_changed" && value.passed === true;

function fromNote(before, value, at) {
  const held = before || { at, until: 0 };
  if (value.state === "back") return null;
  if (value.state === "out") return { ...held, all: true, until: Number(value.until) || held.until, resume: 0, cancelled: false };
  if (value.state === "planned") return { ...held, all: true, resume: Number(value.until) || 0, cancelled: false };
  if (value.state === "cancelled") return { ...held, all: true, resume: 0, cancelled: true };
  return held;
}

export function nextLimit(before, value, at = 0) {
  if (isSpent(value)) return { at: before?.at || at, until: Number(value.until) || before?.until || 0, all: !!before?.all, resume: before?.resume || 0, cancelled: !!before?.cancelled };
  if (isLimitNote(value)) return fromNote(before, value, at);
  return tookOver(value) || GOES_ON.has(value?.type) ? null : before;
}

export function shapeOf(limit, now = Date.now()) {
  const back = limit.resume || limit.until || 0;
  return { from: limit.at || 0, back, goesOn: !!limit.resume, late: isLate(back, now) };
}

export const isLate = (back, now = Date.now()) => back > 0 && now - back > LIMIT_LATE_MS;

export function limitShare({ from, back }, now = Date.now()) {
  if (!from || back <= from || isLate(back, now)) return null;
  return Math.min(1, Math.max(0, (now - from) / (back - from)));
}

export function limitOf(rows, { at: atOf, now = Date.now() }) {
  const limit = rows.reduce((held, one) => (one.locked ? held : nextLimit(held, one.value, atOf(one))), null);
  return limit && (limit.all || now - limit.at >= LIMIT_SETTLES_MS) ? shapeOf(limit, now) : null;
}

const dayOf = (at) => new Date(at).setHours(0, 0, 0, 0);

export function whenBack(back, { say, locale, now }) {
  const days = Math.round((dayOf(back) - dayOf(now)) / 86400000);
  const hour = new Date(back).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  if (days === 0) return say("at {hour}", { hour });
  if (days === 1) return say("tomorrow at {hour}", { hour });
  const day = new Date(back).toLocaleDateString(locale, days > 1 && days < 7 ? { weekday: "long" } : { day: "numeric", month: "long" });
  return say("{day} at {hour}", { day, hour });
}

export function leftSays(ms, say) {
  const minutes = Math.ceil(ms / MINUTE_MS);
  if (minutes < 1) return say("any moment now", {});
  if (minutes < 60) return say("in {n} min", { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours >= DAYS_FROM_HOURS) return say("in {n} days", { n: Math.round(hours / 24) });
  return hours < 24 && minutes % 60 ? say("in {h} h {m} min", { h: hours, m: minutes % 60 }) : say("in {n} h", { n: hours });
}

const WHY = {
  late: "the limit was due back {when}. Send a message and the chat goes on",
  goesOn: "the chat goes on by itself {when}",
  waits: "it comes back {when}. Send a message then and the chat goes on",
  unknown: "the chat waits for an account to have room again"
};

export const NO_ROOM = "no account has room left";

const upper = (text) => `${text.charAt(0).toLocaleUpperCase()}${text.slice(1)}`;

export function limitWords({ back, goesOn, late }, { say, locale, now = Date.now() }) {
  const why = !back ? WHY.unknown : late ? WHY.late : goesOn ? WHY.goesOn : WHY.waits;
  return { title: upper(say(NO_ROOM, {})), text: upper(say(why, back ? { when: whenBack(back, { say, locale, now }) } : {})) };
}

export function limitFace({ back, goesOn }, { say, locale, now = Date.now() }) {
  if (!back) return { title: upper(say(NO_ROOM, {})), left: "", text: `${upper(say(WHY.unknown, {}))}.` };
  const when = whenBack(back, { say, locale, now });
  if (isLate(back, now)) return { title: upper(say("due back {when}", { when })), left: "", text: `${upper(say("send a message and the chat goes on", {}))}.` };
  const text = [say(NO_ROOM, {}), ...(goesOn ? [] : [say("after that, send a message", {})])].map((one) => `${upper(one)}.`).join(" ");
  return { title: upper(say("back {when}", { when })), left: leftSays(back - now, say), text };
}

export function limitLine(shape, { say, locale, now = Date.now() }) {
  if (shape.late) return { lit: "", text: limitWords(shape, { say, locale, now }).text };
  if (!shape.back) return { lit: "", text: upper(say(NO_ROOM, {})) };
  const lit = upper(say("back {when}", { when: whenBack(shape.back, { say, locale, now }) }));
  return { lit, text: `${lit} ${say(shape.goesOn ? "and goes on by itself" : "and waits for your message", {})}` };
}
