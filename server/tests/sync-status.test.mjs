import test from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSyncBroker } from "../sync/broker.mjs";
import { Device } from "../sync/device.mjs";
import { localFetch } from "../sync/mount.mjs";
import { createRunner, slim } from "../sync/runner.mjs";
import { UNHEARD, hear, heardOfTail, nextStatus, toldOf } from "../sync/status.mjs";
import { fileStore } from "../sync/store.mjs";
import { aadOf, decrypt, rawOfSsh, textOf } from "../sync/crypto.mjs";
import { newIdentity } from "../identity.mjs";

const at = (seq) => new Date(seq * 1000).toISOString();
const line = (seq, event) => `${JSON.stringify({ seq, ts: at(seq), ...event })}\n`;
const said = (seq, text = "ok") => line(seq, { type: "assistant", message: { content: [{ type: "text", text }] } });
const typed = (seq, text = "go") => line(seq, { type: "user", subtype: "say", message: { content: text } });
const asks = (seq, id, questions) => line(seq, { type: "driver", subtype: "question", id, questions });
const plans = (seq, ...states) => line(seq, { type: "assistant", message: { content: [{ type: "tool_use", id: `p${seq}`, name: "TodoWrite", input: { todos: states.map((status, n) => ({ status, content: `step ${n + 1}`, activeForm: `doing step ${n + 1}` })) } }] } });
const ends = (seq, result = "", more = {}) => line(seq, { type: "result", result, ...more });
const twoWays = [{ question: "Ship it today?", options: [{ label: "Yes" }, { label: "No" }] }];

const after = (...ones) => ones.reduce(nextStatus, null);

const heard = (...lines) => lines.map((one) => JSON.parse(one)).reduce((held, event) => hear(held, event, slim(event)), UNHEARD);

async function waitFor(check, ms = 5000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const found = await check();
    if (found) return found;
    await new Promise((done) => setTimeout(done, 15));
  }
  throw new Error("waited too long");
}

test("a chat works from the moment a person spoke, waits on a question until it is closed, and ends with its turn", () => {
  const user = { type: "user", ts: at(1) };
  const words = { type: "assistant", ts: at(5) };
  const question = { type: "question", ts: at(6), id: "q1", questions: twoWays };
  assert.deepEqual(after(user, words), { s: "working", at: 1000 });
  const waits = after(user, words, question, { type: "tool", ts: at(7) }, { type: "question-closed", ts: at(8), id: "other" });
  assert.deepEqual(waits, { s: "needs", at: 6000, q: { id: "q1", text: "Ship it today?", options: ["Yes", "No"], answerable: true } });
  assert.deepEqual(nextStatus(waits, { type: "question-closed", ts: at(9), id: "q1" }), { s: "working", at: 9000 });
  assert.deepEqual(after(user, { type: "result", ts: at(9) }, { type: "title", ts: at(10) }, { type: "system", ts: at(11) }, { type: "note", subtype: "todo", ts: at(12) }), { s: "done", at: 9000 });
  assert.deepEqual(after(user, { type: "note", subtype: "interrupted", ts: at(3) }), { s: "asleep", at: 3000 });
});

test("a question is answered from outside only when it is one question, with one choice, and its words fit whole", () => {
  const ask = (questions) => after({ type: "question", ts: at(1), id: "q", questions }).q;
  assert.equal(ask(twoWays).answerable, true);
  assert.equal(ask([...twoWays, ...twoWays]).answerable, false);
  assert.equal(ask([{ ...twoWays[0], multiSelect: true }]).answerable, false);
  const long = ask([{ question: "a".repeat(400), options: [] }]);
  assert.equal(long.answerable, false);
  assert.equal(long.text.length, 300);
  const shipped = (size) => after(...slim({ seq: 1, ts: at(1), type: "driver", subtype: "question", id: "q", questions: [{ question: "Which?", options: [{ label: "b".repeat(size) }, { label: "No" }] }] })).q.answerable;
  assert.equal(shipped(120), true);
  assert.equal(shipped(121), false);
});

