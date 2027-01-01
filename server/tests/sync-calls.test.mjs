import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSyncBroker } from "../sync/broker.mjs";
import { CALLS_KEPT, CALL_AHEAD_MS, CALL_LATE_MS, callIn, callsOf, callsWaiting, createCalls } from "../sync/calls.mjs";
import { aadOf, decrypt, rawOfSsh, textOf } from "../sync/crypto.mjs";
import { Device, memoryStore } from "../sync/device.mjs";
import { localFetch } from "../sync/mount.mjs";
import { newIdentity } from "../identity.mjs";

const NOON = Date.parse("2026-03-09T12:00:00Z");
const MINUTE = 60 * 1000;
const entry = (seq = 7) => ({ seq, keyId: "k1", nonce: "n", ct: "c", by: "mac", sig: "s" });

function desk({ ring = async () => true } = {}) {
  const it = { clock: NOON, seats: { one: { id: "one" }, two: { id: "two" } }, rung: [], told: [], saves: 0, timer: null };
  it.calls = createCalls({
    seats: () => it.seats,
    ring: async (seat, call) => { it.rung.push([seat.id, call.id, call.late, call.first]); return ring(seat, call); },
    save: () => { it.saves += 1; },
    tell: (seat) => it.told.push(seat.id),
    now: () => it.clock,
    setTimer: (act, ms) => { it.timer = { act, ms }; return it.timer; },
    clearTimer: () => { it.timer = null; }
  });
  return it;
}

test("a call has a short id and a time, and none is set further than the hive promises to remember", () => {
  assert.deepEqual(callIn({ call: { id: "a1b2c3d4" } }, NOON), { id: "a1b2c3d4", at: NOON });
  assert.deepEqual(callIn({ call: { id: "a1b2c3d4", at: NOON - 5 } }, NOON), { id: "a1b2c3d4", at: NOON });
  assert.equal(callIn({ call: { id: "../x" } }, NOON), null);
  assert.equal(callIn({}, NOON), null);
  assert.equal(callIn({ call: { id: "a1b2c3d4", at: NOON + CALL_AHEAD_MS + 1 } }, NOON), null);
});

test("a call set for later rings at its time, once, and leaves nothing waiting", async () => {
  const it = desk();
  it.calls.take(it.seats.one, { id: "reminder", at: NOON + 90 * MINUTE }, { entry: entry() });
  assert.deepEqual(it.rung, []);
  assert.equal(callsWaiting(it.seats.one), 1);
  assert.deepEqual(it.told, ["one"], "an open phone shows the time as soon as it is set");
  assert.equal(it.timer.ms, MINUTE, "the hive looks again every minute, so a clock that jumps is caught");
  it.clock = NOON + 90 * MINUTE - 10 * 1000;
  await it.calls.look();
  assert.deepEqual(it.rung, []);
  assert.equal(it.timer.ms, 10 * 1000);
  it.clock = NOON + 90 * MINUTE;
  await it.calls.look();
  await it.calls.look();
  assert.deepEqual(it.rung, [["one", "reminder", false, true]]);
  assert.deepEqual(callsOf(it.seats.one), { reminder: { at: NOON + 90 * MINUTE, rang: it.clock } });
  assert.deepEqual(it.told, ["one", "one"]);
  assert.equal(it.timer, null);
});

test("a call the notice service did not take is tried again, and a phone in a browser is told only once", async () => {
  let answers = [false, true];
  const it = desk({ ring: async () => answers.shift() });
  it.seats.one.calls = { now00000: { at: NOON, made: NOON, box: entry(), wraps: {} } };
  await it.calls.look();
  assert.equal(callsWaiting(it.seats.one), 1);
  await it.calls.look();
  assert.equal(it.rung.length, 1, "not before its rest");
  it.clock += 20 * 1000;
  await it.calls.look();
  assert.deepEqual(it.rung.map(([, , late, first]) => [late, first]), [[false, true], [false, false]]);
  assert.equal(callsWaiting(it.seats.one), 0);
});

test("a hive that was away past the time still tells, but no longer rings", async () => {
  const it = desk({ ring: async () => false });
  it.seats.one.calls = { late0000: { at: NOON, made: NOON - MINUTE, box: entry(), wraps: {} } };
  it.clock = NOON + CALL_LATE_MS + 1;
  await it.calls.look();
  assert.deepEqual(it.rung, [["one", "late0000", true, true]]);
  assert.equal(callsWaiting(it.seats.one), 0, "a late one is not tried for ever");
});

