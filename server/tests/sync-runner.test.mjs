import test from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSyncBroker } from "../sync/broker.mjs";
import { Device, memoryStore } from "../sync/device.mjs";
import { localFetch } from "../sync/mount.mjs";
import { SHOT_CEILING, createRunner, firstWindowOf, picturesNamed, slim, targetOf, withKin } from "../sync/runner.mjs";
import { onlyTalk } from "../sync/only-talk.mjs";
import { fileStore } from "../sync/store.mjs";
import { aadOf, decrypt, rawOfSsh, textOf } from "../sync/crypto.mjs";
import { missedCallText } from "../phone/calls.mjs";
import { newIdentity } from "../identity.mjs";

const waitFor = (check, ms = 5000) => new Promise((done, fail) => {
  const started = Date.now();
  const tick = () => {
    if (check()) return done(true);
    if (Date.now() - started > ms) return fail(new Error("waited too long"));
    setTimeout(tick, 15);
  };
  tick();
});

const line = (seq, event) => `${JSON.stringify({ seq, ts: new Date(seq * 1000).toISOString(), ...event })}\n`;

const openNotice = async (phone, seat, payload) => JSON.parse(textOf(await decrypt(
  phone.keyFor(seat, payload.n.keyId),
  aadOf({ seat, lane: "notice", seq: payload.seq, keyId: payload.n.keyId }),
  payload.n
)));

function stage() {
  const root = mkdtempSync(join(tmpdir(), "hive-runner-"));
  const base = join(root, "state");
  for (const dir of ["events", "sock", "shots"]) mkdirSync(join(base, dir), { recursive: true });
  const pod = newIdentity("pod");
  const mac = newIdentity("mac");
  const broker = createSyncBroker({
    dataDir: join(root, "broker"),
    audience: pod.fingerprint,
    owner: "jonas",
    trusted: (fp) => (fp === mac.fingerprint ? { signer: rawOfSsh(mac.publicSsh), name: "mac", kind: "mac" } : null)
  });
  return { root, base, pod, mac, broker, fetchImpl: localFetch(broker) };
}

test("what the driver writes becomes slim events: text, tools, questions, pictures and what the person said", () => {
  assert.deepEqual(slim({ seq: 1, type: "stream_event" }), []);
  assert.deepEqual(slim({ seq: 2, type: "system", subtype: "init", model: "claude-opus-5" }), [{ hiveSeq: 2, ts: "", type: "system", model: "claude-opus-5" }]);
  const said = slim({ seq: 3, type: "assistant", message: { content: [{ type: "text", text: "olá" }, { type: "tool_use", name: "Bash", input: { description: "list files" } }] } });
  assert.deepEqual(said.map((one) => one.type), ["assistant", "tool"]);
  assert.equal(said[1].target, "list files");
  assert.deepEqual(slim({ seq: 4, type: "assistant", parent_tool_use_id: "x", message: { content: [{ type: "text", text: "sub" }] } }), []);
  const asked = slim({ seq: 5, type: "driver", subtype: "question", id: "q1", questions: [{ question: "vai?", header: "Vai", options: [{ label: "sim", description: "" }] }] });
  assert.equal(asked[0].type, "question");
  assert.equal(asked[0].questions[0].options[0].label, "sim");
  assert.deepEqual(slim({ seq: 6, type: "driver", subtype: "question_answered", id: "q1" }), [{ hiveSeq: 6, ts: "", type: "question-closed", id: "q1" }]);
  assert.deepEqual(slim({ seq: 7, type: "driver", subtype: "question_answered", id: "q1", answers: { "Which?": "Now", "Days?": ["Mon", "Tue"], "Odd?": { not: "text" } } }), [{ hiveSeq: 7, ts: "", type: "question-closed", id: "q1", said: "Now, Mon, Tue" }]);
  const shot = slim({ seq: 7, type: "user", message: { content: [{ type: "tool_result", content: [{ type: "image", path: "/x/shots/a/1.png" }] }] } });
  assert.deepEqual(shot, [{ hiveSeq: 7, ts: "", type: "shot", path: "/x/shots/a/1.png" }]);
  const told = slim({ seq: 7, type: "assistant", told: { id: 3, edits: true }, message: { content: [{ type: "text", text: "live" }] } });
  assert.deepEqual(told, [{ hiveSeq: 7, ts: "", type: "assistant", text: "live", told: 3, edits: true }]);
  assert.deepEqual(slim({ seq: 7, type: "assistant", told: { id: 3, gone: true }, unsays: true, message: { content: [] } }), [{ hiveSeq: 7, ts: "", type: "note", subtype: "unsaid", text: "message taken back", told: 3 }]);
  assert.deepEqual(slim({ seq: 7, type: "assistant", message: { content: [{ type: "aside", text: "looking" }] } }), [{ hiveSeq: 7, ts: "", type: "note", subtype: "aside", text: "looking" }]);
  const dropped = (stop_reason) => slim({ seq: 7, type: "assistant", error: "server_error", message: { model: "<synthetic>", stop_reason, content: [{ type: "text", text: "API Error: Connection lost" }] } });
  assert.deepEqual(dropped("tool_use"), [{ hiveSeq: 7, ts: "", type: "note", subtype: "aside", text: "API Error: Connection lost" }]);
  assert.equal(dropped("stop_sequence")[0].type, "assistant");
  assert.equal(slim({ seq: 7, type: "result", result: "", quiet: true })[0].quiet, true);
  const typed = slim({ seq: 8, type: "user", subtype: "say", message: { content: [{ type: "text", text: "faz isso" }] } });
  assert.equal(typed[0].type, "user");
  assert.equal(typed[0].text, "faz isso");
  assert.deepEqual(slim({ seq: 9, type: "user", message: { content: [{ type: "tool_result", content: "ok" }] } }), []);
  assert.equal(slim({ seq: 10, type: "driver", subtype: "title_changed", title: "novo" })[0].type, "title");
  assert.equal(slim({ seq: 11, type: "driver", subtype: "interrupted", ms: 3 })[0].type, "note");
  assert.equal(slim({ seq: 12, type: "result", total_cost_usd: 0.5, num_turns: 3 })[0].cost, 0.5);
  assert.equal(targetOf("Read", { file_path: "/a/b/c/d.mjs" }), "c/d.mjs");
  assert.equal(targetOf("Edit", { file_path: "C:\\Users\\ana\\c\\d.mjs" }), "c/d.mjs", "the phone shows a windows path as its folder and file, not the whole of it");
  assert.equal(targetOf("Write", { file_path: "C:/Users/ana/c/d.mjs" }), "c/d.mjs");
});

test("what a side chat says carries who opened it, and a note or a tool does not", () => {
  assert.deepEqual(withKin({ type: "assistant", text: "ok" }, "favo"), { type: "assistant", text: "ok", by: "favo" });
  assert.deepEqual(withKin({ type: "assistant", text: "ok" }, ""), { type: "assistant", text: "ok" });
  assert.deepEqual(withKin({ type: "tool", name: "Read" }, "favo"), { type: "tool", name: "Read" });
});

