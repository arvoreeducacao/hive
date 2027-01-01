import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createSocketServer } from "node:net";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { BUZZ_REST_MS, createPhoneBridge, syncHostOf } from "../lib/phone-bridge.mjs";
import { phoneDress } from "../lib/phone-dress.mjs";
import { createSyncBroker } from "../../server/sync/broker.mjs";
import { Device } from "../../server/sync/device.mjs";
import { isSyncPath, serveSync } from "../../server/sync/mount.mjs";
import { rawOfSsh } from "../../server/sync/crypto.mjs";
import { newIdentity } from "../../server/identity.mjs";

const waitFor = (check, ms = 6000) => new Promise((done, fail) => {
  const started = Date.now();
  const tick = () => {
    if (check()) return done(true);
    if (Date.now() - started > ms) return fail(new Error("waited too long"));
    setTimeout(tick, 20);
  };
  tick();
});

async function letIn(bridge, phone) {
  const asking = (await bridge.devices()).devices.find((one) => one.fingerprint === phone.fingerprint);
  assert.equal(asking.waiting, true, "a phone came in without the person allowing it on this machine");
  assert.equal(asking.check, await phone.checkCode());
  assert.deepEqual(await bridge.allow(phone.fingerprint, asking.check), { allowed: true });
}

const line = (seq, text) => `${JSON.stringify({ seq, ts: new Date(seq * 1000).toISOString(), type: "assistant", message: { content: [{ type: "text", text }] } })}\n`;

async function stage() {
  const root = mkdtempSync(join(tmpdir(), "hive-phone-bridge-"));
  const home = join(root, "hive");
  for (const dir of ["events", "sock", "shots"]) mkdirSync(join(home, dir), { recursive: true });
  const pod = newIdentity("pod");
  const mac = newIdentity("mac");
  const broker = createSyncBroker({
    dataDir: join(root, "broker"),
    audience: pod.fingerprint,
    owner: "jonas",
    trusted: (fp) => (fp === mac.fingerprint ? { signer: rawOfSsh(mac.publicSsh), name: "mac", kind: "mac" } : null)
  });
  const http = createServer((request, response) => {
    const url = new URL(request.url, "http://sync");
    if (isSyncPath(url.pathname)) return serveSync(broker, request, response, url);
    response.writeHead(404);
    response.end();
  });
  await new Promise((ready) => http.listen(0, "127.0.0.1", ready));
  const url = `http://127.0.0.1:${http.address().port}`;
  const typed = [];
  const sock = createSocketServer((connection) => {
    connection.on("data", (chunk) => {
      const said = JSON.parse(String(chunk).trim());
      typed.push(said);
      const reply = said.type === "control" ? (said.op === "catalog" ? { ok: true, data: { agent: "claude", models: [{ value: "opus-5", label: "Opus 5", resolved: "claude-opus-5", efforts: [{ value: "low", label: "low" }, { value: "high", label: "high" }] }], current: { model: "opus-5", effort: "high", account: "acme" } } } : { ok: true, data: { model: said.model, level: said.level } }) : { ok: true };
      connection.write(`${JSON.stringify(reply)}\n`);
    });
  });
  await new Promise((ready) => sock.listen(join(home, "sock", "cadencia.sock"), ready));
  const close = async () => {
    broker.close();
    sock.close();
    http.closeAllConnections?.();
    await new Promise((done) => http.close(() => done()));
    rmSync(root, { recursive: true, force: true });
  };
  return { root, home, pod, mac, broker, url, typed, close };
}

test("the sync door hangs off the server address", () => {
  assert.equal(syncHostOf("https://hive-jonas.example.com/"), "https://hive-jonas.example.com/sync");
  assert.equal(syncHostOf("http://127.0.0.1:8791"), "http://127.0.0.1:8791/sync");
});