test("a call taken off does not ring, and only a waiting one can be taken off", async () => {
  const it = desk();
  it.calls.take(it.seats.one, { id: "reminder", at: NOON + MINUTE }, { entry: entry() });
  assert.equal(it.calls.off(it.seats.one, "reminder"), true);
  assert.equal(it.calls.off(it.seats.one, "reminder"), false);
  assert.equal(it.calls.off(it.seats.two, "reminder"), false);
  it.clock += 2 * MINUTE;
  await it.calls.look();
  assert.deepEqual(it.rung, []);
  assert.deepEqual(callsOf(it.seats.one), { reminder: { at: NOON + MINUTE, off: NOON } });
});

test("old calls go, and the ones still waiting stay", () => {
  const it = desk();
  it.seats.one.calls = Object.fromEntries(Array.from({ length: CALLS_KEPT }, (_, n) => [`old-${String(n).padStart(3, "0")}`, { at: NOON - (CALLS_KEPT - n) * MINUTE, rang: NOON }]));
  it.seats.one.calls["wait-000"] = { at: NOON - 99 * MINUTE, box: entry(), wraps: {} };
  it.calls.take(it.seats.one, { id: "reminder", at: NOON + MINUTE }, { entry: entry() });
  const kept = Object.keys(it.seats.one.calls);
  assert.equal(kept.length, CALLS_KEPT);
  assert.ok(kept.includes("wait-000") && kept.includes("reminder") && !kept.includes("old-000") && !kept.includes("old-001"));
});

test("a call travels sealed, rings through the notice service, and the phone reads its line even after the chat closed", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "hive-calls-"));
  const pod = newIdentity("pod");
  const mac = newIdentity("mac");
  const announced = [];
  const pushed = [];
  let clock = NOON;
  const now = () => clock;
  const open = () => createSyncBroker({
    dataDir,
    audience: pod.fingerprint,
    owner: "jonas",
    trusted: (one) => (one === mac.fingerprint ? { signer: rawOfSsh(mac.publicSsh), name: "mac", kind: "mac" } : null),
    notices: { publicKey: async () => "k", send: async (to, payload) => { pushed.push(payload); return { ok: true }; } },
    announce: async (said) => { announced.push(said); return true; },
    now
  });
  let broker = open();
  const fetchImpl = (...all) => localFetch(broker)(...all);
  const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store: memoryStore(), fetchImpl, now, lean: true });
  await device.enroll("http://sync/sync", { kind: "mac" });
  const phone = await Device.create({ name: "phone", fetchImpl, now });
  await phone.pair("http://sync/sync", (await device.openCode()).code);
  await phone.takeNotices({ endpoint: "https://web.push.apple.com/phone", p256dh: "k", auth: "a" }, { needs: true, done: false });
  await device.openSeat({ id: "trip", title: "Trip in March" });
  await device.share("trip", phone.fingerprint);
  await phone.sync();

  const line = { type: "call", id: "nowcall1", text: "The flight changed gates" };
  await device.write("trip", line, { wake: "call", call: { id: line.id, at: 0 }, notice: { title: "Trip in March", text: line.text } });
  await new Promise((done) => { setTimeout(done, 20); });
  assert.deepEqual(announced, [{ seat: "trip", at: NOON, why: "call", call: { id: "nowcall1", seq: 1, late: false } }]);
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].wake, "call");

  const later = { type: "call", id: "reminder", text: "Get changed for the dinner", at: NOON + 60 * MINUTE };
  await device.write("trip", later, { wake: "call", call: { id: later.id, at: later.at } });
  assert.equal(announced.length, 1);
  assert.ok(!JSON.stringify(broker.state).includes("dinner"), "the hive keeps the time, never the line");
  await assert.rejects(() => device.write("trip", { ...later, id: "x" }, { wake: "call", call: { id: "x" } }), /a call has an id/);
  await assert.rejects(() => device.write("trip", later, { wake: "call", call: { id: later.id, at: later.at } }), /already has a call with that id/);

  await device.call("DELETE", "/seats/trip");
  broker.close();
  clock = later.at + 1000;
  broker = open();
  await new Promise((done) => { setTimeout(done, 50); });
  assert.deepEqual(announced.at(-1), { seat: "trip", at: NOON, why: "call", call: { id: "reminder", seq: 2, late: false } }, "a hive that restarts still rings");

  const held = await phone.call("GET", "/seats/trip/calls/reminder");
  const plain = await decrypt(phone.keyFor("trip", held.event.keyId), aadOf({ seat: "trip", lane: "events", seq: held.event.seq, keyId: held.event.keyId }), held.event);
  assert.deepEqual(JSON.parse(textOf(plain)), later);
  assert.ok(held.wrap.ct, "the key that opens it comes along");
  await assert.rejects(() => phone.call("GET", "/seats/trip/calls/nothing1"), /no call with that id/);
  await assert.rejects(() => phone.takeCallOff("trip", "reminder"), /no call waiting/);

  broker.close();
  rmSync(dataDir, { recursive: true, force: true });
});
