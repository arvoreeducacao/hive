import test from "node:test";
import assert from "node:assert/strict";
import { createFiles, fileAsked, fileNameOf, labelsOnly, lineStart, pathBeside } from "../phone/files.mjs";
import { inkScale } from "../phone/pdf-pages.mjs";

const PIECE = 4;
const asked = { computer: "mac", seat: "cadencia", where: "local", path: "out/a.mp4" };
const decode = (text) => new Uint8Array(Buffer.from(text, "base64"));
const wordsOf = (file) => Buffer.concat(file.parts).toString("utf8");

function computer(words, { stamp = () => "one", before = () => {} } = {}) {
  const froms = [];
  return {
    froms,
    ask: async ({ from }) => {
      froms.push(from);
      await before(from, froms.length);
      const bytes = Buffer.from(words);
      return { name: "a.mp4", type: "video/mp4", size: bytes.length, stamp: stamp(from), from, data: bytes.subarray(from, from + PIECE).toString("base64") };
    }
  };
}

test("a file bigger than one piece comes whole and in order, and says how much has arrived", async () => {
  const mac = computer("the whole film, frame by frame", { before: (from) => new Promise((done) => setTimeout(done, from % 8 ? 1 : 6)) });
  const shares = [];
  const file = await createFiles({ ask: mac.ask, decode })(asked, { onShare: (share) => shares.push(share) });
  assert.equal(wordsOf(file), "the whole film, frame by frame");
  assert.equal(file.whole, true);
  assert.equal(shares.at(-1), 1);
  assert.deepEqual(shares, [...shares].sort((a, b) => a - b), "the progress went backwards");
  assert.equal(new Set(mac.froms).size, mac.froms.length, "a piece was asked for twice");
});

test("the same file opened again costs one piece, and a changed one comes again", async () => {
  let stamp = "one";
  const mac = computer("the whole film, frame by frame", { stamp: () => stamp });
  const bring = createFiles({ ask: mac.ask, decode });
  const first = await bring(asked);
  const cost = mac.froms.length;
  assert.equal(await bring(asked), first);
  assert.equal(mac.froms.length, cost + 1);
  stamp = "two";
  assert.notEqual(await bring(asked), first);
  assert.equal(mac.froms.length, 2 * cost + 1);
});

test("a file that changes halfway is not sewn together from two versions", async () => {
  const mac = computer("the whole film, frame by frame", { stamp: (from) => (from > 8 ? "two" : "one") });
  assert.deepEqual(await createFiles({ ask: mac.ask, decode })(asked), { gone: "changed" });
});

test("only the start of a text comes, a file over the ceiling stops at the first piece, and what the computer refuses is said", async () => {
  const mac = computer("a log that never ends");
  const head = await createFiles({ ask: mac.ask, decode })(asked, { headOnly: true });
  assert.equal(wordsOf(head), "a lo");
  assert.equal(head.whole, false);
  assert.deepEqual(await createFiles({ ask: mac.ask, decode, ceiling: 10 })(asked), { gone: "big" });
  assert.deepEqual(mac.froms, [0, 0]);
  assert.deepEqual(await createFiles({ ask: async () => ({ gone: "outside", said: "that file lives outside" }), decode })(asked), { gone: "outside" });
  const empty = computer("");
  assert.equal((await createFiles({ ask: empty.ask, decode })(asked)).size, 0);
});

test("a piece lost on the way is asked for again, but a computer that is not there is not insisted on", async () => {
  const lost = computer("the whole film", { before: (from, n) => { if (n === 2) throw new Error("the computer did not answer in time"); } });
  const slept = [];
  const file = await createFiles({ ask: lost.ask, decode, atOnce: 1, sleep: async (ms) => slept.push(ms) })(asked);
  assert.equal(wordsOf(file), "the whole film");
  assert.equal(slept.length, 1);
  const away = computer("x", { before: () => { throw new Error("your computer is not listening right now"); } });
  await assert.rejects(() => createFiles({ ask: away.ask, decode, sleep: async () => {} })(asked), /not listening/);
  assert.equal(away.froms.length, 1);
});

test("leaving the screen stops the pieces that were still to come", async () => {
  let here = true;
  const mac = computer("the whole film, frame by frame", { before: (from, n) => { if (n === 2) here = false; } });
  assert.deepEqual(await createFiles({ ask: mac.ask, decode, atOnce: 1 })(asked, { still: () => here }), { gone: "left" });
  assert.equal(mac.froms.length, 2);
});

test("the line leaves the path, and a link inside a document is read beside that document", () => {
  assert.deepEqual(fileAsked("server/sync/broker.mjs:33"), { path: "server/sync/broker.mjs", line: 33 });
  assert.deepEqual(fileAsked("docs/a.pdf"), { path: "docs/a.pdf", line: 0 });
  assert.equal(fileNameOf("/tmp/out/a.mp4"), "a.mp4");
  assert.equal(pathBeside("docs/guide/index.md", "../img/a.png"), "docs/img/a.png");
  assert.equal(pathBeside("/tmp/x/index.md", "./a.pdf"), "/tmp/x/a.pdf");
  assert.equal(pathBeside("index.md", "../a.pdf"), "../a.pdf");
  assert.equal(pathBeside("docs/index.md", "/tmp/a.pdf"), "/tmp/a.pdf");
  assert.equal(lineStart("a\nbb\nccc", 3), 5);
  assert.equal(lineStart("a\nbb", 9), 2);
});

test("a page of a PDF is drawn sharp on the phone and never over what a canvas takes", () => {
  assert.equal(inkScale({ width: 600, height: 800, shown: 300, ratio: 2 }), 1);
  assert.equal(inkScale({ width: 600, height: 800, shown: 300, ratio: 9 }), 1.5);
  const scale = inkScale({ width: 600, height: 80000, shown: 900, ratio: 3 });
  assert.ok(600 * scale * 80000 * scale <= 16777217);
});

test("the one line of a message says the words of its links and pictures, never their address", () => {
  assert.equal(labelsOnly("![the new screen](/tmp/one.png)"), "the new screen");
  assert.equal(labelsOnly("see [the page](https://a.dev/c_(d)) and ![the list](</tmp/my list.png>)."), "see the page and the list.");
  assert.equal(labelsOnly("a [note] (and more)"), "a [note] (and more)");
  assert.equal(labelsOnly(undefined), "");
});