test("with the switch on, the bridge enrolls this machine, mints a code, hands the chats to the phone and types what the phone says", async () => {
  const it = await stage();
  const events = join(it.home, "events", "cadencia.ndjson");
  writeFileSync(events, line(1, "primeira linha"));
  let on = true;
  const seats = [{ name: "cadencia", title: "a cadência do CRM" }];
  let clock = Date.now();
  const bridge = createPhoneBridge({
    now: () => clock,
    home: it.home,
    identity: it.mac,
    door: async () => ({ url: it.url, audience: it.pod.fingerprint }),
    seats: async () => seats,
    profile: () => ({ avatar: "cloud/curious/blue", wear: "hat:cap", look: "cell", dress: phoneDress({ look: "cell", theme: "Bonsai Light" }) }),
    enabled: async () => on,
    machineName: () => "mac do jonas"
  });
  try {
    const said = await bridge.tick();
    assert.equal(said.running, true);
    assert.deepEqual(said.following, ["cadencia"]);
    assert.equal(bridge.state().enrolled, true);
    assert.equal(bridge.device.fingerprint, it.mac.fingerprint, "the bridge signs with the machine's own hive key");

    const chat = bridge.chatId("cadencia");
    assert.match(chat, /^chat-[0-9a-f]{16}$/, "the server is told the name of the chat");

    const code = await bridge.openCode();
    assert.match(code.code, /^[A-Z2-9]{8}$/);

    const phone = await Device.create({ name: "iphone" });
    await phone.pair(`${it.url}/sync`, code.code);
    phone.listen(() => {});
    await phone.sync();
    assert.equal(phone.seats.has(chat), false, "a code alone hands the chats over");
    assert.match((await bridge.allow(phone.fingerprint, "AAAA AAAA AAAA")).error, /look at the code again/);
    await letIn(bridge, phone);
    assert.deepEqual(await bridge.waiting(), []);
    await waitFor(() => phone.seats.has(chat));
    await phone.sync();
    assert.equal(phone.replica.get(chat).title, "a cadência do CRM");
    assert.equal(phone.replica.get(chat).events[0].value.text, "primeira linha");
    assert.equal(phone.people.find((one) => one.kind === "mac").profile.wear, "hat:cap");
    assert.equal(phone.people.find((one) => one.kind === "mac").profile.dress.day.light, true, "the phone wears the theme of the computer");

    const listed = await bridge.devices();
    assert.deepEqual(listed.devices.map((one) => one.name), ["iphone"]);

    appendFileSync(events, line(2, "segunda linha"));
    await waitFor(() => phone.replica.get(chat).events.length === 2);

    await phone.intend(chat, { type: "say", text: "pode ir" });
    await waitFor(() => it.typed.length === 1);
    assert.equal(it.typed[0].type, "say");
    assert.equal(it.typed[0].text, "pode ir");

    const one = await phone.putBlob(chat, new Uint8Array([1, 2, 3]));
    const two = await phone.putBlob(chat, new Uint8Array([4, 5, 6]));
    await phone.intend(chat, { type: "say", text: "duas fotos", images: [{ id: one, mime: "image/jpeg" }, { id: two, mime: "image/png" }] });
    await waitFor(() => it.typed.length === 2);
    assert.equal(it.typed[1].text, "duas fotos [Image #1] [Image #2]");
    assert.deepEqual(it.typed[1].images.map((path) => path.split("/").pop().replace(/\d{5,}/, "at")), ["celular-at.jpg", "celular-at-1.png"], "both pictures were written and go with the say");

    await phone.intend(chat, { type: "control", op: "catalog" });
    await waitFor(() => phone.replica.get(chat).events.some((one) => one.value?.type === "intent-done" && one.value.reply?.models));
    const catalog = phone.replica.get(chat).events.find((one) => one.value?.type === "intent-done" && one.value.reply?.models).value.reply;
    assert.deepEqual(catalog.models, [{ value: "opus-5", label: "Opus 5", group: "", resolved: "claude-opus-5", efforts: ["low", "high"], defaultEffort: "", isDefault: false }], "the phone reads the list at the top of the answer, with the levels as words");
    assert.equal(catalog.agent, "claude");
    assert.deepEqual(catalog.current, { model: "opus-5", effort: "high", account: "acme" });
    await phone.intend(chat, { type: "control", op: "setModel", model: "opus-5" });
    await waitFor(() => it.typed.some((one) => one.type === "control" && one.op === "setModel"));
    assert.equal(it.typed.find((one) => one.op === "setModel").model, "opus-5");
    for (const op of ["cancelResume", "planResume"]) {
      await phone.intend(chat, { type: "control", op });
      await waitFor(() => it.typed.some((one) => one.type === "control" && one.op === op));
      const { sent, ...order } = it.typed.find((one) => one.op === op);
      assert.ok(sent > 0);
      assert.deepEqual(order, { type: "control", op }, "the phone turns the wait of a limited chat on and off, with nothing else in the order");
    }
    await phone.intend(chat, { type: "control", op: "dropTables" });
    await waitFor(() => phone.replica.get(chat).events.some((one) => one.value?.type === "intent-done" && /not a control/.test(one.value.error || "")));

    const handed = await bridge.sendDraft("cadencia", "meia frase que eu não mandei", 8000);
    assert.equal(handed.ok, true);
    await waitFor(() => phone.replica.get(chat).draft === "meia frase que eu não mandei");
    assert.equal((await bridge.sendDraft("outro", "x")).ok, false, "a chat the hive does not hold takes no draft");

    const ended = new Date(Date.now() - 1000).toISOString();
    appendFileSync(events, `${JSON.stringify({ seq: 3, ts: ended, type: "result", result: "Pronto." })}\n`);
    const told = () => JSON.parse(bridge.device.held(chat).status || "{}");
    await waitFor(() => told().s === "done");
    assert.equal(told().seen, undefined);
    assert.equal(bridge.saw("cadencia", "not a time"), false);
    assert.equal(bridge.saw("cadencia", ended), true);
    await waitFor(() => told().seen === true);
    assert.equal(told().line, "Pronto.");

    assert.equal(await bridge.placed({ on: ["cadencia"], off: ["outro"] }), true);
    assert.equal(await bridge.placed({ on: ["cadencia"], off: ["outro"] }), false, "the same screen is not told twice");
    await waitFor(() => phone.replica.get(chat).place === "0");
    assert.deepEqual(JSON.parse(readFileSync(join(it.home, "phone", "on-screen.json"), "utf8")), { on: ["cadencia"], off: ["outro"], archived: [] }, "the last screen stays for when no window is open");
    assert.equal(await bridge.placed({ archived: ["cadencia"] }), true);
    await waitFor(() => phone.replica.get(chat).place === "archived");
    assert.equal(await bridge.placed({}), true);
    await waitFor(() => phone.replica.get(chat).place === "");

    const written = [];
    const write = bridge.device.write.bind(bridge.device);
    bridge.device.write = (...one) => { written.push(one); return write(...one); };
    const rang = await bridge.buzz("cadencia", "o deploy caiu", { answers: ["Volta a anterior", "Espera", "a", "b", "c"] });
    assert.equal(rang.ok, true);
    await waitFor(() => phone.replica.get(chat).events.some((one) => one.value?.type === "buzz"));
    assert.deepEqual(phone.replica.get(chat).events.find((one) => one.value?.type === "buzz").value.answers, ["Volta a anterior", "Espera", "a", "b"]);
    assert.deepEqual(written.find(([, event]) => event.type === "buzz")[2], { wake: "buzz", notice: { title: "a cadência do CRM", text: "o deploy caiu" } }, "it rings with the app closed");
    assert.equal((await bridge.buzz("outro", "x")).ok, false);
    assert.match((await bridge.buzz("cadencia", "de novo")).error, /less than a minute ago/);
    clock += BUZZ_REST_MS;
    assert.equal((await bridge.buzz("cadencia", "voltou")).ok, true);

    const phoned = await bridge.call("cadencia", "o deploy caiu", { answers: ["Volta a anterior"] });
    assert.equal(phoned.ok, true);
    assert.deepEqual(written.at(-1).slice(1), [{ type: "call", id: phoned.id, text: "o deploy caiu", answers: ["Volta a anterior"] }, { wake: "call", call: { id: phoned.id, at: 0 }, notice: { title: "a cadência do CRM", text: "o deploy caiu" } }]);
    assert.match((await bridge.call("cadencia", "de novo")).error, /less than five minutes ago/);
    const at = Date.now() + 60 * 60 * 1000;
    const reminder = await bridge.call("cadencia", "hora de sair", { at });
    assert.equal(reminder.ok, true, "a call set for later does not wait for the rest of the last one");
    await waitFor(() => phone.seats.get(chat).calls?.[reminder.id]?.at === at);
    assert.equal((await bridge.takeCallOff("cadencia", reminder.id)).ok, true);
    await waitFor(() => phone.seats.get(chat).calls[reminder.id].off > 0);
    assert.match((await bridge.takeCallOff("cadencia", reminder.id)).error, /no call waiting/);
    assert.equal((await bridge.hangUp("cadencia")).ok, true);
    assert.deepEqual(written.at(-1).slice(1), [{ type: "note", subtype: "hung_up", text: "hung up the call" }], "it rings no phone");
    assert.equal((await bridge.hangUp("outro")).ok, false);
    assert.equal((await bridge.call("outro", "x")).ok, false);
    bridge.device.write = write;

    const gone = await bridge.revoke(phone.fingerprint);
    assert.equal(gone.revoked, true);
    await assert.rejects(() => phone.call("GET", "/me"), /revoked/);
    assert.deepEqual((await bridge.devices()).devices, []);

    on = false;
    assert.equal((await bridge.tick()).running, false);
    assert.equal(bridge.state().running, false);
    phone.stream?.stop();
  } finally {
    bridge.stop();
    await it.close();
  }
});

