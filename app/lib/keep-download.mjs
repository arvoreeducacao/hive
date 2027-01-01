import { constants, existsSync } from "node:fs";
import { copyFile, mkdir, readFile, realpath, stat } from "node:fs/promises";
import { basename, dirname, extname, join, resolve, sep } from "node:path";

const CLOUD_FOLDER = "/workspace/hive/assets";
const CLOUD_CEILING = 25 << 20;

const within = (root, path) => path === root || path.startsWith(root.endsWith(sep) ? root : root + sep);

export function freeName(folder, name, exists = existsSync) {
  const tail = extname(name);
  const stem = tail ? name.slice(0, -tail.length) : name;
  let path = join(folder, name);
  for (let n = 2; exists(path); n += 1) path = join(folder, `${stem} (${n})${tail}`);
  return path;
}

function whereItStands(path) {
  let at = path;
  while (!existsSync(at)) at = dirname(at);
  return realpath(at);
}

async function copyBeside(path, folder) {
  const taken = new Set();
  for (;;) {
    const at = freeName(folder, basename(path), (one) => taken.has(one) || existsSync(one));
    try {
      await copyFile(path, at, constants.COPYFILE_EXCL);
      return at;
    } catch (err) {
      if (err?.code !== "EEXIST") throw err;
      taken.add(at);
    }
  }
}

export async function keepInFolder({ path, cwd, folder }) {
  if (!cwd) return { error: "this chat has no folder to save into" };
  const root = resolve(cwd);
  const target = resolve(root, folder);
  if (!within(root, target)) return { error: "save_to is a folder inside this chat's folder, like assets or docs/files" };
  if (!within(await realpath(root), await whereItStands(target))) return { error: "save_to leads out of this chat's folder" };
  await mkdir(target, { recursive: true });
  return { path: await copyBeside(path, target) };
}

export async function keepOnTheServer({ path, putFile }) {
  const { size } = await stat(path);
  if (size > CLOUD_CEILING) return { error: `${basename(path)} is bigger than the ${CLOUD_CEILING >> 20}MB that travel to a cloud chat` };
  const at = `${CLOUD_FOLDER}/${basename(path)}`;
  const put = await putFile(at, await readFile(path));
  return put?.error ? { error: put.error } : { path: put?.path || at };
}

export const sizeSay = (bytes) => {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n}B`;
  return n < 1 << 20 ? `${Math.round(n / 1024)}kB` : `${(n / (1 << 20)).toFixed(1)}MB`;
};

const STATES = { running: "still downloading", done: "done", failed: "did not finish", stopped: "canceled" };

export const downloadLine = (one) => {
  const size = one.state === "running" && one.total ? `${sizeSay(one.bytes)} of ${sizeSay(one.total)}` : sizeSay(one.bytes);
  return `${one.name} — ${STATES[one.state] || one.state}, ${size}${one.state === "done" ? ` — ${one.path}` : ""}${one.from ? ` (from ${one.from})` : ""}`;
};
