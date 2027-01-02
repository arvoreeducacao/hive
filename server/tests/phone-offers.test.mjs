import test from "node:test";
import assert from "node:assert/strict";
import { OFFER_FRESH_MS, OFFER_KEY, createOffers } from "../phone/offers.mjs";
import { memoryStore } from "../sync/device.mjs";

const listOf = (...names) => ({ agents: [{ id: "claude", ready: true }], models: { claude: names.map((value) => ({ value })) }, defaultAgent: "claude" });

function desk({ store = memoryStore(), left = [], computer = "mac" } = {}) {
  const box = { at: 1000, asks: 0, had: [], computer, answer: listOf("asked") };
  const offers = createOffers({
    store,
    bring: async (have) => { box.had.push(have); return left.filter((one) => one.at !== have[one.from]); },
    ask: async () => { box.asks += 1; if (!box.computer) throw new Error("away"); return { from: box.computer, offer: box.answer }; },
    computer: () => box.computer,
    now: () => box.at
  });
  return { box, offers, store, left };
}

test("the list the computer left on the server opens without asking anybody, and only a newer one travels again", async () => {
  const { box, offers, left } = desk({ left: [{ from: "mac", at: 50, offer: listOf("opus") }] });
  await offers.bring();
  assert.deepEqual(await offers.list(), listOf("opus"));
  assert.equal(box.asks, 0);
  await offers.bring();
  assert.deepEqual(box.had, [{}, { mac: 50 }]);
  left.push({ from: "mac", at: 90, offer: listOf("opus", "fable") });
  await offers.bring();
  assert.deepEqual(offers.data, listOf("opus", "fable"));
});

test("a phone that was closed opens with the list it had", async () => {
  const store = memoryStore();
  await desk({ store, left: [{ from: "mac", at: 50, offer: listOf("opus") }] }).offers.bring();
  assert.ok(await store.get(OFFER_KEY));
  const again = desk({ store, computer: "" });
  assert.equal(again.offers.data, null);
  await again.offers.restore();
  assert.deepEqual(await again.offers.list(), listOf("opus"));
  assert.equal(again.box.asks, 0);
});

test("an old list is shown at once and renewed behind, and only the first one of all is waited for", async () => {
  const { box, offers } = desk();
  assert.deepEqual(await offers.list(), listOf("asked"));
  assert.equal(box.asks, 1);
  box.at += OFFER_FRESH_MS + 1;
  box.answer = listOf("newer");
  assert.deepEqual(await offers.list(), listOf("asked"));
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(box.asks, 2);
  assert.deepEqual(await offers.list(), listOf("newer"));
});

test("each computer has its own list, and the one that is listening wins", async () => {
  const { box, offers } = desk({ left: [{ from: "mac", at: 50, offer: listOf("opus") }, { from: "studio", at: 60, offer: listOf("haiku") }] });
  await offers.bring();
  assert.deepEqual(offers.data, listOf("opus"));
  box.computer = "studio";
  assert.deepEqual(offers.data, listOf("haiku"));
  offers.forget();
  assert.equal(offers.data, null);
});

test("a server that does not keep lists changes nothing: the phone asks the computer", async () => {
  const offers = createOffers({ store: memoryStore(), bring: async () => { throw new Error("no such route"); }, ask: async () => ({ from: "mac", offer: listOf("asked") }) });
  await offers.bring();
  assert.deepEqual(await offers.list(), listOf("asked"));
});
