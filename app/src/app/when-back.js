import { phrase, spokenNow } from "/assets/i18n.mjs";

function whenBack(at, now = new Date()) {
  if (!at) return "";
  const then = new Date(at);
  const time = then.toTimeString().slice(0, 5);
  if (then.toDateString() === now.toDateString()) return time;
  return phrase("{time} on {day}", { time, day: then.toLocaleDateString(spokenNow(), { day: "2-digit", month: "2-digit" }) });
}

export { whenBack };
