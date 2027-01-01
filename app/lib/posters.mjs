import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fewAtOnce } from "./few-at-once.mjs";

const EDGE = 640;
const PATIENCE_MS = 15_000;
const AT_ONCE = 2;
const KEPT_MS = 7 * 86_400_000;
const FAILED_KEPT = 200;
const TRY_AGAIN_MS = 10 * 60_000;

const DRAWN = /\.(?:pdf|docx?|xlsx?|pptx?|pages|numbers|key|rtf|odt|mp4|m4v|mov|webm|avi|mkv|psd|ai|heic)$/i;

export const canDraw = (name) => DRAWN.test(String(name || ""));

function quickLook(file, folder, run) {
  return new Promise((resolve) => {
    run("/usr/bin/qlmanage", ["-t", "-s", String(EDGE), "-o", folder, file], { timeout: PATIENCE_MS }, (wrong) => resolve(!wrong));
  });
}

export function createPosters({ home = join(tmpdir(), "hive-posters"), platform = process.platform, run = execFile, now = Date.now } = {}) {
  const making = new Map();
  const failed = new Map();
  const turn = fewAtOnce(AT_ONCE);
  let sweptAt = 0;

  async function sweep() {
    if (now() - sweptAt < KEPT_MS / 7) return;
    sweptAt = now();
    for (const name of await readdir(home).catch(() => [])) {
      const at = join(home, name);
      const found = await stat(at).catch(() => null);
      if (found && now() - found.mtimeMs > KEPT_MS) await rm(at, { recursive: true, force: true });
    }
  }

  async function draw({ file, data, name }, kept) {
    await mkdir(home, { recursive: true, mode: 0o700 });
    const folder = await mkdtemp(join(home, "making-"));
    try {
      let from = file;
      if (!from) {
        from = join(folder, basename(name).replace(/[^\w.-]+/g, "-"));
        await writeFile(from, data);
      }
      const out = join(folder, "out");
      await mkdir(out);
      if (!await quickLook(from, out, run)) return null;
      const made = (await readdir(out)).find((one) => one.endsWith(".png"));
      if (!made) return null;
      await rename(join(out, made), kept);
      return await readFile(kept);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  return async function posterOf(found) {
    if (platform !== "darwin" || !canDraw(found.name)) return null;
    const stamp = found.file ? await stat(found.file).then((one) => `${one.size}:${one.mtimeMs}`, () => "") : createHash("sha1").update(found.data).digest("hex");
    if (!stamp) return null;
    const key = createHash("sha1").update(`${found.file || found.name}\u0000${stamp}`).digest("hex");
    if (now() - (failed.get(key) ?? Number.NEGATIVE_INFINITY) < TRY_AGAIN_MS) return null;
    const kept = join(home, `${key}.png`);
    const had = await readFile(kept).catch(() => null);
    if (had) {
      utimes(kept, new Date(now()), new Date(now())).catch(() => {});
      return had;
    }
    if (!making.has(key)) making.set(key, turn(() => draw(found, kept)).catch(() => null).finally(() => making.delete(key)));
    const made = await making.get(key);
    if (!made) {
      failed.set(key, now());
      if (failed.size > FAILED_KEPT) failed.delete(failed.keys().next().value);
    }
    sweep().catch(() => {});
    return made;
  };
}
