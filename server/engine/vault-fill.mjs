import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";

const VAULT_LINE = /^(\s*)([A-Za-z_][A-Za-z0-9_]*)(\s*=\s*)(["']?)op:\/\/\S*\4\s*$/;
const isVaultRef = (value) => /^["']?op:\/\//.test(String(value ?? "").trim());

const ANY_LINE = /^(\s*)([A-Za-z_][A-Za-z0-9_]*)\s*=/;
const OVERRIDE = "HIVE_HUB_ENV_";

const plainOf = (value) => (value === value.trim() ? value : `"${value}"`);

export function overridesOf(env = process.env) {
  const out = new Map();
  for (const [name, value] of Object.entries(env || {})) {
    if (!name.startsWith(OVERRIDE)) continue;
    const key = name.slice(OVERRIDE.length);
    const held = String(value ?? "");
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || !held.trim() || isVaultRef(held) || held.includes("\n")) continue;
    out.set(key, held);
  }
  return out;
}

export function fillVaultRefs(text, env = process.env) {
  const filled = [];
  const overrides = overridesOf(env);
  const placed = new Set();
  const lines = String(text ?? "").split("\n").map((line) => {
    const named = ANY_LINE.exec(line);
    if (named && overrides.has(named[2])) {
      const key = named[2];
      const next = `${named[1]}${key}=${plainOf(overrides.get(key))}`;
      placed.add(key);
      if (next !== line) filled.push(key);
      return next;
    }
    const found = VAULT_LINE.exec(line);
    if (!found) return line;
    const key = found[2];
    const value = String(env[key] ?? "");
    if (!value.trim() || isVaultRef(value) || value.includes("\n")) return line;
    filled.push(key);
    return `${found[1]}${key}=${plainOf(value)}`;
  });
  const missing = [...overrides].filter(([key]) => !placed.has(key));
  if (missing.length && lines.length && lines[lines.length - 1] === "") lines.pop();
  for (const [key, value] of missing) {
    lines.push(`${key}=${plainOf(value)}`);
    filled.push(key);
  }
  if (missing.length) lines.push("");
  return { text: lines.join("\n"), filled };
}

export function fillVaultFile(file, env = process.env) {
  if (!existsSync(file)) return { filled: [] };
  const { text, filled } = fillVaultRefs(readFileSync(file, "utf8"), env);
  if (!filled.length) return { filled };
  const fresh = `${file}.${process.pid}`;
  writeFileSync(fresh, text, { mode: 0o600 });
  chmodSync(fresh, 0o600);
  renameSync(fresh, file);
  return { filled };
}

if (process.argv[1] && basename(process.argv[1]) === basename(fileURLToPath(import.meta.url))) {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: node vault-fill.mjs <.env file>");
    process.exit(2);
  }
  const { filled } = fillVaultFile(file);
  console.log(`vault-fill: ${filled.length} key(s) in ${file} now hold the container's own value${filled.length ? `: ${filled.join(", ")}` : ""}`);
}
