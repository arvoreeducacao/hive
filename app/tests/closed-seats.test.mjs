import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CLOSED_KEPT, canReopen, createClosedSeats, sameChat } from "../lib/closed-seats.mjs";
import { localRestorePlan, localRestoreScript, seatKey } from "../lib/fleet.mjs";

const ID = (n) => `${String(n).padStart(8, "0")}-1111-4111-8111-111111111111`;

const chat = (name, over = {}) => ({ name, where: "local", id: ID(1), kind: "structured", agent: "claude", cwd: "/home/dev/hub", model: "", account: "", ...over });

const box = () => join(mkdtempSync(join(tmpdir(), "closed-seats-")), "deep", "closed-seats.json");

test("the last chat closed is the first one back, and each take goes one further", () => {
  const closed = createClosedSeats({ file: box() });
  closed.note(chat("one", { id: ID(1) }));
  closed.note(chat("two", { id: ID(2) }));
  closed.note(chat("three", { id: ID(3) }));
  assert.deepEqual([closed.take(), closed.take(), closed.take(), closed.take()].map((one) => one?.seat.name), ["three", "two", "one", undefined]);
});

test("the list survives the app, and a second app reads what the first one wrote", () => {
  const file = box();
  createClosedSeats({ file }).note(chat("kept", { revivedAt: 5, openedAt: 6 }), { title: "Kept title" });
  const [entry] = createClosedSeats({ file }).list();
  assert.equal(entry.title, "Kept title");
  assert.equal(entry.seat.name, "kept");
  assert.equal("revivedAt" in entry.seat, false, "a chat that comes back carries how it last ran");
  assert.equal("openedAt" in entry.seat, false);
});

test("a hive that does not own the fleet writes nothing", () => {
  const file = box();
  const closed = createClosedSeats({ file, keeps: false });
  assert.equal(closed.note(chat("one")), true);
  assert.equal(existsSync(file), false);
});

test("a broken file, or a record nothing can resume, is not a chat to reopen", () => {
  const file = box();
  createClosedSeats({ file }).note(chat("seed"));
  writeFileSync(file, "{ not json");
  assert.deepEqual(createClosedSeats({ file }).list(), []);
  writeFileSync(file, JSON.stringify({ closed: [null, {}, { seat: { name: "x; rm -rf /", where: "local", id: ID(1) } }] }));
  assert.deepEqual(createClosedSeats({ file }).list(), []);
});

test("a terminal, an anonymous chat and a chat with no conversation yet are never kept", () => {
  const closed = createClosedSeats({ file: box() });
  assert.equal(closed.note(chat("shell", { kind: "shell", id: "" })), false);
  assert.equal(closed.note(chat("ghost", { anon: true })), false);
  assert.equal(closed.note(chat("unborn", { id: "" })), false);
  assert.equal(closed.note(undefined), false);
  assert.equal(closed.take(), null);
  assert.equal(canReopen(chat("ok")), true);
  assert.equal(canReopen(chat("on-windows", { cwd: "C:\\Users\\dev\\hub" })), true, "a Windows folder keeps the chat out");
});

test("closing the same chat again moves it to the top instead of holding it twice", () => {
  const dropped = [];
  const closed = createClosedSeats({ file: box(), onDrop: (one) => dropped.push(one.seat.name) });
  closed.note(chat("one", { id: ID(1) }));
  closed.note(chat("two", { id: ID(2) }));
  closed.note(chat("one", { id: ID(1) }));
  assert.deepEqual(closed.list().map((one) => one.seat.name), ["two", "one"]);
  assert.deepEqual(dropped, [], "the chat kept its name, so its pictures are still in use");
  closed.note(chat("two-again", { id: ID(2) }));
  assert.deepEqual(closed.list().map((one) => one.seat.name), ["one", "two-again"]);
  assert.deepEqual(dropped, ["two"], "the old name is left with nobody to clear it");
});

test("only the last ones stay, and the one that falls off is handed over to be cleaned", () => {
  const dropped = [];
  const closed = createClosedSeats({ file: box(), onDrop: (one) => dropped.push(one.seat.name) });
  for (let i = 0; i < CLOSED_KEPT + 2; i++) closed.note(chat(`chat-${i}`, { id: ID(i) }));
  assert.equal(closed.list().length, CLOSED_KEPT);
  assert.deepEqual(dropped, ["chat-0", "chat-1"]);
});

test("a chat that cannot come back is skipped, and stays out", () => {
  const closed = createClosedSeats({ file: box() });
  closed.note(chat("older", { id: ID(1) }));
  closed.note(chat("open-again", { id: ID(2) }));
  assert.equal(closed.take((one) => one.seat.name !== "open-again").seat.name, "older");
  assert.deepEqual(closed.list(), []);
});

test("two records are the same chat by conversation first, and by name only when one has none", () => {
  assert.equal(sameChat(chat("a", { id: ID(1) }), chat("b", { id: ID(1) })), true);
  assert.equal(sameChat(chat("a", { id: ID(1) }), chat("a", { id: ID(2) })), false);
  assert.equal(sameChat(chat("a", { id: "" }), chat("a", { id: ID(2) })), true);
  assert.equal(sameChat(chat("a", { id: "" }), chat("a", { id: "", where: "cloud" })), false);
});

