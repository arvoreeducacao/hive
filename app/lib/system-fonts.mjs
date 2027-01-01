import { open, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const FONT_FILE = /\.(?:ttf|otf|ttc|otc)$/i;
const TABLE_MAX = 512 * 1024;
const FACES_READ = 24;
const AT_ONCE = 24;
const DEPTH = 5;
const FRESH_MS = 60000;
const FAMILY = 1;
const FULL_FAMILY = 16;
const WINDOWS = 3;
const MAC = 1;
const SYMBOLS = 0;
const ENGLISH_ON_WINDOWS = 0x409;
const PROOF = ["a", "e", "R", "7"].map((one) => one.codePointAt(0));
const UNUSABLE = /^(?:System Font|Symbol|.*\b(?:Dingbats|Ornaments|Symbols|Emoji))$/i;
const NAMED_FIXED = /\b(?:mono|monaco|courier)\b/i;

export function fontDirs({ platform = process.platform, home = homedir(), env = process.env } = {}) {
  if (platform === "darwin") return ["/System/Library/Fonts", "/Library/Fonts", join(home, "Library/Fonts")];
  if (platform === "win32") return [join(env.WINDIR || "C:\\Windows", "Fonts"), join(env.LOCALAPPDATA || join(home, "AppData\\Local"), "Microsoft\\Windows\\Fonts")];
  return ["/usr/share/fonts", "/usr/local/share/fonts", join(home, ".fonts"), join(home, ".local/share/fonts")];
}

const utf16 = (bytes) => Buffer.from(bytes.subarray(0, bytes.length - (bytes.length % 2))).swap16().toString("utf16le");

export function familyIn(table) {
  if (table.length < 6) return "";
  const count = table.readUInt16BE(2);
  const words = table.readUInt16BE(4);
  let best = { rank: 0, name: "" };
  for (let i = 0; i < count; i++) {
    const at = 6 + i * 12;
    if (at + 12 > table.length) break;
    const kind = table.readUInt16BE(at + 6);
    if (kind !== FAMILY && kind !== FULL_FAMILY) continue;
    const platform = table.readUInt16BE(at);
    const language = table.readUInt16BE(at + 4);
    const from = words + table.readUInt16BE(at + 10);
    const bytes = table.subarray(from, from + table.readUInt16BE(at + 8));
    const name = (platform === MAC ? bytes.toString("latin1") : utf16(bytes)).replace(/\0/g, "").trim();
    if (!name) continue;
    const english = platform === WINDOWS ? language === ENGLISH_ON_WINDOWS : language === 0;
    const rank = (kind === FULL_FAMILY ? 4 : 1) + (english ? 2 : 0) + (platform === WINDOWS ? 1 : 0);
    if (rank > best.rank) best = { rank, name };
  }
  return best.name;
}

function drawn(table, at, code) {
  const format = table.readUInt16BE(at);
  if (format === 4) {
    const double = table.readUInt16BE(at + 6);
    const ends = at + 14;
    for (let i = 0; i < double; i += 2) {
      if (table.readUInt16BE(ends + i) < code) continue;
      const first = table.readUInt16BE(ends + double + 2 + i);
      if (first > code) return false;
      const spot = ends + 2 + double * 3 + i;
      const jump = table.readUInt16BE(spot);
      if (!jump) return ((code + table.readUInt16BE(ends + 2 + double * 2 + i)) & 0xffff) !== 0;
      return table.readUInt16BE(spot + jump + (code - first) * 2) !== 0;
    }
    return false;
  }
  if (format === 12) {
    const groups = table.readUInt32BE(at + 12);
    for (let i = 0; i < groups; i++) {
      const row = at + 16 + i * 12;
      if (table.readUInt32BE(row + 4) < code) continue;
      return table.readUInt32BE(row) <= code;
    }
    return false;
  }
  if (format === 6) return code >= table.readUInt16BE(at + 6) && code < table.readUInt16BE(at + 6) + table.readUInt16BE(at + 8);
  return format === 0 && table[at + 6 + code] !== 0;
}

export function writes(table, codes) {
  const count = table.length >= 4 ? table.readUInt16BE(2) : 0;
  const rows = Array.from({ length: count }, (_, i) => 4 + i * 8).filter((at) => at + 8 <= table.length);
  if (rows.some((at) => table.readUInt16BE(at) === WINDOWS && table.readUInt16BE(at + 2) === SYMBOLS)) return false;
  return rows.some((at) => {
    try { return codes.every((code) => drawn(table, table.readUInt32BE(at + 4), code)); } catch { return false; }
  });
}

async function piece(file, from, size) {
  const held = Buffer.alloc(size);
  const { bytesRead } = await file.read(held, 0, size, from);
  return held.subarray(0, bytesRead);
}

async function faceAt(file, start) {
  const head = await piece(file, start, 12);
  if (head.length < 12) return null;
  const count = head.readUInt16BE(4);
  const rows = await piece(file, start + 12, count * 16);
  const tables = new Map();
  for (let at = 0; at + 16 <= rows.length; at += 16) tables.set(rows.toString("latin1", at, at + 4), { from: rows.readUInt32BE(at + 8), size: rows.readUInt32BE(at + 12) });
  const names = tables.get("name");
  if (!names || names.size > TABLE_MAX) return null;
  const name = familyIn(await piece(file, names.from, names.size));
  if (!name || name.startsWith(".") || UNUSABLE.test(name)) return null;
  const letters = tables.get("cmap");
  if (!letters || letters.size > TABLE_MAX || !writes(await piece(file, letters.from, letters.size), PROOF)) return null;
  const post = tables.get("post");
  const pitch = post && post.size >= 16 ? await piece(file, post.from + 12, 4) : null;
  return { name, fixed: NAMED_FIXED.test(name) || (pitch?.length === 4 && pitch.readUInt32BE(0) !== 0) };
}

export async function facesOf(path) {
  const file = await open(path, "r");
  try {
    const head = await piece(file, 0, 12);
    if (head.toString("latin1", 0, 4) !== "ttcf") return [await faceAt(file, 0)].filter(Boolean);
    const starts = await piece(file, 12, Math.min(head.readUInt32BE(8), FACES_READ) * 4);
    const faces = [];
    for (let at = 0; at + 4 <= starts.length; at += 4) faces.push(await faceAt(file, starts.readUInt32BE(at)));
    return faces.filter(Boolean);
  } finally {
    await file.close();
  }
}

async function filesUnder(dir, depth = DEPTH) {
  const found = [];
  const rows = await readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const row of rows) {
    const path = join(dir, row.name);
    if (row.isDirectory() && depth) found.push(...await filesUnder(path, depth - 1));
    else if (!row.isDirectory() && FONT_FILE.test(row.name)) found.push(path);
  }
  return found;
}

export async function readFamilies(dirs = fontDirs()) {
  const files = (await Promise.all(dirs.map((dir) => filesUnder(dir)))).flat();
  const families = new Map();
  let next = 0;
  const work = async () => {
    while (next < files.length) {
      const faces = await facesOf(files[next++]).catch(() => []);
      for (const { name, fixed } of faces) families.set(name, (families.get(name) ?? true) && fixed);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return [...families].map(([name, fixed]) => ({ name, fixed })).sort((one, other) => one.name.localeCompare(other.name, "en", { sensitivity: "base" }));
}

export function createFontList({ read = readFamilies, now = Date.now } = {}) {
  let held = null;
  let at = 0;
  return () => {
    if (!held || now() - at > FRESH_MS) {
      at = now();
      held = read().catch(() => { held = null; return []; });
    }
    return held;
  };
}
