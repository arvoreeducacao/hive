import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { REVALIDATE, etagOf, fileStat, sendFile, stillFresh } from "../lib/static-file.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const server = readFileSync(join(HERE, "server.mjs"), "utf8");

const cut = (text, from, to) => {
  const a = text.indexOf(from);
  const b = text.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a, `could not cut ${from} … ${to} out of server.mjs`);
  return text.slice(a, b);
};

test("a file that changed in size, time or place gets a new tag", () => {
  const base = { size: 10, mtimeMs: 1700000000000.25, ino: 42 };
  const tag = etagOf(base);
  assert.match(tag, /^"[0-9a-z-]+"$/, "a strong tag is quoted and has no W/");
  assert.equal(etagOf({ ...base }), tag, "the same file keeps its tag");
  assert.notEqual(etagOf({ ...base, size: 11 }), tag);
  assert.notEqual(etagOf({ ...base, mtimeMs: base.mtimeMs + 0.5 }), tag, "a rebuild inside the same millisecond still counts");
  assert.notEqual(etagOf({ ...base, ino: 43 }), tag, "an update unpacked somewhere else is another file");
});

test("the tag the page sends back is matched the way HTTP says", () => {
  const tag = '"a-b-c"';
  assert.equal(stillFresh(tag, tag), true);
  assert.equal(stillFresh(`W/${tag}`, tag), true);
  assert.equal(stillFresh(`"x", ${tag}`, tag), true);
  assert.equal(stillFresh("*", tag), true);
  assert.equal(stillFresh('"other"', tag), false);
  assert.equal(stillFresh("", tag), false);
  assert.equal(stillFresh(undefined, tag), false);
  assert.equal(stillFresh(tag, ""), false);
});

test("a folder or a missing file is not something to send", () => {
  const dir = mkdtempSync(join(tmpdir(), "static-file-"));
  try {
    assert.equal(fileStat(dir), null);
    assert.equal(fileStat(join(dir, "nothing.js")), null);
    writeFileSync(join(dir, "one.js"), "x");
    assert.equal(fileStat(join(dir, "one.js")).size, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const ask = (socketPath, path, headers = {}) => new Promise((done, fail) => {
  const out = request({ socketPath, path, method: "GET", headers }, (res) => {
    let body = "";
    res.setEncoding("utf8");
    res.on("data", (chunk) => { body += chunk; });
    res.on("end", () => done({ status: res.statusCode, headers: res.headers, body }));
  });
  out.on("error", fail);
  out.end();
});

test("the second load of an unchanged file is a 304 with no body, and a changed file comes back whole", async () => {
  const dir = mkdtempSync(join(tmpdir(), "static-file-"));
  const file = join(dir, "bundle.mjs");
  writeFileSync(file, "export const one = 1;\n");
  const socketPath = join(dir, "s.sock");
  const http = createServer((req, res) => sendFile(req, res, req.url === "/gone" ? join(dir, "gone.mjs") : file, { "content-type": "text/javascript", "cache-control": REVALIDATE }));
  await new Promise((ready) => http.listen(socketPath, ready));
  try {
    const first = await ask(socketPath, "/bundle.mjs");
    assert.equal(first.status, 200);
    assert.equal(first.body, "export const one = 1;\n");
    assert.equal(first.headers["cache-control"], "no-cache", "the page must ask every time, so an update is never missed");
    assert.ok(first.headers.etag);

    const again = await ask(socketPath, "/bundle.mjs", { "if-none-match": first.headers.etag });
    assert.equal(again.status, 304);
    assert.equal(again.body, "");
    assert.equal(again.headers.etag, first.headers.etag);

    writeFileSync(file, "export const one = 2;\n");
    utimesSync(file, new Date(), new Date(Date.now() + 5000));
    const changed = await ask(socketPath, "/bundle.mjs", { "if-none-match": first.headers.etag });
    assert.equal(changed.status, 200);
    assert.equal(changed.body, "export const one = 2;\n");
    assert.notEqual(changed.headers.etag, first.headers.etag);

    const gone = await ask(socketPath, "/gone");
    assert.equal(gone.status, 404, "a missing file answers 404 instead of crashing the stream");
  } finally {
    http.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the bundle, the assets and the lazy chunks are all served with a validator", () => {
  const answer = cut(server, "const answer = async (req, res) => {", "\n};\n");
  const lazy = cut(answer, "url.pathname.startsWith(LAZY_PREFIX)", "\n  }\n");
  assert.match(lazy, /return sendFile\(req, res, file, \{[^}]*"cache-control": REVALIDATE \}\)/);
  const statics = cut(answer, "if (STATIC[url.pathname])", "\n  }\n");
  assert.match(statics, /return sendFile\(req, res, join\(HERE, path\), \{ "content-type": type, "cache-control": REVALIDATE \}\)/);
});

test("the page itself is never kept without asking, but a launch with the same page gets a 304", () => {
  const answer = cut(server, "const answer = async (req, res) => {", "\n};\n");
  const page = answer.slice(answer.indexOf('const page = join(HERE, "app.html");'));
  assert.doesNotMatch(page, /no-store/, "no-store forbids the validator from ever being used");
  assert.match(page, /"cache-control": REVALIDATE/, "the page has to be checked on every load so a new update is picked up");
  assert.match(page, /answerUnchanged\(req, res, pageHeaders, etagOf\(pageStat\)\)/);
  assert.match(page, /etag: etagOf\(pageStat\)/);
});
