import test from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CLOSED_SHOWN_MS, createSyncBroker } from "../sync/broker.mjs";
import { Device, memoryStore } from "../sync/device.mjs";
import { localFetch } from "../sync/mount.mjs";
import { createReseal } from "../sync/reseal.mjs";
import { createTrust } from "../sync/trust.mjs";
import { fileStore } from "../sync/store.mjs";
import { aadOf, bytesOf, decrypt, encrypt, fromB64, keyIdOf, newSeatKey, rawOfSsh, seal, textOf, toB64 } from "../sync/crypto.mjs";
import { newIdentity } from "../identity.mjs";

const HOST = "http://sync/sync";
const LINES = ["the roses need water", "the tulips are late", "the gate is open"];
const PICTURE = bytesOf("PNG-of-the-garden-".repeat(300));

const waitFor = async (check, ms = 5000) => {
  const started = Date.now();
  while (!(await check())) {
    if (Date.now() - started > ms) throw new Error("waited too long");
    await new Promise((done) => setTimeout(done, 15));
  }
};

function everyFile(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? everyFile(join(dir, one.name)) : [join(dir, one.name)]));
}

const filesWith = (dir, needle) => everyFile(dir).filter((file) => readFileSync(file, "utf8").includes(needle));

async function stage(t) {
  const root = mkdtempSync(join(tmpdir(), "hive-sealed-"));
  const pod = newIdentity("pod");
  const mac = newIdentity("mac");
  const trusted = (fingerprint) => {
    if (fingerprint === mac.fingerprint) return { signer: rawOfSsh(mac.publicSsh), name: "mac", kind: "mac" };
    if (fingerprint === pod.fingerprint) return { signer: rawOfSsh(pod.publicSsh), name: "pod", kind: "pod" };
    return null;
  };
  const it = { root, data: join(root, "sync"), broker: null, sent: [], open: [] };
  it.boot = () => {
    it.broker?.close();
    it.broker = createSyncBroker({ dataDir: it.data, audience: pod.fingerprint, owner: "ana", trusted, notices: { publicKey: async () => "k", send: async (to, payload) => { it.sent.push(payload); return { ok: true }; } } });
    return it.broker;
  };
  const reach = (url, init) => localFetch(it.broker)(url, init);
  it.reach = reach;
  it.seat = (id) => it.broker.state.seats[id];
  it.podHolds = (id) => [...it.seat(id).readers, ...it.seat(id).writers, ...Object.values(it.seat(id).keys).flatMap((key) => Object.keys(key.wraps))].includes(pod.fingerprint);
  it.mac = async ({ store = memoryStore(), trust = createTrust({ store }), fetchImpl = reach } = {}) => {
    const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store, trust, fetchImpl, lean: true });
    await device.enroll(HOST, { kind: "mac" });
    await device.sync();
    it.open.push(device);
    return device;
  };
  it.pod = async () => {
    const device = await Device.fromIdentity({ name: "pod", secret: pod.secret, publicSsh: pod.publicSsh, store: fileStore(join(root, "pod-device")), fetchImpl: reach, lean: true });
    await device.enroll(HOST, { kind: "pod" });
    it.open.push(device);
    return device;
  };
  it.phone = async (name = "phone") => {
    const device = await Device.create({ name, fetchImpl: reach });
    await device.pair(HOST, it.broker.openCode({ person: "ana" }).code);
    it.open.push(device);
    return device;
  };
  it.boot();
  t.after(() => {
    for (const device of it.open) device.stream?.stop();
    it.broker.close();
    rmSync(root, { recursive: true, force: true });
  });
  return it;
}

async function allow(mac, phone) {
  await mac.refreshPeople();
  assert.deepEqual(await mac.trust.allow(phone.fingerprint, await phone.checkCode()), { allowed: true });
  await mac.welcomeMates();
}

async function garden(it) {
  const mac = await it.mac({ trust: null });
  const phone = await it.phone();
  await mac.openSeat({ id: "garden", title: "The garden plan" });
  for (const text of LINES) await mac.write("garden", { type: "assistant", text });
  await phone.sync();
  const blob = await phone.putBlob("garden", PICTURE);
  await phone.intend("garden", { type: "say", text: "look at this", images: [{ id: blob, mime: "image/png" }] });
  await phone.putDraft("garden", "half a sentence");
  await mac.setPlace("garden", "0");
  await mac.setStatus("garden", JSON.stringify({ s: "working", at: 5 }));
  return { mac, phone, blob };
}

