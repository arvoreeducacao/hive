const { randomUUID } = require("node:crypto");
const { readFile, stat } = require("node:fs/promises");
const { basename, isAbsolute } = require("node:path");

const FILES_KIND = "files";
const PATH_MAX = 4096;
const TOGETHER_MS = 150;
const READ_CEILING = 50 * 1024 * 1024;
const HELD_MAX = 200;
const TOGETHER_MAX = 100;

const isPath = (path) => typeof path === "string" && path.length <= PATH_MAX && !path.includes("\0") && isAbsolute(path);

function createOpenFiles({ hand, wait = TOGETHER_MS, later = setTimeout, look = stat, read = readFile, mint = randomUUID }) {
  const held = new Map();
  let waiting = [];
  let left = 0;
  let going = null;

  async function fileAt(path) {
    try {
      const said = await look(path);
      const folder = said.isDirectory();
      if (!folder && !said.isFile()) return null;
      const id = folder ? "" : mint();
      if (id) held.set(id, { path, size: said.size });
      while (held.size > HELD_MAX) held.delete(held.keys().next().value);
      return { id, path, name: basename(path), size: folder ? 0 : said.size, folder };
    } catch {
      return null;
    }
  }

  async function handAll() {
    going = null;
    const paths = waiting;
    const tooMany = left > 0;
    waiting = [];
    left = 0;
    const files = (await Promise.all(paths.map(fileAt))).filter(Boolean);
    if (files.length) hand({ kind: FILES_KIND, asked: tooMany ? { files, tooMany } : { files } });
  }

  return {
    take(path) {
      if (!isPath(path)) return false;
      if (waiting.includes(path)) return true;
      if (waiting.length >= TOGETHER_MAX) {
        left += 1;
        return false;
      }
      waiting.push(path);
      going ??= later(handAll, wait);
      return true;
    },
    async bytesOf(id) {
      const one = held.get(String(id || ""));
      if (!one || one.size > READ_CEILING) return null;
      try { return await read(one.path); } catch { return null; }
    }
  };
}

module.exports = { FILES_KIND, HELD_MAX, READ_CEILING, TOGETHER_MAX, TOGETHER_MS, createOpenFiles };
