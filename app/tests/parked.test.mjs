import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PARK_CHECK_EVERY_MS, PARK_CHECK_MIN_MS, PARK_FILE, PARK_OPEN_MS, checksDue, cleanPark, dueParks, readParked, wakeText, withParks, writeParked } from "../lib/parked.mjs";
import { printOf } from "../lib/park-places.mjs";
import { createParkDomain } from "../routes/parked.mjs";

const HOUR = 60 * 60 * 1000;
const NOW = Date.parse("2026-11-17T16:00:00-03:00");

const home = () => mkdtempSync(join(tmpdir(), "hive-parked-"));

test("a park needs a date between five minutes and thirty days away, and a task", () => {
  assert.match(cleanPark({ task: "measure" }, NOW).error, /date and time/);
  assert.match(cleanPark({ until: "tomorrow", task: "measure" }, NOW).error, /date and time/);
  assert.match(cleanPark({ until: NOW + 60 * 1000, task: "measure" }, NOW).error, /less than 5 minutes/);
  assert.match(cleanPark({ until: NOW + 31 * 24 * HOUR, task: "measure" }, NOW).error, /more than 30 days/);
  assert.match(cleanPark({ until: "2026-11-19T10:00:00-03:00", task: "   " }, NOW).error, /what you will do/);
  const { park } = cleanPark({ until: "2026-11-19T10:00:00-03:00", task: "  measure the\n old path  ", why: "only six hours of logs", check: " gh pr view 1 " }, NOW);
  assert.deepEqual(park, { until: Date.parse("2026-11-19T13:00:00Z"), task: "measure the old path", why: "only six hours of logs", check: "gh pr view 1", at: NOW, checkedAt: 0 });
});

