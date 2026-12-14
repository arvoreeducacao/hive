import { readFileSync, statSync } from "node:fs";

export const SETTLE_MS = 2000;
export const FILES_HELD = 500;

export function stampOf(file) {
  try {
    const seen = statSync(file, { bigint: true });
    return { key: `${seen.ino}:${seen.size}:${seen.mtimeNs}:${seen.ctimeNs}`, at: Number(seen.ctimeNs / 1000000n) };
  } catch {
    return null;
  }
}

const copyOf = (value) => (value !== null && typeof value === "object" ? structuredClone(value) : value);

export function memoFile(parse, { now = Date.now, readText = (file) => readFileSync(file, "utf8"), settleMs = SETTLE_MS, held = FILES_HELD } = {}) {
  const kept = new Map();
  return (file) => {
    const stamp = stampOf(file);
    const was = kept.get(file);
    if (stamp && was?.settled && was.key === stamp.key) return copyOf(was.value);
    kept.delete(file);
    let text = null;
    if (stamp) {
      try { text = readText(file); } catch {}
    }
    const value = parse(text);
    if (text === null) return value;
    if (kept.size >= held) kept.delete(kept.keys().next().value);
    kept.set(file, { key: stamp.key, value, settled: now() - stamp.at > settleMs });
    return copyOf(value);
  };
}
