import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CLOSED_SHOWN, CLOSED_SHOWN_MS, EVENTS_CEILING, EVENTS_FLOOR, createSyncBroker } from "../sync/broker.mjs";
import { Device, EARLIER_PAGE, EVENTS_KEPT, LEAN_REPLICA_KEY, RECENT_REPLICA_KEY, memoryStore } from "../sync/device.mjs";
import { localFetch } from "../sync/mount.mjs";
import { rawOfSsh } from "../sync/crypto.mjs";
import { newIdentity } from "../identity.mjs";

async function hiveWithPhone({ now = () => Date.now(), store = memoryStore() } = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), "hive-phone-memory-"));
  const pod = newIdentity("pod");
  const macIdentity = newIdentity("mac");
  const trusted = (fingerprint) => (fingerprint === macIdentity.fingerprint ? { signer: rawOfSsh(macIdentity.publicSsh), name: "mac", kind: "mac" } : null);
  const broker = createSyncBroker({ dataDir, audience: pod.fingerprint, owner: "jonas", trusted, now });
  const fetchImpl = localFetch(broker);
  const mac = await Device.fromIdentity({ name: "mac", secret: macIdentity.secret, publicSsh: macIdentity.publicSsh, fetchImpl, lean: true });
  await mac.enroll("http://sync/sync");
  const phone = await Device.create({ name: "phone", store, fetchImpl });
  await phone.pair("http://sync/sync", (await mac.openCode()).code);
  const done = () => { broker.close(); rmSync(dataDir, { recursive: true, force: true }); };
  return { broker, mac, phone, store, fetchImpl, done };
}

test("a phone keeps only the newest events of a chat, without their ciphertext", async () => {
  const { mac, phone, done } = await hiveWithPhone();
  await mac.openSeat({ id: "comprido", title: "um chat comprido" });
  for (let at = 1; at <= EVENTS_KEPT + 50; at += 1) await mac.write("comprido", { type: "assistant", text: `linha ${at}` });

  await phone.sync();
  const kept = phone.replica.get("comprido");
  assert.equal(kept.events.length, EVENTS_KEPT);
  assert.equal(kept.events[0].value.text, "linha 51");
  assert.equal(kept.gapBefore, 51, "the phone says where its copy begins");
  for (const field of ["ct", "nonce", "sig"]) assert.equal(field in kept.events[0], false, `the kept event still carries ${field}`);

  await mac.write("comprido", { type: "assistant", text: "mais uma" });
  await phone.sync();
  assert.equal(kept.events.length, EVENTS_KEPT, "a new event pushes the oldest out");
  assert.equal(kept.events.at(-1).value.text, "mais uma");
  assert.equal(kept.gapBefore, 52);
  done();
});

test("going up the conversation brings what came before, down to the first event, and what the phone keeps stays small", async () => {
  const { mac, phone, store, done } = await hiveWithPhone();
  const total = EVENTS_KEPT + EARLIER_PAGE + 50;
  await mac.openSeat({ id: "comprido", title: "um chat comprido" });
  await phone.sync();
  await phone.intend("comprido", { type: "say", text: "pode mandar ver" });
  for (let at = 1; at <= total; at += 1) await mac.write("comprido", { type: "tool", name: "Bash", text: `passo ${at}` });
  await phone.sync();
  const near = phone.threadOf("comprido");
  assert.deepEqual([near.more, near.events.length, near.gapBefore], [true, EVENTS_KEPT, total - EVENTS_KEPT + 1]);

  assert.equal(await phone.readEarlier("comprido"), true);
  assert.deepEqual([phone.threadOf("comprido").events[0].seq, phone.hasEarlier("comprido")], [51, true]);
  await mac.write("comprido", { type: "assistant", text: "mais uma" });
  await phone.sync();
  assert.equal(await phone.readEarlier("comprido"), true);
  const whole = phone.threadOf("comprido");
  assert.deepEqual(whole.events.map((one) => one.seq), Array.from({ length: total + 1 }, (_, at) => at + 1), "nothing is missing or said twice, not even what left the phone meanwhile");
  assert.deepEqual([whole.more, whole.gapBefore, whole.intents.length], [false, 0, 1]);
  for (const field of ["ct", "nonce", "sig"]) assert.equal(field in whole.events[0], false);
  assert.equal(await phone.readEarlier("comprido"), false);
  assert.equal(phone.replica.get("comprido").events.length, EVENTS_KEPT);
  assert.equal((await store.get(RECENT_REPLICA_KEY)).comprido.events.length, EVENTS_KEPT, "the part it went up to read is not saved");
  done();
});