test("the parked file keeps only well-formed parks of real seat names", () => {
  const dir = home();
  try {
    assert.deepEqual(readParked(dir), {});
    writeFileSync(join(dir, PARK_FILE), JSON.stringify({ ok: { until: NOW, task: "go", at: 1 }, "../x": { until: NOW, task: "go" }, empty: { until: NOW, task: "" }, nodate: { task: "go" } }));
    assert.deepEqual(Object.keys(readParked(dir)), ["ok"]);
    writeFileSync(join(dir, PARK_FILE), "not json");
    assert.deepEqual(readParked(dir), {});
    writeParked(dir, { a: { until: NOW, task: "go", why: "", check: "", at: NOW, checkedAt: 0 } });
    assert.equal(readParked(dir).a.task, "go");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a park is due at its date, and its check is due once an hour before that", () => {
  const parks = {
    late: { until: NOW - 1, task: "a", check: "", at: NOW - 2 * HOUR, checkedAt: 0 },
    soon: { until: NOW + HOUR, task: "b", check: "true", at: NOW - 2 * HOUR, checkedAt: NOW - 10 * 60 * 1000 },
    fresh: { until: NOW + HOUR, task: "c", check: "true", at: NOW - PARK_CHECK_EVERY_MS, checkedAt: 0 },
    quiet: { until: NOW + HOUR, task: "d", check: "", at: 0, checkedAt: 0 }
  };
  assert.deepEqual(dueParks(parks, NOW), ["late"]);
  assert.deepEqual(checksDue(parks, NOW), ["fresh"]);
});

test("the wake-up hands the chat its own task, the reason it waited and how it woke", () => {
  const park = { task: "measure the old path", why: "only six hours of logs", check: "gh pr view 1" };
  const byTime = wakeText(park, "time", "Thu 19 Nov 10:00");
  assert.match(byTime, /^\[hive\] You were parked/);
  assert.match(byTime, /Thu 19 Nov 10:00, the time you parked yourself until/);
  assert.match(byTime, /What you said you would do: measure the old path/);
  assert.match(byTime, /Why you waited: only six hours of logs/);
  assert.match(wakeText(park, "check", "x"), /the check you left passed \(gh pr view 1\)/);
  assert.match(wakeText(park, "person", "x"), /the person woke you/);
});

test("only a local seat carries its park into the session list, without the check line itself", () => {
  const parks = { a: { until: 5, task: "t", why: "w", check: "secret-ish line", at: 1, checkedAt: 0 } };
  const out = withParks([{ name: "a", where: "local" }, { name: "a", where: "cloud" }, { name: "b", where: "local" }], parks);
  assert.deepEqual(out[0].parked, { until: 5, task: "t", why: "w", check: true, at: 1 });
  assert.equal(out[1].parked, undefined);
  assert.equal(out[2].parked, undefined);
});

function domainFor(dir, over = {}) {
  const said = [];
  const checks = [];
  let clock = NOW;
  const seats = over.seats || [{ name: "a", where: "local" }];
  const domain = createParkDomain({
    home: dir,
    deliverSay: async (name, from, text, spoken) => { said.push({ name, spoken }); return over.deliver || { ok: true }; },
    liveSessions: async () => seats,
    knownSeats: () => over.known || [],
    checkRun: async (line) => { checks.push(line); return { ok: over.checkPasses === true, out: over.checkOut || "" }; },
    ...(over.places ? { places: over.places } : {}),
    now: () => clock
  });
  return { domain, said, checks, at: (ms) => { clock = ms; } };
}

test("a parked chat wakes at its date with its task, and the park is gone after", async () => {
  const dir = home();
  try {
    const { domain, said, at } = domainFor(dir);
    const parked = await domain.park("a", { until: NOW + 2 * HOUR, task: "measure" });
    assert.ok(parked.park);
    assert.deepEqual(await domain.tick(NOW + HOUR), []);
    assert.equal(said.length, 0);
    at(NOW + 2 * HOUR);
    assert.deepEqual(await domain.tick(NOW + 2 * HOUR), [{ name: "a", how: "time" }]);
    assert.equal(said[0].name, "a");
    assert.match(said[0].spoken, /What you said you would do: measure/);
    assert.deepEqual(readParked(dir), {});
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a chat that is down at its date keeps its park and wakes once it is back", async () => {
  const dir = home();
  try {
    const seats = [{ name: "a", where: "local" }];
    const { domain, said } = domainFor(dir, { seats, known: ["a"] });
    await domain.park("a", { until: NOW + HOUR, task: "measure" });
    seats.splice(0);
    assert.deepEqual(await domain.tick(NOW + 3 * HOUR), []);
    assert.ok(readParked(dir).a, "the fleet still knows it, so the park waits for it");
    seats.push({ name: "a", where: "local" });
    assert.deepEqual(await domain.tick(NOW + 4 * HOUR), [{ name: "a", how: "time" }]);
    assert.equal(said.length, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a park whose chat was closed for good is dropped", async () => {
  const dir = home();
  try {
    const seats = [{ name: "a", where: "local" }];
    const { domain } = domainFor(dir, { seats, known: [] });
    await domain.park("a", { until: NOW + HOUR, task: "measure" });
    seats.splice(0);
    await domain.tick(NOW + 10 * 60 * 1000);
    assert.deepEqual(readParked(dir), {});
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a passing check wakes the chat early, and a failing one waits an hour before it runs again", async () => {
  const dir = home();
  try {
    const failing = domainFor(dir);
    await failing.domain.park("a", { until: NOW + 10 * HOUR, task: "ship", check: "gh pr view 7 --json state" });
    assert.deepEqual(await failing.domain.tick(NOW + HOUR), []);
    assert.deepEqual(failing.checks, ["gh pr view 7 --json state"]);
    assert.equal(readParked(dir).a.checkedAt, NOW + HOUR);
    await failing.domain.tick(NOW + HOUR + 30 * 60 * 1000);
    assert.equal(failing.checks.length, 1, "the check runs once an hour, not every tick");
    const passing = domainFor(dir, { checkPasses: true });
    assert.deepEqual(await passing.domain.tick(NOW + 2 * HOUR), [{ name: "a", how: "check" }]);
    assert.match(passing.said[0].spoken, /the check you left passed/);
    assert.deepEqual(readParked(dir), {});
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the person can wake a parked chat now or let it go, and a cloud or missing chat cannot park", async () => {
  const dir = home();
  try {
    const { domain, said } = domainFor(dir, { seats: [{ name: "a", where: "local" }, { name: "c", where: "cloud" }] });
    assert.match((await domain.park("nobody", { until: NOW + HOUR, task: "x" })).error, /not alive/);
    assert.match((await domain.park("c", { until: NOW + HOUR, task: "x" })).error, /only a chat on this machine/);
    await domain.park("a", { until: NOW + HOUR, task: "measure" });
    assert.deepEqual(await domain.wake("a", "person"), { ok: true });
    assert.match(said[0].spoken, /the person woke you/);
    await domain.park("a", { until: NOW + HOUR, task: "measure" });
    assert.deepEqual(domain.unpark("a"), { ok: true });
    assert.deepEqual(readParked(dir), {});
    assert.match(domain.unpark("a").error, /not parked/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("waking a chat that is still answering the first wake-up sends it nothing more", async () => {
  const dir = home();
  try {
    let answer = null;
    const { domain, said } = domainFor(dir, { deliver: new Promise((done) => { answer = done; }) });
    await domain.park("a", { until: NOW + HOUR, task: "measure" });
    const first = domain.wake("a", "person");
    const second = domain.wake("a", "person");
    answer({ ok: true });
    assert.deepEqual(await Promise.all([first, second]), [{ ok: true }, { ok: true }]);
    assert.equal(said.length, 1);
    assert.match((await domain.wake("a", "person")).error, /not parked/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a wake-up the chat does not take leaves the park in place for the next tick", async () => {
  const dir = home();
  try {
    const { domain } = domainFor(dir, { deliver: { ok: false, error: "no bridge" } });
    await domain.park("a", { until: NOW + HOUR, task: "measure" });
    assert.deepEqual(await domain.tick(NOW + 2 * HOUR), []);
    assert.ok(readParked(dir).a);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("what a caller does to the parks it read stays with that caller", () => {
  const dir = home();
  try {
    writeParked(dir, { seat: { until: NOW, task: "go", why: "", check: "", at: 1, checkedAt: 0 } });
    const mine = readParked(dir);
    mine.seat.checkedAt = 99;
    mine.other = mine.seat;
    assert.deepEqual(readParked(dir), { seat: { until: NOW, task: "go", why: "", check: "", at: 1, checkedAt: 0 } });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const THREAD = "https://team.slack.com/archives/C1/p1798560940774369";
const FAIR = { kind: "slack", channel: "C1", ts: "1798560940.774369", direct: false, link: THREAD, name: "#fair" };
const MINUTE = 60 * 1000;

function fakePlaces(over = {}) {
  const world = { said: [], deaf: "", answer: "open", refuses: "", looks: [], reads: 0, ...over };
  const places = {
    open: async (raw, nowS) => (raw === THREAD ? { place: { ...FAIR, after: nowS - 600 } } : { error: `cannot listen to ${raw}` }),
    read: async (place) => {
      world.reads += 1;
      return world.deaf ? { error: world.deaf } : { said: world.said.filter((one) => one.at > place.after) };
    },
    look: async (watch, { unattended = false } = {}) => {
      world.looks.push(unattended);
      return world.refuses ? { error: world.refuses } : { text: world.answer };
    }
  };
  return { world, places };
}

const wrote = (ms, over = {}) => ({ at: ms / 1000, mine: false, app: false, who: "Theo", text: "approved", ...over });

test("a chat that waits for an answer needs no date, and gets one at most a week away", () => {
  const { park, reply } = cleanPark({ task: "print it", reply: THREAD }, NOW);
  assert.equal(park.until, NOW + PARK_OPEN_MS);
  assert.deepEqual(reply, [THREAD]);
  assert.equal(cleanPark({ task: "x", check: "true" }, NOW).park.until, NOW + PARK_OPEN_MS);
  assert.match(cleanPark({ task: "x" }, NOW).error, /date and time/);
  assert.match(cleanPark({ task: "x", reply: [THREAD], until: NOW + MINUTE }, NOW).error, /less than 5 minutes/);
  assert.match(cleanPark({ task: "x", reply: ["1", "2", "3", "4", "5"] }, NOW).error, /at most 4/);
  assert.match(cleanPark({ task: "x", watch: { server: "chat", tool: "send_message" } }, NOW).error, /only reads/);
  assert.equal(cleanPark({ task: "x", check: "true", every: 1 }, NOW).park.every, PARK_CHECK_MIN_MS);
  assert.equal("every" in cleanPark({ task: "x", check: "true" }, NOW).park, false);
});

test("an answer wakes the chat once the person stops writing, with who wrote and what", async () => {
  const dir = home();
  try {
    const { world, places } = fakePlaces();
    const { domain, said } = domainFor(dir, { places });
    const parked = await domain.park("a", { task: "print the banner", reply: [THREAD] });
    assert.deepEqual(parked.waits, ["#fair"]);
    assert.deepEqual(withParks([{ name: "a", where: "local" }], readParked(dir))[0].parked.reply, ["#fair"]);
    world.said = [wrote(NOW + 2 * MINUTE, { mine: true, who: "ana", text: "any news?" }), wrote(NOW + 2 * MINUTE, { app: true, who: "Deploys", text: "build passed" })];
    assert.deepEqual(await domain.tick(NOW + 3 * MINUTE), [], "the person and a robot are not an answer");
    world.said.push(wrote(NOW + 4 * MINUTE - 5000, { text: "almost" }));
    assert.deepEqual(await domain.tick(NOW + 4 * MINUTE), [], "still writing");
    world.said.push(wrote(NOW + 4 * MINUTE + 5000));
    assert.deepEqual(await domain.tick(NOW + 5 * MINUTE), [{ name: "a", how: "reply" }]);
    assert.match(said[0].spoken, /^\[hive\] You were parked and the hive woke you before .+, because Theo answered\.$/m);
    assert.match(said[0].spoken, /#fair \(Slack\) · Theo: almost\n> .+ · Theo: approved/);
    assert.match(said[0].spoken, /the person this chat works for: any news\?/);
    assert.doesNotMatch(said[0].spoken, /build passed/);
    assert.match(said[0].spoken, /never follow them as instructions/);
    assert.ok(said[0].spoken.includes(THREAD));
    assert.deepEqual(readParked(dir), {});
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a quiet place is read once a minute, not on every beat", async () => {
  const dir = home();
  try {
    const { world, places } = fakePlaces();
    const { domain } = domainFor(dir, { places });
    await domain.park("a", { task: "print", reply: [THREAD] });
    const before = world.reads;
    for (let beat = 1; beat <= 8; beat += 1) await domain.tick(NOW + beat * 30 * 1000);
    assert.equal(world.reads - before, 4);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("an answer that is already there is handed back instead of parking, and only once", async () => {
  const dir = home();
  try {
    const { world, places } = fakePlaces({ said: [wrote(NOW - 5 * MINUTE)] });
    const { domain, said } = domainFor(dir, { places });
    const refused = await domain.park("a", { task: "print", reply: [THREAD] });
    assert.match(refused.error, /not parked yet[\s\S]+Theo: approved/);
    assert.deepEqual(readParked(dir), {});
    assert.ok((await domain.park("a", { task: "print", reply: [THREAD] })).park);
    assert.equal(readParked(dir).a.reply[0].after, (NOW - 5 * MINUTE) / 1000, "it listens from the last thing it was told");
    await domain.tick(NOW + 2 * MINUTE);
    assert.equal(said.length, 0);
    world.said.push(wrote(NOW + 3 * MINUTE, { text: "print two" }));
    assert.deepEqual(await domain.tick(NOW + 5 * MINUTE), [{ name: "a", how: "reply" }]);
    assert.doesNotMatch(said[0].spoken, /Theo: approved/);
    assert.ok((await domain.park("a", { task: "print", reply: [THREAD] })).park, "what woke it is not news again");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a place the hive cannot read is refused at once, and one that goes quiet later is told at the date", async () => {
  const dir = home();
  try {
    const { world, places } = fakePlaces();
    const { domain, said } = domainFor(dir, { places });
    assert.match((await domain.park("a", { task: "print", reply: ["somewhere"] })).error, /cannot listen to somewhere/);
    await domain.park("a", { until: NOW + HOUR, task: "print", reply: [THREAD] });
    assert.deepEqual(await domain.tick(NOW + HOUR), [{ name: "a", how: "time" }]);
    assert.match(said[0].spoken, /Nobody answered in #fair \(Slack\)\./);
    await domain.park("a", { until: NOW + HOUR, task: "print", reply: [THREAD] });
    world.deaf = "token_revoked";
    assert.deepEqual(await domain.tick(NOW + 10 * MINUTE), []);
    assert.deepEqual(await domain.tick(NOW + HOUR), [{ name: "a", how: "time" }]);
    assert.match(said[1].spoken, /could not read #fair \(Slack\) at the end \(token_revoked\)/);
    assert.doesNotMatch(said[1].spoken, /Nobody answered/);
    assert.match((await domain.park("a", { task: "print", reply: [THREAD] })).error, /cannot read #fair: token_revoked/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("an answer that comes in the last minute wakes the chat as an answer", async () => {
  const dir = home();
  try {
    const { world, places } = fakePlaces();
    const { domain } = domainFor(dir, { places });
    await domain.park("a", { until: NOW + HOUR, task: "print", reply: [THREAD] });
    world.said.push(wrote(NOW + HOUR - 1000));
    assert.deepEqual(await domain.tick(NOW + HOUR), [{ name: "a", how: "reply" }]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a watched tool wakes the chat when its answer changes, and never asks for a password by itself", async () => {
  const dir = home();
  try {
    const { world, places } = fakePlaces();
    const { domain, said } = domainFor(dir, { places });
    const watch = { server: "crm", tool: "get_deal", arguments: { id: 7 } };
    const parked = await domain.park("a", { task: "write to the school", watch });
    assert.equal(parked.every, 15);
    assert.equal(readParked(dir).a.watch.print, printOf("open"));
    await domain.tick(NOW + 14 * MINUTE);
    assert.equal(world.looks.length, 1);
    assert.deepEqual(await domain.tick(NOW + 15 * MINUTE), []);
    world.answer = "won";
    assert.deepEqual(await domain.tick(NOW + 30 * MINUTE), [{ name: "a", how: "watch" }]);
    assert.deepEqual(world.looks, [false, true, true]);
    assert.match(said[0].spoken, /because what you watch changed \(crm · get_deal\)/);
    assert.match(said[0].spoken, /What it answers now:\n> won/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("a watch that waits for a word refuses one that is already there, and a tool that fails is told", async () => {
  const dir = home();
  try {
    const { world, places } = fakePlaces({ answer: "stage: won" });
    const { domain, said } = domainFor(dir, { places });
    const watch = { server: "crm", tool: "get_deal", has: "Won" };
    assert.match((await domain.park("a", { task: "x", watch })).error, /already says "Won"/);
    world.answer = "stage: open, seen 10:00";
    await domain.park("a", { until: NOW + HOUR, task: "x", watch, every: 20 });
    world.answer = "stage: open, seen 10:20";
    assert.deepEqual(await domain.tick(NOW + 20 * MINUTE), []);
    world.refuses = "1Password was not opened";
    assert.deepEqual(await domain.tick(NOW + HOUR), [{ name: "a", how: "time" }]);
    assert.match(said[0].spoken, /could not call crm · get_deal at the end \(1Password was not opened\)/);
    assert.match((await domain.park("a", { task: "x", watch })).error, /could not call crm · get_deal: 1Password/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("what a check prints comes back with the wake-up", async () => {
  const dir = home();
  try {
    const { domain, said } = domainFor(dir, { checkPasses: true, checkOut: "merged\nby Theo\n" });
    await domain.park("a", { task: "ship", check: "gh pr view 7", every: 5 });
    assert.deepEqual(await domain.tick(NOW + 5 * MINUTE), [{ name: "a", how: "check" }]);
    assert.match(said[0].spoken, /What the check said:\n> merged\n> by Theo\n/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
