import test from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSyncBroker } from "../sync/broker.mjs";
import { rawOfSsh } from "../sync/crypto.mjs";
import { Device, memoryStore } from "../sync/device.mjs";
import { localFetch } from "../sync/mount.mjs";
import { JUST_HIDDEN_MS, createNames } from "../sync/names.mjs";
import { createRunner } from "../sync/runner.mjs";
import { newIdentity } from "../identity.mjs";

const HIDDEN = /^chat-[0-9a-f]{16}$/;

const waitFor = async (check, ms = 5000) => {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > ms) throw new Error("waited too long");
    await new Promise((done) => setTimeout(done, 15));
  }
};

const line = (seq, event) => `${JSON.stringify({ seq, ts: new Date(seq * 1000).toISOString(), ...event })}\n`;
const said = (seq, text, more = {}) => line(seq, { type: "user", subtype: "say", message: { content: [{ type: "text", text }] }, ...more });

function everyPath(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? everyPath(join(dir, one.name)) : [join(dir, one.name)]));
}

async function stage(t, { older = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), "hive-names-"));
  const base = join(root, "state");
  const data = join(root, "broker");
  for (const dir of ["events", "sock", "shots"]) mkdirSync(join(base, dir), { recursive: true });
  const pod = newIdentity("pod");
  const mac = newIdentity("mac");
  const broker = createSyncBroker({ dataDir: data, audience: pod.fingerprint, owner: "ana", trusted: (fp) => (fp === mac.fingerprint ? { signer: rawOfSsh(mac.publicSsh), name: "mac", kind: "mac" } : null) });
  const it = { root, base, data, broker, older, store: memoryStore(), fleet: [], told: [], asked: [], drafts: new Map(), board: null, runner: null, open: [] };
  const reach = async (url, init) => {
    const response = await localFetch(broker)(url, init);
    if (!it.older || !/\/seats$/.test(url) || init?.method !== "GET") return response;
    const answer = await response.json();
    return { ok: response.ok, status: response.status, headers: response.headers, json: async () => ({ ...answer, seals: 1 }) };
  };
  it.events = (name) => join(base, "events", `${name}.ndjson`);
  it.start = async () => {
    it.runner?.stop();
    const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store: it.store, fetchImpl: reach, lean: true });
    await device.enroll("http://sync/sync");
    it.names = createNames({ store: it.store });
    it.runner = createRunner({
      device, base, names: it.names, seats: async () => it.fleet, places: async () => ({ on: it.fleet.map((one) => one.name), off: [] }),
      say: async (seat, cmd) => { it.told.push([seat, cmd]); return cmd.type === "board" ? { ok: true, board: it.board } : { ok: true }; },
      spawn: async (mission) => { writeFileSync(it.events(mission.name), said(1, mission.prompt)); it.fleet.push({ name: mission.name, title: mission.name }); return { id: "job", name: mission.name, where: "local" }; },
      answer: async (kind, payload) => { it.asked.push([kind, payload]); return { ok: true }; },
      keepDraft: (name, text) => it.drafts.set(name, text),
      pollMs: 30, fleetMs: 60
    });
    it.mac = device;
    await it.runner.start();
  };
  it.phone = async () => {
    const phone = await Device.create({ name: "phone", fetchImpl: reach });
    await phone.pair("http://sync/sync", (await it.mac.openCode()).code);
    phone.heard = [];
    phone.listen((note) => phone.heard.push(note));
    it.open.push(phone);
    return phone;
  };
  it.leaks = (word) => everyPath(data).filter((path) => path.includes(word) || readFileSync(path, "utf8").includes(word));
  t.after(() => {
    it.runner?.stop();
    for (const phone of it.open) phone.stream?.stop();
    broker.close();
    rmSync(root, { recursive: true, force: true });
  });
  return it;
}