test("what the person said before the part on the screen waits for the rest of that part", async () => {
  let clock = 1000000;
  const { mac, phone, done } = await hiveWithPhone({ now: () => clock });
  await mac.openSeat({ id: "comprido", title: "um chat comprido" });
  await phone.sync();
  await mac.write("comprido", { type: "user", text: "pode mandar ver" });
  phone.takeIntent("comprido", { by: "f", seq: 1, n: 1, at: clock }, { type: "say", text: "pode mandar ver" });
  clock += 60000;
  for (let at = 1; at <= EVENTS_KEPT; at += 1) await mac.write("comprido", { type: "tool", name: "Bash", text: `passo ${at}` });
  phone.replica.get("comprido").events = [];
  phone.cursors.comprido.events = 0;
  await phone.sync();
  assert.equal(phone.threadOf("comprido").intents.length, 0, "alone at the top it reads as a message nobody took");
  await phone.readEarlier("comprido");
  assert.equal(phone.threadOf("comprido").intents.length, 1);
  done();
});

test("a conversation the server already trimmed says so at its beginning", async () => {
  const { mac, phone, done } = await hiveWithPhone();
  await mac.openSeat({ id: "longo", title: "um chat comprido" });
  for (let at = 1; at <= EVENTS_CEILING + 1; at += 1) await mac.write("longo", { type: "tool", name: "Bash", text: `passo ${at}` });
  await phone.sync();
  while (phone.hasEarlier("longo")) await phone.readEarlier("longo");
  const whole = phone.threadOf("longo");
  assert.deepEqual([whole.more, whole.events.length, whole.gapBefore], [false, EVENTS_FLOOR, EVENTS_CEILING + 2 - EVENTS_FLOOR]);
  done();
});

test("a phone still knows the model, the effort and the commands after the events that said them leave", async () => {
  const { mac, phone, done } = await hiveWithPhone();
  await mac.openSeat({ id: "longo", title: "um turno comprido" });
  await mac.write("longo", { type: "system", model: "opus", slash: ["/plano"] });
  await mac.write("longo", { type: "note", subtype: "effort_changed", level: "high" });
  await phone.sync();
  for (let at = 1; at <= EVENTS_KEPT + 30; at += 1) await mac.write("longo", { type: "tool", name: "Bash", text: `passo ${at}` });

  await phone.sync();
  const kept = phone.replica.get("longo");
  assert.deepEqual(kept.events.slice(0, 2).map((one) => one.value.type), ["system", "note"], "the phone was away and came back past the window");
  assert.equal(kept.events.length, EVENTS_KEPT + 2);
  assert.equal(kept.gapBefore, kept.events[2].seq);

  await mac.write("longo", { type: "system", model: "sonnet", slash: ["/plano", "/novo"] });
  for (let at = 1; at <= EVENTS_KEPT + 10; at += 1) {
    await mac.write("longo", { type: "tool", name: "Bash", text: `depois ${at}` });
    if (at % 50 === 0) await phone.sync();
  }
  await phone.sync();
  const systems = kept.events.filter((one) => one.value.type === "system");
  assert.deepEqual(systems.map((one) => one.value.model), ["sonnet"], "only the newest word on the model is carried");
  assert.equal(kept.events.find((one) => one.value.type === "note").value.level, "high");
  assert.equal(kept.events.length, EVENTS_KEPT + 2);
  assert.ok(kept.events.slice(2).every((one, at, all) => at === 0 || one.seq === all[at - 1].seq + 1), "the window behind them stays in order");
  done();
});

