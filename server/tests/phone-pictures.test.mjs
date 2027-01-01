import test from "node:test";
import assert from "node:assert/strict";
import { createPictures } from "../phone/pictures.mjs";

const bytes = new Uint8Array([1]);
const refused = (status) => Object.assign(new Error("no"), { status });
const desk = (fetch, more = {}) => {
  const dropped = [];
  let made = 0;
  const pictures = createPictures({ fetch, urlOf: () => `blob:${(made += 1)}`, drop: (url) => dropped.push(url), rests: [1, 1], sleep: async () => {}, ...more });
  return { pictures, dropped };
};

test("a picture that failed on a bad network is asked for again, and never stays failed", async () => {
  let calls = 0;
  let up = false;
  const { pictures } = desk(async () => { calls += 1; if (!up) throw new TypeError("Load failed"); return bytes; });
  assert.deepEqual(await pictures.get("a", "1"), { failed: true });
  assert.equal(calls, 3);
  up = true;
  assert.deepEqual(await pictures.get("a", "1"), { url: "blob:1" });
  await pictures.get("a", "1");
  assert.equal(calls, 4);
});

test("a picture the server does not have is said to be gone at once, and one without a key is said to be sealed", async () => {
  let calls = 0;
  const { pictures } = desk(async (seat, id) => { calls += 1; if (id === "gone") throw refused(404); return null; });
  assert.deepEqual(await pictures.get("a", "gone"), { gone: "missing" });
  assert.deepEqual(await pictures.get("a", "gone"), { gone: "missing" });
  assert.deepEqual(await pictures.get("a", "locked"), { gone: "sealed" });
  assert.equal(calls, 2);
});

test("a long chat asks for a few pictures at a time, and the same picture once", async () => {
  let now = 0;
  let most = 0;
  let calls = 0;
  const { pictures } = desk(async () => {
    calls += 1;
    now += 1;
    most = Math.max(most, now);
    await new Promise((done) => setTimeout(done, 5));
    now -= 1;
    return bytes;
  });
  await Promise.all([...Array(12).keys(), 0, 1].map((id) => pictures.get("a", String(id))));
  assert.equal(calls, 12);
  assert.equal(most, 4);
});

test("the oldest pictures leave the memory first, in the open chat too, and never one that is on the screen", async () => {
  const { pictures, dropped } = desk(async () => bytes, { kept: 2 });
  pictures.seed("a", "mine", "blob:mine");
  assert.deepEqual(await pictures.get("a", "mine"), { url: "blob:mine" });
  for (const id of ["1", "2", "3"]) await pictures.get("a", id);
  pictures.trim((url) => url === "blob:mine");
  assert.deepEqual(dropped, ["blob:1", "blob:2"]);
  assert.deepEqual(await pictures.get("a", "mine"), { url: "blob:mine" });
  await pictures.get("a", "1");
  pictures.trim();
  assert.deepEqual(dropped, ["blob:1", "blob:2", "blob:3"]);
});
