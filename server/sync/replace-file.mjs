import { renameSync, rmSync, writeFileSync } from "node:fs";

const HELD_OPEN = new Set(["EPERM", "EACCES", "EBUSY"]);

export function replaceFile(file, text, { mode = 0o666, rename = renameSync } = {}) {
  const fresh = `${file}.fresh`;
  writeFileSync(fresh, text, { mode });
  try { rename(fresh, file); } catch (wrong) {
    if (!HELD_OPEN.has(wrong.code)) throw wrong;
    writeFileSync(file, text, { mode });
    rmSync(fresh, { force: true });
  }
}
