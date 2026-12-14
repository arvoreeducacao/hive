import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const server = readFileSync(join(HERE, "server.mjs"), "utf8");

function slice(from, to) {
  const a = server.indexOf(from);
  const b = server.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `could not cut ${from} … ${to} out of server.mjs`);
  return server.slice(a, b);
}

const SETTLE_MS = 2000;

function screens() {
  const stamps = new Map();
  const captured = [];
  const structuredReads = new Map();
  const made = new Function("stampOf", "localScreen", "readScreen", "structuredReads",
    `${slice("const structuredScreens = new Map();", "const KUBECTL_NOISE")}
    return { structuredScreen, forgetQuietSeatsBut, structuredScreens };`
  )(
    (file) => stamps.get(file) || null,
    async (name) => { captured.push(name); return `screen of ${name} #${captured.length}`; },
    (raw, agent) => ({ lines: [raw], links: [], running: false, agent }),
    structuredReads
  );
  return { ...made, stamps, captured, structuredReads };
}

test("a structured chat whose events did not move is not captured again", async () => {
  const hive = screens();
  hive.stamps.set("/e/seat.ndjson", { key: "1:100", at: 0 });
  const first = await hive.structuredScreen("seat", "claude", "/e/seat.ndjson");
  const second = await hive.structuredScreen("seat", "claude", "/e/seat.ndjson");
  assert.deepEqual(hive.captured, ["seat"]);
  assert.equal(second, first);
});

test("a structured chat whose events moved is captured again, because the driver printed something", async () => {
  const hive = screens();
  hive.stamps.set("/e/seat.ndjson", { key: "1:100", at: 0 });
  await hive.structuredScreen("seat", "claude", "/e/seat.ndjson");
  hive.stamps.set("/e/seat.ndjson", { key: "1:160", at: 0 });
  const fresh = await hive.structuredScreen("seat", "claude", "/e/seat.ndjson");
  assert.deepEqual(hive.captured, ["seat", "seat"]);
  assert.deepEqual(fresh.lines, ["screen of seat #2"]);
  await hive.structuredScreen("seat", "codex", "/e/seat.ndjson");
  assert.equal(hive.captured.length, 3, "the same screen read as another agent is read again");
});

test("without an events file the screen is captured every time", async () => {
  const hive = screens();
  await hive.structuredScreen("seat", "claude", "/e/seat.ndjson");
  await hive.structuredScreen("seat", "claude", "/e/seat.ndjson");
  assert.equal(hive.captured.length, 2);
  assert.equal(hive.structuredScreens.size, 0);
});

test("a chat that left the fleet takes its kept screen and events read with it", async () => {
  const hive = screens();
  hive.stamps.set("/e/gone.ndjson", { key: "1:1", at: 0 });
  hive.stamps.set("/e/here.ndjson", { key: "2:1", at: 0 });
  await hive.structuredScreen("gone", "claude", "/e/gone.ndjson");
  await hive.structuredScreen("here", "claude", "/e/here.ndjson");
  hive.structuredReads.set("gone", {});
  hive.structuredReads.set("here", {});
  hive.forgetQuietSeatsBut(new Set(["here"]));
  assert.deepEqual([...hive.structuredScreens.keys()], ["here"]);
  assert.deepEqual([...hive.structuredReads.keys()], ["here"]);
});

function eventsReader() {
  const stamps = new Map();
  const sessions = new Map();
  const reads = [];
  const made = new Function("join", "HIVE_HOME", "sessionJsonOf", "stampOf", "SETTLE_MS", "structuredEventsOf",
    `${slice("const structuredReads = new Map();", "async function structuredEventsOf(")}
    return { readStructuredEvents, structuredReads };`
  )(
    join, "/hive",
    (name) => sessions.get(name) || "",
    (file) => stamps.get(file) || null,
    SETTLE_MS,
    async (file, session, withTalk) => {
      reads.push({ file, session, withTalk });
      return { working: false, model: "", live: [], session, withTalk, ...(withTalk ? { talk: { reply: "hi" } } : {}) };
    }
  );
  return { ...made, stamps, sessions, reads };
}

