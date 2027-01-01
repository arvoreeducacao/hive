import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, mkdtempSync } from "node:fs";
import { open, readdir, rename, rm, stat, unlink, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import * as zlib from "node:zlib";

const DAY_MS = 24 * 60 * 60 * 1000;
const CHUNK = 1 << 20;
const WINDOW_LOG = 25;
const LEVEL = 3;
const FOLDED = ".zst";
const COPIES = "one plain copy at a time";
const TRANSCRIPT = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl(\.zst)?$/;

export const FOLD_AFTER_DAYS = 2;
export const FOLDED_KEPT_DAYS = 90;

export const canFold = typeof zlib.createZstdCompress === "function";
export const foldedPath = (path) => `${path}${FOLDED}`;
export const isFolded = (path) => String(path).endsWith(FOLDED);
export const unfoldedPath = (path) => (isFolded(path) ? path.slice(0, -FOLDED.length) : path);

const seen = (path) => stat(path).catch(() => null);
const unchanged = (now, before) => now?.size === before.size && now.mtimeMs === before.mtimeMs;
const squeezed = (size) => zlib.createZstdCompress({
  pledgedSrcSize: size,
  chunkSize: CHUNK,
  params: {
    [zlib.constants.ZSTD_c_compressionLevel]: LEVEL,
    [zlib.constants.ZSTD_c_windowLog]: WINDOW_LOG,
    [zlib.constants.ZSTD_c_enableLongDistanceMatching]: 1
  }
});

const stretched = () => zlib.createZstdDecompress({ chunkSize: CHUNK });

const busy = new Map();

async function alone(path, work) {
  while (busy.has(path)) await busy.get(path).catch(() => {});
  const mine = work();
  busy.set(path, mine);
  try { return await mine; } finally { if (busy.get(path) === mine) busy.delete(path); }
}

async function* counted(source, hash) {
  for await (const chunk of source) {
    hash.update(chunk);
    yield chunk;
  }
}

const drain = (hash) => new Writable({ write(chunk, _, next) { hash.update(chunk); next(); } });

export function readChat(path, options = {}) {
  if (!isFolded(path)) return createReadStream(path, { highWaterMark: CHUNK, ...options });
  const { encoding } = options;
  const source = createReadStream(path, { highWaterMark: CHUNK });
  const opened = stretched();
  source.on("error", (wrong) => opened.destroy(wrong));
  opened.on("close", () => source.destroy());
  source.pipe(opened);
  return encoding ? opened.setEncoding(encoding) : opened;
}

const MAGIC = 0xfd2fb528;
const DICTIONARY_BYTES = [0, 1, 2, 4];

export function plainSizeIn(head) {
  if (head.length < 6 || head.readUInt32LE(0) !== MAGIC) return 0;
  const said = head[4];
  const single = (said >> 5) & 1;
  const at = 5 + (single ? 0 : 1) + DICTIONARY_BYTES[said & 3];
  const kind = said >> 6;
  if (kind === 0) return single ? head[at] : 0;
  if (kind === 1) return head.readUInt16LE(at) + 256;
  return kind === 2 ? head.readUInt32LE(at) : Number(head.readBigUInt64LE(at));
}

export async function statChat(path) {
  const held = await stat(path);
  if (!isFolded(path)) return held;
  const file = await open(path, "r");
  try {
    const head = Buffer.alloc(24);
    await file.read(head, 0, head.length, 0);
    return { ...held, mtimeMs: held.mtimeMs, size: plainSizeIn(head) || held.size };
  } finally {
    await file.close();
  }
}

export async function findChat(path) {
  const plain = unfoldedPath(path);
  for (const at of [plain, foldedPath(plain), plain]) {
    const held = await statChat(at).catch(() => null);
    if (held) return { path: at, held };
  }
  return null;
}

export const foldFile = (path, { untouchedSince = Infinity } = {}) => alone(path, async () => {
  if (!canFold) return 0;
  const folded = foldedPath(path);
  const before = await seen(path);
  if (!before?.isFile() || !before.size || before.mtimeMs >= untouchedSince || (await seen(folded))) return 0;
  const making = `${folded}.part`;
  try {
    const written = createHash("sha256");
    await pipeline(createReadStream(path, { highWaterMark: CHUNK, end: before.size - 1 }), (source) => counted(source, written), squeezed(before.size), createWriteStream(making, { mode: before.mode & 0o777, flush: true }));
    const back = createHash("sha256");
    await pipeline(createReadStream(making, { highWaterMark: CHUNK }), stretched(), drain(back));
    if (written.digest("hex") !== back.digest("hex")) throw new Error(`${basename(path)} did not come back the same, so it stays as it was`);
    const made = await stat(making);
    if (made.size >= before.size) return 0;
    await utimes(making, before.atimeMs / 1000, before.mtimeMs / 1000);
    if (!unchanged(await seen(path), before)) return 0;
    const aside = `${path}.aside`;
    await rename(making, folded);
    await rename(path, aside);
    if (!unchanged(await seen(aside), before)) {
      await rename(aside, path);
      await rm(folded, { force: true });
      return 0;
    }
    await unlink(aside);
    return before.size - made.size;
  } finally {
    await rm(making, { force: true });
  }
});

export const unfoldFile = (path, { comingBack = false } = {}) => alone(path, async () => {
  if (await seen(path)) {
    const now = Date.now() / 1000;
    if (comingBack) await utimes(path, now, now);
    return true;
  }
  const folded = foldedPath(path);
  const held = await seen(folded);
  if (!held) return false;
  const making = `${path}.opening`;
  try {
    await pipeline(createReadStream(folded, { highWaterMark: CHUNK }), stretched(), createWriteStream(making, { mode: held.mode & 0o777, flush: true }));
    await rename(making, path);
    await unlink(folded);
    return true;
  } finally {
    await rm(making, { force: true });
  }
});

export async function withPlainCopy(path, work) {
  if (!isFolded(path)) return work(path);
  return alone(COPIES, async () => {
    const dir = mkdtempSync(join(tmpdir(), "hive-unfold-"));
    try {
      const copy = join(dir, basename(unfoldedPath(path)));
      await pipeline(readChat(path), createWriteStream(copy, { mode: 0o600 }));
      return await work(copy);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
}

export async function tailOfChat(path, bytes) {
  let kept = [];
  let size = 0;
  for await (const chunk of readChat(path)) {
    kept.push(chunk);
    size += chunk.length;
    while (kept.length > 1 && size - kept[0].length >= bytes) size -= kept.shift().length;
  }
  const whole = Buffer.concat(kept);
  return whole.subarray(Math.max(0, whole.length - bytes)).toString("utf8");
}

export async function transcriptsIn(projectsDir) {
  const found = [];
  for (const folder of await readdir(projectsDir, { withFileTypes: true }).catch(() => [])) {
    if (!folder.isDirectory()) continue;
    for (const name of await readdir(join(projectsDir, folder.name)).catch(() => [])) {
      const [, id, folded] = TRANSCRIPT.exec(name) || [];
      if (id) found.push({ id, folded: !!folded, path: join(projectsDir, folder.name, name) });
    }
  }
  return found;
}

export async function foldClosedChats({ eventsDir, projectsDir, closed, openIds, transcripts = true, now = Date.now(), days = FOLD_AFTER_DAYS, keptDays = FOLDED_KEPT_DAYS, say = () => {} }) {
  if (!canFold) return { folded: 0, freed: 0, expired: 0 };
  const untouchedSince = now - days * DAY_MS;
  const ids = new Set([...closed.values()].filter((id) => id && !openIds.has(id)));
  const paths = [...closed.keys()].map((name) => join(eventsDir, `${name}.ndjson`));
  const held = transcripts ? (await transcriptsIn(projectsDir)).filter((one) => ids.has(one.id)) : [];
  for (const one of held) if (!one.folded) paths.push(one.path);
  let folded = 0;
  let freed = 0;
  let expired = 0;
  for (const path of paths) {
    try {
      const saved = await foldFile(path, { untouchedSince });
      if (saved) { folded += 1; freed += saved; }
    } catch (wrong) {
      say(`fold: ${basename(path)} stays as it was — ${wrong.message || wrong}`);
    }
  }
  for (const one of held) {
    if (!one.folded) continue;
    const last = await seen(one.path);
    if (!last || last.mtimeMs >= now - keptDays * DAY_MS) continue;
    await rm(one.path, { force: true });
    expired += 1;
    freed += last.size;
  }
  return { folded, freed, expired };
}
