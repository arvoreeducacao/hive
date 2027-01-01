import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { apiRoom } from "./api-login.mjs";
import { renameOver } from "./rename-over.mjs";

export const DEFAULT_ACCOUNT = "default";

export const CLAUDE = "claude";

export const GUESSED_WAIT_MS = 30 * 60 * 1000;

export const ACCOUNT_NAME = /^[a-z0-9][a-z0-9-]{0,30}$/;

export const ACCOUNT_LABEL_MAX = 32;

const NAME_OK = ACCOUNT_NAME;

const PLAN_NAMES = { max: "ultra" };

export function planName(subscription) {
  const said = String(subscription || "");
  return PLAN_NAMES[said] || said;
}

export function providerHome(base, provider = CLAUDE) {
  return provider === CLAUDE ? join(base, "accounts") : join(base, "providers", provider);
}

export function accountsRoot(base, provider = CLAUDE) {
  return provider === CLAUDE ? join(base, "accounts") : join(providerHome(base, provider), "accounts");
}

export function accountDir(base, provider, name) {
  return !name || name === DEFAULT_ACCOUNT ? "" : join(accountsRoot(base, provider), name);
}

export function accountUnder(base, provider, dir) {
  const held = String(dir || "").replace(/[\\/]+$/, "");
  if (!held) return "";
  return join(accountsRoot(base, provider), basename(held)) === held ? basename(held) : null;
}

function ledgerFile(base, provider) {
  return join(providerHome(base, provider), "spent.json");
}

function orderFile(base, provider) {
  return join(providerHome(base, provider), "order.json");
}

function metaFile(base, provider) {
  return join(providerHome(base, provider), "meta.json");
}

const metaQueues = new Map();

function withMetaLock(file, fn) {
  const prev = metaQueues.get(file) || Promise.resolve();
  const run = prev.then(fn);
  const settled = run.catch(() => {}).finally(() => {
    if (metaQueues.get(file) === settled) metaQueues.delete(file);
  });
  metaQueues.set(file, settled);
  return run;
}

export function cleanAccountLabel(value) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  if (/[\x00-\x1f\x7f]/.test(text)) throw new Error("account label has a control character in it");
  return text.slice(0, ACCOUNT_LABEL_MAX);
}

export async function readAccountMeta(base, provider = CLAUDE) {
  try {
    const saved = JSON.parse(await readFile(metaFile(base, provider), "utf8"));
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return { labels: {}, paused: [] };
    const labels = {};
    if (saved.labels && typeof saved.labels === "object" && !Array.isArray(saved.labels)) {
      for (const [k, v] of Object.entries(saved.labels)) {
        const key = String(k || "").trim();
        if (!key) continue;
        try {
          const clean = cleanAccountLabel(v);
          if (clean) labels[key] = clean;
        } catch {}
      }
    }
    const paused = Array.isArray(saved.paused)
      ? [...new Set(saved.paused.map((n) => String(n || "").trim()).filter(Boolean))]
      : [];
    return { labels, paused };
  } catch {
    return { labels: {}, paused: [] };
  }
}

export async function writeAccountLabel(base, account, label, provider = CLAUDE) {
  return withMetaLock(metaFile(base, provider), async () => {
    const held = await accountsHeld(base, provider);
    const name = String(account || "").trim() || DEFAULT_ACCOUNT;
    if (!held.includes(name)) throw new Error(`no login named ${name}`);
    const clean = cleanAccountLabel(label);
    const meta = await readAccountMeta(base, provider);
    if (clean) meta.labels[name] = clean;
    else delete meta.labels[name];
    await writeAtomically(metaFile(base, provider), meta);
    return clean;
  });
}

export async function writeAccountPaused(base, account, paused, provider = CLAUDE) {
  return withMetaLock(metaFile(base, provider), async () => {
    const held = await accountsHeld(base, provider);
    const name = String(account || "").trim() || DEFAULT_ACCOUNT;
    if (!held.includes(name)) throw new Error(`no login named ${name}`);
    const meta = await readAccountMeta(base, provider);
    const next = new Set(meta.paused);
    if (paused) next.add(name);
    else next.delete(name);
    meta.paused = [...next];
    await writeAtomically(metaFile(base, provider), meta);
    return meta.paused;
  });
}

export async function dropAccountMeta(base, account, provider = CLAUDE) {
  const name = String(account || "").trim();
  if (!name) return;
  return withMetaLock(metaFile(base, provider), async () => {
    const meta = await readAccountMeta(base, provider);
    const hadLabel = name in meta.labels;
    const hadPause = meta.paused.includes(name);
    if (!hadLabel && !hadPause) return;
    delete meta.labels[name];
    meta.paused = meta.paused.filter((one) => one !== name);
    await writeAtomically(metaFile(base, provider), meta);
  });
}