test("the server never learns the name of a chat of the computer, and the phone does", async (t) => {
  const it = await stage(t);
  writeFileSync(it.events("rose-garden"), said(1, "plan it"));
  writeFileSync(it.events("tulip-beds"), said(1, "look at the tulips", { from: "rose-garden" }));
  it.fleet = [{ name: "tulip-beds", title: "Tulips", by: "rose-garden" }, { name: "rose-garden", title: "Roses" }];
  await it.start();
  const [roses, tulips] = ["rose-garden", "tulip-beds"].map((name) => it.names.idOf(name));
  assert.match(roses, HIDDEN);
  assert.match(tulips, HIDDEN);

  const phone = await it.phone();
  await waitFor(() => phone.replica.get(tulips)?.events.length && phone.replica.get(roses)?.place === "1" && phone.replica.get(tulips)?.name);
  assert.deepEqual([roses, tulips].map((id) => phone.replica.get(id).name), ["rose-garden", "tulip-beds"]);
  assert.equal(phone.replica.get(tulips).title, "Tulips");
  assert.equal(phone.replica.get(tulips).parent, roses, "the phone cannot tell who opened the chat");
  const [first] = phone.replica.get(tulips).events;
  assert.deepEqual([first.value.from, first.value.by], [roses, roses]);

  await phone.intend(roses, { type: "say", text: "water them" });
  await waitFor(() => it.told.some(([, cmd]) => cmd.text === "water them"));
  assert.equal(it.told.find(([, cmd]) => cmd.text === "water them")[0], "rose-garden");
  await phone.putDraft(roses, "half a line");
  await waitFor(() => it.drafts.get("rose-garden") === "half a line");
  await phone.ask(it.mac.fingerprint, "files", { seat: roses, q: "x" });
  assert.deepEqual(it.asked.at(-1), ["files", { seat: "rose-garden", q: "x" }]);
  it.board = { on: true, rev: 1, items: [{ id: 1, words: "dig", chat: "tulip-beds", log: [{ what: "move", note: "tulip-beds" }] }] };
  const { board } = await phone.ask(it.mac.fingerprint, "board", { seat: roses, act: "move", id: 1, chat: tulips });
  assert.deepEqual([board.items[0].chat, board.items[0].log[0].note], [tulips, tulips]);
  assert.equal(it.told.at(-1)[1].chat, "tulip-beds");

  for (const word of ["rose-garden", "tulip-beds"]) assert.deepEqual(it.leaks(word), [], `the server holds "${word}"`);
});

test("a chat asked for from the phone opens on it, though the server does not know its name", async (t) => {
  const it = await stage(t);
  await it.start();
  const phone = await it.phone();
  const asked = await phone.askBirth(it.mac.fingerprint, { name: "herb-bed", prompt: "plant herbs", where: "local" });
  await waitFor(() => phone.heard.some((one) => one.kind === "birth-done" && one.id === asked.id));
  const done = phone.heard.find((one) => one.kind === "birth-done");
  assert.equal(done.name, "herb-bed");
  assert.match(done.chat, HIDDEN);
  await waitFor(() => phone.replica.get(done.chat)?.events.length === 1);
  assert.deepEqual(it.leaks("herb-bed"), []);
});

test("a chat keeps its number when the app starts again, and nothing is sent twice", async (t) => {
  const it = await stage(t);
  writeFileSync(it.events("rose-garden"), said(1, "one"));
  it.fleet = [{ name: "rose-garden", title: "Roses" }];
  await it.start();
  const id = it.names.idOf("rose-garden");
  it.runner.stop();
  appendFileSync(it.events("rose-garden"), said(2, "two"));
  await it.start();
  assert.equal(it.names.idOf("rose-garden"), id);
  const phone = await it.phone();
  await waitFor(() => phone.replica.get(id)?.events.length === 2);
  assert.deepEqual(phone.replica.get(id).events.map((one) => one.value.text), ["one", "two"]);
  assert.equal(Object.keys(it.broker.state.seats).length, 1);
});

test("a chat already open under its name goes on under it, and takes a number the next time it opens", async (t) => {
  const it = await stage(t, { older: true });
  writeFileSync(it.events("rose-garden"), said(1, "one"));
  it.fleet = [{ name: "rose-garden", title: "Roses" }];
  await it.start();
  assert.deepEqual(Object.keys(it.broker.state.seats), ["rose-garden"], "an older server got a number it cannot give the phone back");
  const phone = await it.phone();

  it.older = false;
  await it.start();
  assert.equal(it.names.idOf("rose-garden"), "rose-garden");
  appendFileSync(it.events("rose-garden"), said(2, "two"));
  await waitFor(() => phone.replica.get("rose-garden")?.events.length === 2);

  const [roses] = it.fleet;
  it.fleet = [];
  await waitFor(() => it.broker.state.seats["rose-garden"].closedAt);
  it.fleet = [roses];
  await waitFor(() => HIDDEN.test(it.names.idOf("rose-garden")) && phone.replica.get(it.names.idOf("rose-garden"))?.events.length);
  await phone.intend(it.names.idOf("rose-garden"), { type: "say", text: "again" });
  await waitFor(() => it.told.some(([seat, cmd]) => seat === "rose-garden" && cmd.text === "again"));
  assert.equal(phone.replica.get("rose-garden").events.length, 2, "the closed chat lost its history");
});

test("the book of names forgets a chat that is gone, but never one that was just named", async () => {
  const store = memoryStore();
  let at = 1;
  const names = createNames({ store, now: () => at });
  await names.hide("rose-garden");
  const id = names.idOf("rose-garden");
  await names.keepOnly(() => false);
  assert.equal(names.nameOf(id), "rose-garden");
  at += JUST_HIDDEN_MS + 1;
  await names.keepOnly((name) => name === "rose-garden");
  const again = createNames({ store });
  await again.load();
  assert.equal(again.idOf("rose-garden"), id);
  await names.keepOnly(() => false);
  assert.equal(names.idOf("rose-garden"), "rose-garden");
  const plain = createNames();
  await plain.hide("rose-garden");
  assert.equal(plain.idOf("rose-garden"), "rose-garden", "a server hid the names of its own chats");
});
