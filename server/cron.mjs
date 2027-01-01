export function cleanTime(text) {
  const m = String(text || "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return "";
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return "";
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

function cronField(text, low, high) {
  const out = new Set();
  for (const part of String(text).split(",")) {
    const m = part.match(/^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/);
    if (!m) return null;
    const step = m[3] ? Number(m[3]) : 1;
    if (!step) return null;
    let from = m[1] === "*" ? low : Number(m[1]);
    let to = m[1] === "*" ? high : (m[2] !== undefined ? Number(m[2]) : from);
    if (m[1] === "*" && m[2] !== undefined) return null;
    if (from < low || to > high || from > to) return null;
    for (let n = from; n <= to; n += step) out.add(n);
  }
  return out;
}

export function parseCron(text) {
  const parts = String(text || "").trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const minute = cronField(parts[0], 0, 59);
  const hour = cronField(parts[1], 0, 23);
  const day = cronField(parts[2], 1, 31);
  const month = cronField(parts[3], 1, 12);
  const weekday = cronField(parts[4].replace(/\b7\b/g, "0"), 0, 6);
  if (!minute || !hour || !day || !month || !weekday) return null;
  return { minute, hour, day, month, weekday, dayStar: parts[2] === "*", weekdayStar: parts[4] === "*" };
}

export function cleanTimeZone(text) {
  const zone = String(text || "").trim();
  if (!zone || zone.length > 64) return "";
  try { return new Intl.DateTimeFormat("en-US", { timeZone: zone }).resolvedOptions().timeZone; } catch { return ""; }
}

const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function wallClock(at, timeZone = "") {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: cleanTimeZone(timeZone) || undefined,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short"
  }).formatToParts(new Date(at)).map((one) => [one.type, one.value]));
  const hour = Number(parts.hour) % 24;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour,
    minute: Number(parts.minute),
    weekday: WEEKDAYS[parts.weekday] ?? 0,
    clock: `${String(hour).padStart(2, "0")}:${parts.minute}`
  };
}

export function cronMatches(cron, wall) {
  if (!cron) return false;
  const dayOk = cron.dayStar && cron.weekdayStar ? true
    : cron.dayStar ? cron.weekday.has(wall.weekday)
      : cron.weekdayStar ? cron.day.has(wall.day)
        : cron.day.has(wall.day) || cron.weekday.has(wall.weekday);
  return dayOk && cron.month.has(wall.month) && cron.hour.has(wall.hour) && cron.minute.has(wall.minute);
}
