import assert from "node:assert/strict";
import { test } from "node:test";

import { SPARE_EVERY_MS, SPARE_SETTLE_MS, coolDraft, sendingDraft, spareIsDue, warmDraft } from "../src/app/draft-spare.js";

const CHOICES = { where: "local", agent: "claude", structured: true, model: "", effort: "" };

function listening(t) {
  const told = [];
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(globalThis, "fetch", async (path, { body }) => { told.push([path, JSON.parse(body)]); return { ok: true }; });
  return told;
}

test("the new chat screen asks for a spare once, and never says what is being written", (t) => {
  const told = listening(t);
  assert.equal(warmDraft("one", { ...CHOICES, prompt: "a private thought", images: ["x"], name: "mine" }, { now: 0 }), true);
  assert.equal(warmDraft("one", { ...CHOICES, prompt: "a private thought, longer" }, { touched: true, now: 10 }), false);
  t.mock.timers.tick(SPARE_SETTLE_MS);
  assert.deepEqual(told, [["/api/spare", CHOICES]]);
  coolDraft("one");
});

test("picking another model asks again, and only the last pick reaches the server", (t) => {
  const told = listening(t);
  warmDraft("two", { ...CHOICES, model: "claude-opus-5-6" }, { now: 0 });
  warmDraft("two", { ...CHOICES, model: "claude-sonnet-5-6" }, { now: 20 });
  t.mock.timers.tick(SPARE_SETTLE_MS);
  assert.deepEqual(told.map(([, body]) => body.model), ["claude-sonnet-5-6"]);
  coolDraft("two");
});

test("a message sent before the ask went out keeps the ask from warming a second process", (t) => {
  const told = listening(t);
  warmDraft("three", CHOICES, { now: 0 });
  sendingDraft();
  t.mock.timers.tick(SPARE_SETTLE_MS * 2);
  assert.deepEqual(told, []);
  coolDraft("three");
});

test("closing the screen lets the spare go, and closing another one does not", (t) => {
  const told = listening(t);
  warmDraft("four", CHOICES, { now: 0 });
  t.mock.timers.tick(SPARE_SETTLE_MS);
  assert.equal(coolDraft("fourth"), false);
  assert.equal(coolDraft("four"), true);
  assert.deepEqual(told, [["/api/spare", CHOICES], ["/api/spare", { drop: true }]]);
});

test("a screen left open asks again only when someone comes back to it", () => {
  const last = { key: "k", at: 0 };
  assert.equal(spareIsDue(last, { key: "k", now: SPARE_EVERY_MS * 3 }), false);
  assert.equal(spareIsDue(last, { key: "k", touched: true, now: SPARE_EVERY_MS - 1 }), false);
  assert.equal(spareIsDue(last, { key: "k", touched: true, now: SPARE_EVERY_MS }), true);
});
