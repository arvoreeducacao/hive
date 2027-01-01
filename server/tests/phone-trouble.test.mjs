import test from "node:test";
import assert from "node:assert/strict";
import { birthTrouble, leftOut, lostNetwork, sameTrouble, stoppedWhy } from "../phone/trouble.mjs";
import { createUnsent, withUnsent } from "../phone/unsent.mjs";

const storeOf = (kept = new Map()) => ({ kept, get: async (key) => kept.get(key), set: async (key, value) => { kept.set(key, structuredClone(value)); } });

test("a phone the computer took out is told apart from one with no network or a wrong clock", () => {
  const said = (message, status) => Object.assign(new Error(message), { status });
  assert.equal(leftOut(said("that key was revoked", 403)), true);
  assert.equal(leftOut(said("that key is not on the roster", 401)), true);
  assert.equal(leftOut(said("off the clock", 401)), false);
  assert.equal(leftOut(said("this chat already has a call with that id", 409)), false);
  assert.equal(leftOut(new Error("Load failed")), false);
  assert.equal(leftOut(undefined), false);
});

test("an answer that stopped says why in common words", () => {
  const said = [
    ['API Error: 529 {"type":"error","error":{"type":"overloaded_error"}}', "the AI service is overloaded now"],
    ["API Error: 429 slow down", "too many requests at the same time"],
    ["API Error: 401 authentication_error", "the login of this chat was not accepted"],
    ["prompt is too long: 210000 tokens", "the conversation got too long for this model"],
    ["API Error: Connection error.", "the connection dropped"],
    ["API Error: 500 api_error", "the AI service failed"],
    ["exited with code 3", "something went wrong on the way"]
  ];
  for (const [raw, why] of said) assert.equal(stoppedWhy(raw), why, raw);
});

test("a chat that did not open tells a computer that is away from one that refused", () => {
  assert.equal(birthTrouble(new Error("your computer is not listening right now", { cause: "asleep" })).kind, "asleep");
  assert.equal(birthTrouble(new Error("the computer did not answer in time")).kind, "asleep");
  assert.equal(birthTrouble(new Error("that ask waited too long; ask again")).kind, "asleep");
  assert.equal(birthTrouble(new TypeError("Load failed")).kind, "offline");
  const refused = birthTrouble(new Error("no seat left"));
  assert.deepEqual([refused.kind, refused.raw], ["failed", "no seat left"]);
  assert.ok(lostNetwork("TypeError: Failed to fetch") && !lostNetwork("no seat left") && !lostNetwork(""));
});

test("the error the chat said out loud is the error the turn ended with, cut or whole", () => {
  assert.ok(sameTrouble(" API Error: 529 ", "API Error: 529"));
  assert.ok(sameTrouble("API Error: 529 and much more", "API Error: 529 and…"));
  assert.ok(!sameTrouble("API Error: 529 happened, so I tried again", "API Error: 529"));
  assert.ok(!sameTrouble("", "") && !sameTrouble("all good", ""));
});

test("a message that did not leave the phone stays with its pictures and files until it is sent", async () => {
  const store = storeOf();
  const unsent = createUnsent(store);
  await unsent.load();
  await unsent.add("letter", { id: "a", at: 5, text: "swap the fish", pictures: [{ bytes: new Uint8Array([1]), w: 2, h: 3, preview: "blob:1" }], files: [{ name: "menu.pdf", type: "application/pdf", bytes: new Uint8Array([2]), size: 1 }], error: "Load failed" });
  const later = createUnsent(store);
  await later.load();
  assert.deepEqual(later.of("letter"), [{ id: "a", at: 5, text: "swap the fish", pictures: [{ bytes: new Uint8Array([1]), w: 2, h: 3 }], files: [{ name: "menu.pdf", type: "application/pdf", bytes: new Uint8Array([2]) }], error: "Load failed" }]);
  assert.deepEqual(later.of("other"), []);

  assert.equal(await later.again("letter", "a", async () => { throw new Error("the chat is closed"); }), false);
  assert.equal(later.of("letter")[0].error, "the chat is closed");
  let release = null;
  const sent = [];
  const going = later.again("letter", "a", (one) => new Promise((done) => { sent.push(one.text); release = done; }));
  assert.ok(later.trying("a"));
  assert.equal(await later.again("letter", "a", async () => sent.push("twice")), false, "two taps send one message");
  release();
  assert.equal(await going, true);
  assert.deepEqual([sent, later.of("letter"), later.trying("a")], [["swap the fish"], [], false]);
  assert.equal(later.take("letter", "a"), null);
});

test("an unsent message takes its place by the hour among what was said", () => {
  const rows = [{ lane: "events", at: 1 }, { lane: "events", at: 9 }];
  assert.equal(withUnsent(rows, []), rows);
  const mixed = withUnsent(rows, [{ id: "a", at: 5, text: "swap the fish", pictures: [] }]);
  assert.deepEqual(mixed.map((one) => one.at), [1, 5, 9]);
  assert.deepEqual([mixed[1].unsent.id, mixed[1].mine, mixed[1].intent.text], ["a", true, "swap the fish"]);
});
