import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSyncBroker } from "../sync/broker.mjs";
import { Device, memoryStore } from "../sync/device.mjs";
import { localFetch } from "../sync/mount.mjs";
import { rawOfSsh } from "../sync/crypto.mjs";
import { OFFER_AGAIN_MS, OFFER_FIRST_MS, OFFER_REST_MS, createOffering, withoutHoles } from "../sync/offering.mjs";
import { newIdentity } from "../identity.mjs";

const LIST = { agents: [{ id: "claude", ready: true, accounts: [{ name: "conta-da-escola" }] }], models: { claude: [{ value: "opus" }] }, defaultAgent: "claude" };

async function hive() {
  const dataDir = mkdtempSync(join(tmpdir(), "hive-offers-"));
  const pod = newIdentity("pod");
  const identity = newIdentity("mac");
  const start = () => createSyncBroker({ dataDir, audience: pod.fingerprint, owner: "jonas", trusted: (fp) => (fp === identity.fingerprint ? { signer: rawOfSsh(identity.publicSsh), name: "mac", kind: "mac" } : null) });
  const door = { broker: start() };
  const fetchImpl = (...asked) => localFetch(door.broker)(...asked);
  const mac = await Device.fromIdentity({ name: "mac", secret: identity.secret, publicSsh: identity.publicSsh, store: memoryStore(), fetchImpl, lean: true });
  await mac.enroll("http://sync/sync", { kind: "mac" });
  const phone = async (person) => {
    const { code } = await mac.openCode({ person });
    const one = await Device.create({ name: "phone", fetchImpl });
    await one.pair("http://sync/sync", code);
    await mac.refreshPeople();
    return one;
  };
  return { dataDir, mac, phone, restart: () => { door.broker = start(); }, close: () => rmSync(dataDir, { recursive: true, force: true }) };
}

test("the list of what a computer runs waits on the server, sealed for each phone of its person", async () => {
  const { dataDir, mac, phone, restart, close } = await hive();
  const mine = await phone();
  const other = await phone("bia");
  assert.deepEqual(await mine.offers(), []);
  assert.deepEqual(await mac.putOffer(LIST), { kept: 1 });
  const [got] = await mine.offers();
  assert.deepEqual({ from: got.from, offer: got.offer }, { from: mac.fingerprint, offer: LIST });
  assert.deepEqual(await mine.offers({ [mac.fingerprint]: got.at }), [], "what the phone has does not travel again");
  assert.equal((await mine.offers({ "SHA256:another+computer/=": got.at + 1000 })).length, 1, "a newer list of another computer hides nothing");
  assert.deepEqual(await other.offers(), []);
  const [file] = readdirSync(join(dataDir, "offers"));
  assert.doesNotMatch(readFileSync(join(dataDir, "offers", file), "utf8"), /conta-da-escola|opus/);
  restart();
  assert.equal((await mine.offers()).length, 1, "it outlives the server");
  await assert.rejects(() => mine.call("POST", "/offer", { boxes: {} }), /nothing to offer/);
  await mac.call("POST", "/roster/revoke", { fingerprint: mine.fingerprint });
  assert.doesNotMatch(readFileSync(join(dataDir, "offers", file), "utf8"), new RegExp(mine.fingerprint.slice(7, 20).replace(/[+/]/g, ".")));
  close();
});

function table(offerOf) {
  const box = { at: 0, phones: [{ fingerprint: "a" }], sent: [], refuse: null };
  const device = { phones: () => box.phones, putOffer: async (offer) => { if (box.refuse) throw box.refuse; box.sent.push(offer); } };
  return { box, offering: createOffering({ device, offerOf, now: () => box.at }) };
}

test("the computer sends its list when it changes or when a phone comes in, and not otherwise", async () => {
  let list = LIST;
  let reads = 0;
  const { box, offering } = table(async () => { reads += 1; return list; });
  await offering.look();
  assert.equal(reads, 0, "the first moments of the app are not for this");
  box.at = OFFER_FIRST_MS;
  await offering.look();
  await offering.look();
  assert.deepEqual([reads, box.sent.length], [1, 1]);
  box.phones.push({ fingerprint: "b" });
  await offering.look();
  assert.deepEqual([reads, box.sent.length], [1, 2]);
  box.at += OFFER_AGAIN_MS;
  await offering.look();
  assert.deepEqual([reads, box.sent.length], [2, 2], "read again, and it is the same");
  offering.learn({ ...LIST, models: { claude: [{ value: "fable" }] } });
  await offering.look();
  assert.deepEqual([reads, box.sent.length], [2, 3], "what a phone asked for is not read twice");
});

test("no phone, no work; a server that refuses is left alone for a while; a list that failed keeps the last one", async () => {
  let reads = 0;
  const { box, offering } = table(async () => { reads += 1; return LIST; });
  box.at = OFFER_FIRST_MS;
  box.phones = [];
  await offering.look();
  assert.equal(reads, 0);
  box.phones = [{ fingerprint: "a" }];
  box.refuse = new Error("no such route");
  await offering.look();
  box.refuse = null;
  await offering.look();
  assert.equal(box.sent.length, 0);
  box.at += OFFER_REST_MS;
  await offering.look();
  assert.equal(box.sent.length, 1);
  offering.learn({ error: "busy" });
  offering.learn({ ...LIST, models: { claude: [] } });
  await offering.look();
  assert.equal(box.sent.length, 1);
  assert.deepEqual(withoutHoles(LIST, { ...LIST, models: {} }).models, LIST.models);
});