test("what a chat was doing is read from the end of its file", () => {
  const root = mkdtempSync(join(tmpdir(), "hive-status-"));
  try {
    const file = join(root, "one.ndjson");
    writeFileSync(file, typed(1, "x".repeat(4000)) + said(2) + asks(3, "q1", twoWays));
    assert.equal(heardOfTail(file, slim).status.s, "needs");
    assert.equal(heardOfTail(file, slim, 600).status.s, "needs");
    assert.equal(heardOfTail(join(root, "none.ndjson"), slim).status, null);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("a chat that works tells its last step and how much of the plan is done, in the language of the hive", () => {
  assert.deepEqual(toldOf(heard(typed(1))), { s: "working", at: 1000, line: "Thinking…" });
  assert.equal(toldOf(heard(typed(1)), { language: "pt-BR" }).line, "Pensando…");
  assert.equal(toldOf(heard(typed(1)), { language: "xx" }).line, "Thinking…");
  const reads = line(3, { type: "assistant", message: { content: [{ type: "tool_use", id: "r", name: "Read", input: { file_path: "/a/secret-place/page.tsx" } }] } });
  assert.equal(toldOf(heard(typed(1), reads), { language: "pt-BR" }).line, "Lendo page.tsx");
  const lands = line(4, { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "r", content: "ok" }] } });
  assert.equal(toldOf(heard(typed(1), reads, lands)).line, "Reading page.tsx", "a phone looks once in many minutes, so the last step says more than a pause");
  assert.deepEqual(toldOf(heard(typed(1), plans(2, "completed", "in_progress", "pending"))), { s: "working", at: 1000, line: "Doing step 2", plan: { at: 1, of: 3 } });
  assert.equal("plan" in toldOf(heard(typed(1), plans(2, "completed", "completed"))), false, "a plan that is over says nothing");
  assert.equal("plan" in toldOf(heard(typed(1), plans(2, "in_progress"))), false, "one step is not a plan");
  assert.deepEqual(toldOf(heard(typed(1), said(2, "I look."), asks(3, "q1", twoWays))), { s: "needs", at: 3000, q: { id: "q1", text: "Ship it today?", options: ["Yes", "No"], answerable: true } });
});

test("a chat that finished tells how it ended, once seen it says so, and a turn that ended in silence brings nothing back", () => {
  const done = heard(typed(1), said(2), ends(3, "The **notice** is [fixed](https://example.com)."));
  assert.deepEqual(toldOf(done), { s: "done", at: 3000, line: "The notice is fixed." });
  assert.deepEqual(toldOf(done, { seenAt: 2999 }), { s: "done", at: 3000, line: "The notice is fixed." });
  assert.deepEqual(toldOf(done, { seenAt: 3000 }), { s: "done", at: 3000, line: "The notice is fixed.", seen: true });
  const after = (...lines) => lines.map((one) => JSON.parse(one)).reduce((held, event) => hear(held, event, slim(event)), done);
  assert.deepEqual(toldOf(after(typed(10), ends(11, "", { quiet: true })), { seenAt: 3000 }), { s: "done", at: 3000, line: "The notice is fixed.", seen: true });
  assert.deepEqual(toldOf(after(ends(12, "", { idle_compact: true }))), { s: "done", at: 3000, line: "The notice is fixed." });
  assert.deepEqual(toldOf(after(typed(13), ends(14, "Again.")), { seenAt: 3000 }), { s: "done", at: 14000, line: "Again." });
  assert.deepEqual(toldOf(after(line(15, { type: "driver", subtype: "slept" }))).s, "done", "a chat that sleeps after its turn still finished it");
  assert.equal(toldOf(heard(typed(1), ends(2, "", { quiet: true }))).seen, true, "a chat that only ever ended in silence is not news");
  assert.equal(toldOf(UNHEARD), null);
});