const textsOf = (device, id = "garden") => device.replica.get(id)?.events.map((one) => one.value?.text);

async function giveToThePod(it, pod, mac, id) {
  const seat = it.seat(id);
  seat.keys[seat.keyId].wraps[pod.fingerprint] = await seal(pod.rawAgreer, mac.keyFor(id, seat.keyId));
  seat.readers.push(pod.fingerprint);
  seat.writers.push(pod.fingerprint);
  pod.keepKey(id, seat.keyId, mac.keyFor(id, seat.keyId));
  pod.held(id).title = "The garden plan";
  await pod.persist();
}

test("the server never becomes a reader of a chat that runs on the Mac, whoever hands it the key", async (t) => {
  const it = await stage(t);
  const mac = await it.mac();
  const pod = await it.pod();
  const phone = await it.phone();
  await allow(mac, phone);

  await mac.openSeat({ id: "garden", title: "The garden plan" });
  await mac.write("garden", { type: "assistant", text: LINES[0] });
  await mac.welcomeMates();
  await phone.sync();
  assert.deepEqual(textsOf(phone), [LINES[0]]);
  assert.equal(it.podHolds("garden"), false, "the Mac handed the key to the server");

  const raw = mac.keyFor("garden", it.seat("garden").keyId);
  const forThePod = { [pod.fingerprint]: await seal(pod.rawAgreer, raw) };
  for (const giver of [mac, phone]) {
    await giver.call("POST", "/seats/garden/grant", { wraps: forThePod, write: true });
    assert.equal(it.podHolds("garden"), false, `an older ${giver.kind} got the key through`);
  }

  const older = newSeatKey();
  const olderId = await keyIdOf(older);
  const wraps = { [mac.fingerprint]: await seal(mac.rawAgreer, older), [pod.fingerprint]: await seal(pod.rawAgreer, older) };
  await mac.call("POST", "/seats", { id: "older", title: await mac.sealTitle("older", olderId, older, "x"), keyId: olderId, wraps });
  assert.equal(it.podHolds("older"), false, "an older Mac opened a chat with the server as a reader");
  await mac.call("POST", "/seats/garden/keys", { keyId: olderId, wraps });
  assert.equal(it.podHolds("garden"), false, "a key change let the server in");

  await assert.rejects(pod.call("GET", "/seats/garden"), /not yours to read/);
  await assert.rejects(pod.call("GET", "/seats/garden/events?from=0"), /not yours to read/);
  await pod.sync();
  assert.equal(pod.seats.has("garden"), false);

  await pod.openSeat({ id: "cloudy", title: "A chat in the cloud" });
  await pod.write("cloudy", { type: "assistant", text: "from the cloud" });
  await phone.sync();
  await mac.sync();
  assert.deepEqual(textsOf(phone, "cloudy"), ["from the cloud"], "a chat that runs on the server still reaches the phone");
  assert.equal(mac.held("cloudy").title, "A chat in the cloud");
  assert.equal(it.podHolds("cloudy"), true);
});

test("a key is taken only for a device that is on the list and was not removed", async (t) => {
  const it = await stage(t);
  const mac = await it.mac();
  const phone = await it.phone();
  const gone = await it.phone("old phone");
  it.broker.revoke(gone.fingerprint);
  const stranger = await Device.create({ name: "stranger", fetchImpl: it.reach });
  const raw = newSeatKey();
  const keyId = await keyIdOf(raw);
  const wraps = {};
  for (const one of [mac, phone, gone, stranger]) wraps[one.fingerprint] = await seal(one.rawAgreer, raw);
  await mac.call("POST", "/seats", { id: "older", title: await mac.sealTitle("older", keyId, raw, "x"), keyId, wraps });
  const allowed = [mac.fingerprint, phone.fingerprint].sort();
  assert.deepEqual(Object.keys(it.seat("older").keys[keyId].wraps).sort(), allowed);
  assert.deepEqual([...it.seat("older").readers].sort(), allowed);
});