test("a phone that shows only the conversation gets no step, no screen and no note: one light beat says there was work", () => {
  const all = [
    { hiveSeq: 1, ts: "a", type: "user", text: "look" },
    { hiveSeq: 2, ts: "b", type: "note", subtype: "aside", text: "looking" },
    { hiveSeq: 2, ts: "b", type: "tool", name: "Bash", target: "ls" },
    { hiveSeq: 3, ts: "c", type: "shot", path: "/x/1.png" },
    { hiveSeq: 4, ts: "d", type: "assistant", text: "found it", told: 1 },
    { hiveSeq: 5, ts: "e", type: "tool", name: "AskUserQuestion", target: "" },
    { hiveSeq: 6, ts: "f", type: "question", id: "q", questions: [] },
    { hiveSeq: 7, ts: "g", type: "note", subtype: "unsaid", told: 1 },
    { hiveSeq: 8, ts: "h", type: "tool", name: "Read", target: "a.md" }
  ];
  const { kept, worked } = onlyTalk(all);
  assert.deepEqual(kept.map((one) => one.type), ["user", "tool", "assistant", "question", "note", "tool"]);
  assert.deepEqual(kept[1], { hiveSeq: 2, ts: "b", type: "tool", name: "", target: "" });
  assert.equal(kept[2], all[4], "what is said travels as it is");
  assert.equal(worked, true);
  assert.deepEqual(onlyTalk([{ hiveSeq: 9, ts: "i", type: "tool", name: "Bash", target: "ls" }], worked).kept, [], "the same stretch of work was told twice");
});

