import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const SUN_PATH_CEILING = 100;

export function socketPathFor({ home, platform = process.platform, hub = "", short = tmpdir() } = {}) {
  if (platform === "win32") {
    const mark = createHash("sha256").update(String(hub || home || "hive")).digest("hex").slice(0, 12);
    return `\\\\.\\pipe\\hive-${mark}`;
  }
  const wanted = join(home, "hive.sock");
  if (Buffer.byteLength(wanted) <= SUN_PATH_CEILING) return wanted;
  const mark = createHash("sha256").update(wanted).digest("hex").slice(0, 12);
  return join(short, `hive-${mark}.sock`);
}
