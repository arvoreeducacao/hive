import { createHash } from "node:crypto";
import { open } from "node:fs/promises";
import { basename } from "node:path";

export const PIECE_BYTES = 2 << 20;
export const HELD_MS = 120000;
const HELD_FILES = 2;

export function createPhoneFiles({ read, isSeatName, pieceBytes = PIECE_BYTES, heldMs = HELD_MS, now = Date.now }) {
  const held = new Map();

  function heldFor(key, from) {
    for (const [one, file] of held) if (now() - file.at > heldMs) held.delete(one);
    return from > 0 ? held.get(key) : null;
  }

  function hold(key, file) {
    held.delete(key);
    held.set(key, file);
    while (held.size > HELD_FILES) held.delete(held.keys().next().value);
    setTimeout(() => { if (held.get(key) === file) held.delete(key); }, heldMs).unref();
  }

  async function pieceOnDisk(file, from) {
    const handle = await open(file, "r");
    try {
      const { size, mtimeMs } = await handle.stat();
      const bytes = Buffer.alloc(Math.min(pieceBytes, Math.max(0, size - from)));
      const { bytesRead } = await handle.read(bytes, 0, bytes.length, from);
      return { size, stamp: `${Math.round(mtimeMs)}-${size}`, bytes: bytes.subarray(0, bytesRead) };
    } finally { await handle.close(); }
  }

  return async function piece(asked = {}) {
    const session = String(asked.seat || "");
    const path = String(asked.path || "");
    const where = asked.where === "cloud" ? "cloud" : "local";
    const from = Number.isSafeInteger(asked.from) && asked.from > 0 ? asked.from : 0;
    if (!isSeatName(session) || !path) return { gone: "missing" };
    const key = `${where}\u0000${session}\u0000${path}`;
    let file = heldFor(key, from);
    if (!file) {
      const found = await read({ path, where, session });
      if (found.error) return { gone: found.why || "failed", said: String(found.error).slice(0, 200) };
      if (found.data) {
        file = { at: now(), type: found.type, data: found.data, stamp: createHash("sha1").update(found.data).digest("hex").slice(0, 16) };
        if (file.data.length > pieceBytes) hold(key, file);
      } else file = found;
    }
    const cut = file.data
      ? { size: file.data.length, stamp: file.stamp, bytes: file.data.subarray(from, from + pieceBytes) }
      : await pieceOnDisk(file.file, from);
    return { name: basename(path), type: file.type, size: cut.size, stamp: cut.stamp, from, data: cut.bytes.toString("base64") };
  };
}