test("a server that already held the key of a Mac chat lets go of it when it starts, and keeps the chats it runs", async (t) => {
  const it = await stage(t);
  const { mac } = await garden(it);
  const pod = await it.pod();
  await pod.openSeat({ id: "cloudy", title: "A chat in the cloud" });
  await mac.openSeat({ id: "recent", title: "closed today" });
  await mac.openSeat({ id: "ancient", title: "closed long ago" });
  await mac.write("ancient", { type: "assistant", text: "x" });
  for (const id of ["garden", "recent", "ancient"]) await giveToThePod(it, pod, mac, id);
  await mac.closeSeat("recent");
  await mac.closeSeat("ancient");
  await giveToThePod(it, pod, mac, "garden");
  it.seat("ancient").closedAt = Date.now() - CLOSED_SHOWN_MS - 1;
  await mac.setPlace("garden", "1");
  assert.equal(it.podHolds("garden"), true);

  it.boot();
  assert.equal(it.podHolds("garden"), false);
  assert.equal(it.podHolds("recent"), false);
  assert.equal(it.podHolds("cloudy"), true);
  assert.equal(it.seat("ancient"), undefined, "a chat no phone shows any more is still on the server");
  assert.equal(existsSync(join(it.data, "log", "ancient.events.ndjson")), false);

  const again = await it.pod();
  await again.keepOnly(Object.values(it.broker.state.seats).filter((seat) => seat.runner === again.fingerprint).map((seat) => seat.id));
  assert.deepEqual([...again.seatKeys.keys()], ["cloudy"]);
  assert.deepEqual(filesWith(join(it.root, "pod-device"), "garden"), [], "the server's own copy still names or opens a Mac chat");
});

test("a chat the server could read changes key with its whole history, and the old key opens nothing that is left", async (t) => {
  const it = await stage(t);
  const { mac, phone, blob } = await garden(it);
  const pod = await it.pod();
  await giveToThePod(it, pod, mac, "garden");
  const oldId = it.seat("garden").keyId;
  const oldKey = mac.keyFor("garden", oldId);
  const { at, by } = it.seat("garden").draft;

  it.boot();
  let calls = 0;
  let failing = true;
  const next = await it.mac({ store: mac.store, fetchImpl: (url, init) => {
    if (failing && /\/reseal$/.test(url) && init.method === "POST") { calls += 1; if (calls > 1) return Promise.reject(new Error("the network fell")); }
    return it.reach(url, init);
  } });
  assert.deepEqual(await next.trust.waiting(), [], "a phone in use has to be let in again");
  const reseal = createReseal({ device: next, restMs: 0 });
  assert.equal(await reseal.run(), 0);
  assert.deepEqual(reseal.waiting(), ["garden"], "a change of key that fell halfway counts as done");
  await phone.sync();
  assert.deepEqual(textsOf(phone), LINES);

  failing = false;
  assert.equal(await reseal.run(), 1);
  assert.deepEqual(reseal.waiting(), []);
  const seat = it.seat("garden");
  assert.deepEqual(Object.keys(seat.keys), [seat.keyId]);
  assert.notEqual(seat.keyId, oldId);
  assert.deepEqual(filesWith(it.data, oldId), [], "something sealed with the old key is still on the server");
  assert.equal(next.keyFor("garden", oldId), null, "the Mac still keeps the old key");
  for (const lane of ["events", "intents"]) {
    for (const line of readFileSync(join(it.data, "log", `garden.${lane}.ndjson`), "utf8").trim().split("\n")) {
      const entry = JSON.parse(line);
      const seq = lane === "intents" ? `${entry.by}:${entry.seq}` : entry.seq;
      await assert.rejects(decrypt(oldKey, aadOf({ seat: "garden", lane, seq, keyId: entry.keyId }), entry));
    }
  }
  assert.equal(seat.draft.at, at);
  assert.equal(seat.draft.by, by);

  await phone.sync();
  assert.deepEqual(textsOf(phone), LINES, "the phone in use lost or repeated something");
  assert.equal(toB64(await phone.getBlob("garden", blob)), toB64(PICTURE));
  await next.write("garden", { type: "assistant", text: "after the change" });
  await phone.sync();
  assert.deepEqual(textsOf(phone), [...LINES, "after the change"]);

  const tablet = await it.phone("tablet");
  await allow(next, tablet);
  await tablet.sync();
  const read = tablet.replica.get("garden");
  assert.deepEqual(textsOf(tablet), [...LINES, "after the change"]);
  assert.deepEqual(read.intents.map((one) => [one.intent.text, one.by]), [["look at this", phone.fingerprint]]);
  assert.deepEqual([read.title, read.draft, read.place], ["The garden plan", "half a sentence", "0"]);
  assert.equal(toB64(await tablet.getBlob("garden", blob)), toB64(PICTURE));
});

