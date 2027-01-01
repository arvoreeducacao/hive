import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { keepPhonePicture, phonePicturePaths } from "../lib/phone-pictures.mjs";

const inFolder = async (run) => {
  const root = mkdtempSync(join(tmpdir(), "hive-phone-pictures-"));
  try { await run(join(root, "assets")); } finally { rmSync(root, { recursive: true, force: true }); }
};

test("a picture that came ahead of a new chat is kept, and its name leads back to the file", () => inFolder(async (dir) => {
  const bytes = Buffer.from([0xff, 0xd8, 0xfb, 0xff, 1, 2, 3]);
  const one = await keepPhonePicture(dir, { mime: "image/jpeg", data: bytes.toString("base64url") });
  const two = await keepPhonePicture(dir, { mime: "image/jpeg", data: bytes.toString("base64url") });
  assert.notEqual(one.picture, two.picture, "two pictures sent together overwrote each other");
  const { paths } = phonePicturePaths(dir, [one.picture, two.picture]);
  assert.deepEqual(paths, [join(dir, one.picture), join(dir, two.picture)]);
  assert.deepEqual(readFileSync(paths[0]), bytes);
}));

test("what is not a picture is refused, and a name that leads anywhere else opens nothing", () => inFolder(async (dir) => {
  assert.match((await keepPhonePicture(dir, { mime: "text/html", data: "PGI+" })).error, /jpeg or png/);
  assert.match((await keepPhonePicture(dir, { mime: "image/png", data: "" })).error, /empty/);
  assert.ok((await keepPhonePicture(dir)).error);
  const { picture } = await keepPhonePicture(dir, { mime: "image/png", data: "AAAA" });
  for (const name of ["../../../.ssh/id_ed25519", `../assets/${picture}`, "phone-00000000-0000-0000-0000-000000000000.jpg", null, { name: picture }]) {
    assert.match(phonePicturePaths(dir, [picture, name]).error || "", /did not reach the computer/, String(name));
  }
  assert.deepEqual(phonePicturePaths(dir, []), { paths: [] });
}));
