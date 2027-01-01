import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const APP = dirname(dirname(fileURLToPath(import.meta.url)));
const server = readFileSync(join(APP, "server.mjs"), "utf8");
const IMPORTED = /(?:\bfrom|\bimport)\s*\(?\s*"([^"]+\.mjs)"/g;

const importsOf = (file) => [...readFileSync(join(APP, file), "utf8").matchAll(IMPORTED)].map((one) => one[1]);

const sources = readdirSync(join(APP, "src"), { recursive: true }).map(String).filter((name) => /\.jsx?$/.test(name)).map((name) => join("src", name));

test("every module the page asks for is one the server hands out, or the whole app fails to load", () => {
  const waiting = [...new Set(sources.flatMap(importsOf).filter((path) => path.startsWith("/assets/") && !path.startsWith("/assets/dist/")))];
  assert.ok(waiting.length > 10, "the imports of the page were not found");
  const seen = new Set();
  const missing = [];
  while (waiting.length) {
    const path = waiting.pop();
    if (seen.has(path)) continue;
    seen.add(path);
    if (!server.includes(`"${path}": ["${path.slice(1)}", "text/javascript"]`)) { missing.push(path); continue; }
    waiting.push(...importsOf(path.slice(1)).filter((one) => /^\.{1,2}\//.test(one)).map((one) => posix.join(posix.dirname(path), one)).filter((one) => one.startsWith("/assets/")));
  }
  assert.deepEqual(missing, []);
});
