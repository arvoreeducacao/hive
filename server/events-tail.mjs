import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { open } from "node:fs/promises";
import { setImmediate as yieldToLoop } from "node:timers/promises";
import { closesWords, isHumanTurn, wordsIn, wordsSoFar } from "./bridge.mjs";

export const CHUNK_BYTES = 1 << 20;
export const PARSE_SLICE_BYTES = 1 << 20;

const NEWLINE = 10;

export function* linesBackwardAt(file, chunkBytes = CHUNK_BYTES) {
  const fd = openSync(file, "r");
  try {
    let at = fstatSync(fd).size;
    let carry = Buffer.alloc(0);
    while (at > 0) {
      const size = Math.min(chunkBytes, at);
      at -= size;
      const chunk = Buffer.alloc(size);
      readSync(fd, chunk, 0, size, at);
      const data = carry.length ? Buffer.concat([chunk, carry]) : chunk;
      let end = data.length;
      for (let i = data.length - 1; i >= 0; i--) {
        if (data[i] !== NEWLINE) continue;
        if (i + 1 < end) yield [data.toString("utf8", i + 1, end), at + i + 1];
        end = i;
      }
      carry = Buffer.from(data.subarray(0, end));
    }
    if (carry.length) yield [carry.toString("utf8"), 0];
  } finally {
    closeSync(fd);
  }
}

export function* linesBackward(file, chunkBytes = CHUNK_BYTES) {
  for (const [line] of linesBackwardAt(file, chunkBytes)) yield line;
}

export async function readExactly(handle, buffer, position) {
  let filled = 0;
  while (filled < buffer.length) {
    const { bytesRead } = await handle.read(buffer, filled, buffer.length - filled, position + filled);
    if (!bytesRead) break;
    filled += bytesRead;
  }
  return filled;
}

export async function* linesBackwardFrom(file, { chunkBytes = CHUNK_BYTES, size = null } = {}) {
  const handle = await open(file, "r");
  try {
    let at = size ?? (await handle.stat()).size;
    let carry = Buffer.alloc(0);
    while (at > 0) {
      const length = Math.min(chunkBytes, at);
      at -= length;
      const chunk = Buffer.alloc(length);
      await readExactly(handle, chunk, at);
      const data = carry.length ? Buffer.concat([chunk, carry]) : chunk;
      let end = data.length;
      for (let i = data.length - 1; i >= 0; i--) {
        if (data[i] !== NEWLINE) continue;
        if (i + 1 < end) yield [data.toString("utf8", i + 1, end), at + i + 1];
        end = i;
      }
      carry = Buffer.from(data.subarray(0, end));
    }
    if (carry.length) yield [carry.toString("utf8"), 0];
  } finally {
    await handle.close();
  }
}

const SEQ_AT_START = /^\{"seq":(\d+)[,}]/;

export function seqOf(line) {
  const hit = SEQ_AT_START.exec(line);
  return hit ? Number(hit[1]) : null;
}

const mentions = (line, type) => line.includes(`"type":"${type}"`);

export function parsed(line) {
  try { return JSON.parse(line); } catch { return null; }
}

export function countsAs(line) {
  const stream = mentions(line, "stream_event") && parsed(line)?.type === "stream_event";
  if (stream) return { row: false, human: false, result: false };
  const human = mentions(line, "user") && !line.includes('"tool_result"') && isHumanTurn(parsed(line));
  const result = mentions(line, "result") && parsed(line)?.type === "result";
  return { row: true, human, result };
}

function enough(want, tally) {
  if (!want) return false;
  if (want.humanTurns) return tally.humans >= want.humanTurns;
  return tally.results >= want.results && tally.earliestResultAt >= want.floor && tally.weight >= want.weight;
}

export async function scanHistory(file, { from = 0, want = null, size = null, chunkBytes = CHUNK_BYTES } = {}) {
  const kept = [];
  const tally = { humans: 0, results: 0, weight: 0, earliestResultAt: -1 };
  let seq = 0;
  let collecting = true;
  let speaking = true;
  const words = [];
  for await (const [line] of linesBackwardFrom(file, { chunkBytes, size })) {
    if (!line.trim()) continue;
    const at = seqOf(line);
    if (at !== null) seq = Math.max(seq, at);
    if (from > 0 && at !== null && at <= from) break;
    const event = parsed(line);
    if (!event) continue;
    if (event.type === "stream_event") {
      if (speaking && wordsIn(event)) words.push(event);
      continue;
    }
    if (closesWords(event)) speaking = false;
    if (isHumanTurn(event)) tally.humans += 1;
    if (event.type === "result") {
      tally.results += 1;
      tally.earliestResultAt = kept.length;
    }
    tally.weight += line.length + 1;
    kept.push({ line, event });
    if (enough(want, tally)) {
      collecting = false;
      break;
    }
  }
  kept.reverse();
  return { rows: kept, seq, whole: collecting, begun: wordsSoFar(words.reverse()) };
}

export async function readRows(file, start, end, { before = 0, sliceBytes = PARSE_SLICE_BYTES, words = [] } = {}) {
  const length = Math.max(0, end - start);
  if (!length) return [];
  const handle = await open(file, "r");
  let data = Buffer.alloc(length);
  try {
    data = data.subarray(0, await readExactly(handle, data, start));
  } finally {
    await handle.close();
  }
  const rows = [];
  let lineStart = 0;
  let sinceYield = 0;
  while (lineStart < data.length) {
    const found = data.indexOf(NEWLINE, lineStart);
    const lineEnd = found < 0 ? data.length : found;
    if (lineEnd > lineStart) {
      const line = data.toString("utf8", lineStart, lineEnd);
      const at = line.trim() ? seqOf(line) : null;
      const skipped = !line.trim() || (before > 0 && at !== null && at >= before);
      const event = skipped ? null : parsed(line);
      if (event && event.type !== "stream_event") rows.push({ line, event });
      if (closesWords(event)) words.length = 0;
      else if (wordsIn(event)) words.push(event);
    }
    sinceYield += lineEnd + 1 - lineStart;
    lineStart = lineEnd + 1;
    if (sinceYield >= sliceBytes) {
      sinceYield = 0;
      await yieldToLoop();
    }
  }
  return rows;
}

export function turnsCut({ marks, humans, size }, { turns, before = 0 }) {
  let count = humans;
  if (before > 0) while (count > 0 && marks[count - 1][1] !== null && marks[count - 1][1] >= before) count -= 1;
  const end = before > 0 && count < humans ? marks[count][0] : size;
  if (count > turns) {
    const [start, , rowsBefore] = marks[count - turns];
    return { start, end, more: true, shown: turns, total: count, rowsBefore };
  }
  if (count > 0) {
    const [start, , rowsBefore] = marks[0];
    return { start, end, more: false, shown: count, total: count, rowsBefore };
  }
  return { start: 0, end, more: false, shown: 0, total: 0, rowsBefore: 0 };
}

export async function readTurns(file, snapshot, { turns, before = 0, sliceBytes = PARSE_SLICE_BYTES }) {
  const cut = turnsCut(snapshot, { turns, before });
  const words = [];
  const rows = await readRows(file, cut.start, cut.end, { before, sliceBytes, words });
  return {
    rows,
    begun: before > 0 ? null : wordsSoFar(words),
    seq: Math.max(snapshot.maxSeq, snapshot.pendingSeq),
    more: cut.more,
    shown: cut.shown,
    total: cut.total,
    rowsTotal: cut.rowsBefore + rows.length
  };
}