test("the app that comes in through the phone is the same device: one row, and both leave together", async () => {
  const it = await stage();
  const bridge = createPhoneBridge({
    home: it.home,
    identity: it.mac,
    door: async () => ({ url: it.url, audience: it.pod.fingerprint }),
    seats: async () => []
  });
  try {
    await bridge.tick();
    const phone = await Device.create({ name: "phone" });
    await phone.pair(`${it.url}/sync`, (await bridge.openCode()).code);
    await letIn(bridge, phone);
    const app = await Device.create({ name: "pocket" });
    await app.pair(`${it.url}/sync`, (await phone.openCode({ kind: "phone" })).code);
    await letIn(bridge, app);
    const listed = (await bridge.devices()).devices;
    assert.deepEqual(listed.map((one) => [one.fingerprint, one.name, one.app]), [[phone.fingerprint, "phone", "pocket"]]);
    assert.equal((await bridge.revoke(phone.fingerprint)).revoked, true);
    await assert.rejects(() => phone.call("GET", "/me"), /revoked/);
    await assert.rejects(() => app.call("GET", "/me"), /revoked/);
    assert.deepEqual((await bridge.devices()).devices, []);
  } finally {
    bridge.stop();
    await it.close();
  }
});

test("with no server the bridge says so once and keeps nothing running", async () => {
  const said = [];
  const bridge = createPhoneBridge({
    home: mkdtempSync(join(tmpdir(), "hive-phone-bridge-")),
    identity: newIdentity("mac"),
    door: async () => null,
    seats: async () => [],
    log: (one) => said.push(one)
  });
  assert.equal((await bridge.tick()).running, false);
  assert.equal((await bridge.tick()).running, false);
  assert.match((await bridge.openCode()).error, /no server/);
  assert.equal(said.filter((one) => /no server/.test(one)).length, 1, "the same complaint was logged more than once");
});