test("a limit another account took over keeps the chat at work, and one with no account left says when it goes on", () => {
  const says = "You've hit your 5-hour limit · resets 2pm";
  const refused = [line(2, { type: "assistant", error: "rate_limit", message: { content: [{ type: "text", text: says }] } }), ends(3, says, { is_error: true, terminal_reason: "api_error", api_error_status: 429 })];
  const moved = line(4, { type: "driver", subtype: "account_changed", account: "work", why: "spent" });
  assert.equal(toldOf(heard(typed(1), ...refused, moved)).s, "working");
  const out = line(4, { type: "driver", subtype: "every_account_spent", account: "home", why: "spent" });
  const told = toldOf(heard(typed(1), ...refused, out));
  assert.equal(told.s, "done");
  assert.equal(told.line, "No account has room left. The chat waits for an account to have room again");
  assert.equal(toldOf(heard(typed(1), ...refused, out), { language: "pt-BR" }).line, "Todas as contas estão no limite. O chat espera uma conta ter espaço de novo");
  assert.equal(toldOf(heard(typed(1), ...refused, out, line(9, { type: "driver", subtype: "resumed_after_limit", account: "home" }))).s, "working");
});

test("the wall of requests goes with what a chat is doing, and leaves when the chat sleeps", () => {
  const wall = { now: "Menu", done: 1, hot: 0, run: 0, queue: 2 };
  assert.deepEqual(toldOf(heard(typed(1)), { wall }), { s: "working", at: 1000, line: "Thinking…", wall });
  assert.deepEqual(toldOf(heard(typed(1), ends(2, "Ready.")), { wall }).wall, wall);
  assert.equal("wall" in toldOf(heard(typed(1), line(2, { type: "driver", subtype: "interrupted" })), { wall }), false);
  assert.equal(toldOf(UNHEARD, { wall }), null);
});

