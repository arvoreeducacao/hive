import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { rangeOf, sendBody } from "../lib/file-range.mjs";
import { canDraw, createPosters } from "../lib/posters.mjs";
import { registerMediaRoutes } from "../routes/media.mjs";

const folder = () => mkdtempSync(join(tmpdir(), "media-"));

function answer() {
  const res = new PassThrough();
  res.writeHead = (status, headers) => { res.status = status; res.headers = headers; };
  res.body = async () => { const parts = []; for await (const part of res) parts.push(part); return Buffer.concat(parts).toString(); };
  return res;
}

async function ask(source, range) {
  const res = answer();
  sendBody({ headers: range ? { range } : {} }, res, source, { "content-type": "video/mp4" });
  return { status: res.status, headers: res.headers, text: res.status === 416 ? "" : await res.body() };
}

test("a range is one piece of the file, and what cannot be read as one is the whole file", () => {
  assert.deepEqual(rangeOf("bytes=2-5", 10), { start: 2, end: 5 });
  assert.deepEqual(rangeOf("bytes=4-", 10), { start: 4, end: 9 });
  assert.deepEqual(rangeOf("bytes=-3", 10), { start: 7, end: 9 });
  assert.deepEqual(rangeOf("bytes=5-99", 10), { start: 5, end: 9 });
  assert.deepEqual(rangeOf("bytes=10-", 10), { refused: true });
  assert.deepEqual(rangeOf("bytes=6-2", 10), { refused: true });
  for (const odd of ["", "bytes=-", "bytes=0-1,4-5", "lines=1-2"]) assert.equal(rangeOf(odd, 10), null, odd);
});

test("a file on this machine and one that came from the server answer a range the same way", async () => {
  const file = join(folder(), "cart.mp4");
  writeFileSync(file, "0123456789");
  for (const source of [{ file, size: 10 }, { data: Buffer.from("0123456789") }]) {
    const piece = await ask(source, "bytes=2-5");
    assert.deepEqual([piece.status, piece.text, piece.headers["content-range"], piece.headers["content-length"]], [206, "2345", "bytes 2-5/10", 4]);
    const whole = await ask(source);
    assert.deepEqual([whole.status, whole.text, whole.headers["accept-ranges"], whole.headers["content-range"]], [200, "0123456789", "bytes", undefined]);
    assert.equal((await ask(source, "bytes=40-")).status, 416);
  }
});

test("an empty file ends, it does not hang", async () => {
  const file = join(folder(), "empty.mp4");
  writeFileSync(file, "");
  const said = await ask({ file, size: 0 });
  assert.deepEqual([said.status, said.text, said.headers["content-length"]], [200, "", 0]);
});

function drawing({ fails = false, now = Date.now } = {}) {
  const home = join(folder(), "posters");
  const calls = [];
  const posterOf = createPosters({
    home,
    now,
    platform: "darwin",
    run: (command, args, options, done) => {
      calls.push(args);
      if (!fails) writeFileSync(join(args[args.indexOf("-o") + 1], "page.png"), "a picture");
      setTimeout(() => done(fails ? new Error("no") : null), 5);
    }
  });
  return { calls, home, posterOf };
}

test("the first page is drawn once, however many ask, and drawn again when the file changes", async () => {
  const file = join(folder(), "-plan.pdf");
  writeFileSync(file, "one");
  const { calls, home, posterOf } = drawing();
  const both = await Promise.all([posterOf({ file, name: "-plan.pdf" }), posterOf({ file, name: "-plan.pdf" })]);
  assert.deepEqual(both.map(String), ["a picture", "a picture"]);
  assert.equal(String(await posterOf({ file, name: "-plan.pdf" })), "a picture");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].at(-1), file);
  assert.deepEqual(readdirSync(home).filter((name) => name.startsWith("making-")), []);
  writeFileSync(file, "two, longer");
  await posterOf({ file, name: "-plan.pdf" });
  assert.equal(calls.length, 2);
});

test("a file with no picture is not asked about again at once, and another machine is never asked", async () => {
  let at = 0;
  const file = join(folder(), "plan.pdf");
  writeFileSync(file, "one");
  const { calls, posterOf } = drawing({ fails: true, now: () => at });
  assert.equal(await posterOf({ file, name: "plan.pdf" }), null);
  assert.equal(await posterOf({ file, name: "plan.pdf" }), null);
  assert.equal(calls.length, 1);
  at = 11 * 60_000;
  await posterOf({ file, name: "plan.pdf" });
  assert.equal(calls.length, 2);
  assert.equal(await createPosters({ home: folder(), platform: "linux", run: assert.fail })({ file, name: "plan.pdf" }), null);
  assert.equal(canDraw("cart.mjs"), false);
});

test("a file from the server is written under a safe name before it is drawn", async () => {
  const { calls, posterOf } = drawing();
  assert.equal(String(await posterOf({ data: Buffer.from("x"), name: "../../the plan;rm.pdf" })), "a picture");
  assert.match(calls[0].at(-1), /\/making-\w+\/the-plan-rm\.pdf$/);
});

test("the routes answer the size and the picture, and a refusal of the reader stays a refusal", async () => {
  const routes = new Map();
  registerMediaRoutes((method, path, run) => routes.set(path, run), {
    readAttachment: async ({ path, where, session }) => (path.startsWith("/tmp/") ? { type: "application/pdf", file: path, size: 7, where, session } : { error: "that file lives outside the chat's directory" }),
    posterOf: async ({ name }) => (name === "plan.pdf" ? Buffer.from("a picture") : null)
  });
  const call = async (path, query) => {
    const said = {};
    const res = { writeHead: (status, headers) => Object.assign(said, { status, headers }), end: (body) => { said.body = body; } };
    await routes.get(path)({}, res, new URL(`http://hive${path}?${query}`), (body, status = 200) => Object.assign(said, { body, status }));
    return said;
  };
  assert.deepEqual((await call("/api/media/facts", "path=/tmp/plan.pdf")).body, { size: 7, type: "application/pdf" });
  const poster = await call("/api/media/poster", "path=/tmp/plan.pdf");
  assert.deepEqual([poster.status, poster.headers["content-type"], String(poster.body)], [200, "image/png", "a picture"]);
  assert.equal((await call("/api/media/poster", "path=/tmp/notes.txt")).status, 404);
  assert.equal((await call("/api/media/facts", "path=/etc/passwd")).status, 404);
  assert.equal((await call("/api/media/poster", "path=/etc/passwd")).status, 404);
});