test("the conversation look keeps the steps of a chat on the computer", async () => {
  const { root, base, mac, broker, fetchImpl } = stage();
  const events = join(base, "events", "favo.ndjson");
  writeFileSync(events, line(1, { type: "user", subtype: "say", message: { content: [{ type: "text", text: "look" }] } }));
  const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store: fileStore(join(root, "mac-store")), fetchImpl, lean: true });
  await device.enroll("http://sync/sync");
  const runner = createRunner({ device, base, seats: async () => [{ name: "favo", title: "Favo" }], say: async () => ({ ok: true }), profile: () => ({ look: "cell" }), pollMs: 50, fleetMs: 100 });
  const phone = await Device.create({ name: "phone", fetchImpl });
  try {
    await runner.start();
    await phone.pair("http://sync/sync", (await device.openCode()).code);
    phone.listen(() => {});
    const step = (command) => ({ type: "assistant", message: { content: [{ type: "tool_use", id: command, name: "Bash", input: { command } }] } });
    appendFileSync(events, line(2, step("ls")));
    await waitFor(() => phone.replica.get("favo")?.events.some((one) => one.value?.type === "tool"));
    appendFileSync(events, line(3, step("pwd")));
    appendFileSync(events, line(4, { type: "assistant", message: { content: [{ type: "text", text: "found it" }] } }));
    await waitFor(() => phone.replica.get("favo").events.some((one) => one.value?.text === "found it"));
    const heard = phone.replica.get("favo").events.map((one) => one.value);
    assert.deepEqual(heard.map((one) => one.type), ["user", "tool", "assistant"]);
    assert.equal(heard[1].target, "", "what the chat ran reached the phone");
  } finally {
    runner.stop();
    phone.stream?.stop();
    broker.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("a side chat whose words went up before its parent was known still says who opened it, and the words stay sealed", async () => {
  const { root, base, mac, broker, fetchImpl } = stage();
  const said = (text) => line(1, { type: "assistant", message: { content: [{ type: "text", text }] } });
  for (const name of ["favo", "agenda"]) writeFileSync(join(base, "events", `${name}.ndjson`), said(name));
  const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store: fileStore(join(root, "mac-store")), fetchImpl, lean: true });
  await device.enroll("http://sync/sync");
  const fleet = (by) => async () => [{ name: "favo", title: "Favo" }, { name: "agenda", title: "Agenda", by }];
  const first = createRunner({ device, base, seats: fleet(""), say: async () => ({ ok: true }), pollMs: 50, fleetMs: 100 });
  const phone = await Device.create({ name: "phone", fetchImpl });
  let second = null;
  try {
    await first.start();
    await phone.pair("http://sync/sync", (await device.openCode()).code);
    phone.listen(() => {});
    await waitFor(() => phone.replica.get("agenda")?.events.length);
    first.stop();
    assert.equal(phone.replica.get("agenda").parent, null);
    assert.equal(phone.replica.get("agenda").events.at(-1).value.by, undefined);
    let by = "favo";
    second = createRunner({ device, base, seats: async () => fleet(by)(), say: async () => ({ ok: true }), pollMs: 50, fleetMs: 100 });
    await second.start();
    await waitFor(() => phone.replica.get("agenda").parent === "favo");
    assert.equal(phone.replica.get("favo").parent, null);
    const kept = readFileSync(join(root, "broker", readdirSync(join(root, "broker")).find((one) => one.endsWith(".json") && readFileSync(join(root, "broker", one), "utf8").includes('"parent"'))), "utf8");
    assert.ok(!/"parent":\s*"favo"/.test(kept), "the server can read who opened a chat");
    by = "";
    await waitFor(() => phone.replica.get("agenda").parent === "");
  } finally {
    first.stop();
    second?.stop();
    phone.stream?.stop();
    broker.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("a computer also says who opened a chat that runs in the cloud, and only for a chat this hive follows", async () => {
  const { root, base, mac, broker, fetchImpl } = stage();
  const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store: fileStore(join(root, "mac-store")), fetchImpl, lean: true });
  await device.enroll("http://sync/sync");
  await device.openSeat({ id: "nuvem", title: "Nuvem" });
  const runner = createRunner({ device, base, seats: async () => [], parents: async () => [{ name: "nuvem", by: "favo" }, { name: "outro", by: "favo" }], say: async () => ({ ok: true }), pollMs: 50, fleetMs: 10000 });
  try {
    await runner.start();
    await waitFor(() => device.replica.get("nuvem").parent === "favo");
    assert.ok(!device.seats.has("outro"));
  } finally {
    runner.stop();
    broker.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("a computer says where each chat stands on its screen, sealed, and says it again only when the screen changes", async () => {
  const { root, base, mac, broker, fetchImpl } = stage();
  for (const name of ["favo", "agenda", "painel", "novo"]) writeFileSync(join(base, "events", `${name}.ndjson`), line(1, { type: "assistant", message: { content: [{ type: "text", text: name }] } }));
  const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store: fileStore(join(root, "mac-store")), fetchImpl, lean: true });
  await device.enroll("http://sync/sync");
  let places = { on: ["agenda", "favo"], off: ["painel", "sumido"] };
  const told = [];
  const setPlace = device.setPlace.bind(device);
  device.setPlace = (...one) => { told.push(one); return setPlace(...one); };
  const runner = createRunner({ device, base, seats: async () => ["favo", "agenda", "painel", "novo"].map((name) => ({ name, title: name })), places: async () => places, say: async () => ({ ok: true }), pollMs: 50, fleetMs: 100 });
  const phone = await Device.create({ name: "phone", fetchImpl });
  const seen = (name) => phone.replica.get(name)?.place;
  try {
    await runner.start();
    await phone.pair("http://sync/sync", (await device.openCode()).code);
    phone.listen(() => {});
    await waitFor(() => seen("agenda") === "0" && seen("favo") === "1" && seen("painel") === "" && seen("novo") !== undefined);
    assert.equal(seen("novo"), null, "a chat the window did not place yet has no place");
    const board = (await phone.call("GET", "/board")).seats.find((one) => one.id === "agenda");
    assert.ok(board.place.ct && board.wraps[board.place.keyId], "the board carries the place and the key that opens it");
    assert.equal(told.length, 3);
    places = { on: ["favo"], off: ["agenda", "painel"] };
    await runner.tellPlaces();
    await waitFor(() => seen("favo") === "0" && seen("agenda") === "");
    assert.deepEqual(told.slice(3), [["favo", "0"], ["agenda", ""]]);
    await device.openSeat({ id: "favo", title: "favo", fresh: true });
    await waitFor(() => seen("favo") === "0" && told.length === 6);
  } finally {
    runner.stop();
    phone.stream?.stop();
    broker.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("the pictures an answer names are the ones with a full path and a picture's ending", () => {
  assert.deepEqual(picturesNamed("Done: /tmp/a.png and `/tmp/b.jpg`, again /tmp/a.png. See (/tmp/c.webp)."), ["/tmp/a.png", "/tmp/b.jpg", "/tmp/c.webp"]);
  assert.deepEqual(picturesNamed("https://x.dev/a.png shots/b.png /tmp/notes.md"), []);
  assert.deepEqual(picturesNamed("/tmp/a.png ![the list](</tmp/my list.png>) ![one](/tmp/other%20one.jpg) ![web](https://x.dev/z.png) ![film](/tmp/v.mp4)"), ["/tmp/my list.png", "/tmp/other one.jpg", "/tmp/a.png"], "what the message shows goes first");
});

test("a picture reaches the phone with its size, a heavy one goes smaller, and one that is gone says so", async () => {
  const { root, base, mac, broker, fetchImpl } = stage();
  const png = (w, h) => { const one = Buffer.alloc(24); one.write("\x89PNG\r\n\x1a\n", "binary"); one.writeUInt32BE(w, 16); one.writeUInt32BE(h, 20); return one; };
  const at = (name) => join(base, "shots", name);
  writeFileSync(at("fine.png"), png(900, 1900));
  writeFileSync(at("heavy.png"), Buffer.concat([png(4000, 3000), Buffer.alloc(SHOT_CEILING)]));
  const shot = (seq, name) => line(seq, { type: "user", message: { content: [{ type: "tool_result", tool_use_id: `t${seq}`, content: [{ type: "image", path: at(name) }] }] } });
  writeFileSync(join(base, "events", "favo.ndjson"), [
    line(1, { type: "user", subtype: "say", images: [at("fine.png"), at("never.png")], message: { content: [{ type: "text", text: "look" }] } }),
    shot(2, "heavy.png"),
    shot(3, "never.png"),
    line(4, { type: "assistant", message: { content: [{ type: "text", text: `Here it is: ${at("fine.png")}` }] } })
  ].join(""));
  const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store: fileStore(join(root, "mac-store")), fetchImpl, lean: true });
  await device.enroll("http://sync/sync");
  let sent = 0;
  const putBlob = device.putBlob.bind(device);
  device.putBlob = async (...all) => { sent += 1; if (sent === 1) throw new TypeError("fetch failed"); return putBlob(...all); };
  const runner = createRunner({ device, base, seats: async () => [{ name: "favo", title: "Favo" }], say: async () => ({ ok: true }), shrink: async () => png(1600, 1200), shotRests: [1], pollMs: 50, fleetMs: 1000 });
  const phone = await Device.create({ name: "phone", fetchImpl });
  try {
    await runner.start();
    await phone.pair("http://sync/sync", (await device.openCode()).code);
    phone.listen(() => {});
    await waitFor(() => phone.replica.get("favo")?.events.length === 4);
    const [said, heavy, gone, answer] = phone.replica.get("favo").events.map((one) => one.value);
    assert.deepEqual([said.pictures[0].w, said.pictures[0].h, said.pictures[0].mime], [900, 1900, "image/png"]);
    assert.deepEqual(said.pictures[1], { gone: "missing" });
    assert.deepEqual([heavy.w, heavy.h, heavy.mime], [1600, 1200, "image/jpeg"]);
    assert.equal(gone.gone, "missing");
    assert.equal(gone.blob, undefined);
    assert.equal(answer.pictures[0].id, said.pictures[0].id);
    assert.equal(answer.pictures[0].path, at("fine.png"));
    assert.equal(sent, 3);
  } finally {
    runner.stop();
    phone.stream?.stop();
    broker.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("a file sent to an open chat is written next to its pictures, leaves the server, and one that is missing sends nothing", async () => {
  const { root, base, mac, broker, fetchImpl } = stage();
  writeFileSync(join(base, "events", "fair.ndjson"), line(1, { type: "user", subtype: "say", message: { content: [{ type: "text", text: "hello" }] } }));
  const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store: fileStore(join(root, "mac-store")), fetchImpl, lean: true });
  await device.enroll("http://sync/sync");
  const said = [];
  const runner = createRunner({ device, base, seats: async () => [{ name: "fair", title: "Fair" }], say: async (seat, cmd) => { said.push(cmd); return { ok: true }; }, pollMs: 50, fleetMs: 1000 });
  const phone = await Device.create({ name: "phone", fetchImpl });
  try {
    await runner.start();
    await phone.pair("http://sync/sync", (await device.openCode()).code);
    phone.listen(() => {});
    await waitFor(() => phone.replica.get("fair")?.events.length === 1);
    const done = () => phone.replica.get("fair").events.map((one) => one.value).filter((one) => one?.type === "intent-done");
    const put = (text) => phone.putBlob("fair", new TextEncoder().encode(text));

    const pieces = [await put("one "), await put("two")];
    await phone.intend("fair", { type: "say", text: "read this", files: [{ name: "../Plano da Feira.PDF", pieces }] });
    await waitFor(() => said.length === 1 && done().length === 1);
    const [written] = readdirSync(join(base, "shots", "fair"));
    assert.match(written, /^phone-[0-9a-f]{16}-plano-da-feira\.pdf$/);
    assert.equal(readFileSync(join(base, "shots", "fair", written), "utf8"), "one two");
    assert.deepEqual(said[0], { type: "say", text: `read this\n\n@${join(base, "shots", "fair", written)}` });
    assert.equal(done()[0].files, 1);
    const left = (id) => phone.getBlob("fair", id).then(() => true, () => false);
    for (let tries = 0; tries < 50 && (await left(pieces[1])); tries += 1) await new Promise((rest) => setTimeout(rest, 20));
    assert.deepEqual([await left(pieces[0]), await left(pieces[1])], [false, false], "the server kept what the computer already has");

    const whole = await put("whole");
    await phone.intend("fair", { type: "say", text: "and this", files: [{ name: "a.txt", pieces: [whole] }, { name: "b.txt", pieces: ["0123456789abcdef"] }] });
    await waitFor(() => done().length === 2);
    assert.deepEqual([done()[1].ok, done()[1].error], [false, "a file did not reach the computer: add it again"]);
    assert.equal(said.length, 1, "the chat read a message with a file missing");
    assert.deepEqual([readdirSync(join(base, "shots", "fair")).length, await left(whole)], [1, true], "trying again needs the file that did arrive");
    await assert.rejects(phone.dropBlob("fair", whole), /runner/);
  } finally {
    runner.stop();
    phone.stream?.stop();
    broker.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("a side chat reaches the phone with its parent on it, and its end wakes nobody while the parent is there", async () => {
  const { root, base, mac, broker, fetchImpl } = stage();
  const say = (at, text) => line(at, { type: "assistant", message: { content: [{ type: "text", text }] } });
  writeFileSync(join(base, "events", "favo.ndjson"), say(1, "abri um chat"));
  writeFileSync(join(base, "events", "agenda.ndjson"), say(1, "li a agenda"));
  writeFileSync(join(base, "events", "orphan.ndjson"), say(1, "sigo sozinho"));
  const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store: fileStore(join(root, "mac-store")), fetchImpl, lean: true });
  await device.enroll("http://sync/sync");
  const waking = [];
  const write = device.write.bind(device);
  device.write = (seat, event, options) => { waking.push([seat, options?.wake || ""]); return write(seat, event, options); };
  const seats = [{ name: "favo", title: "Favo" }, { name: "agenda", title: "Agenda", by: "favo" }, { name: "orphan", title: "Orphan", by: "closed" }];
  const runner = createRunner({ device, base, seats: async () => seats, say: async () => ({ ok: true }), pollMs: 50, fleetMs: 100 });
  const phone = await Device.create({ name: "phone", fetchImpl });
  try {
    await runner.start();
    await phone.pair("http://sync/sync", (await device.openCode()).code);
    phone.listen(() => {});
    await waitFor(() => ["favo", "agenda", "orphan"].every((name) => phone.replica.get(name)?.events.length));
    assert.equal(phone.replica.get("agenda").events.at(-1).value.by, "favo");
    assert.equal(phone.replica.get("favo").events.at(-1).value.by, undefined);
    for (const name of ["favo", "agenda", "orphan"]) appendFileSync(join(base, "events", `${name}.ndjson`), line(2, { type: "result", num_turns: 1 }));
    await waitFor(() => ["favo", "agenda", "orphan"].every((name) => phone.replica.get(name).events.at(-1).value.type === "result"));
    assert.ok(!waking.some(([seat, wake]) => seat === "agenda" && wake), "a side chat that ended buzzed the phone");
    await waitFor(() => waking.some(([seat, wake]) => seat === "orphan" && wake === "done"));
  } finally {
    runner.stop();
    phone.stream?.stop();
    broker.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test("the first window opens on a turn the person started, reads only the tail of a long file, and caps how much goes up", () => {
  const root = mkdtempSync(join(tmpdir(), "hive-window-"));
  const file = join(root, "events.ndjson");
  let text = "";
  for (let at = 1; at <= 40; at += 1) {
    text += at % 4 === 1
      ? line(at, { type: "user", subtype: "say", message: { content: [{ type: "text", text: `turno ${at}` }] } })
      : line(at, { type: "assistant", message: { content: [{ type: "text", text: "x".repeat(60) }] } });
  }
  writeFileSync(file, text);
  const whole = firstWindowOf(file, { turns: 2 });
  assert.equal(whole.turns, 2);
  assert.equal(whole.events, 8);
  assert.equal(readFileSync(file, "utf8").slice(whole.offset).startsWith(line(33, {}).slice(0, 12)), true, "the window does not begin on the turn the person started");
  const tail = firstWindowOf(file, { bytes: 900, turns: 8 });
  assert.ok(tail.offset > 0, "a file bigger than the byte window is read from its tail");
  assert.ok(readFileSync(file, "utf8").slice(tail.offset).startsWith("{"), "the window begins in the middle of a line");
  const capped = firstWindowOf(file, { turns: 20, events: 5 });
  assert.equal(capped.events, 5);
  rmSync(root, { recursive: true, force: true });
});

test("the runner mirrors a chat from its tail, keeps following it, hands what the phone types to the seat and writes the picture down", async () => {
  const { root, base, mac, broker, fetchImpl } = stage();
  const events = join(base, "events", "cadencia.ndjson");
  let text = "";
  for (let at = 1; at <= 50; at += 1) {
    text += at % 5 === 1
      ? line(at, { type: "user", subtype: "say", message: { content: [{ type: "text", text: `pergunta ${at}` }] } })
      : line(at, { type: "assistant", message: { content: [{ type: "text", text: `linha ${at}` }] } });
  }
  writeFileSync(events, text);
  writeFileSync(join(base, "shots", "grande.png"), Buffer.from("PNGDATA"));

  const seats = [{ name: "cadencia", title: "a cadência do CRM" }];
  const said = [];
  const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store: fileStore(join(root, "mac-store")), fetchImpl, lean: true });
  await device.enroll("http://sync/sync");
  const runner = createRunner({
    device, base, seats: async () => seats, say: async (seat, cmd) => { said.push({ seat, cmd }); return { ok: true }; },
    profile: () => ({ avatar: "cloud/curious/blue", wear: "" }), pollMs: 50, fleetMs: 100, firstWindow: { turns: 3 }
  });
  await runner.start();
  assert.deepEqual(runner.following, ["cadencia"]);

  const phone = await Device.create({ name: "phone", fetchImpl });
  await phone.pair("http://sync/sync", (await device.openCode()).code);
  const heard = [];
  phone.listen((note) => heard.push(note));
  await waitFor(() => phone.seats.has("cadencia"), 5000);
  await phone.sync();
  const kept = phone.replica.get("cadencia");
  assert.equal(kept.title, "a cadência do CRM");
  assert.equal(kept.events.length, 15, "the first window is the last three turns of the conversation, not the whole file");
  assert.equal(kept.events[0].value.text, "pergunta 36");
  assert.equal(kept.events.at(-1).value.text, "linha 50");
  assert.equal(phone.people.find((one) => one.fingerprint === device.fingerprint).profile.avatar, "cloud/curious/blue");

  await waitFor(() => heard.some((one) => one.kind === "caught-up"));

  appendFileSync(events, line(51, { type: "assistant", message: { content: [{ type: "text", text: "**markdown** chegou" }] } }));
  appendFileSync(events, line(52, { type: "user", message: { content: [{ type: "tool_result", content: [{ type: "image", path: join(base, "shots", "grande.png") }] }] } }));
  await waitFor(() => kept.events.some((one) => one.value?.type === "shot"));
  const shot = kept.events.find((one) => one.value?.type === "shot");
  assert.equal(shot.value.mime, "image/png");
  assert.equal(shot.value.name, "grande.png", "the phone gets the picture's name, never the folder it sits in");
  assert.equal(textOf(await phone.getBlob("cadencia", shot.value.blob)), "PNGDATA");
  assert.equal(kept.events.find((one) => one.value?.text === "**markdown** chegou").seq, shot.seq - 1);

  appendFileSync(events, line(53, { type: "user", subtype: "say", images: [join(base, "shots", "grande.png"), join(base, "shots", "sumiu.png")], message: { content: [{ type: "text", text: "olha o print" }] } }));
  appendFileSync(events, line(54, { type: "user", subtype: "say", images: [join(base, "shots", "grande.png")], message: { content: [{ type: "text", text: "" }] } }));
  await waitFor(() => kept.events.filter((one) => one.value?.pictures).length === 2);
  const [withWords, alone] = kept.events.filter((one) => one.value?.pictures).map((one) => one.value);
  assert.equal(withWords.text, "olha o print");
  assert.equal(withWords.images, undefined, "the phone was told a path of the computer");
  assert.deepEqual(withWords.pictures[1], { gone: "missing" }, "a picture that is gone left no sign");
  assert.equal(textOf(await phone.getBlob("cadencia", withWords.pictures[0].id)), "PNGDATA");
  assert.equal(alone.text, "", "a message of pictures alone never reached the phone");

  await phone.intend("cadencia", { type: "say", text: "pode ir" });
  await waitFor(() => said.length === 1);
  assert.deepEqual(said[0], { seat: "cadencia", cmd: { type: "say", text: "pode ir" } });
  await waitFor(() => kept.events.some((one) => one.value?.type === "intent-done" && one.value.ok));

  const photo = await phone.putBlob("cadencia", new TextEncoder().encode("JPEGDATA"));
  await phone.intend("cadencia", { type: "say", text: "olha", image: { id: photo, mime: "image/jpeg" } });
  await waitFor(() => said.length === 2);
  const written = readdirSync(join(base, "shots", "cadencia")).find((one) => one.startsWith("celular-"));
  assert.ok(written, "the phone's picture was not written next to the seat's shots");
  assert.equal(readFileSync(join(base, "shots", "cadencia", written), "utf8"), "JPEGDATA");
  assert.deepEqual(said[1].cmd, { type: "say", text: "olha [Image #1]", images: [join(base, "shots", "cadencia", written)] }, "the chat got a path to read instead of the picture");

  await phone.intend("cadencia", { type: "answer", id: "q1", answers: { "vai?": "sim" } });
  await waitFor(() => said.length === 3);
  assert.deepEqual(said[2].cmd, { type: "answer", id: "q1", answers: { "vai?": "sim" } });

  await phone.intend("cadencia", { type: "interrupt" });
  await waitFor(() => said.length === 4);
  assert.deepEqual(said[3].cmd, { type: "interrupt" });

  await phone.intend("cadencia", { type: "call", id: "r1", ended: "missed", set: true, line: "hora de sair" });
  await phone.intend("cadencia", { type: "call", id: "c1", ended: "answered", seconds: 12, line: "o banco caiu" });
  await phone.intend("cadencia", { type: "call", id: "c2", ended: "missed", line: "o banco caiu" });
  await waitFor(() => said.length === 5);
  assert.deepEqual(said[4].cmd, { type: "say", text: missedCallText("o banco caiu") }, "only a call made now, and not picked up, wakes the chat");
  await phone.intend("cadencia", { type: "call", id: "c3", ended: "declined", line: "o site caiu" });
  await waitFor(() => said.length === 6);
  assert.deepEqual(said[5].cmd, { type: "say", text: missedCallText("o site caiu") }, "a call they declined is not left in silence");

  seats[0].title = "renomeado";
  await waitFor(() => kept.title === "renomeado");

  seats.length = 0;
  await waitFor(() => phone.seats.get("cadencia")?.closedAt > 0);
  assert.deepEqual(runner.following, []);

  runner.stop();
  phone.stream?.stop();
  broker.close();
  rmSync(root, { recursive: true, force: true });
});

test("a runner that comes back keeps its place: nothing is mirrored twice and an old intent is not typed again", async () => {
  const { root, base, mac, broker, fetchImpl } = stage();
  const events = join(base, "events", "um.ndjson");
  writeFileSync(events, line(1, { type: "assistant", message: { content: [{ type: "text", text: "um" }] } }));
  const store = fileStore(join(root, "mac-store"));
  const said = [];
  const make = async () => {
    const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store, fetchImpl, lean: true });
    await device.enroll("http://sync/sync");
    return { device, runner: createRunner({ device, base, seats: async () => [{ name: "um", title: "um" }], say: async (seat, cmd) => { said.push(cmd); return { ok: true }; }, pollMs: 50, fleetMs: 100 }) };
  };
  const first = await make();
  await first.runner.start();
  const phone = await Device.create({ name: "phone", fetchImpl });
  await phone.pair("http://sync/sync", (await first.device.openCode()).code);
  phone.listen(() => {});
  await waitFor(() => phone.seats.has("um"));
  await phone.sync();
  await phone.intend("um", { type: "say", text: "antes" });
  await waitFor(() => said.length === 1);
  first.runner.stop();

  appendFileSync(events, line(2, { type: "assistant", message: { content: [{ type: "text", text: "dois" }] } }));
  await phone.intend("um", { type: "say", text: "enquanto o mac dormia" });

  const second = await make();
  await second.runner.start();
  await phone.sync();
  const kept = phone.replica.get("um");
  assert.deepEqual(kept.events.filter((one) => one.value?.type === "assistant").map((one) => one.value.text), ["um", "dois"]);
  await waitFor(() => said.length === 2);
  assert.equal(said[1].text, "enquanto o mac dormia", "what was typed while the mac slept is delivered once it is back");
  await new Promise((wake) => setTimeout(wake, 200));
  assert.equal(said.length, 2, "the intent from before the restart was typed again");

  writeFileSync(events, line(1, { type: "assistant", message: { content: [{ type: "text", text: "outra conversa" }] } }));
  await waitFor(() => phone.replica.get("um").events.some((one) => one.value?.text === "outra conversa"));
  assert.equal(phone.replica.get("um").events.length, 1, "a file that started over starts the chat over on the phone");

  second.runner.stop();
  phone.stream?.stop();
  broker.close();
  assert.ok(existsSync(join(root, "mac-store", "agreer.json")));
  rmSync(root, { recursive: true, force: true });
});

test("a chat that ended while the runner was away closes on the phone once the runner is back and misses it twice", async () => {
  const { root, base, mac, broker, fetchImpl } = stage();
  writeFileSync(join(base, "events", "morto.ndjson"), line(1, { type: "assistant", message: { content: [{ type: "text", text: "tchau" }] } }));
  writeFileSync(join(base, "events", "vivo.ndjson"), line(1, { type: "assistant", message: { content: [{ type: "text", text: "oi" }] } }));
  const store = fileStore(join(root, "mac-store"));
  const listed = [{ name: "morto", title: "morto" }, { name: "vivo", title: "vivo" }];
  const make = async (fleetMs) => {
    const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store, fetchImpl, lean: true });
    await device.enroll("http://sync/sync");
    return { device, runner: createRunner({ device, base, seats: async () => listed, say: async () => ({ ok: true }), pollMs: 50, fleetMs }) };
  };
  const first = await make(100);
  await first.runner.start();
  const phone = await Device.create({ name: "phone", fetchImpl });
  await phone.pair("http://sync/sync", (await first.device.openCode()).code);
  phone.listen(() => {});
  await waitFor(() => phone.seats.has("morto") && phone.seats.has("vivo"));
  first.runner.stop();

  listed.splice(0, 1);
  const second = (await make(60 * 60 * 1000)).runner;
  await second.start();
  await phone.sync();
  assert.equal(phone.seats.get("morto").closedAt, 0, "one listing without the chat is enough to close it, and a listing that blinks would close every chat");

  await second.refreshFleet();
  await phone.sync();
  assert.ok(phone.seats.get("morto").closedAt > 0, "the chat that ended while the runner was away stays open on the phone");
  assert.equal(phone.seats.get("vivo").closedAt, 0);
  assert.deepEqual(second.following, ["vivo"]);

  second.stop();
  phone.stream?.stop();
  broker.close();
  rmSync(root, { recursive: true, force: true });
});

test("a runner that stops while a fleet listing is on its way closes nothing with it", async () => {
  const { root, base, mac, broker, fetchImpl } = stage();
  writeFileSync(join(base, "events", "vivo.ndjson"), line(1, { type: "assistant", message: { content: [{ type: "text", text: "oi" }] } }));
  const store = fileStore(join(root, "mac-store"));
  let listing = async () => [{ name: "vivo", title: "vivo" }];
  const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store, fetchImpl, lean: true });
  await device.enroll("http://sync/sync");
  const runner = createRunner({ device, base, seats: () => listing(), say: async () => ({ ok: true }), pollMs: 50, fleetMs: 60 * 60 * 1000 });
  await runner.start();
  const phone = await Device.create({ name: "phone", fetchImpl });
  await phone.pair("http://sync/sync", (await device.openCode()).code);
  phone.listen(() => {});
  await waitFor(() => phone.seats.has("vivo"));

  let answer = null;
  listing = () => new Promise((done) => { answer = done; });
  const late = runner.refreshFleet();
  await waitFor(() => answer);
  runner.stop();
  answer([]);
  await late;

  await phone.sync();
  assert.equal(phone.seats.get("vivo").closedAt, 0, "a runner that had stopped closed a chat with a listing that came back after it stopped");

  phone.stream?.stop();
  broker.close();
  rmSync(root, { recursive: true, force: true });
});