test("a chat brought back by hand does not pick up the turn the close cut, on tmux and on Windows", () => {
  const where = { hub: "/hub", hiveHome: "/hive", engineDir: "/engine" };
  const still = [chat("one", { still: true })];
  assert.match(localRestoreScript(still, where), /HIVE_STATE_DIR=\/hive HIVE_CONTINUE_AFTER_RESTART=0 node \/engine\/driver\.mjs/);
  assert.equal(localRestorePlan(still, where)[0].env.HIVE_CONTINUE_AFTER_RESTART, "0");
  assert.doesNotMatch(localRestoreScript([chat("one")], where), /HIVE_CONTINUE_AFTER_RESTART/, "a chat the restart took still carries on");
  assert.equal("HIVE_CONTINUE_AFTER_RESTART" in localRestorePlan([chat("one")], where)[0].env, false);
});

const SERVER = readFileSync(join(fileURLToPath(new URL("..", import.meta.url)), "server.mjs"), "utf8");

function reopener({ closed, fleet = [], archived = [], erased = [], fails = {} }) {
  const from = SERVER.indexOf("const canComeBack = (");
  const to = SERVER.indexOf("async function fleetAsWritten()");
  assert.ok(from > 0 && to > from, "the reopen moved out of server.mjs");
  const seen = { brought: [], revived: [], hosts: [], shots: [], running: 0, most: 0 };
  const open = new Map(fleet.map((seat) => [seatKey(seat.where, seat.name), seat]));
  const bring = async (seat, options) => {
    seen.running += 1;
    seen.most = Math.max(seen.most, seen.running);
    await new Promise((done) => setImmediate(done));
    seen.running -= 1;
    if (fails[seat.name]) throw new Error(fails[seat.name]);
    seen.brought.push([seat.name, options]);
    open.set(seatKey(seat.where, seat.name), seat);
    return { ok: true, name: seat.name, where: seat.where, renamed: "" };
  };
  const world = {
    HIVE_HOME: "/hive",
    readErased: () => new Set(erased),
    archivedSeats: new Map(archived.map((seat) => [seatKey(seat.where, seat.name), seat])),
    fleet: open,
    seatKey,
    sameChat,
    closedSeats: closed,
    bringSeatBack: bring,
    reviveArchivedSeat: async (name, where, options) => { seen.revived.push([name, where, options]); return { ok: true, name, where, renamed: "" }; },
    onHost: (host, work) => { seen.hosts.push(host); return work(); },
    dropClosedShots: async (seat) => { seen.shots.push(seat.name); }
  };
  const run = new Function(...Object.keys(world), `${SERVER.slice(from, to)}\nreturn reopenLastClosed;`)(...Object.values(world));
  return { run, seen };
}

test("reopening twice at once brings two different chats, one after the other", async () => {
  const closed = createClosedSeats({ file: box() });
  closed.note(chat("older", { id: ID(1) }), { title: "Older" });
  closed.note(chat("newer", { id: ID(2) }), { title: "Newer" });
  const hive = reopener({ closed });
  const said = await Promise.all([hive.run(), hive.run(), hive.run()]);
  assert.deepEqual(said.map((one) => one.title || one.none), ["Newer", "Older", true]);
  assert.equal(hive.seen.most, 1);
  assert.deepEqual(hive.seen.brought.map(([, options]) => options), [{ still: true }, { still: true }]);
});

test("a chat already open, deleted for good, or taken out of the archive by hand is passed over", async () => {
  const closed = createClosedSeats({ file: box() });
  closed.note(chat("wanted", { id: ID(1) }));
  closed.note(chat("deleted", { id: ID(2) }));
  closed.note(chat("revived-in-history", { id: ID(3) }));
  closed.note(chat("left-the-archive", { id: ID(4) }), { archived: true });
  const hive = reopener({ closed, erased: [ID(2)], fleet: [chat("another-name", { id: ID(3) })] });
  assert.equal((await hive.run()).name, "wanted");
});

test("an archived chat leaves the archive, and a chat on a server comes back on its own server", async () => {
  const closed = createClosedSeats({ file: box() });
  const parked = chat("parked", { id: ID(1) });
  closed.note(chat("far", { id: ID(2), where: "cloud", host: "box-2", cwd: "/workspace/hub" }));
  closed.note(parked, { archived: true });
  const hive = reopener({ closed, archived: [parked] });
  assert.equal((await hive.run()).name, "parked");
  assert.deepEqual(hive.seen.revived, [["parked", "local", { still: true }]]);
  assert.deepEqual(hive.seen.hosts, []);
  assert.equal((await hive.run()).name, "far");
  assert.deepEqual(hive.seen.hosts, ["box-2"]);
});

test("a chat that will not come back says which and why, and does not block the one before", async () => {
  const closed = createClosedSeats({ file: box() });
  closed.note(chat("fine", { id: ID(1) }));
  closed.note(chat("stuck", { id: ID(2) }), { title: "Stuck chat" });
  const hive = reopener({ closed, fails: { stuck: "tmux refused" } });
  assert.deepEqual(await hive.run(), { error: "tmux refused", title: "Stuck chat", archived: false });
  assert.deepEqual(hive.seen.shots, ["stuck"]);
  assert.equal((await hive.run()).name, "fine");
});

test("a chat reopened right after its close waits for the old processes to stop, or the cleanup would stop the new one", () => {
  const back = SERVER.slice(SERVER.indexOf("async function bringSeatBack("), SERVER.indexOf("const canComeBack = ("));
  const waits = back.indexOf("await reapingSeats.get(asked)");
  assert.ok(waits > 0 && waits < back.indexOf("freeName("), "the chat opens while the cleanup by name still runs");
  const kill = SERVER.slice(SERVER.indexOf("async function killSeatWindow("), SERVER.indexOf("async function killEveryWindowNamed("));
  assert.ok(kill.indexOf("reapingSeats.set(name, reaped)") > 0);
  assert.ok(kill.indexOf("reapingSeats.set(name, reaped)") < kill.indexOf("await reaped"));
});