export async function accountsHeld(base, provider = CLAUDE) {
  let dirs = [];
  try {
    dirs = (await readdir(accountsRoot(base, provider), { withFileTypes: true }))
      .filter((e) => e.isDirectory() && NAME_OK.test(e.name))
      .map((e) => e.name)
      .sort();
  } catch {}
  return [DEFAULT_ACCOUNT, ...dirs];
}

export async function readLedger(base, provider = CLAUDE) {
  try {
    const saved = JSON.parse(await readFile(ledgerFile(base, provider), "utf8"));
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

export async function noteSpent(base, account, { until = 0, why = "spent", says = "", now = Date.now(), provider = CLAUDE } = {}) {
  const held = account || DEFAULT_ACCOUNT;
  const ledger = await readLedger(base, provider);
  ledger[held] = { until, why, says: String(says).slice(0, 300), at: now };
  await writeLedger(base, provider, ledger);
  return ledger;
}

export async function noteBack(base, account, provider = CLAUDE, { writtenAt } = {}) {
  const held = account || DEFAULT_ACCOUNT;
  const ledger = await readLedger(base, provider);
  if (!(held in ledger)) return ledger;
  if (writtenAt !== undefined && ledger[held]?.at !== writtenAt) return ledger;
  delete ledger[held];
  await writeLedger(base, provider, ledger);
  return ledger;
}

async function writeAtomically(file, value) {
  const scratch = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  await mkdir(join(file, ".."), { recursive: true });
  await writeFile(scratch, JSON.stringify(value, null, 2));
  await renameOver(scratch, file);
}

async function writeLedger(base, provider, ledger) {
  await writeAtomically(ledgerFile(base, provider), ledger);
}

export function hasRoom(ledger, account, now = Date.now()) {
  const mark = ledger?.[account || DEFAULT_ACCOUNT];
  if (!mark) return true;
  if (!mark.until) return false;
  return mark.until <= now;
}

export async function writtenOrder(base, provider = CLAUDE) {
  try {
    const saved = JSON.parse(await readFile(orderFile(base, provider), "utf8"));
    return Array.isArray(saved) ? saved.map((n) => String(n || "").trim()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export async function writeOrder(base, order, provider = CLAUDE) {
  const held = await accountsHeld(base, provider);
  const kept = [];
  for (const one of Array.isArray(order) ? order : []) {
    const name = String(one || "").trim() || DEFAULT_ACCOUNT;
    if (held.includes(name) && !kept.includes(name)) kept.push(name);
  }
  await writeAtomically(orderFile(base, provider), kept);
  return kept;
}

export async function accountOrder(base, home = "", provider = CLAUDE) {
  const held = await accountsHeld(base, provider);
  const written = (await writtenOrder(base, provider)).filter((n) => held.includes(n));
  const first = home || DEFAULT_ACCOUNT;
  const order = written.length ? written : [first];
  for (const one of held) if (!order.includes(one)) order.push(one);
  return order;
}

function apiKeyDry(base, provider, name, now) {
  const dir = accountDir(base, provider, name);
  return !!dir && !!apiRoom(dir, now)?.dry;
}

export function withDryKeys(base, provider, order, ledger, now = Date.now()) {
  const seen = { ...(ledger || {}) };
  for (const name of order) {
    if (!hasRoom(seen, name, now)) continue;
    const dir = accountDir(base, provider, name);
    const room = dir ? apiRoom(dir, now) : null;
    if (room?.dry) seen[name] = { until: room.until, why: "budget", says: "", at: now };
  }
  return seen;
}

export async function firstLoginWithRoom(base, provider = CLAUDE, now = Date.now(), signedOut = []) {
  const [order, ledger, meta] = await Promise.all([
    accountOrder(base, "", provider).catch(() => []),
    readLedger(base, provider),
    readAccountMeta(base, provider),
  ]);
  const paused = new Set(meta.paused || []);
  const usable = (name) => !paused.has(name) && hasRoom(ledger, name, now) && !signedOut.includes(name) && !apiKeyDry(base, provider, name, now);
  return order.find(usable) || order.find((name) => !paused.has(name)) || order[0] || DEFAULT_ACCOUNT;
}

export async function loginForNewChat(base, asked = "", provider = CLAUDE, now = Date.now(), signedOut = []) {
  const wanted = String(asked || "").trim();
  const name = wanted || await firstLoginWithRoom(base, provider, now, signedOut);
  return name === DEFAULT_ACCOUNT ? "" : name;
}

export function pickAccount({ order, current, ledger, now = Date.now(), refuses = () => "", paused = [] }) {
  const mine = current || DEFAULT_ACCOUNT;
  const skipped = paused instanceof Set ? paused : new Set(paused || []);
  for (const one of order) {
    if (one === mine) continue;
    if (skipped.has(one)) continue;
    if (refuses(one)) continue;
    if (hasRoom(ledger, one, now)) return one;
  }
  return "";
}
