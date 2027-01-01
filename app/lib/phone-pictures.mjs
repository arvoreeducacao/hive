import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readShot } from "./shot.mjs";

const PICTURE_ID = /^phone-[0-9a-f-]{36}\.(?:jpg|png)$/;

export async function keepPhonePicture(dir, { mime = "", data = "" } = {}) {
  const shot = readShot(`data:${mime};base64,${data}`);
  if (shot.error) return { error: shot.error };
  const picture = `phone-${randomUUID()}.${shot.ext}`;
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, picture), shot.bytes);
  return { picture };
}

export function phonePicturePaths(dir, pictures = []) {
  const paths = pictures.map((one) => (PICTURE_ID.test(String(one)) ? join(dir, one) : ""));
  if (paths.some((path) => !path || !existsSync(path))) return { error: "a picture did not reach the computer: add it again" };
  return { paths };
}
