import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { START_OVER_DEFAULT, START_OVER_ENV, contextGauge, startOverBudget, startOverDue } from "../engine/start-over.mjs";
import { prepareContext } from "../provider-transfer.mjs";

const HERE = dirname(dirname(fileURLToPath(import.meta.url)));
const driver = readFileSync(join(HERE, "engine/driver.mjs"), "utf8");
const FULL = { totalTokens: 150000, maxTokens: 200000, autoCompactThreshold: 160000 };

test("the extract size comes from the seat's environment, and zero turns starting over off", () => {
  assert.equal(startOverBudget({}), START_OVER_DEFAULT);
  assert.equal(startOverBudget({ [START_OVER_ENV]: "64000" }), 64000);
  assert.equal(startOverBudget({ [START_OVER_ENV]: "0" }), 0);
  assert.equal(startOverBudget({ [START_OVER_ENV]: "lots" }), START_OVER_DEFAULT);
});

test("a message starts over only when it would push the context past the point the agent sums it up", () => {
  assert.equal(startOverDue({ usage: FULL, text: "short" }), false);
  assert.equal(startOverDue({ usage: FULL, text: "x".repeat(40000) }), true, "a long paste does not fit what is left");
  assert.equal(startOverDue({ usage: FULL, text: "look", images: ["/a.png", "/b.png"] }), true, "each image counts as 8k tokens");
  assert.equal(startOverDue({ usage: { ...FULL, totalTokens: 165000 }, text: "ok" }), true);
  assert.equal(startOverDue({ usage: { totalTokens: 181000, maxTokens: 200000 }, text: "ok" }), true, "without a threshold, 90% of the window");
  assert.equal(startOverDue({ usage: FULL, text: "x".repeat(40000), budget: 0 }), false, "turned off");
  assert.equal(startOverDue({ usage: null, text: "x".repeat(40000) }), false, "nothing known about the context yet");
  assert.deepEqual(contextGauge(FULL), { used: 150000, window: 200000, ceiling: 160000 });
  assert.equal(startOverDue({ usage: contextGauge({ ...FULL, totalTokens: 170000 }), text: "ok" }), true, "the gauge kept across a sleep reads the same");
});