test("the chat's slash commands travel to the phone with the first turn and when they change", () => {
  const first = slim({ type: "system", subtype: "init", model: "claude", slash_commands: ["compact", "clear", { name: "review" }], terminal_slash_commands: ["clear"] });
  assert.deepEqual(first.map((one) => [one.type, one.slash]), [["system", ["compact", "review"]]]);
  const changed = slim({ type: "driver", subtype: "commands_changed", commands: [{ name: "plan" }, "ship"] });
  assert.deepEqual(changed.map((one) => [one.type, one.names]), [["commands", ["plan", "ship"]]]);
});

test("what the chat runs on travels with the first turn and every change of model, effort or account", () => {
  const first = slim({ type: "system", subtype: "init", model: "opus-5", agent: "claude", effort: "high" });
  assert.deepEqual(first.map((one) => [one.type, one.model, one.agent, one.effort]), [["system", "opus-5", "claude", "high"]]);
  assert.equal(slim({ type: "driver", subtype: "model_changed", model: "sonnet-5", label: "Sonnet 5" })[0].model, "sonnet-5");
  assert.equal(slim({ type: "driver", subtype: "effort_changed", level: "low" })[0].level, "low");
  assert.equal(slim({ type: "driver", subtype: "account_changed", account: "acme" })[0].account, "acme");
});

