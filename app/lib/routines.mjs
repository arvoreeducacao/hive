import { timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { slug } from "./naming.mjs";

export const TRIGGERS = ["once", "hourly", "daily", "weekdays", "weekly", "cron", "webhook"];
export const CHAT_MODES = ["new", "continue", "fresh"];
export const FRESH_SESSION_WAIT_MS = 10 * 60 * 1000;
export const HOOK_BODY_MAX = 64 * 1024;
export const HOOK_RATE_PER_MINUTE = 60;
export const HOOK_DELIVERIES_KEPT = 50;
const CREDENTIAL_KEY = /authorization|cookie|token|secret|signature|password|api[-_]?key/i;
export const ROUTINE_NAME_MAX = 60;
export const PROMPT_MAX = 8000;
export const PRECHECK_MAX = 600;
export const RUNS_KEPT = 20;
export const MISSED_GRACE_MS = 30 * 60 * 1000;
const CRON_SCAN_MINUTES = 60 * 24 * 60;
const WEEKDAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

export const routinesFile = (home) => join(home, "routines.json");

export function readRoutines(home) {
  try {
    if (!existsSync(routinesFile(home))) return [];
    const said = JSON.parse(readFileSync(routinesFile(home), "utf8"));
    return Array.isArray(said) ? said.filter((one) => one && one.id) : [];
  } catch { return []; }
}

export function writeRoutines(home, list) {
  mkdirSync(dirname(routinesFile(home)), { recursive: true });
  writeFileSync(routinesFile(home), `${JSON.stringify(list, null, 2)}\n`);
}

const oneLine = (text, max) => String(text || "").replace(/\s+/g, " ").trim().slice(0, max);

export function cleanTime(text) {
  const m = String(text || "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return "";
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return "";
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

export function cleanDate(text) {
  const m = String(text || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "";
  const at = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (at.getFullYear() !== Number(m[1]) || at.getMonth() !== Number(m[2]) - 1 || at.getDate() !== Number(m[3])) return "";
  return `${m[1]}-${m[2]}-${m[3]}`;
}

const cleanSeat = (text) => {
  const name = String(text || "").trim();
  return /^[\w][\w.-]{0,79}$/.test(name) ? name : "";
};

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

export const ROUTINE_AGENTS = ["claude", "codex", "kimi", "kiro", "cursor", "gemini", "antigravity", "opencode"];

export function cleanRoutine(body = {}) {
  const name = oneLine(body.name, ROUTINE_NAME_MAX);
  const prompt = String(body.prompt || "").trim().slice(0, PROMPT_MAX);
  const trigger = TRIGGERS.includes(body.trigger) ? body.trigger : "";
  if (!name) return { error: "give the routine a name — it is what the chat will be called" };
  if (!prompt) return { error: "write what the chat should do when it opens" };
  if (!trigger) return { error: "pick when it runs: once, hourly, daily, weekdays, weekly, a cron line or a webhook" };
  const time = trigger === "hourly" || trigger === "webhook" ? "" : cleanTime(body.time || "09:00");
  if (trigger !== "hourly" && trigger !== "cron" && trigger !== "webhook" && !time) return { error: "the time reads HH:MM, like 09:00" };
  const cron = trigger === "cron" ? String(body.cron || "").trim() : "";
  if (trigger === "cron" && !parseCron(cron)) return { error: "a cron line is five fields: minute hour day month weekday" };
  const date = trigger === "once" ? cleanDate(body.date) : "";
  if (trigger === "once" && !date) return { error: "pick the day it runs" };
  const weekday = trigger === "weekly" ? Math.min(6, Math.max(0, Math.floor(Number(body.weekday ?? 1)) || 0)) : 0;
  const where = body.where === "cloud" ? "cloud" : "local";
  const chat = CHAT_MODES.includes(body.chat) ? body.chat : "new";
  if (where === "cloud" && chat !== "new") return { error: "a remote routine opens a new chat every round" };
  const agent = ROUTINE_AGENTS.includes(body.agent) ? body.agent : "claude";
  return {
    name, prompt, trigger, time, date, cron, weekday, where, chat,
    seat: chat === "new" ? "" : cleanSeat(body.seat),
    precheck: String(body.precheck || "").trim().slice(0, PRECHECK_MAX),
    repo: oneLine(body.repo, 120),
    model: oneLine(body.model, 80),
    agent,
    structured: body.structured !== false,
    enabled: body.enabled !== false
  };
}

const atClock = (date, time) => {
  const [h, m] = time.split(":").map(Number);
  const out = new Date(date);
  out.setHours(h, m, 0, 0);
  return out;
};

export function nextRunAt(routine, from = Date.now()) {
  if (routine.trigger === "webhook") return 0;
  if (routine.trigger === "once") {
    const day = cleanDate(routine.date);
    const time = cleanTime(routine.time);
    if (!day || !time) return 0;
    const [y, m, d] = day.split("-").map(Number);
    const at = atClock(new Date(y, m - 1, d), time).getTime();
    return at > from ? at : 0;
  }
  const start = new Date(from);
  if (routine.trigger === "hourly") {
    const next = new Date(start);
    next.setMinutes(0, 0, 0);
    next.setHours(next.getHours() + 1);
    return next.getTime();
  }
  if (routine.trigger === "cron") {
    const cron = parseCron(routine.cron);
    if (!cron) return 0;
    const cursor = new Date(start);
    cursor.setSeconds(0, 0);
    cursor.setMinutes(cursor.getMinutes() + 1);
    for (let i = 0; i < CRON_SCAN_MINUTES; i++) {
      const dayOk = cron.dayStar && cron.weekdayStar ? true
        : cron.dayStar ? cron.weekday.has(cursor.getDay())
          : cron.weekdayStar ? cron.day.has(cursor.getDate())
            : cron.day.has(cursor.getDate()) || cron.weekday.has(cursor.getDay());
      if (cron.month.has(cursor.getMonth() + 1) && dayOk && cron.hour.has(cursor.getHours()) && cron.minute.has(cursor.getMinutes())) return cursor.getTime();
      cursor.setMinutes(cursor.getMinutes() + 1);
    }
    return 0;
  }
  const time = cleanTime(routine.time) || "09:00";
  for (let d = 0; d < 8; d++) {
    const day = new Date(start);
    day.setDate(day.getDate() + d);
    const at = atClock(day, time);
    if (at.getTime() <= start.getTime()) continue;
    if (routine.trigger === "weekdays" && (at.getDay() === 0 || at.getDay() === 6)) continue;
    if (routine.trigger === "weekly" && at.getDay() !== (routine.weekday ?? 1)) continue;
    return at.getTime();
  }
  return 0;
}

export function scheduleSay(routine) {
  const time = routine.time || "";
  if (routine.trigger === "once") return `once on ${routine.date} at ${time}`;
  if (routine.trigger === "hourly") return "every hour, on the hour";
  if (routine.trigger === "daily") return `every day at ${time}`;
  if (routine.trigger === "weekdays") return `weekdays at ${time}`;
  if (routine.trigger === "weekly") return `every ${WEEKDAY_NAMES[routine.weekday ?? 1]} at ${time}`;
  if (routine.trigger === "cron") return `cron ${routine.cron}`;
  if (routine.trigger === "webhook") return "when its webhook is called";
  return "";
}

export function newRoutine(clean, { id, now }) {
  return { id, ...clean, createdAt: now, updatedAt: now, nextAt: nextRunAt(clean, now), runs: [] };
}

export function editRoutine(routine, clean, { now }) {
  const next = { ...routine, ...clean, updatedAt: now };
  next.nextAt = nextRunAt(next, now);
  return next;
}

export function dueRoutines(list, now = Date.now()) {
  return (list || []).filter((one) => one.enabled && one.nextAt && one.nextAt <= now);
}

export function missedRoutine(routine, now = Date.now()) {
  return !!routine.nextAt && now - routine.nextAt > MISSED_GRACE_MS;
}

export const keepsItsChat = (routine) => routine.chat === "continue" || routine.chat === "fresh";

export function recordRun(routine, { bind = "", ...run }, { now }) {
  const runs = [{ at: now, ...run }, ...(routine.runs || [])].slice(0, RUNS_KEPT);
  const spent = routine.trigger === "once" && !run.byHand;
  return { ...routine, ...(bind ? { seat: bind } : {}), ...(spent ? { enabled: false } : {}), runs, lastRunAt: now, nextAt: nextRunAt(routine, now) };
}

export function seatNameFor(routine, now = Date.now()) {
  const stamp = new Date(now);
  const clock = `${String(stamp.getHours()).padStart(2, "0")}${String(stamp.getMinutes()).padStart(2, "0")}`;
  return `${slug(routine.name).slice(0, 28) || "routine"}-${clock}`;
}

export function spawnBodyOf(routine, now = Date.now()) {
  return {
    prompt: routine.prompt,
    name: keepsItsChat(routine) ? slug(routine.name).slice(0, 40) || "routine" : seatNameFor(routine, now),
    title: routine.name,
    errand: routine.name,
    where: routine.where || "local",
    repo: routine.repo || "",
    model: routine.model || "",
    agent: routine.agent || "claude",
    structured: routine.structured !== false,
    routine: routine.id
  };
}

function pathIn(value, path) {
  let at = value;
  for (const key of String(path).split(".").filter(Boolean)) {
    if (at === null || typeof at !== "object") return undefined;
    at = at[key];
  }
  return at;
}

const shown = (value) => (value === undefined || value === null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value));

export function quietHeaders(headers = {}) {
  return Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), CREDENTIAL_KEY.test(key) ? "[redacted]" : String(value)]));
}

