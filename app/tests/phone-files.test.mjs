import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPhoneFiles } from "../lib/phone-files.mjs";

const isSeatName = (name) => /^[a-z-]+$/.test(name);
const said = (piece) => Buffer.from(piece.data, "base64").toString("utf8");

test("a file on disk goes out in pieces that name its size and the version they were cut from", async () => {
  const dir = mkdtempSync(join(tmpdir(), "hive-phone-files-"));
  try {
    const file = join(dir, "film.mp4");
    writeFileSync(file, "abcdefghij");
    const heard = [];
    const piece = createPhoneFiles({ isSeatName, pieceBytes: 4, read: async (asked) => { heard.push(asked); return { type: "video/mp4", file, size: 10 }; } });
    const pieces = [];
    for (const from of [0, 4, 8]) pieces.push(await piece({ seat: "cadencia", where: "local", path: "out/film.mp4", from }));
    assert.deepEqual(pieces.map(said), ["abcd", "efgh", "ij"]);
    assert.deepEqual(heard[0], { path: "out/film.mp4", where: "local", session: "cadencia" });
    assert.equal(pieces[0].name, "film.mp4");
    assert.equal(pieces[0].type, "video/mp4");
    assert.equal(pieces[0].size, 10);
    assert.equal(new Set(pieces.map((one) => one.stamp)).size, 1);
    writeFileSync(file, "abcdefghijk");
    assert.notEqual((await piece({ seat: "cadencia", path: "out/film.mp4", from: 4 })).stamp, pieces[0].stamp);
    assert.equal(said(await piece({ seat: "cadencia", path: "out/film.mp4", from: 99 })), "");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a file of a cloud chat is read from the server once for all of its pieces, and again when it is opened again", async () => {
  let clock = 0;
  let reads = 0;
  const piece = createPhoneFiles({ isSeatName, pieceBytes: 4, heldMs: 60000, now: () => clock, read: async () => { reads += 1; return { type: "text/plain", data: Buffer.from("abcdefghij") }; } });
  const ask = (from) => piece({ seat: "cadencia", where: "cloud", path: "a.txt", from });
  assert.deepEqual([said(await ask(0)), said(await ask(4)), said(await ask(8))], ["abcd", "efgh", "ij"]);
  assert.equal(reads, 1);
  await ask(0);
  assert.equal(reads, 2);
  clock = 60001;
  await ask(4);
  assert.equal(reads, 3);
});

test("what the computer refuses to read reaches the phone as a reason, never as bytes", async () => {
  const piece = createPhoneFiles({ isSeatName, read: async () => ({ error: "that file lives outside the chat's directory and its attachments", why: "outside" }) });
  assert.equal((await piece({ seat: "cadencia", path: "/etc/passwd" })).gone, "outside");
  assert.equal((await piece({ seat: "../x", path: "a" })).gone, "missing");
  assert.equal((await piece({ seat: "cadencia" })).gone, "missing");
  assert.equal((await createPhoneFiles({ isSeatName, read: async () => ({ error: "boom" }) })({ seat: "cadencia", path: "a" })).gone, "failed");
});