const LIMIT_SAYS = "You've hit your 5-hour limit · resets 2pm";
const refusedByLimit = (at) => line(at, { type: "assistant", error: "rate_limit", message: { content: [{ type: "text", text: LIMIT_SAYS }] } }) + line(at + 1, { type: "result", is_error: true, terminal_reason: "api_error", api_error_status: 429, result: LIMIT_SAYS });

test("a turn that ended on a limit travels marked, and so does what the hive did about it", () => {
  const events = refusedByLimit(1).trim().split("\n").flatMap((one) => slim(JSON.parse(one)));
  assert.deepEqual(events.map((one) => [one.type, one.spent]), [["assistant", true], ["result", true]]);
  const about = (subtype, more = {}) => slim({ seq: 3, type: "driver", subtype, ...more })[0];
  assert.equal(about("account_changed", { account: "work", why: "spent" }).passed, true);
  assert.equal(about("account_changed", { account: "work", why: "asked" }).passed, undefined, "an account the person picked is news");
  assert.deepEqual(["every_account_spent", "resume_planned", "resume_cancelled", "resumed_after_limit"].map((one) => about(one, { why: "spent" }).state), ["out", "planned", "cancelled", "back"]);
  assert.equal(about("every_account_spent", { why: "spent", until: "2026-12-23T14:00:00Z" }).until, Date.parse("2026-12-23T14:00:00Z"));
  assert.equal(about("every_account_spent", { why: "login" }), undefined, "a login that ended is not a limit");
  assert.equal(slim({ seq: 4, type: "result", result: "ok" })[0].spent, undefined);
});