test("the extract for a full context says why the session changed and counts the messages it carried", async (t) => {
  const base = await mkdtemp(join(tmpdir(), "hive-start-over-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  const eventsFile = join(base, "events.ndjson");
  const say = (text) => ({ type: "user", subtype: "say", message: { content: [{ type: "text", text }] } });
  const answer = (text) => ({ type: "assistant", message: { content: [{ type: "text", text }] } });
  await writeFile(eventsFile, [say("retry with backoff"), answer("done"), say("now the e-mail sender"), answer("on it")].map((e) => JSON.stringify(e)).join("\n"));
  const context = await prepareContext({ eventsFile, directory: join(base, "full"), source: { cwd: base }, target: { agent: "claude" }, fresh: true, full: true });
  assert.equal(context.carried, 4);
  const extract = await readFile(context.path, "utf8");
  assert.match(extract, /because the context window was full/);
  assert.match(extract, /now the e-mail sender/);
});

function bench({ usage = FULL, busy = false, asleep = false, waitingOn = [] } = {}) {
  const from = driver.indexOf("const startOverExtract");
  const to = driver.indexOf("function pickUpAt(point)", from);
  assert.ok(from > 0 && to > from, "the start-over block is in the driver");
  const calls = { handled: [], emitted: [], persisted: [], picked: [], afresh: 0, prepared: [] };
  const sessionStore = { meta: {}, transferContextText: "old", transferInFlight: true };
  const remembered = new Map([["context", usage]]);
  const make = new Function(
    "process", "startOverBudget", "startOverDue", "contextGauge", "persistSession", "sessionStore", "remembered", "gate", "pendingQuestions", "expecting",
    "prepareContext", "eventsFile", "join", "base", "name", "randomUUID", "cwd", "startAfresh", "pickUpAt", "emit", "handleCommand", "appendChain",
    `let leaving = false; let sessionId = "s-1"; let pendingEdit = null; let sleeping = ${asleep}; ${driver.slice(from, to)}; return { handleWithRoom, keepContextGauge };`
  );
  const built = make(
    { env: {} }, startOverBudget, startOverDue, contextGauge, (patch) => { calls.persisted.push(patch); Object.assign(sessionStore.meta, patch); }, sessionStore, remembered,
    { busy }, new Map(), { waitingOn: () => waitingOn },
    async (asked) => { calls.prepared.push(asked); return { path: "/tmp/ctx.md", history: "/tmp/conversation.md", carried: 42 }; },
    "/tmp/events.ndjson", (...parts) => parts.join("/"), "/base", "chat", () => "id", "/repo",
    () => { calls.afresh += 1; }, (point) => calls.picked.push(point), (event) => calls.emitted.push(event),
    (cmd, reply) => { calls.handled.push(cmd.text); reply({ ok: true }); }, Promise.resolve()
  );
  const say = (cmd) => new Promise((done) => built.handleWithRoom({ type: "say", ...cmd }, done));
  return { ...built, say, calls, sessionStore, remembered };
}

test("a message that does not fit opens a new session with the extract first, then goes whole", async () => {
  const b = bench();
  const long = `apply the same backoff to the e-mail sender ${"x".repeat(40000)}`;
  await b.say({ text: long });
  assert.deepEqual(b.calls.picked, [null], "the session started over");
  assert.equal(b.calls.prepared[0].full, true);
  assert.equal(b.calls.prepared[0].budget, START_OVER_DEFAULT);
  assert.deepEqual(b.calls.emitted.map((e) => [e.subtype, e.auto, e.carried]), [["started_fresh", true, 42]]);
  assert.deepEqual(b.sessionStore.meta.provider_context, { path: "/tmp/ctx.md", history: "/tmp/conversation.md", delivered: false });
  assert.equal(b.sessionStore.transferContextText, undefined, "the next message reads the new extract");
  assert.deepEqual(b.calls.handled, [long], "the message itself is untouched");
  assert.equal(b.remembered.has("context"), false);

  await b.say({ text: "and run the tests" });
  assert.equal(b.calls.picked.length, 1, "the next message has room again");
});

test("starting over waits for a quiet chat, and leaves alone what is not a fresh message", async () => {
  const long = "x".repeat(40000);
  const busy = bench({ busy: true });
  await busy.say({ text: long });
  assert.equal(busy.calls.picked.length, 0, "mid-turn the message queues as before");
  const answering = bench({ waitingOn: ["planner"] });
  await answering.say({ text: long, from: "planner" });
  assert.equal(answering.calls.picked.length, 0, "an answer a chat is waiting for is not a new request");
  const quiet = bench();
  await quiet.say({ text: "short" });
  assert.equal(quiet.calls.picked.length, 0);
  const asleep = bench({ asleep: true });
  await asleep.say({ text: long });
  assert.deepEqual([asleep.calls.afresh, asleep.calls.picked.length], [1, 0], "an asleep chat wakes on the new session");
});

test("two messages sent while the session changes keep their order", async () => {
  const b = bench();
  const first = b.say({ text: "x".repeat(40000) });
  const second = b.say({ text: "second" });
  await Promise.all([first, second]);
  assert.equal(b.calls.handled.length, 2);
  assert.equal(b.calls.handled[1], "second");
  assert.equal(b.calls.picked.length, 1);
});

test("a context read that comes back after the session changed is dropped, so it cannot mark the new session full", () => {
  assert.match(driver, /readers\.context\(\)\.then\(\(data\) => \{ if \(mine === generation\) keepContextGauge\(remember\("context", data\)\); \}\)/);
  const consume = driver.slice(driver.indexOf("async function runConsume(mine = generation)"), driver.indexOf("let startedOver = false;"));
  assert.ok(consume.includes("mine === generation"), "the read is checked against the session it was asked of");
  const pick = driver.slice(driver.indexOf("function openSession("), driver.indexOf("function touch()"));
  assert.match(pick, /generation \+= 1;/, "opening the new session moves the generation on");
});
