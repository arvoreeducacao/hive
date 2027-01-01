import { chmodSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { exportPair, importPair, isJwkPair } from "./crypto.mjs";
import { replaceFile } from "./replace-file.mjs";

export function fileStore(dir) {
  mkdirSync(dir, { recursive: true });
  const file = (key) => join(dir, `${String(key).replace(/[^A-Za-z0-9_.-]/g, "_")}.json`);
  return {
    async get(key) {
      let text;
      try { text = readFileSync(file(key), "utf8"); } catch (wrong) {
        if (wrong.code === "ENOENT") return undefined;
        throw wrong;
      }
      let held;
      try { held = JSON.parse(text); } catch { return undefined; }
      if (held === null) return undefined;
      if (key === "agreer" && isJwkPair(held)) return importPair(held, "agreer");
      return held;
    },
    async set(key, value) {
      let out = value;
      if (key === "agreer" && value && !isJwkPair(value)) out = await exportPair(value);
      replaceFile(file(key), JSON.stringify(out), { mode: 0o600 });
      try { chmodSync(file(key), 0o600); } catch {}
    }
  };
}