test("a phone opened again never reads the old full copy, and clears it", async () => {
  const store = memoryStore();
  const { mac, phone, fetchImpl, done } = await hiveWithPhone({ store });
  await mac.openSeat({ id: "curto", title: "um chat curto" });
  await mac.write("curto", { type: "assistant", text: "oi" });
  await phone.sync();
  await store.set(LEAN_REPLICA_KEY, { curto: { events: new Array(50000).fill({ seq: 1, value: { type: "assistant", text: "x".repeat(100) } }) } });

  const asked = [];
  const watched = { get: (key) => { asked.push(key); return store.get(key); }, set: (key, value) => store.set(key, value) };
  const again = await Device.restore({ name: "phone", store: watched, fetchImpl });
  assert.equal(asked.includes(LEAN_REPLICA_KEY), false, "the old copy that crashed the phone is read on the way in");
  assert.equal(await store.get(LEAN_REPLICA_KEY), null);
  assert.ok(await store.get(RECENT_REPLICA_KEY));
  assert.deepEqual(again.replica.get("curto").events.map((one) => one.value.text), ["oi"]);
  done();
});

test("a chat closed more than a week ago leaves the phone, and comes back if it reopens", async () => {
  let clock = Date.now();
  const store = memoryStore();
  const { mac, phone, fetchImpl, done } = await hiveWithPhone({ now: () => clock, store });
  await mac.openSeat({ id: "velho", title: "fechado faz tempo" });
  await mac.write("velho", { type: "assistant", text: "antigo" });
  await mac.openSeat({ id: "novo", title: "aberto" });
  await mac.write("novo", { type: "assistant", text: "atual" });
  await mac.closeSeat("velho");
  await phone.sync();
  assert.ok(phone.seats.get("velho")?.closedAt, "a chat closed a moment ago still shows");

  clock += CLOSED_SHOWN_MS + 1000;
  const listed = await phone.call("GET", "/seats");
  assert.deepEqual(listed.seats.map((one) => one.id), ["novo"]);

  const reopened = await Device.restore({ name: "phone", store, fetchImpl });
  await reopened.sync();
  assert.equal(reopened.seats.has("velho"), false);
  assert.equal(reopened.replica.has("velho"), false, "what the phone kept of it goes too");
  assert.equal(reopened.seatKeys.has("velho"), false);
  assert.equal(reopened.replica.get("novo").events[0].value.text, "atual");

  await mac.openSeat({ id: "velho", title: "de volta", fresh: true });
  await mac.write("velho", { type: "assistant", text: "voltou" });
  await reopened.sync();
  assert.equal(reopened.replica.get("velho").title, "de volta");
  assert.deepEqual(reopened.replica.get("velho").events.map((one) => one.value.text), ["voltou"]);
  done();
});

test("the phone holds the last chats you closed, and every one you archived for as long as it is archived", async () => {
  let clock = Date.now();
  const { mac, phone, done } = await hiveWithPhone({ now: () => clock });
  const shut = async (id) => { await mac.openSeat({ id, title: id }); await mac.closeSeat(id); clock += 1000; };
  await shut("guardado");
  await mac.setPlace("guardado", "archived");
  for (let at = 0; at <= CLOSED_SHOWN; at += 1) await shut(`chat-${at}`);
  await mac.openSeat({ id: "aberto", title: "aberto" });
  const ids = async () => (await phone.call("GET", "/seats")).seats.map((one) => one.id);
  const now = await ids();
  assert.equal(now.length, CLOSED_SHOWN + 2);
  assert.equal(now.includes("chat-0"), false, "the oldest one you closed makes room");
  assert.equal(now.includes("chat-1"), true);
  assert.equal(now.includes("guardado"), true);
  clock += CLOSED_SHOWN_MS + 1000;
  assert.deepEqual((await ids()).sort(), ["aberto", "guardado"]);
  await mac.setPlace("guardado", "");
  assert.deepEqual(await ids(), ["aberto"], "a chat that left the archive is a closed one again");
  done();
});