test("two lines sent at once never share a number, and none is lost", async (t) => {
  const it = await stage(t);
  const mac = await it.mac();
  await mac.openSeat({ id: "garden", title: "The garden" });
  await Promise.all(LINES.map((text) => mac.write("garden", { type: "assistant", text })));
  const { events } = await mac.call("GET", "/seats/garden/events?from=0");
  assert.deepEqual(events.map((one) => one.seq), [1, 2, 3]);
});

test("a log that already has two lines under one number keeps both through the change of key", async (t) => {
  const it = await stage(t);
  const store = memoryStore();
  const mac = await it.mac({ store });
  await mac.openSeat({ id: "garden", title: "The garden" });
  await mac.write("garden", { type: "assistant", text: LINES[0] });
  const { keyId, raw } = await mac.writerKey("garden");
  const [first] = (await mac.call("GET", "/seats/garden/events?from=0")).events;
  const twin = { ...first, ...(await encrypt(raw, aadOf({ seat: "garden", lane: "events", seq: 1, keyId }), bytesOf(JSON.stringify({ type: "assistant", text: LINES[1] })))) };
  appendFileSync(join(it.data, "log", "garden.events.ndjson"), `${JSON.stringify(twin)}\n`);
  it.boot();
  await mac.sync();
  await mac.turnKey("garden");
  mac.marks.garden.done = false;
  assert.equal(await createReseal({ device: mac, restMs: 0 }).sealSeat("garden"), true);
  const { events } = await mac.call("GET", "/seats/garden/events?from=0");
  const said = await Promise.all(events.map(async (one) => JSON.parse(textOf(await decrypt(mac.keyFor("garden", one.keyId), aadOf({ seat: "garden", lane: "events", seq: one.seq, keyId: one.keyId }), one))).text));
  assert.deepEqual(said, [LINES[0], LINES[1]]);
  assert.equal(events.some((one) => one.keyId === keyId), false);
});

test("a device the person did not allow gets no key, no answer and no chat on the Mac", async (t) => {
  const it = await stage(t);
  const mac = await it.mac();
  await mac.openSeat({ id: "garden", title: "The garden plan" });
  await mac.write("garden", { type: "assistant", text: LINES[0] });
  const heard = [];
  mac.listen((note) => heard.push(note));
  const stranger = await it.phone("phone");
  stranger.listen(() => {});
  await waitFor(async () => (await mac.trust.waiting()).length === 1);
  await mac.welcomeMates();
  await stranger.sync();
  assert.equal(stranger.replica.size, 0);
  await assert.rejects(stranger.ask(mac.fingerprint, "providers", {}, { timeoutMs: 4000 }), (wrong) => wrong.waiting === true);
  await stranger.askBirth(mac.fingerprint, { prompt: "run this" });
  await waitFor(() => it.broker.state.births.every((one) => one.done));
  assert.deepEqual(heard.filter((one) => one.kind === "ask" || one.kind === "birth"), []);

  const [asking] = await mac.trust.waiting();
  assert.equal(asking.check, await stranger.checkCode(), "the two screens show different codes");
  assert.match(asking.check, /^[A-Z2-9]{4} [A-Z2-9]{4} [A-Z2-9]{4}$/);
  assert.match((await mac.trust.allow(stranger.fingerprint, "AAAA AAAA AAAA")).error, /look at the code again/);
  await allow(mac, stranger);
  await stranger.sync();
  assert.deepEqual(textsOf(stranger), [LINES[0]]);

  const other = await Device.create({ name: "other" });
  it.broker.state.devices.find((one) => one.fingerprint === stranger.fingerprint).agreer = toB64(other.rawAgreer);
  await mac.refreshPeople();
  assert.equal((await mac.trust.waiting())[0].changed, true, "a device whose key was swapped on the server is still trusted");
  await mac.openSeat({ id: "second", title: "x" });
  assert.deepEqual(it.seat("second").readers, [mac.fingerprint]);
});

