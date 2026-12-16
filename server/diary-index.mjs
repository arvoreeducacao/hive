import { open, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { CHUNK_BYTES, countsAs, parsed, readExactly, seqOf } from "./events-tail.mjs";
import { renameOver } from "./engine/rename-over.mjs";

export const INDEX_VERSION = 1;
export const PERSIST_AFTER_MS = 2000;
export const ANCHOR_BYTES = 40;

const NEWLINE = 10;
const COUNTS = ["ino", "bytes", "maxSeq", "rows", "results"];

export function emptyIndex(ino = 0) {
  return { version: INDEX_VERSION, ino, bytes: 0, maxSeq: 0, rows: 0, results: 0, anchor: null, marks: [] };
}

export function validIndex(raw) {
  if (!raw || typeof raw !== "object" || raw.version !== INDEX_VERSION || !Array.isArray(raw.marks)) return null;
  if (!COUNTS.every((key) => Number.isFinite(raw[key]))) return null;
  if (raw.anchor !== null && !(Number.isFinite(raw.anchor?.at) && typeof raw.anchor?.head === "string")) return null;
  return raw;
}

export function noteLine(index, line, offset) {
  if (!line.trim()) return false;
  const seq = seqOf(line);
  if (seq !== null && seq > index.maxSeq) index.maxSeq = seq;
  const seen = countsAs(line);
  if (!seen.row) return true;
  if (seen.human) index.marks.push([offset, seq, index.rows]);
  index.rows += 1;
  if (seen.result) index.results += 1;
  return true;
}

export async function indexHolds(handle, stat, index) {
  if (!index || index.ino !== stat.ino || stat.size < index.bytes) return false;
  if (!index.anchor) return true;
  const expected = Buffer.from(index.anchor.head, "latin1");
  const found = Buffer.alloc(expected.length);
  const got = await readExactly(handle, found, index.anchor.at);
  return got === expected.length && found.equals(expected);
}

export async function advanceIndex(handle, index, size, chunkBytes = CHUNK_BYTES) {
  let at = index.bytes;
  let pieces = [];
  let piecesAt = at;
  let last = null;
  const take = (bytes, offset) => {
    if (noteLine(index, bytes.toString("utf8"), offset)) last = { at: offset, bytes };
  };
  while (at < size) {
    const chunk = Buffer.alloc(Math.min(chunkBytes, size - at));
    const got = await readExactly(handle, chunk, at);
    if (!got) break;
    const data = chunk.subarray(0, got);
    const dataAt = at;
    at += got;
    let lineStart = 0;
    for (let found = data.indexOf(NEWLINE); found >= 0; found = data.indexOf(NEWLINE, lineStart)) {
      const tail = data.subarray(lineStart, found);
      if (pieces.length) take(Buffer.concat([...pieces, tail]), piecesAt);
      else take(tail, dataAt + lineStart);
      pieces = [];
      lineStart = found + 1;
      index.bytes = dataAt + lineStart;
    }
    if (lineStart < data.length) {
      if (!pieces.length) piecesAt = dataAt + lineStart;
      pieces.push(data.subarray(lineStart));
    }
  }
  let pendingSeq = 0;
  if (pieces.length) {
    const rest = Buffer.concat(pieces);
    const text = rest.toString("utf8");
    if (text.trim() && parsed(text)) {
      take(rest, piecesAt);
      index.bytes = piecesAt + rest.length;
    } else if (text.trim()) {
      pendingSeq = seqOf(text) ?? 0;
    }
  }
  if (last) index.anchor = { at: last.at, head: last.bytes.toString("latin1", 0, Math.min(ANCHOR_BYTES, last.bytes.length)) };
  return pendingSeq;
}

export function createDiaryIndex({ dir, chunkBytes = CHUNK_BYTES, persistAfterMs = PERSIST_AFTER_MS } = {}) {
  const held = new Map();
  const queues = new Map();
  const persisting = new Map();
  const touched = new Set();
  let stopped = false;
  let writes = 0;

  const sidecarOf = (file) => join(dir, `${basename(file, ".ndjson")}.json`);

  function enqueue(file, work) {
    const run = (queues.get(file) || Promise.resolve()).then(work, work);
    const tail = run.then(() => {}, () => {});
    queues.set(file, tail);
    tail.then(() => { if (queues.get(file) === tail) queues.delete(file); });
    return run;
  }

  async function loadSidecar(file) {
    try {
      return validIndex(JSON.parse(await readFile(sidecarOf(file), "utf8")));
    } catch {
      return null;
    }
  }

  async function persist(file) {
    const index = held.get(file);
    if (!index || stopped) return;
    const target = sidecarOf(file);
    const temp = `${target}.${process.pid}.${++writes}.tmp`;
    try {
      await writeFile(temp, JSON.stringify(index));
      await renameOver(temp, target);
    } catch {}
  }

  function persistSoon(file, delay) {
    if (stopped) return;
    const waiting = persisting.get(file);
    if (waiting && delay > 0) return;
    clearTimeout(waiting);
    const timer = setTimeout(() => {
      persisting.delete(file);
      enqueue(file, () => persist(file)).catch(() => {});
    }, delay);
    timer.unref?.();
    persisting.set(file, timer);
  }

  async function settle(file) {
    let handle = null;
    try {
      handle = await open(file, "r");
    } catch {
      held.delete(file);
      return null;
    }
    try {
      const stat = await handle.stat();
      const known = held.get(file) ?? (await loadSidecar(file));
      const fresh = !(await indexHolds(handle, stat, known));
      const index = fresh ? emptyIndex(stat.ino) : known;
      const bytesBefore = index.bytes;
      const pendingSeq = await advanceIndex(handle, index, stat.size, chunkBytes);
      if (!stopped) held.set(file, index);
      if (fresh) persistSoon(file, 0);
      else if (index.bytes !== bytesBefore) persistSoon(file, persistAfterMs);
      return { marks: index.marks, humans: index.marks.length, rows: index.rows, results: index.results, maxSeq: index.maxSeq, size: stat.size, pendingSeq, rebuilt: fresh };
    } finally {
      await handle.close();
    }
  }

  return {
    sidecarOf,
    ready: (file) => enqueue(file, () => settle(file)),
    touch(file) {
      if (stopped || !held.has(file) || touched.has(file)) return;
      touched.add(file);
      setImmediate(() => {
        touched.delete(file);
        if (held.has(file)) enqueue(file, () => settle(file)).catch(() => {});
      });
    },
    forget(file) {
      held.delete(file);
      clearTimeout(persisting.get(file));
      persisting.delete(file);
    },
    stop() {
      stopped = true;
      for (const timer of persisting.values()) clearTimeout(timer);
      persisting.clear();
      held.clear();
    }
  };
}
