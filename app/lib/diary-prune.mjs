import { open, readdir, readFile, rm, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { foldedPath, unfoldedPath } from "./chat-fold.mjs";
import { sayTextOf } from "./own-history.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;
const SYNCED_SESSION = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl(?:\.part-0001)?$/;
const FIRST_SAY_WINDOW = 262144;
const REBUILT_FROM_TRANSCRIPT = new Set(["claude"]);
const REBUILT_FROM_OWN_HISTORY = new Set(["codex"]);

export function syncedSessionIds(listing) {
  const ids = new Set();
  for (const line of String(listing || "").split("\n")) {
    const found = SYNCED_SESSION.exec(line.trim());
    if (found) ids.add(found[1]);
  }
  return ids;
}

export const agentOf = (meta) => String(meta?.agent || "claude");

export function diariesToPrune({ diaries, open: openSeats, metaOf, synced, here = new Set(), days, now }) {
  if (!days) return [];
  const cutoff = now - days * DAY_MS;
  return (diaries || []).filter(({ name, touchedAt }) => {
    if (openSeats.has(name)) return false;
    if (!(Number.isFinite(touchedAt) && touchedAt > 0 && touchedAt < cutoff)) return false;
    const meta = metaOf(name);
    if (!meta) return false;
    const agent = agentOf(meta);
    if (REBUILT_FROM_OWN_HISTORY.has(agent)) return true;
    const id = String(meta.session_id || "");
    return REBUILT_FROM_TRANSCRIPT.has(agent) && (synced.has(id) || here.has(id));
  });
}

async function firstSayIn(diary) {
  let file;
  try { file = await open(diary, "r"); } catch { return ""; }
  try {
    const held = Buffer.alloc(FIRST_SAY_WINDOW);
    const { bytesRead } = await file.read(held, 0, FIRST_SAY_WINDOW, 0);
    const line = held.subarray(0, bytesRead).toString("utf8").split("\n").find((one) => one.includes(`"type":"user"`));
    return line ? sayTextOf(line) : "";
  } catch {
    return "";
  } finally {
    await file.close();
  }
}

export async function readDiaries(eventsDir) {
  let names = [];
  try { names = await readdir(eventsDir); } catch { return []; }
  const diaries = [];
  for (const file of names.filter((one) => unfoldedPath(one).endsWith(".ndjson"))) {
    try {
      diaries.push({ name: unfoldedPath(file).slice(0, -".ndjson".length), touchedAt: (await stat(join(eventsDir, file))).mtimeMs });
    } catch {}
  }
  return diaries;
}

export async function readSeatMeta(sessionsDir, name) {
  try { return JSON.parse(await readFile(join(sessionsDir, `${name}.json`), "utf8")); } catch { return null; }
}

export async function pruneDiary({ eventsDir, indexDir = "", sessionsDir, name, meta, touchedAt }) {
  const diary = join(eventsDir, `${name}.ndjson`);
  if (agentOf(meta) !== "claude") {
    const said = meta.said || await firstSayIn(diary);
    const kept = { ...meta, updated: meta.updated || new Date(touchedAt).toISOString(), ...(said ? { said } : {}) };
    await writeFile(join(sessionsDir, `${name}.json`), JSON.stringify(kept, null, 2));
  }
  await rm(foldedPath(diary), { force: true });
  await rm(diary, { force: true });
  if (indexDir) await unlink(join(indexDir, `${name}.json`)).catch(() => {});
}
