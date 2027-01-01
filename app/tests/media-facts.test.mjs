import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "./dom.mjs";

let made = 0;
const alive = new Set();
URL.createObjectURL = () => { const url = `blob:x/${made += 1}`; alive.add(url); return url; };
URL.revokeObjectURL = (url) => alive.delete(url);

const { KEPT, carryFacts, dropFacts, knownFacts, learnFacts } = await app("media-facts");

const picture = (n) => ({ kind: "image", name: `${n}.png`, path: "", seat: "demo", where: "local", blob: new Blob([`picture ${n}`]) });

test("a picture dropped from the field frees what it held, even while it was still being read", async () => {
  const one = picture(1);
  await learnFacts(one);
  assert.equal(alive.size, 1);
  dropFacts(one.blob);
  assert.equal(alive.size, 0);
  assert.equal(knownFacts(one), null);
  const two = picture(2);
  const reading = learnFacts(two);
  dropFacts(two.blob);
  await reading;
  assert.equal(alive.size, 0);
});

test("a picture that was sent stays for its message, and leaves when it is the oldest of many", async () => {
  const sent = picture(3);
  await learnFacts(sent);
  carryFacts({ ...sent, path: "/hub/3.png" });
  dropFacts(sent.blob);
  assert.equal(alive.size, 1, "the message still shows it");
  for (let n = 0; n < KEPT; n += 1) await learnFacts({ ...picture(n), path: `/hub/more-${n}.png` });
  assert.equal(alive.size, KEPT);
  assert.equal(knownFacts(sent), null, "a picture that was let go is read again, never shown broken");
});
