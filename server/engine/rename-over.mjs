import { renameSync } from "node:fs";
import { rename } from "node:fs/promises";

export const RENAME_PAUSES_MS = [...Array(100).fill(2), ...Array(8).fill(100)];

const HELD = new Set(["EPERM", "EACCES", "EBUSY"]);

export const heldOpen = (error, platform = process.platform) => platform === "win32" && HELD.has(error?.code);

const pause = (ms) => new Promise((go) => setTimeout(go, ms));

const pauseSync = (ms) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };

export async function renameOver(from, to, { platform = process.platform, move = rename, wait = pause, pauses = RENAME_PAUSES_MS } = {}) {
  for (let tried = 0; ; tried++) {
    try {
      return await move(from, to);
    } catch (error) {
      if (tried >= pauses.length || !heldOpen(error, platform)) throw error;
      await wait(pauses[tried]);
    }
  }
}

export function renameOverSync(from, to, { platform = process.platform, move = renameSync, wait = pauseSync, pauses = RENAME_PAUSES_MS } = {}) {
  for (let tried = 0; ; tried++) {
    try {
      return move(from, to);
    } catch (error) {
      if (tried >= pauses.length || !heldOpen(error, platform)) throw error;
      wait(pauses[tried]);
    }
  }
}