const STILL = () => ({ key: "7:4096", at: Date.now() - SETTLE_MS * 5 });
const EVENTS = "/hive/events/seat.ndjson";

test("the events of a chat that has been still are parsed once, and each poll gets its own copy", async () => {
  const hive = eventsReader();
  hive.stamps.set(EVENTS, STILL());
  const first = await hive.readStructuredEvents("seat");
  first.model = "Opus 4.5";
  delete first.live;
  const second = await hive.readStructuredEvents("seat");
  assert.equal(hive.reads.length, 1);
  assert.equal(second.model, "", "what one poll wrote on its copy leaks into the next");
  assert.deepEqual(second.live, []);
});

test("events that moved, a session file that changed, or a talk now wanted are parsed again", async () => {
  const hive = eventsReader();
  hive.stamps.set(EVENTS, STILL());
  await hive.readStructuredEvents("seat");
  hive.stamps.set(EVENTS, { ...STILL(), key: "7:5000" });
  await hive.readStructuredEvents("seat");
  hive.sessions.set("seat", '{"title":"new"}');
  await hive.readStructuredEvents("seat");
  const talked = await hive.readStructuredEvents("seat", true);
  assert.equal(hive.reads.length, 4);
  assert.deepEqual(talked.talk, { reply: "hi" });
  await hive.readStructuredEvents("seat", true);
  assert.equal(hive.reads.length, 4);
});

test("events written a moment ago are parsed on every poll until they settle", async () => {
  const hive = eventsReader();
  hive.stamps.set(EVENTS, { key: "7:4096", at: Date.now() });
  await hive.readStructuredEvents("seat");
  await hive.readStructuredEvents("seat");
  assert.equal(hive.reads.length, 2);
});

test("a chat without an events file is read every time and nothing is kept for it", async () => {
  const hive = eventsReader();
  await hive.readStructuredEvents("seat");
  await hive.readStructuredEvents("seat");
  assert.equal(hive.reads.length, 2);
  assert.equal(hive.structuredReads.size, 0);
});

test("the poll captures a terminal's screen at once and a structured chat's only through the events it wrote", () => {
  const seat = slice("const sessions = await Promise.all(local.map(", "for (const [name, d] of Object.entries(pod.windows))");
  assert.match(seat, /const screen = structured \? null : localScreen\(name\);/);
  assert.match(seat, /const seen = structuredInfo \? await structuredScreen\(name, agent, events\) : readScreen\(await \(screen \|\| localScreen\(name\)\), agent\);/,
    "a structured chat with events is captured on every poll again, or one without events is never captured");
  assert.doesNotMatch(seat, /Promise\.all\(\[localScreen\(name\)/, "every chat is captured on every poll again");
  assert.match(slice("async function collect()", "const data = {"), /forgetQuietSeatsBut\(new Set\(local\.map\(\(w\) => w\.name\)\)\)/,
    "the screens and events kept for chats that closed are never let go");
});

test("the small files read on every poll come from memory while they hold still", () => {
  assert.match(slice("function localStatus(name)", "function readStatus(text)"), /heldText\(join\(HUB, "\.hive\/status", `\$\{name\}\.md`\)\)/);
  assert.match(slice("function localMission(name)", "function readStatus(text)"), /heldText\(join\(HUB, "\.hive\/prompts", `\$\{name\}\.md`\)\)/);
  assert.match(slice("function sessionJsonOf(name)", "function readStatus(text)"), /heldText\(join\(HIVE_HOME, "sessions", `\$\{name\}\.json`\)\)/);
  assert.match(slice("const heldText = ", "\n"), /memoFile\(/);
  assert.match(slice("async function readStructuredEvents(", "async function structuredEventsOf("), /const session = sessionJsonOf\(name\);/);
});

test("the shelf of kept artifacts reads each index through memory", () => {
  assert.match(slice("function artifactIndex(key) {", "function keptArtifacts()"), /return heldArtifactIndex\(join\(ARTIFACT_HOME, key, "index\.json"\)\);/);
  assert.match(slice("const heldArtifactIndex = ", "const ARTIFACT_HOME"), /memoFile\(/);
});
