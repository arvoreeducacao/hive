import { readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const CLEANUP_DAYS_DEFAULT = 7;
export const CLEANUP_DAYS_OFF = 0;
export const CLEANUP_DAYS_RANGE = [1, 365];
export const CLEANUP_EVERY_MS = 24 * 60 * 60 * 1000;
export const CLEANUP_CHECK_MS = 60 * 60 * 1000;
export const CLEANUP_FOLDERS = ["events", "videos", "shots", "scratch", "worktrees", "traces"];
const ASKED_FOR = new Set(["worktrees"]);
export const STORAGE_KEPT = ["shelf", "stt"];
export const STALE_WORKTREE_HOURS = 72;

const DAY_MS = 24 * 60 * 60 * 1000;

export function cleanCleanupDays(raw, where, problems) {
  if (raw === undefined || raw === null || raw === "") return CLEANUP_DAYS_DEFAULT;
  if (raw === CLEANUP_DAYS_OFF || raw === false) return CLEANUP_DAYS_OFF;
  const [low, high] = CLEANUP_DAYS_RANGE;
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= low && raw <= high) return raw;
  problems.push(`${where}: cleanupAfterDays should be 0 to never clean, or a whole number of days from ${low} to ${high}`);
  return CLEANUP_DAYS_DEFAULT;
}

export function cleanCleanupFolders(raw, where, problems) {
  const all = Object.fromEntries(CLEANUP_FOLDERS.map((name) => [name, !ASKED_FOR.has(name)]));
  if (raw === undefined || raw === null) return all;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    problems.push(`${where}: cleanupFolders should be an object like { "videos": false }`);
    return all;
  }
  for (const [name, on] of Object.entries(raw)) {
    if (!CLEANUP_FOLDERS.includes(name)) { problems.push(`${where}: cleanupFolders.${name} is not a folder the hive cleans — use ${CLEANUP_FOLDERS.join(", ")}`); continue; }
    if (typeof on !== "boolean") { problems.push(`${where}: cleanupFolders.${name} should be true or false`); continue; }
    all[name] = on;
  }
  return all;
}

export function cleanupDue({ lastAt, now = Date.now(), every = CLEANUP_EVERY_MS }) {
  const last = Number(lastAt) || 0;
  return !last || last > now || now - last >= every;
}

export async function readCleanupStamp(file) {
  try {
    const said = JSON.parse(await readFile(file, "utf8"));
    return { at: Number(said.at) || 0, freed: Number(said.freed) || 0 };
  } catch {
    return { at: 0, freed: 0 };
  }
}

export async function writeCleanupStamp(file, stamp) {
  await writeFile(file, JSON.stringify({ at: stamp.at, freed: stamp.freed || 0 }));
}

async function newestIn(path) {
  const seen = await stat(path).catch(() => null);
  if (!seen) return { at: 0, bytes: 0 };
  if (!seen.isDirectory()) return { at: seen.mtimeMs, bytes: seen.size };
  let at = seen.mtimeMs;
  let bytes = 0;
  for (const name of await readdir(path).catch(() => [])) {
    const inside = await newestIn(join(path, name));
    at = Math.max(at, inside.at);
    bytes += inside.bytes;
  }
  return { at, bytes };
}

export function staleEntries(entries, { now = Date.now(), days }) {
  if (!days) return [];
  const edge = now - days * DAY_MS;
  return entries.filter((one) => one.at > 0 && one.at < edge);
}

export async function readEntries(dir, { skip = new Set() } = {}) {
  const entries = [];
  for (const name of await readdir(dir).catch(() => [])) {
    if (skip.has(name)) continue;
    entries.push({ name, path: join(dir, name), ...(await newestIn(join(dir, name))) });
  }
  return entries;
}

export async function sweepEntries(dir, { now = Date.now(), days, skip = new Set() }) {
  const doomed = staleEntries(await readEntries(dir, { skip }), { now, days });
  let freed = 0;
  const gone = [];
  for (const one of doomed) {
    try {
      await rm(one.path, { recursive: true, force: true });
      gone.push(one.name);
      freed += one.bytes;
    } catch {}
  }
  return { gone, freed };
}

export function readDuSizes(raw) {
  const sizes = new Map();
  for (const line of String(raw || "").split("\n")) {
    const found = line.match(/^\s*(\d+)\s+(.+)$/);
    if (found) sizes.set(found[2].trim(), Number(found[1]) * 1024);
  }
  return sizes;
}

export function storageReport({ home, sizes, days, folders, stamp, shelfUnused, outside = {}, now = Date.now() }) {
  const sized = (name) => outside[name] ?? sizes.get(join(home, name)) ?? 0;
  const rows = [
    ...CLEANUP_FOLDERS.map((name) => ({ key: name, bytes: sized(name), cleaned: !!folders[name] })),
    ...STORAGE_KEPT.map((name) => ({ key: name, bytes: sized(name), cleaned: false }))
  ];
  const total = sizes.get(home) ?? rows.reduce((n, row) => n + row.bytes, 0);
  const lastAt = stamp.at || 0;
  return {
    home, total, days, rows,
    lastAt, lastFreed: stamp.freed || 0,
    nextAt: days ? (lastAt ? lastAt + CLEANUP_EVERY_MS : now) : 0,
    shelf: { bytes: sized("shelf"), unused: !!shelfUnused }
  };
}