test("the board tells a person's own phone what every open chat is doing, sealed, and tells nobody else", async () => {
  const root = mkdtempSync(join(tmpdir(), "hive-board-"));
  const base = join(root, "state");
  mkdirSync(join(base, "events"), { recursive: true });
  const pod = newIdentity("pod");
  const mac = newIdentity("mac");
  const broker = createSyncBroker({ dataDir: join(root, "broker"), audience: pod.fingerprint, owner: "jonas", trusted: (one) => (one === mac.fingerprint ? { signer: rawOfSsh(mac.publicSsh), name: "mac", kind: "mac" } : null) });
  const fetchImpl = localFetch(broker);
  const file = (name) => join(base, "events", `${name}.ndjson`);
  writeFileSync(file("favo"), typed(1));
  writeFileSync(file("agenda"), typed(1) + said(2) + line(3, { type: "result" }));
  const device = await Device.fromIdentity({ name: "mac", secret: mac.secret, publicSsh: mac.publicSsh, store: fileStore(join(root, "mac-store")), fetchImpl, lean: true });
  await device.enroll("http://sync/sync");
  const names = ["favo", "agenda"];
  const heardByChat = [];
  let answerOfChat = { ok: true, board: { on: true, rev: 4, items: [{ id: 1, title: "Menu", words: "w".repeat(2000), uuid: "u", raw: false, nudges: 2, cid: "c1", state: "doing", note: "", options: [], log: [] }, { id: 2, title: "Gone", words: "x", state: "dropped" }] } };
  const runner = createRunner({ device, base, seats: async () => names.map((name) => ({ name, title: `The ${name}`, by: name === "agenda" ? "favo" : "" })), say: async (seat, cmd) => { heardByChat.push([seat, cmd]); return cmd.type === "board" ? answerOfChat : { ok: true }; }, language: () => "pt-BR", pollMs: 30, fleetMs: 60 });
  const phone = await Device.create({ name: "phone", fetchImpl });
  const guest = await Device.create({ name: "guest", fetchImpl });
  try {
    await runner.start();
    await phone.pair("http://sync/sync", (await device.openCode()).code);
    phone.listen(() => {});
    await waitFor(() => phone.keyFor("agenda", device.seats.get("agenda")?.keyId) && phone.keyFor("favo", device.seats.get("favo")?.keyId));
    const read = async (id, lane, box) => textOf(await decrypt(phone.keyFor(id, box.keyId), aadOf({ seat: id, lane, seq: 0, keyId: box.keyId }), box));
    const board = async () => {
      const { seats, hosts } = await phone.call("GET", "/board");
      const rows = {};
      for (const one of seats) rows[one.id] = { title: await read(one.id, "title", one.title), parent: one.parent && await read(one.id, "parent", one.parent), status: one.status && JSON.parse(await read(one.id, "status", one.status)), sealed: Object.keys(one.wraps).length };
      return { rows, hosts };
    };
    const first = await waitFor(async () => { const now = await board(); return now.rows.favo?.status && now.rows.agenda?.status && now.rows.agenda.parent ? now : null; });
    assert.deepEqual(first.rows.favo, { title: "The favo", parent: null, status: { s: "working", at: 1000, line: "Pensando…" }, sealed: 1 });
    assert.deepEqual(first.rows.agenda, { title: "The agenda", parent: "favo", status: { s: "done", at: 3000 }, sealed: 1 });
    assert.deepEqual(first.hosts.map((one) => [one.kind, one.online]), [["mac", true]]);
    appendFileSync(file("favo"), plans(2, "completed", "in_progress", "pending"));
    const planned = await waitFor(async () => { const now = (await board()).rows.favo.status; return now.plan && now; });
    assert.deepEqual(planned, { s: "working", at: 1000, line: "Doing step 2", plan: { at: 1, of: 3 } });
    appendFileSync(file("favo"), plans(3, "completed", "completed", "in_progress"));
    await new Promise((done) => setTimeout(done, 200));
    assert.deepEqual((await board()).rows.favo.status, planned, "a chat that works tells a new line at most once a minute");
    assert.deepEqual(await phone.ask(mac.fingerprint, "seen", { seat: "agenda", at: 3000 }), { ok: true });
    await waitFor(async () => (await board()).rows.agenda.status.seen === true);
    assert.deepEqual(await phone.ask(mac.fingerprint, "seen", { seat: "nobody", at: 3000 }), { ok: false });
    const kept = await phone.ask(mac.fingerprint, "board", { seat: "favo" });
    assert.deepEqual([kept.board.on, kept.board.rev, kept.board.items.map((one) => [one.id, one.title, one.cid, one.state])], [true, 4, [[1, "Menu", "c1", "doing"]]]);
    assert.ok(kept.board.items[0].words.length <= 601);
    assert.ok(!("uuid" in kept.board.items[0]) && !("nudges" in kept.board.items[0]));
    await phone.ask(mac.fingerprint, "board", { seat: "favo", act: "move", id: 1, chat: "agenda" });
    assert.deepEqual(heardByChat, [["favo", { type: "board" }], ["favo", { type: "board", act: "move", id: 1, chat: "agenda" }]]);
    await assert.rejects(phone.ask(mac.fingerprint, "board", { seat: "favo", act: "erase", id: 1 }), /not something the board takes/);
    await assert.rejects(phone.ask(mac.fingerprint, "board", { seat: "nobody" }), /not on this computer/);
    answerOfChat = { ok: false, error: "it sleeps" };
    await assert.rejects(phone.ask(mac.fingerprint, "board", { seat: "favo" }), /it sleeps/);
    assert.equal(heardByChat.length, 3, "a refused ask never reaches the chat");
    await phone.intend("favo", { type: "say", text: "only warn", about: 3 });
    await waitFor(() => heardByChat.some(([, cmd]) => cmd.type === "say"));
    assert.deepEqual(heardByChat.at(-1), ["favo", { type: "say", text: "only warn", about: 3 }]);
    appendFileSync(file("favo"), asks(4, "q1", twoWays));
    await waitFor(async () => (await board()).rows.favo.status.s === "needs");
    const stored = readdirSync(join(root, "broker")).filter((one) => one.endsWith(".json")).map((one) => readFileSync(join(root, "broker", one), "utf8")).join("");
    assert.ok(!["Ship it today?", "Doing step 2", "Pensando", "wwww"].some((words) => stored.includes(words)));
    await assert.rejects(phone.setStatus("favo", "{}"), /runner/);
    await guest.pair("http://sync/sync", (await device.openCode({ person: "maria" })).code);
    await assert.rejects(guest.ask(mac.fingerprint, "seen", { seat: "favo", at: 9000 }), /only your own devices|do not know a device/);
    await assert.rejects(guest.ask(mac.fingerprint, "board", { seat: "favo" }), /only your own devices|do not know a device/);
    assert.deepEqual((await guest.call("GET", "/board")).seats, []);
    names.pop();
    await waitFor(async () => !(await board()).rows.agenda);
  } finally {
    runner.stop();
    phone.stream?.stop();
    broker.close();
    rmSync(root, { recursive: true, force: true });
  }
});