test("what the chat already said does not ring the phone, and a turn rings it once with the line the person will read", async () => {
  const root = mkdtempSync(join(tmpdir(), "hive-runner-"));
  const base = join(root, "state");
  for (const dir of ["events", "sock", "shots"]) mkdirSync(join(base, dir), { recursive: true });
  const pod = newIdentity("pod");
  const mac = newIdentity("mac");
  const rang = [];
  const notices = { publicKey: async () => "BKeyOfThisHive", send: async (to, payload) => { rang.push(payload); return { ok: true, gone: false, status: 201 }; } };
  const broker = createSyncBroker({
    dataDir: join(root, "broker"),
    audience: pod.fingerprint,
    owner: "jonas",
    notices,
    doneFloorMs: 0,
    trusted: (fp) => (fp === mac.fingerprint ? { signer: rawOfSsh(mac.publicSsh), name: "mac", kind: "mac" } : null)
  });
  const fetchImpl = localFetch(broker);
  const events = join(base, "events", "fila.ndjson");
  let text = "";
  for (let at = 1; at <= 36; at += 3) {
    text += line(at, { type: "user", subtype: "say", message: { content: [{ type: "text", text: `pergunta ${at}` }] } });
    text += line(at + 1, { type: "assistant", message: { content: [{ type: "text", text: `resposta ${at}` }] } });
    text += line(at + 2, { type: "result", total_cost_usd: 0.1, num_turns: 1 });
  }
  writeFileSync(events, text);

  const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store: fileStore(join(root, "mac-store")), fetchImpl, lean: true });
  await device.enroll("http://sync/sync");
  const phone = await Device.create({ name: "phone", fetchImpl });
  await phone.pair("http://sync/sync", (await device.openCode()).code);
  await phone.takeNotices({ endpoint: "https://web.push.apple.com/phone", p256dh: "p", auth: "a" }, { needs: true, done: true });

  const runner = createRunner({ device, base, seats: async () => [{ name: "fila", title: "a fila do suporte" }], say: async () => ({ ok: true }), pollMs: 30, fleetMs: 60, firstWindow: { turns: 4 } });
  await runner.start();
  await waitFor(() => (device.seats.get("fila")?.lastSeq || 0) >= 12);
  assert.deepEqual(rang, [], "the turns already in the transcript are history, and history does not ring a phone");

  appendFileSync(events, line(40, { type: "assistant", message: { content: [{ type: "text", text: "  li a fila\ninteira, são 135 " }] } }));
  appendFileSync(events, line(41, { type: "result", total_cost_usd: 0.2, num_turns: 2 }));
  await waitFor(() => rang.length === 1);
  await new Promise((done) => setTimeout(done, 120));
  assert.equal(rang.length, 1, "one turn rings once");
  assert.equal(rang[0].wake, "done");
  await phone.sync();
  const said = await openNotice(phone, "fila", rang[0]);
  assert.equal(said.title, "a fila do suporte");
  assert.equal(said.text, "li a fila inteira, são 135");

  rang.length = 0;
  appendFileSync(events, refusedByLimit(44));
  await new Promise((done) => setTimeout(done, 150));
  appendFileSync(events, line(46, { type: "driver", subtype: "account_changed", account: "work", why: "spent" }));
  await new Promise((done) => setTimeout(done, 150));
  assert.equal(rang.length, 0, "a limit another account takes over rings nobody");
  appendFileSync(events, refusedByLimit(47));
  await new Promise((done) => setTimeout(done, 150));
  appendFileSync(events, line(49, { type: "driver", subtype: "every_account_spent", account: "work", why: "spent" }));
  await waitFor(() => rang.length === 1);
  await phone.sync();
  assert.equal((await openNotice(phone, "fila", rang[0])).text, "No account has room left. The chat waits for an account to have room again");

  rang.length = 0;
  appendFileSync(events, line(52, { type: "driver", subtype: "question", id: "q1", questions: [{ question: "posso mexer no schema?", header: "schema", options: [] }] }));
  appendFileSync(events, line(53, { type: "result", total_cost_usd: 0.1, num_turns: 1 }));
  await waitFor(() => rang.length === 1);
  await new Promise((done) => setTimeout(done, 120));
  assert.equal(rang.length, 1, "a question and the turn that ends on it are one interruption, not two");
  assert.equal(rang[0].wake, "needs");
  await phone.sync();
  assert.equal((await openNotice(phone, "fila", rang[0])).text, "posso mexer no schema?");

  await runner.stop();
  broker.close();
  rmSync(root, { recursive: true, force: true });
});