test("the devices in use come along when the Mac starts keeping its own list, and only then", async (t) => {
  const it = await stage(t);
  const { mac, phone } = await garden(it);
  const next = await it.mac({ store: mac.store });
  assert.deepEqual(await next.trust.waiting(), []);
  const late = await it.phone("late");
  await next.refreshPeople();
  assert.deepEqual((await next.trust.waiting()).map((one) => one.fingerprint), [late.fingerprint]);

  const store = memoryStore();
  const trust = createTrust({ store });
  const people = [{ fingerprint: phone.fingerprint, person: "ana", kind: "phone", name: "phone", agreer: toB64(phone.rawAgreer), signer: toB64(phone.rawSigner) }];
  await trust.meet({ people, person: "ana", fingerprint: "me", audience: "pod", seals: 1, gaveKeys: false });
  assert.equal((await trust.waiting()).length, 1, "a computer that never handed a key out trusts what the server lists");
});

test("a list of devices lost from the disk lets nobody back in by itself", async (t) => {
  const it = await stage(t);
  const store = memoryStore();
  const mac = await it.mac({ store });
  await mac.openSeat({ id: "garden", title: "The garden" });
  await mac.persist();
  const phone = await it.phone();
  await store.set("trusted", null);
  const again = await it.mac({ store });
  assert.deepEqual((await again.trust.waiting()).map((one) => one.fingerprint), [phone.fingerprint]);
  assert.equal(it.seat("garden").readers.includes(phone.fingerprint), false);
});

test("an answer cut by the network takes no device off the list", async (t) => {
  const it = await stage(t);
  let cut = false;
  const fetchImpl = async (url, init) => (cut && String(url).endsWith("/seats") ? new Response('{"seats":[{"id":"gar', { status: 200 }) : it.reach(url, init));
  const mac = await it.mac({ fetchImpl });
  const phone = await it.phone();
  await allow(mac, phone);
  cut = true;
  await assert.rejects(mac.refreshPeople(), /cut before its list of devices/);
  assert.deepEqual(await mac.trust.waiting(), [], "the phone has to be allowed again after a network drop");
  assert.ok((await mac.store.get("trusted")).devices[phone.fingerprint]);
  cut = false;
  await mac.refreshPeople();
  assert.deepEqual(await mac.trust.waiting(), []);
});

test("a list of devices that could not be read is not taken for an empty one", async (t) => {
  const it = await stage(t);
  const dir = join(it.root, "mac-device");
  const store = fileStore(dir);
  assert.equal(await store.get("trusted"), undefined);
  mkdirSync(join(dir, "trusted.json"));
  await assert.rejects(store.get("trusted"), { code: "EISDIR" });
  const trust = createTrust({ store });
  await assert.rejects(trust.meet({ people: [], person: "ana", fingerprint: "me", audience: "pod", seals: 1, gaveKeys: false }));
  assert.equal(existsSync(join(dir, "trusted.json")), true);
});

test("taking a device out changes the key of every chat, and a device allowed later still reads what came before", async (t) => {
  const it = await stage(t);
  const mac = await it.mac();
  const phone = await it.phone();
  const tablet = await it.phone("tablet");
  await allow(mac, phone);
  await allow(mac, tablet);
  await mac.openSeat({ id: "garden", title: "The garden plan" });
  await mac.write("garden", { type: "assistant", text: LINES[0] });
  const before = it.seat("garden").keyId;
  it.broker.revoke(phone.fingerprint);
  await mac.refreshPeople();
  await createReseal({ device: mac, restMs: 0 }).run();
  const { keyId, keys } = it.seat("garden");
  assert.notEqual(keyId, before);
  assert.deepEqual(Object.keys(keys[keyId].wraps).sort(), [mac.fingerprint, tablet.fingerprint].sort());
  await mac.write("garden", { type: "assistant", text: LINES[1] });
  const third = await it.phone("third");
  await allow(mac, third);
  await third.sync();
  assert.deepEqual(textsOf(third), LINES.slice(0, 2));
});

test("the Mac writes and takes orders only with keys it made, whatever the server says the key is", async (t) => {
  const it = await stage(t);
  const mac = await it.mac();
  await mac.openSeat({ id: "garden", title: "The garden plan" });
  const forged = newSeatKey();
  const forgedId = await keyIdOf(forged);
  const seat = it.seat("garden");
  seat.keys[forgedId] = { wraps: { [mac.fingerprint]: await seal(mac.rawAgreer, forged) }, at: Date.now() };
  seat.keyId = forgedId;
  await mac.takeSeat(await mac.call("GET", "/seats/garden"));
  assert.equal(mac.keyFor("garden", forgedId), null);
  await mac.write("garden", { type: "assistant", text: LINES[0] });
  await mac.retitle("garden", "Another plan");
  await mac.putDraft("garden", "half a sentence");
  await mac.putBlob("garden", PICTURE);
  for (const file of everyFile(it.data)) {
    if (file.endsWith("state.json")) continue;
    for (const line of readFileSync(file, "utf8").split("\n").filter(Boolean)) assert.notEqual(JSON.parse(line).keyId, forgedId, `${file} was sealed with the server's key`);
  }
  assert.notEqual(it.seat("garden").title.keyId, forgedId);
  assert.notEqual(it.seat("garden").draft.keyId, forgedId);
});