test("a chat asked for from the phone is opened by the bridge with the desktop's own opener, and the phone hears its name", async () => {
  const it = await stage();
  const opened = [];
  const pictureDir = join(it.root, "assets");
  const bridge = createPhoneBridge({
    home: it.home,
    identity: it.mac,
    pictureDir,
    answer: async () => ({ error: "this computer does not answer that" }),
    door: async () => ({ url: it.url, audience: it.pod.fingerprint }),
    seats: async () => opened.map((one) => ({ name: one.name, title: one.name })),
    machineName: () => "mac do jonas",
    spawn: async (mission) => {
      if (/fail/.test(mission.prompt)) return { error: "no seat left on this machine" };
      const made = { id: `n${opened.length + 1}`, name: `chat-${opened.length + 1}`, where: mission.where, prompt: mission.prompt, images: mission.images };
      opened.push(made);
      writeFileSync(join(it.home, "events", `${made.name}.ndjson`), line(1, `começando: ${mission.prompt}`));
      return made;
    }
  });
  try {
    await bridge.tick();
    const phone = await Device.create({ name: "iphone" });
    await phone.pair(`${it.url}/sync`, (await bridge.openCode()).code);
    await letIn(bridge, phone);
    const heard = [];
    phone.listen((note) => heard.push(note));
    await waitFor(() => heard.some((one) => one.kind === "caught-up"));

    const asked = await phone.askBirth(it.mac.fingerprint, { prompt: "revisa o PR 42", where: "cloud" });
    await waitFor(() => heard.some((one) => one.kind === "birth-done" && one.id === asked.id));
    const done = heard.find((one) => one.kind === "birth-done");
    assert.equal(done.name, "chat-1");
    assert.equal(done.where, "cloud");
    assert.deepEqual(opened.map((one) => [one.prompt, one.where]), [["revisa o PR 42", "cloud"]]);
    await waitFor(() => phone.seats.has(bridge.chatId("chat-1")));
    await waitFor(() => phone.replica.get(bridge.chatId("chat-1"))?.events.length === 1);
    assert.equal(phone.replica.get(bridge.chatId("chat-1")).events[0].value.text, "começando: revisa o PR 42");

    const failed = await phone.askBirth(it.mac.fingerprint, { prompt: "please fail", where: "local" });
    await waitFor(() => heard.some((one) => one.kind === "birth-done" && one.id === failed.id));
    assert.equal(heard.find((one) => one.kind === "birth-done" && one.id === failed.id).error, "no seat left on this machine");

    const empty = await phone.askBirth(it.mac.fingerprint, { prompt: "   ", where: "local" });
    await waitFor(() => heard.some((one) => one.kind === "birth-done" && one.id === empty.id));
    assert.match(heard.find((one) => one.kind === "birth-done" && one.id === empty.id).error, /write what the chat should do/);
    assert.equal(opened.length, 1, "an empty mission opens nothing");

    const sent = [];
    for (const data of ["AQID", "BAUG"]) sent.push((await phone.ask(it.mac.fingerprint, "picture", { mime: "image/jpeg", data })).picture);
    const seen = await phone.askBirth(it.mac.fingerprint, { prompt: "", where: "local", pictures: sent });
    await waitFor(() => heard.some((one) => one.kind === "birth-done" && one.id === seen.id));
    assert.equal(heard.find((one) => one.kind === "birth-done" && one.id === seen.id).error, undefined);
    assert.deepEqual(opened.at(-1).images, sent.map((one) => join(pictureDir, one)), "a chat may open from pictures alone");
    assert.equal(opened[0].images, undefined);

    assert.deepEqual(await phone.ask(it.mac.fingerprint, "attachment", { check: true }), { chats: true }, "the phone cannot tell that an open chat takes files");
    const { attachment } = await phone.ask(it.mac.fingerprint, "attachment", { name: "plan.pdf", data: "AQID" });
    const read = await phone.askBirth(it.mac.fingerprint, { prompt: "read this", where: "local", attachments: [attachment] });
    await waitFor(() => heard.some((one) => one.kind === "birth-done" && one.id === read.id));
    assert.equal(opened.at(-1).prompt, `read this\n\n@${join(pictureDir, attachment)}`);

    const gone = await phone.askBirth(it.mac.fingerprint, { prompt: "read this", where: "local", attachments: ["../../.ssh/id_ed25519"] });
    await waitFor(() => heard.some((one) => one.kind === "birth-done" && one.id === gone.id));
    assert.match(heard.find((one) => one.kind === "birth-done" && one.id === gone.id).error, /did not reach the computer/);

    const lost = await phone.askBirth(it.mac.fingerprint, { prompt: "olha", where: "local", pictures: ["../../.ssh/id_ed25519"] });
    await waitFor(() => heard.some((one) => one.kind === "birth-done" && one.id === lost.id));
    assert.match(heard.find((one) => one.kind === "birth-done" && one.id === lost.id).error, /did not reach the computer/);
    assert.equal(opened.length, 3, "a chat opened without the picture it was asked about");
    phone.stream?.stop();
  } finally {
    bridge.stop();
    await it.close();
  }
});