test("a chat asked from the phone is there as soon as it writes, long before the computer finishes opening it", async () => {
  const { root, base, mac, broker, fetchImpl } = stage();
  const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store: fileStore(join(root, "mac-store")), fetchImpl, lean: true });
  await device.enroll("http://sync/sync");
  const seats = [];
  let settle;
  const settled = new Promise((done) => { settle = done; });
  const spawn = async (mission, { named }) => {
    named({ name: "feira", title: mission.prompt });
    if (/fail/.test(mission.prompt)) return { error: "no room" };
    writeFileSync(join(base, "events", "feira.ndjson"), line(1, { type: "user", subtype: "say", message: { content: [{ type: "text", text: mission.prompt }] } }));
    await settled;
    seats.push({ name: "feira", title: "plan the fair" });
    return { id: "n1", name: "feira", where: "local" };
  };
  const runner = createRunner({ device, base, seats: async () => seats, say: async () => ({ ok: true }), spawn, pollMs: 20, fleetMs: 40, newbornLookMs: 10 });
  await runner.start();
  const phone = await Device.create({ name: "phone", fetchImpl });
  await phone.pair("http://sync/sync", (await device.openCode()).code);
  const heard = [];
  phone.listen((note) => { if (note.kind === "birth-done") heard.push(note); });

  await phone.askBirth(mac.fingerprint, { prompt: "plan the fair", where: "local" });
  await waitFor(() => heard.length === 1);
  assert.equal(heard[0].name, "feira", "the phone waited for the whole opening");
  await waitFor(() => phone.replica.get("feira")?.events.length === 1);
  await new Promise((done) => setTimeout(done, 200));
  assert.ok(phone.seats.has("feira") && !phone.seats.get("feira").closedAt, "a chat not yet on the list was closed as if it had gone");
  settle();
  await waitFor(() => runner.following.includes("feira"));
  await new Promise((done) => setTimeout(done, 80));
  assert.equal(heard.length, 1, "the phone was told twice");

  phone.stream?.stop();
  await runner.stop();
  broker.close();
  rmSync(root, { recursive: true, force: true });
});

test("a chat that fails to open says why, even after its name was known", async () => {
  const { root, base, mac, broker, fetchImpl } = stage();
  const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store: fileStore(join(root, "mac-store")), fetchImpl, lean: true });
  await device.enroll("http://sync/sync");
  const spawn = async (mission, { named }) => { named({ name: "feira" }); return { error: "no room" }; };
  const runner = createRunner({ device, base, seats: async () => [], say: async () => ({ ok: true }), spawn, pollMs: 20, fleetMs: 40, newbornLookMs: 10 });
  await runner.start();
  const phone = await Device.create({ name: "phone", fetchImpl });
  await phone.pair("http://sync/sync", (await device.openCode()).code);
  const heard = [];
  phone.listen((note) => { if (note.kind === "birth-done") heard.push(note); });
  await phone.askBirth(mac.fingerprint, { prompt: "plan the fair", where: "local" });
  await waitFor(() => heard.length === 1);
  assert.equal(heard[0].error, "no room");
  phone.stream?.stop();
  await runner.stop();
  broker.close();
  rmSync(root, { recursive: true, force: true });
});

