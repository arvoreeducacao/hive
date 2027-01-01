import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { memoFile } from "./file-memo.mjs";
import { renameOverSync } from "../../server/engine/rename-over.mjs";
import { PLACES_MAX, keptPlace, keptWatch, listenEvery, toolToWatch } from "./park-places.mjs";

export { parkWakeText as wakeText } from "../assets/park-wake.mjs";

export const PARK_FILE = "parked.json";
export const PARK_MIN_MS = 5 * 60 * 1000;
export const PARK_MAX_MS = 30 * 24 * 60 * 60 * 1000;
export const PARK_OPEN_MS = 7 * 24 * 60 * 60 * 1000;
export const PARK_CHECK_EVERY_MS = 60 * 60 * 1000;
export const PARK_WATCH_EVERY_MS = 15 * 60 * 1000;
export const PARK_CHECK_MIN_MS = 5 * 60 * 1000;
export const PARK_CHECK_MAX_MS = 24 * 60 * 60 * 1000;
export const PARK_CHECK_TIMEOUT_MS = 60 * 1000;
export const PARK_TASK_MAX = 600;
export const PARK_WHY_MAX = 300;
export const PARK_CHECK_MAX = 600;

const SEAT_NAME = /^[a-z0-9][a-z0-9_-]{0,79}$/;

const oneLine = (raw, max) => String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, max);

const everyOf = (raw) => (Number.isFinite(raw) && raw > 0 ? Math.min(PARK_CHECK_MAX_MS, Math.max(PARK_CHECK_MIN_MS, raw)) : 0);

function newsOf({ reply = [], watch = null, every = 0 }) {
  return { ...(reply.length ? { reply } : {}), ...(watch ? { watch } : {}), ...(every ? { every } : {}) };
}

function keptPark(one) {
  if (!one || typeof one !== "object" || !Number.isFinite(one.until)) return null;
  const task = oneLine(one.task, PARK_TASK_MAX);
  if (!task) return null;
  const reply = (Array.isArray(one.reply) ? one.reply : []).slice(0, PLACES_MAX).map(keptPlace).filter(Boolean);
  return {
    until: one.until,
    task,
    why: oneLine(one.why, PARK_WHY_MAX),
    check: String(one.check || "").trim().slice(0, PARK_CHECK_MAX),
    at: Number.isFinite(one.at) ? one.at : 0,
    checkedAt: Number.isFinite(one.checkedAt) ? one.checkedAt : 0,
    ...newsOf({ reply, watch: keptWatch(one.watch), every: everyOf(one.every) })
  };
}

const heldJson = memoFile((text) => {
  try { return JSON.parse(text); } catch { return null; }
});

export function readParked(home) {
  const raw = heldJson(join(home, PARK_FILE));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const parks = {};
  for (const [name, one] of Object.entries(raw)) {
    const park = SEAT_NAME.test(name) ? keptPark(one) : null;
    if (park) parks[name] = park;
  }
  return parks;
}

export function writeParked(home, parks) {
  mkdirSync(home, { recursive: true });
  const file = join(home, PARK_FILE);
  writeFileSync(`${file}.tmp`, JSON.stringify(parks, null, 2));
  renameOverSync(`${file}.tmp`, file);
}

export function untilOf(raw) {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : NaN;
  const said = String(raw ?? "").trim();
  if (!said) return NaN;
  return Date.parse(said);
}

function dateOf(body, now) {
  const open = body.until === undefined || body.until === null || String(body.until).trim() === "";
  if (open && (body.check || body.watch || placesIn(body.reply).length)) return { until: now + PARK_OPEN_MS };
  const until = untilOf(body.until);
  if (!Number.isFinite(until)) return { error: "until needs a date and time, like 2026-11-19T10:00:00-03:00" };
  if (until - now < PARK_MIN_MS) return { error: "until is less than 5 minutes away — wait inside this turn instead of parking" };
  if (until - now > PARK_MAX_MS) return { error: "until is more than 30 days away — pick a nearer date, or leave it as a task for the person" };
  return { until };
}

export function placesIn(raw) {
  return (Array.isArray(raw) ? raw : [raw]).map((one) => String(one ?? "").trim()).filter(Boolean);
}

export function cleanPark(body = {}, now = Date.now()) {
  const { until, error } = dateOf(body, now);
  if (error) return { error };
  const task = oneLine(body.task, PARK_TASK_MAX);
  if (!task) return { error: "say what you will do when you wake — that line is what wakes you" };
  const reply = placesIn(body.reply);
  if (reply.length > PLACES_MAX) return { error: `the hive listens to at most ${PLACES_MAX} places for one chat` };
  const watched = toolToWatch(body.watch);
  if (watched.error) return { error: watched.error };
  return {
    park: {
      until,
      task,
      why: oneLine(body.why, PARK_WHY_MAX),
      check: String(body.check || "").trim().slice(0, PARK_CHECK_MAX),
      at: now,
      checkedAt: 0,
      ...newsOf({ watch: watched.watch, every: everyOf(Number(body.every) * 60 * 1000) })
    },
    reply
  };
}

export function dueParks(parks, now = Date.now()) {
  return Object.entries(parks || {}).filter(([, one]) => one.until <= now).map(([name]) => name);
}

export const checkEvery = (park) => park.every || (park.watch ? PARK_WATCH_EVERY_MS : PARK_CHECK_EVERY_MS);

export function checksDue(parks, now = Date.now()) {
  return Object.entries(parks || {})
    .filter(([, one]) => (one.check || one.watch) && one.until > now && now - Math.max(one.checkedAt || 0, one.at || 0) >= checkEvery(one))
    .map(([name]) => name);
}

export function listensDue(parks, listenedAt, now = Date.now()) {
  return Object.entries(parks || {})
    .filter(([name, one]) => one.reply?.length && one.until > now && now - (listenedAt.get(name) || 0) >= listenEvery(one, now))
    .map(([name]) => name);
}

export function parkedOf(park) {
  if (!park) return null;
  return {
    until: park.until, task: park.task, why: park.why, check: !!park.check, at: park.at,
    ...(park.reply?.length ? { reply: park.reply.map((place) => place.name) } : {})
  };
}

export function withParks(sessions, parks) {
  return (sessions || []).map((seat) => {
    const park = seat.where === "local" ? parks?.[seat.name] : null;
    return park ? { ...seat, parked: parkedOf(park) } : seat;
  });
}