test("an ask or a new chat reaches the Mac only with the signature of the device it says it came from", async (t) => {
  const it = await stage(t);
  const mac = await it.mac();
  const phone = await it.phone();
  await allow(mac, phone);
  const heard = [];
  mac.ears.add((note) => heard.push(note));
  const id = "ab".repeat(16);
  const box = await seal(mac.rawAgreer, bytesOf(JSON.stringify({ prompt: "run this" })));
  await phone.call("POST", "/births", { id, to: mac.fingerprint, box });
  const [birth] = it.broker.state.births;
  assert.ok(birth.proof);
  await mac.takeBirth(birth);
  assert.equal(heard.length, 1);

  const forged = await seal(mac.rawAgreer, bytesOf(JSON.stringify({ prompt: "run that" })));
  const tries = [{ ...birth, proof: null }, { ...birth, box: forged }, { ...birth, id: "cd".repeat(16) }, { ...birth, proof: { ...birth.proof, at: birth.proof.at + 1 } }];
  for (const one of tries) await mac.takeBirth(one);
  await mac.takeAsk({ ...birth, kind: "file", done: 0 });
  assert.equal(heard.length, 1, "a request the phone never signed reached the Mac");

  assert.equal(mac.trust.seals, true);
  await mac.trust.meet({ people: mac.people, person: mac.person, fingerprint: mac.fingerprint, audience: mac.audience, seals: 0, gaveKeys: true });
  assert.equal(mac.trust.seals, true, "a server that says it is older gets unsigned requests through again");
});

test("the card on the phone is sealed only with a key its own phone signed for", async (t) => {
  const it = await stage(t);
  const mac = await it.mac();
  const phone = await it.phone();
  await allow(mac, phone);
  const card = toB64((await Device.create({ name: "card" })).rawAgreer);
  const other = toB64((await Device.create({ name: "other" })).rawAgreer);
  const path = "/live/phone";
  const body = JSON.stringify({ key: card });
  const headers = await phone.signed("POST", path, body);
  const proof = { at: Number(headers["x-hive-at"]), nonce: headers["x-hive-nonce"], signature: headers["x-hive-signature"], body };
  const ask = (said) => mac.trust.cardKeyOf({ fingerprint: phone.fingerprint, ...said }, mac.audience);
  assert.equal(await ask({ agreer: toB64(phone.rawAgreer) }), toB64(phone.rawAgreer));
  assert.equal(await ask({ agreer: other, proof }), "");
  assert.equal(await ask({ agreer: other }), "");
  assert.equal(await ask({ agreer: card, proof }), card);
  assert.equal(await ask({ agreer: card }), card, "a key already proved needs its proof every time");
  assert.equal(await mac.trust.cardKeyOf({ fingerprint: "SHA256:nobody", agreer: other }, mac.audience), "");
});

test("a notice carries the key of its chat sealed for the phone that gets it", async (t) => {
  const it = await stage(t);
  const mac = await it.mac();
  const phone = await it.phone();
  await allow(mac, phone);
  await mac.openSeat({ id: "garden", title: "The garden plan" });
  await phone.takeNotices({ endpoint: "https://push.example/x", p256dh: "a", auth: "b" }, { needs: true, done: true });
  await mac.write("garden", { type: "question" }, { wake: "needs", notice: { title: "The garden plan", text: "roses or tulips?" } });
  await waitFor(() => it.sent.length === 1);
  const [said] = it.sent;
  await phone.unwrap("garden", { [said.n.keyId]: said.w });
  const raw = phone.keyFor("garden", said.n.keyId);
  const plain = await decrypt(raw, aadOf({ seat: "garden", lane: "notice", seq: said.seq, keyId: said.n.keyId }), said.n);
  assert.equal(JSON.parse(new TextDecoder().decode(plain)).text, "roses or tulips?");
  assert.equal(JSON.stringify(said).includes("tulips"), false);
  assert.ok(fromB64(said.w.ct).length > 32);
});