const PAGE_A = "0b5c2a8e-4f1d-4a6b-9c3e-7d2f1a0b9c8d";
const PAGE_B = "1c6d3b9f-5a2e-4b7c-8d4f-8e3a2b1c0d9e";
const PAGE_C = "2d7e4c0a-6b3f-4c8d-9e5a-9f4b3c2d1e0f";
const renderCall = (id) => ({ type: "assistant", message: { content: [{ type: "tool_use", id, name: "mcp__hive__html_render", input: { title: "x", height: 300 } }] } });
const renderResult = (id, page, extra = {}) => ({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content: [{ type: "text", text: JSON.stringify({ render: page, message: "The page is on screen above your reply." }) }], ...extra }] } });

test("a page from html_render becomes a page event only when it answers an html_render call that did not fail", () => {
  const calls = new Set();
  assert.deepEqual(slim(renderCall("tu-1"), calls).map((one) => one.type), ["tool"]);
  assert.ok(calls.has("tu-1"));
  assert.deepEqual(slim(renderResult("tu-1", { id: PAGE_A, title: "  o   funil  ", height: 99999 }), calls), [{ hiveSeq: 0, ts: "", type: "page", id: PAGE_A, title: "o funil", height: 2000 }]);
  assert.equal(calls.size, 0, "the call is forgotten once its result came");
  assert.deepEqual(slim(renderResult("tu-1", { id: PAGE_A, title: "de novo", height: 300 }), calls), [], "a second result for the same call is not a second page");
  assert.deepEqual(slim(renderResult("tu-9", { id: PAGE_A, title: "eco", height: 300 }), calls), [], "a tool that only echoes a render answer is not a page");
  slim({ type: "assistant", message: { content: [{ type: "tool_use", id: "tu-2", name: "Bash", input: {} }] } }, calls);
  assert.deepEqual(slim(renderResult("tu-2", { id: PAGE_A, title: "bash", height: 300 }), calls), []);
  slim(renderCall("tu-3"), calls);
  assert.deepEqual(slim(renderResult("tu-3", { id: PAGE_A, title: "falhou", height: 300 }, { is_error: true }), calls), []);
  slim(renderCall("tu-4"), calls);
  assert.deepEqual(slim(renderResult("tu-4", { id: "../../etc/passwd", title: "fuga", height: 300 }), calls), [], "an id that is not a page id never reaches the disk");
  slim({ type: "assistant", message: { content: [{ type: "tool_use", id: "tu-5", name: "hive:html_render", input: {} }] } }, calls);
  assert.equal(slim({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "tu-5", content: JSON.stringify({ render: { id: PAGE_B, title: "texto", height: 200 } }) }] } }, calls)[0].id, PAGE_B);
  const deferred = slim({ type: "assistant", message: { content: [{ type: "tool_use", id: "tu-6", name: "mcp__hive__call_tool", input: { name: "html_render", arguments: { title: "wrapped", height: 300 } } }] } }, calls);
  assert.equal(deferred[0].name, "mcp__hive__html_render");
  assert.ok(calls.has("tu-6"));
  assert.deepEqual(slim(renderResult("tu-6", { id: PAGE_C, title: "wrapped", height: 300 }), calls), [{ hiveSeq: 0, ts: "", type: "page", id: PAGE_C, title: "wrapped", height: 300 }]);
  const browser = slim({ type: "assistant", message: { content: [{ type: "tool_use", id: "tu-7", name: "mcp__hive__call_tool", input: { name: "browser_navigate", arguments: { url: "https://example.com" } } }] } }, calls);
  assert.equal(browser[0].name, "mcp__hive__browser_navigate");
  assert.equal(browser[0].target, "https://example.com");
});

test("the page an html_render call drew travels to the phone sealed as a blob, and one too big or gone travels as a note", async () => {
  const { root, base, mac, broker, fetchImpl } = stage();
  const events = join(base, "events", "funil.ndjson");
  writeFileSync(events, line(1, { type: "user", subtype: "say", message: { content: [{ type: "text", text: "desenha o funil" }] } }));
  mkdirSync(join(base, "renders", "funil"), { recursive: true });
  const html = "<h1>funil</h1><script>document.body.dataset.ok = 1</script>";
  writeFileSync(join(base, "renders", "funil", `${PAGE_A}.html`), html);
  writeFileSync(join(base, "renders", "funil", `${PAGE_B}.html`), "x".repeat(4 * 1024 * 1024 + 1));
  const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store: fileStore(join(root, "mac-store")), fetchImpl, lean: true });
  await device.enroll("http://sync/sync");
  const runner = createRunner({ device, base, seats: async () => [{ name: "funil", title: "funil" }], say: async () => ({ ok: true }), pollMs: 50, fleetMs: 100 });
  await runner.start();
  const phone = await Device.create({ name: "phone", fetchImpl });
  await phone.pair("http://sync/sync", (await device.openCode()).code);
  phone.listen(() => {});
  await waitFor(() => phone.seats.has("funil"));
  await phone.sync();

  appendFileSync(events, line(2, renderCall("tu-a")) + line(3, renderResult("tu-a", { id: PAGE_A, title: "o funil", height: 420 })));
  appendFileSync(events, line(4, renderCall("tu-b")) + line(5, renderResult("tu-b", { id: PAGE_B, title: "grande", height: 300 })));
  appendFileSync(events, line(6, renderCall("tu-c")) + line(7, renderResult("tu-c", { id: PAGE_C, title: "sumiu", height: 300 })));
  const kept = phone.replica.get("funil");
  await waitFor(() => kept.events.filter((one) => one.value?.type === "page").length === 3);
  const [drawn, big, gone] = kept.events.filter((one) => one.value?.type === "page").map((one) => one.value);
  assert.deepEqual({ title: drawn.title, height: drawn.height, gone: drawn.gone }, { title: "o funil", height: 420, gone: undefined });
  assert.equal(drawn.id, undefined, "the page id stays on the computer");
  assert.equal(textOf(await phone.getBlob("funil", drawn.blob)), html);
  assert.deepEqual({ blob: big.blob, gone: big.gone }, { blob: undefined, gone: "big" });
  assert.deepEqual({ blob: gone.blob, gone: gone.gone }, { blob: undefined, gone: "missing" });
  const blobs = readdirSync(join(root, "broker", "blobs", "funil")).map((one) => readFileSync(join(root, "broker", "blobs", "funil", one), "utf8"));
  assert.ok(blobs.length === 1 && !blobs[0].includes("funil</h1>"), "the hive in the middle keeps the page sealed");

  runner.stop();
  phone.stream?.stop();
  broker.close();
  rmSync(root, { recursive: true, force: true });
});
