import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFontList, facesOf, familyIn, fontDirs, readFamilies, writes } from "../lib/system-fonts.mjs";

const utf16be = (text) => Buffer.from(text, "utf16le").swap16();

function nameTable(rows) {
  const texts = rows.map((row) => (row.platform === 1 ? Buffer.from(row.text, "latin1") : utf16be(row.text)));
  const head = Buffer.alloc(6 + rows.length * 12);
  head.writeUInt16BE(rows.length, 2);
  head.writeUInt16BE(head.length, 4);
  let from = 0;
  rows.forEach((row, i) => {
    const at = 6 + i * 12;
    head.writeUInt16BE(row.platform, at);
    head.writeUInt16BE(row.language, at + 4);
    head.writeUInt16BE(row.kind, at + 6);
    head.writeUInt16BE(texts[i].length, at + 8);
    head.writeUInt16BE(from, at + 10);
    from += texts[i].length;
  });
  return Buffer.concat([head, ...texts]);
}

function letters(first, last, encoding = 1) {
  const table = Buffer.alloc(12 + 16 + 12);
  table.writeUInt16BE(1, 2);
  table.writeUInt16BE(3, 4);
  table.writeUInt16BE(encoding, 6);
  table.writeUInt32BE(12, 8);
  table.writeUInt16BE(12, 12);
  table.writeUInt32BE(1, 24);
  table.writeUInt32BE(first, 28);
  table.writeUInt32BE(last, 32);
  return table;
}

function fontFile(name, { fixed = false, cmap = letters(0x20, 0x7e) } = {}) {
  const post = Buffer.alloc(16);
  post.writeUInt32BE(fixed ? 1 : 0, 12);
  const tables = [["cmap", cmap], ["name", nameTable([{ platform: 3, language: 0x409, kind: 1, text: name }])], ["post", post]];
  const head = Buffer.alloc(12 + tables.length * 16);
  head.writeUInt32BE(0x00010000, 0);
  head.writeUInt16BE(tables.length, 4);
  let from = head.length;
  tables.forEach(([tag, body], i) => {
    const at = 12 + i * 16;
    head.write(tag, at, "latin1");
    head.writeUInt32BE(from, at + 8);
    head.writeUInt32BE(body.length, at + 12);
    from += body.length;
  });
  return Buffer.concat([head, ...tables.map(([, body]) => body)]);
}

test("the family is the whole one in English when the file says more than one", () => {
  const table = nameTable([
    { platform: 1, language: 0, kind: 1, text: "Avenir Next Demi" },
    { platform: 3, language: 0x416, kind: 16, text: "Avenir Proxima" },
    { platform: 3, language: 0x409, kind: 16, text: "Avenir Next" }
  ]);
  assert.equal(familyIn(table), "Avenir Next");
  assert.equal(familyIn(Buffer.alloc(2)), "");
});

test("a font of pictures does not write, and neither does one without the letters asked", () => {
  const codes = ["a", "R"].map((one) => one.codePointAt(0));
  assert.equal(writes(letters(0x20, 0x7e), codes), true);
  assert.equal(writes(letters(0x20, 0x7e, 0), codes), false);
  assert.equal(writes(letters(0x2700, 0x27bf), codes), false);
});

test("the folders are read whole, each family once, and what cannot be used or read stays out", async () => {
  const dir = await mkdtemp(join(tmpdir(), "hive-fonts-"));
  try {
    await mkdir(join(dir, "inside"));
    await writeFile(join(dir, "one.ttf"), fontFile("Zeta Sans"));
    await writeFile(join(dir, "one-bold.otf"), fontFile("Zeta Sans"));
    await writeFile(join(dir, "inside", "two.ttf"), fontFile("Alfa Code", { fixed: true }));
    await writeFile(join(dir, "hidden.ttf"), fontFile(".Hidden UI"));
    await writeFile(join(dir, "pictures.ttf"), fontFile("Shapes", { cmap: letters(0x2700, 0x27bf) }));
    await writeFile(join(dir, "broken.ttf"), "not a font");
    await writeFile(join(dir, "notes.txt"), fontFile("Not A Font File"));
    assert.deepEqual(await readFamilies([dir, join(dir, "nowhere")]), [{ name: "Alfa Code", fixed: true }, { name: "Zeta Sans", fixed: false }]);
    assert.deepEqual(await facesOf(join(dir, "one.ttf")), [{ name: "Zeta Sans", fixed: false }]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the list is read once a minute, and a reading that failed is an empty list that is tried again", async () => {
  let clock = 1000000;
  let reads = 0;
  let fails = false;
  const list = createFontList({ now: () => clock, read: async () => { reads += 1; if (fails) throw new Error("no"); return [{ name: "Hack", fixed: true }]; } });
  assert.deepEqual(await list(), [{ name: "Hack", fixed: true }]);
  await list();
  assert.equal(reads, 1);
  clock += 61000;
  fails = true;
  assert.deepEqual(await list(), []);
  fails = false;
  assert.deepEqual(await list(), [{ name: "Hack", fixed: true }]);
  assert.equal(reads, 3);
});

test("each system keeps its fonts in its own folders", () => {
  assert.ok(fontDirs({ platform: "darwin", home: "/home/me", env: {} }).includes("/home/me/Library/Fonts"));
  assert.ok(fontDirs({ platform: "linux", home: "/home/me", env: {} }).includes("/usr/share/fonts"));
  assert.equal(fontDirs({ platform: "win32", home: "C:\\me", env: { WINDIR: "C:\\Windows" } }).length, 2);
});