test("a bridge with no opener says so to the phone instead of staying quiet", async () => {
  const it = await stage();
  const bridge = createPhoneBridge({
    home: it.home,
    identity: it.mac,
    door: async () => ({ url: it.url, audience: it.pod.fingerprint }),
    seats: async () => [],
    machineName: () => "mac do jonas"
  });
  try {
    await bridge.tick();
    const phone = await Device.create({ name: "iphone" });
    await phone.pair(`${it.url}/sync`, (await bridge.openCode()).code);
    await letIn(bridge, phone);
    const heard = [];
    phone.listen((note) => heard.push(note));
    await waitFor(() => heard.some((one) => one.kind === "caught-up"));
    const asked = await phone.askBirth(it.mac.fingerprint, { prompt: "abre aí", where: "local" });
    await waitFor(() => heard.some((one) => one.kind === "birth-done" && one.id === asked.id));
    assert.match(heard.find((one) => one.kind === "birth-done").error, /does not open chats/);
    phone.stream?.stop();
  } finally {
    bridge.stop();
    await it.close();
  }
});

test("the bridge answers the phone's asks with what the desktop knows, and says so when it does not", async () => {
  const it = await stage();
  const bridge = createPhoneBridge({
    home: it.home,
    identity: it.mac,
    door: async () => ({ url: it.url, audience: it.pod.fingerprint }),
    seats: async () => [],
    machineName: () => "mac do jonas",
    answer: async (kind, payload) => {
      if (kind === "people") return { people: [{ name: "milo", up: true }, { name: "luis", up: false }] };
      if (kind === "files") return { files: [`src/${payload.q}.ts`, `docs/${payload.q}.md`] };
      return { error: "this Mac does not answer that" };
    }
  });
  try {
    await bridge.tick();
    const phone = await Device.create({ name: "iphone" });
    await phone.pair(`${it.url}/sync`, (await bridge.openCode()).code);
    await letIn(bridge, phone);
    const heard = [];
    phone.listen((note) => heard.push(note));
    await waitFor(() => heard.some((one) => one.kind === "caught-up"));
    const people = await phone.ask(it.mac.fingerprint, "people", {});
    assert.deepEqual(people.people.map((one) => one.name), ["milo", "luis"]);
    const files = await phone.ask(it.mac.fingerprint, "files", { seat: "cadencia", where: "local", q: "broker" });
    assert.deepEqual(files.files, ["src/broker.ts", "docs/broker.md"]);
    await assert.rejects(() => phone.ask(it.mac.fingerprint, "shelf", { slug: "x" }), /does not answer that/);
    phone.stream?.stop();
  } finally {
    bridge.stop();
    await it.close();
  }
});
