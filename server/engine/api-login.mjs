import { appendFileSync, chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { renameOverSync } from "./rename-over.mjs";

export const API_LOGIN_FILE = "api-login.json";

export const API_SPEND_PREFIX = "api-spend-";

const pad = (n) => String(n).padStart(2, "0");

export function spendFileOf(dir, at) {
  const day = new Date(at);
  return join(dir, `${API_SPEND_PREFIX}${day.getFullYear()}-${pad(day.getMonth() + 1)}.ndjson`);
}

function spendFilesBetween(dir, since, now) {
  const files = [];
  const last = new Date(now);
  for (let month = new Date(new Date(since).getFullYear(), new Date(since).getMonth(), 1); month <= last; month = new Date(month.getFullYear(), month.getMonth() + 1, 1)) {
    files.push(spendFileOf(dir, month.getTime()));
  }
  return files;
}

export const VERCEL_GATEWAY_URL = "https://ai-gateway.vercel.sh";

const bearer = (key) => ({ authorization: `Bearer ${key}` });

const KEY_MAKERS = [
  {
    via: "anthropic",
    shape: /^sk-ant-[A-Za-z0-9_-]{20,400}$/,
    door: "https://api.anthropic.com/v1/models?limit=1",
    headers: (key) => ({ "x-api-key": key, "anthropic-version": "2023-06-01" }),
    env: (key) => ({ ANTHROPIC_API_KEY: key }),
  },
  {
    via: "vercel",
    shape: /^vck_[A-Za-z0-9_-]{16,400}$/,
    door: `${VERCEL_GATEWAY_URL}/v1/credits`,
    headers: bearer,
    env: (key) => ({ ANTHROPIC_BASE_URL: `${VERCEL_GATEWAY_URL}/claude-code`, ANTHROPIC_AUTH_TOKEN: key, ANTHROPIC_API_KEY: "" }),
  },
];

const KEY_ENV_NAMES = ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL"];

const makerOf = (key) => KEY_MAKERS.find((one) => one.shape.test(String(key || ""))) || null;

export const apiKeyVia = (key) => makerOf(key)?.via || "";

export function apiLoginEnv(login) {
  return makerOf(login?.key)?.env(login.key) || {};
}

export function envWithoutApiLogin(env, own = process.env) {
  const bare = { ...env };
  for (const name of KEY_ENV_NAMES) {
    if (own[name] === undefined) delete bare[name];
    else bare[name] = own[name];
  }
  return bare;
}

export const LATEST_RENEWAL_DAY = 28;

export const BUDGET_CEILING_USD = 100000;

export const SMALLEST_BUDGET_LEFT_USD = 0.01;

export const SMALLEST_TURN_BUDGET_USD = 3;

export function turnFloorUsd(budgetUsd) {
  return Math.max(SMALLEST_BUDGET_LEFT_USD, Math.min(SMALLEST_TURN_BUDGET_USD, Number(budgetUsd) / 4 || 0));
}

const toCents = (usd) => Math.round(usd * 100) / 100;

export function budgetFrom({ budgetUsd, renewsOn } = {}) {
  const usd = Number(budgetUsd);
  if (!Number.isFinite(usd) || usd <= 0 || usd > BUDGET_CEILING_USD) throw new Error("the monthly limit is an amount of dollars above zero");
  const day = Number(renewsOn);
  if (!Number.isInteger(day) || day < 1 || day > LATEST_RENEWAL_DAY) throw new Error(`the renewal day is a day of the month from 1 to ${LATEST_RENEWAL_DAY}`);
  return { budgetUsd: toCents(usd), renewsOn: day };
}

export function readApiLogin(dir) {
  if (!dir) return null;
  try {
    const held = JSON.parse(readFileSync(join(dir, API_LOGIN_FILE), "utf8"));
    if (!makerOf(held?.key)) return null;
    return { key: held.key, ...budgetFrom(held) };
  } catch {
    return null;
  }
}

export function writeApiLogin(dir, { key, budgetUsd, renewsOn }) {
  if (!makerOf(key)) throw new Error("not a key the hive knows: it starts with sk-ant- or vck_");
  const kept = { key, ...budgetFrom({ budgetUsd, renewsOn }) };
  const file = join(dir, API_LOGIN_FILE);
  const scratch = `${file}.${process.pid}.tmp`;
  writeFileSync(scratch, JSON.stringify(kept, null, 2), { mode: 0o600 });
  renameOverSync(scratch, file);
  chmodSync(file, 0o600);
  return kept;
}

export function periodOf(renewsOn, now = Date.now()) {
  const at = new Date(now);
  let from = new Date(at.getFullYear(), at.getMonth(), renewsOn);
  if (from.getTime() > now) from = new Date(at.getFullYear(), at.getMonth() - 1, renewsOn);
  const until = new Date(from.getFullYear(), from.getMonth() + 1, renewsOn);
  return { from: from.getTime(), until: until.getTime() };
}

export function noteApiSpend(dir, usd, { at = Date.now(), seat = "" } = {}) {
  const spent = Number(usd);
  if (!dir || !(spent > 0)) return false;
  appendFileSync(spendFileOf(dir, at), `${JSON.stringify({ at, usd: spent, seat })}\n`, { mode: 0o600 });
  return true;
}

export function apiSpentSince(dir, since, now = Date.now()) {
  let text = "";
  for (const one of spendFilesBetween(dir, since, now)) {
    try {
      text += readFileSync(one, "utf8");
    } catch {}
  }
  let sum = 0;
  for (const line of text.split("\n")) {
    if (!line) continue;
    try {
      const one = JSON.parse(line);
      if (Number(one.at) >= since && Number(one.usd) > 0) sum += Number(one.usd);
    } catch {}
  }
  return sum;
}

export function apiRoom(dir, now = Date.now()) {
  const login = readApiLogin(dir);
  if (!login) return null;
  const { from, until } = periodOf(login.renewsOn, now);
  const spentUsd = toCents(apiSpentSince(dir, from, now));
  const leftUsd = toCents(Math.max(0, login.budgetUsd - spentUsd));
  return {
    via: apiKeyVia(login.key),
    budgetUsd: login.budgetUsd,
    renewsOn: login.renewsOn,
    spentUsd,
    leftUsd,
    from,
    until,
    percent: Math.min(100, Math.round((spentUsd / login.budgetUsd) * 100)),
    dry: leftUsd < turnFloorUsd(login.budgetUsd),
  };
}

export function budgetRefusal(room) {
  if (!room) return { why: "budget", until: 0, says: "this API key reached its limit for the month" };
  const says = room.leftUsd >= SMALLEST_BUDGET_LEFT_USD
    ? `this API key has only $${room.leftUsd.toFixed(2)} of its $${room.budgetUsd.toFixed(2)} for the month left, too little for a turn`
    : `this API key reached its limit of $${room.budgetUsd.toFixed(2)} for the month`;
  return { why: "budget", until: room.until || 0, says };
}

export function costMeter(seen = 0) {
  let last = Number(seen) > 0 ? Number(seen) : 0;
  return {
    get seen() { return last; },
    restart() { last = 0; },
    read(total) {
      const now = Number(total);
      if (!(now > 0)) return 0;
      const grew = now >= last ? now - last : now;
      last = now;
      return grew;
    },
  };
}

export async function checkApiKey(key, { ask = fetch, timeoutMs = 10000 } = {}) {
  const maker = makerOf(key);
  if (!maker) return { ok: false, checked: false, via: "" };
  let said;
  try {
    said = await ask(maker.door, { headers: maker.headers(key), signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    return { ok: true, checked: false };
  }
  if (said.status === 401 || said.status === 403) return { ok: false, checked: true, via: maker.via };
  return { ok: true, checked: true };
}
