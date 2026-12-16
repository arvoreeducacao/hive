import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { cacheSavingsOf, costOf, priceOf } from "./pricing.mjs";
import { renameOver } from "../../server/engine/rename-over.mjs";

export const USAGE_HISTORY_FILE = "usage-history.json";

export const HISTORY_KEEP_DAYS = 120;

export const COST_PERIODS = [
  { key: "24h", hours: 24 },
  { key: "7d", days: 7 },
  { key: "30d", days: 30 },
  { key: "90d", days: 90 }
];

const HOUR_MS = 3_600_000;

const TOKEN_FIELDS = ["input", "output", "cache_read", "cache_write"];

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const pad = (n) => String(n).padStart(2, "0");

export function localDate(at) {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function shiftDate(date, days) {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return localDate(d.getTime());
}

export function firstHourOf(now, hours = 24) {
  return (Math.floor(now / HOUR_MS) - hours + 1) * HOUR_MS;
}

export const emptyHistory = () => ({ version: 1, days: {} });

function cleanTokens(raw) {
  return Object.fromEntries(TOKEN_FIELDS.map((field) => [field, Math.max(0, Number(raw?.[field]) || 0)]));
}

function cleanDay(raw) {
  const models = raw && typeof raw.models === "object" && !Array.isArray(raw.models) ? raw.models : {};
  return {
    sessions: Array.isArray(raw?.sessions) ? raw.sessions.filter((one) => typeof one === "string") : [],
    models: Object.fromEntries(Object.entries(models).map(([model, tokens]) => [model, cleanTokens(tokens)]))
  };
}

export function cleanHistory(raw) {
  const days = raw && typeof raw.days === "object" && !Array.isArray(raw.days) ? raw.days : {};
  return { version: 1, days: Object.fromEntries(Object.entries(days).filter(([date]) => DATE.test(date)).map(([date, day]) => [date, cleanDay(day)])) };
}

export function pruneHistory(history, today, keepDays = HISTORY_KEEP_DAYS) {
  const oldest = shiftDate(today, 1 - keepDays);
  const kept = Object.entries(history.days).filter(([date]) => date >= oldest && date <= today).sort(([a], [b]) => a.localeCompare(b));
  return { version: 1, days: Object.fromEntries(kept) };
}

function higherOf(before, after) {
  return Object.fromEntries(TOKEN_FIELDS.map((field) => [field, Math.max(before[field], after[field])]));
}

export function mergeHistory(history, scannedDays, { today, keepDays = HISTORY_KEEP_DAYS }) {
  const days = { ...history.days };
  for (const scanned of scannedDays || []) {
    if (!DATE.test(scanned?.date || "")) continue;
    const fresh = cleanDay(scanned);
    const held = days[scanned.date] || { sessions: [], models: {} };
    const models = { ...held.models };
    for (const [model, tokens] of Object.entries(fresh.models)) models[model] = higherOf(cleanTokens(models[model]), tokens);
    days[scanned.date] = { sessions: [...new Set([...held.sessions, ...fresh.sessions])].sort(), models };
  }
  return pruneHistory({ version: 1, days }, today, keepDays);
}

export async function readHistory(file) {
  try {
    return cleanHistory(JSON.parse(await readFile(file, "utf8")));
  } catch {
    return emptyHistory();
  }
}

export async function writeHistory(file, history) {
  await mkdir(dirname(file), { recursive: true });
  const draft = `${file}.${process.pid}.tmp`;
  await writeFile(draft, `${JSON.stringify(history)}\n`);
  await renameOver(draft, file);
}

function pricedModels(models, unpriced) {
  const named = {};
  for (const [model, raw] of Object.entries(models || {})) {
    const tokens = cleanTokens(raw);
    if (!TOKEN_FIELDS.some((field) => tokens[field])) continue;
    const price = priceOf(model);
    if (!price.exact) unpriced.set(price.name, price.as);
    const into = named[price.name] ||= { input: 0, output: 0, cache_read: 0, cache_write: 0, usd: 0, saved_usd: 0 };
    for (const field of TOKEN_FIELDS) into[field] += tokens[field];
    into.usd += costOf(tokens, price);
    into.saved_usd += cacheSavingsOf(tokens, price);
  }
  return named;
}

const distinctSessions = (buckets) => new Set(buckets.flatMap((one) => one?.sessions || [])).size;

export function costSummary(history, scannedHours, { now }) {
  const today = localDate(now);
  const longest = Math.max(...COST_PERIODS.map((one) => one.days || 0));
  const dates = Array.from({ length: longest }, (_, at) => shiftDate(today, at + 1 - longest));
  const firstHour = firstHourOf(now);
  const hourOf = new Map((scannedHours || []).map((one) => [Date.parse(one?.at), one]));
  const hourStarts = Array.from({ length: 24 }, (_, at) => firstHour + at * HOUR_MS);
  const unpriced = new Map();
  const days = dates.map((date) => ({ date, models: pricedModels(history.days[date]?.models, unpriced) }));
  const hours = hourStarts.map((start) => ({ at: new Date(start).toISOString(), models: pricedModels(hourOf.get(start)?.models, unpriced) }));
  const conversationsIn = (period) => period.hours
    ? distinctSessions(hourStarts.map((start) => hourOf.get(start)))
    : distinctSessions(dates.slice(-period.days).map((date) => history.days[date]));
  return {
    periods: COST_PERIODS.map((period) => ({ ...period, conversations: conversationsIn(period) })),
    days,
    hours,
    since: Object.keys(history.days).sort().find((date) => Object.keys(history.days[date].models).length) || null,
    unpriced: [...unpriced].map(([name, as]) => ({ name, as }))
  };
}

export async function withCostHistory(data, file, { now = Date.now() } = {}) {
  const { cost_buckets: scanned, ...rest } = data;
  const history = mergeHistory(await readHistory(file), scanned?.days, { today: localDate(now) });
  await writeHistory(file, history).catch(() => {});
  return { ...rest, cost: costSummary(history, scanned?.hours, { now }) };
}
