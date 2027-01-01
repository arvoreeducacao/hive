import { realpathSync } from "node:fs";
import { lstat, readFile, readdir, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, sep } from "node:path";

const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const REBUILT = new Set([
  "node_modules", ".next", ".nuxt", ".svelte-kit", ".astro", ".output", ".turbo", ".cache", ".parcel-cache", ".vite", ".expo", ".swc", ".gradle",
  ".build", ".eslintcache", ".DS_Store", "Pods", "DerivedData", "dist", "build", "out", "coverage", "deps", "_build",
  "__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache", ".venv", "venv", "next-env.d.ts"
]);
const REBUILT_ENDING = [".tsbuildinfo", ".log", ".pyc"];
const HUSKY_RUNNER = /(^|\/)\.husky\/_(\/|$)/;
const COPIED_IN = /^\.env(\..+)?$/;

export const SCRATCH_QUIET_DAYS = 1;

export function scratchRoot({ env = process.env, platform = process.platform, uid = process.getuid?.() } = {}) {
  const base = env.CLAUDE_CODE_TMPDIR || (platform === "win32" ? tmpdir() : "/tmp");
  const root = join(base, platform === "win32" ? "claude" : `claude-${uid}`);
  try { return realpathSync(root); } catch { return root; }
}

const inside = (dir) => readdir(dir, { withFileTypes: true }).catch(() => []);

async function quietSince(path, edge) {
  let bytes = 0;
  for (const one of await inside(path)) {
    const here = join(path, one.name);
    if (one.isDirectory()) {
      const deeper = await quietSince(here, edge);
      if (deeper === null) return null;
      bytes += deeper;
      continue;
    }
    const held = await lstat(here).catch(() => null);
    if (!held) continue;
    if (held.mtimeMs >= edge) return null;
    bytes += Number.isFinite(held.blocks) ? held.blocks * 512 : held.size;
  }
  return bytes;
}

export async function sweepScratch({ root, closedIds, now = Date.now(), days = SCRATCH_QUIET_DAYS }) {
  const edge = now - days * DAY_MS;
  let gone = 0;
  let freed = 0;
  for (const folder of await inside(root)) {
    if (!folder.isDirectory()) continue;
    for (const chat of await inside(join(root, folder.name))) {
      if (!chat.isDirectory() || !SESSION.test(chat.name) || !closedIds.has(chat.name)) continue;
      const path = join(root, folder.name, chat.name);
      const held = await lstat(path).catch(() => null);
      if (!held || held.mtimeMs >= edge) continue;
      const bytes = await quietSince(path, edge);
      if (bytes === null) continue;
      try {
        await rm(path, { recursive: true, force: true });
        gone += 1;
        freed += bytes;
      } catch {}
    }
  }
  return { gone, freed };
}

const madeAgain = (path) => HUSKY_RUNNER.test(path) || path.split("/").some((one) => REBUILT.has(one) || REBUILT_ENDING.some((end) => one.endsWith(end)));

async function sameInOrigin(path, origin, name) {
  if (!origin || !COPIED_IN.test(basename(name))) return false;
  const [here, there] = await Promise.all([path, origin].map((root) => readFile(join(root, name)).catch(() => null)));
  return !!here && !!there && here.equals(there);
}

export async function onlyOnThisMachine(path, git, origin = "") {
  const status = await git(["-C", path, "status", "--porcelain", "--ignored"]);
  if (!status.ok) return "unreadable";
  for (const line of String(status.out || "").split("\n")) {
    if (!line.trim()) continue;
    if (!line.startsWith("!! ")) return "loose";
    const name = line.slice(3).replace(/^"|"$/g, "");
    if (!madeAgain(name) && !(await sameInOrigin(path, origin, name))) return "ignored";
  }
  const ahead = await git(["-C", path, "log", "--oneline", "-n", "1", "HEAD", "--not", "--remotes"]);
  if (!ahead.ok) return "unreadable";
  return String(ahead.out || "").trim() ? "ahead" : "";
}

async function packageFolders(path, git) {
  const said = await git(["-C", path, "ls-files", "-z", "--", "package.json", ":(glob)**/package.json"]);
  if (!said.ok) return [];
  return String(said.out || "").split("\0").filter(Boolean).map((one) => join(path, dirname(one)));
}

export async function lentPackages(paths, git) {
  const lent = [];
  for (const path of paths) {
    const beside = (await inside(path)).filter((one) => one.isDirectory() && one.name !== "node_modules").map((one) => join(path, one.name));
    for (const folder of new Set([path, ...beside, ...(await packageFolders(path, git))])) {
      const from = join(folder, "node_modules");
      const held = await lstat(from).catch(() => null);
      if (held?.isSymbolicLink()) lent.push({ from, to: await realpath(from).catch(() => "") });
    }
  }
  return lent.filter((one) => one.to);
}

export function lendsToAnother(path, lent) {
  const own = `${path}${sep}`;
  let real = own;
  try { real = `${realpathSync(path)}${sep}`; } catch {}
  return lent.some(({ from, to }) => to.startsWith(real) && !from.startsWith(own));
}