export function renderHookPrompt(template, { body = {}, query = {}, headers = {} } = {}) {
  const quiet = quietHeaders(headers);
  const quietQuery = Object.fromEntries(Object.entries(query).map(([key, value]) => [key, CREDENTIAL_KEY.test(key) ? "[redacted]" : value]));
  return String(template || "").replace(/\{\{\s*(body|query|headers)(?:\.([\w.-]+))?\s*\}\}/g, (_, where, path) => {
    const source = where === "body" ? body : where === "query" ? quietQuery : quiet;
    return shown(path ? pathIn(source, where === "headers" ? path.toLowerCase() : path) : source);
  }).slice(0, PROMPT_MAX);
}

function sameToken(given, kept) {
  const a = Buffer.from(given);
  const b = Buffer.from(kept);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function hookAllows(routine, { token, delivery = "", now = Date.now(), recent = [] }) {
  if (routine?.trigger !== "webhook" || !routine.enabled) return { ok: false, status: 404 };
  if (!routine.hookToken || !sameToken(String(token || ""), routine.hookToken)) return { ok: false, status: 404 };
  if (delivery && (routine.deliveries || []).includes(delivery)) return { ok: false, status: 200, duplicate: true };
  if (recent.filter((at) => now - at < 60000).length >= HOOK_RATE_PER_MINUTE) return { ok: false, status: 429 };
  return { ok: true };
}

export function noteDelivery(routine, delivery) {
  if (!delivery) return routine;
  return { ...routine, deliveries: [delivery, ...(routine.deliveries || [])].slice(0, HOOK_DELIVERIES_KEPT) };
}

export async function startFreshSession(name, { command, wait = (ms) => new Promise((done) => setTimeout(done, ms)), now = Date.now, timeoutMs = FRESH_SESSION_WAIT_MS, everyMs = 1000 }) {
  const began = await command(name, { type: "control", op: "startFresh", clean: true });
  if (!began?.ok) return { ok: false, error: began?.error || "the chat did not start a fresh session" };
  const until = now() + timeoutMs;
  while (now() < until) {
    await wait(everyMs);
    const said = await command(name, { type: "control", op: "transferStatus" });
    const phase = said?.data?.phase;
    if (phase === "done") return { ok: true };
    if (phase === "failed") return { ok: false, error: said.data.error || "the fresh session failed" };
  }
  return { ok: false, error: "the fresh session did not start in time" };
}
