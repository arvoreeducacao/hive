import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { claudeOptions, preambleFor } from "../engine/claude-options.mjs";
import { configFaces, misfitOf, shapeOf } from "../engine/spare-fit.mjs";
import { callbacksBoundLater, holdSpare, takeSpare, wearSpare } from "../engine/warm-session.mjs";
import { nameOnTheWay } from "../engine/seat-name.mjs";
import { namelessPreamble, seatPreamble } from "../engine/protocol.mjs";
import { spareCommand, spareTitle } from "../engine/seat-command.mjs";
import { parseRows, seatsWithADriver } from "../engine/leftovers.mjs";

const cwd = "/nowhere/hub";
const callbacks = { canUseTool: async () => "tool", promptSubmitted: async () => "note", routeSubagent: async () => "agent", toolDone: async () => "done" };
const launch = (over = {}) => claudeOptions({ cwd, side: "local", nameless: true, model: "opus", effortLevel: "high", sessionId: "11111111-1111-4111-8111-111111111111", ...callbacks, ...over });
const faces = { settings: { "/s.json": "1:2" }, servers: [null], claude: "2.1.358" };

function bench({ options = launch(), fails = "", errors = {}, hangs = false, warming } = {}) {
  const log = [];
  const read = [];
  const session = {
    applyFlagSettings: async (flags) => { log.push(["flags", flags]); if (fails === "flags") throw new Error("refused"); if (hangs) await new Promise(() => {}); },
    setMcpServers: async (servers) => { log.push(["servers", Object.keys(servers)]); return { errors }; },
    setModel: async (model) => { log.push(["model", model]); },
    close: () => log.push(["session closed"]),
  };
  const warm = {
    close: () => log.push(["warm closed"]),
    query: (input) => {
      session.reading = (async () => { for await (const message of input) { log.push(["said", message]); read.push(message); } })();
      return session;
    },
  };
  const later = callbacksBoundLater();
  return { log, read, session, later, spare: { startedAt: Date.now(), options, faces, bind: later.bind, warming: warming || Promise.resolve(warm) } };
}

async function* once(message) { yield message; }

const env = { HIVE_SEAT: "the-seat", CLAUDE_ENV_FILE: "/state/shell-env/the-seat.sh" };

test("the first message lands on the spare only after it took the identity of the chat", async () => {
  const b = bench();
  const options = launch({ name: "the-seat", mcpServers: { hive: { type: "http", url: "u", headers: { "X-Hive-Seat": "the-seat" } } } });
  const worn = await wearSpare({ spare: b.spare, options, faces, env, callbacks, input: once("hello") });
  await b.session.reading;
  assert.equal(worn.session, b.session);
  assert.deepEqual(b.log.map(([what]) => what), ["flags", "servers", "said"]);
  assert.deepEqual(b.log[0][1], { env }, "an effort that already matches is not asked again");
  assert.deepEqual(b.log[1][1], ["hive"]);
  assert.equal(await b.later.canUseTool(), "tool");
  assert.equal(await b.later.promptSubmitted(), "note");
});

test("a model, an effort or a speed picked after the spare started is put on it", async () => {
  const b = bench();
  await wearSpare({ spare: b.spare, options: launch({ model: "sonnet", effortLevel: "low", fastMode: true }), faces, env, callbacks, input: once("x") });
  assert.deepEqual(b.log.find(([what]) => what === "flags")[1], { env, effortLevel: "low", fastMode: true });
  assert.deepEqual(b.log.find(([what]) => what === "model"), ["model", "sonnet"]);
  const back = bench();
  await wearSpare({ spare: back.spare, options: launch({ model: "", effortLevel: "" }), faces, env, callbacks, input: once("x") });
  assert.equal(back.log.find(([what]) => what === "flags")[1].effortLevel, null);
  assert.deepEqual(back.log.find(([what]) => what === "model"), ["model", undefined]);
});

test("anything the claim cannot change refuses the spare, by name, and nothing is said to it", async () => {
  for (const [what, options, seen] of [
    ["cwd", launch({ cwd: "/nowhere/else" }), faces],
    ["systemPrompt", launch({ nameless: false, name: "the-seat" }), faces],
    ["settings", launch({ codeMode: true }), faces],
    ["extraArgs", launch({ autocompactAsked: "200k" }), faces],
    ["pathToClaudeCodeExecutable", launch({ claudePath: "/other/claude" }), faces],
    ["mcpServers", launch({ mcpServers: { metabase: { type: "http", url: "u" } } }), faces],
    ["resume", launch({ resumeId: "22222222-2222-4222-8222-222222222222" }), faces],
    ["env", { ...launch(), env: { ANTHROPIC_API_KEY: "x" } }, faces],
    ["claude", launch(), { ...faces, claude: "2.1.359" }],
    ["settings", launch(), { ...faces, settings: { "/s.json": "9:2" } }],
    ["servers", launch(), { ...faces, servers: [{ leaf: { command: "x" } }] }],
  ]) {
    const b = bench();
    const worn = await wearSpare({ spare: b.spare, options, faces: seen, env, callbacks, input: once("hello") });
    await new Promise((done) => setImmediate(done));
    assert.equal(worn.session, null, what);
    assert.equal(worn.reason, seen === faces ? `it was started with another ${what}` : `its ${what} changed after it started`);
    assert.deepEqual(b.log, [["warm closed"]], what);
  }
});

test("a spare that fails, hangs or never finished starting gives the message back untouched", async () => {
  for (const b of [bench({ fails: "flags" }), bench({ hangs: true }), bench({ errors: { hive: "refused" } })]) {
    const input = once("hello");
    const worn = await wearSpare({ spare: b.spare, options: launch(), faces, env, callbacks, input, wearingMs: 20 });
    await b.session.reading;
    assert.equal(worn.session, null);
    assert.ok(worn.reason);
    assert.deepEqual(b.read, []);
    assert.ok(b.log.some(([what]) => what === "session closed"));
    assert.equal((await input.next()).value, "hello", "the normal road still has the first message to say");
  }
  const stuck = bench({ warming: new Promise(() => {}) });
  assert.match((await wearSpare({ spare: stuck.spare, options: launch(), faces, env, callbacks, input: once("x"), warmingMs: 10 })).reason, /still starting/);
  const broken = bench({ warming: Promise.reject(new Error("no claude here")) });
  assert.match((await wearSpare({ spare: broken.spare, options: launch(), faces, env, callbacks, input: once("x") })).reason, /no claude here/);
});

test("only what the claim puts on is left out of the comparison", () => {
  assert.equal(misfitOf(shapeOf(launch()), shapeOf(launch({ name: "a", model: "haiku", effortLevel: "", fastMode: true, sessionId: "" }))), "");
  assert.equal(misfitOf({ a: { x: 1, y: 2 } }, { a: { y: 2, x: 1 } }), "");
  assert.equal(misfitOf({ a: 1 }, { a: 1, b: undefined }), "");
  assert.equal(misfitOf({ a: 1 }, { a: 1, b: 2 }), "b");
});

test("a settings file, a server list or a hub file that changed shows on what the spare remembers", () => {
  const dir = mkdtempSync(join(tmpdir(), "hive-faces-"));
  try {
    mkdirSync(join(dir, "login"));
    mkdirSync(join(dir, "hub", ".claude"), { recursive: true });
    const look = () => configFaces({ configDir: join(dir, "login"), cwd: join(dir, "hub"), hub: join(dir, "hub") });
    const settle = (file, text) => writeFileSync(join(dir, file), text);
    let before = look();
    for (const [file, text] of [["login/settings.json", "{}"], ["hub/.claude/settings.json", "{ }"], ["hub/.mcp.json", "{  }"], ["login/.claude.json", JSON.stringify({ mcpServers: { a: { command: "x" } } })]]) {
      assert.equal(misfitOf(before, look()), "");
      settle(file, text);
      const after = look();
      assert.equal(misfitOf(before, after), file.endsWith(".claude.json") ? "servers" : "settings", file);
      before = after;
    }
    settle("login/.claude.json", JSON.stringify({ mcpServers: { a: { command: "x" } }, numStartups: 9 }));
    assert.equal(misfitOf(before, look()), "", "Claude Code writes that file all day long");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the opening instruction of a spare names nobody, and the name arrives once with the first message", () => {
  assert.equal(preambleFor({ side: "local", nameless: true }), namelessPreamble("local"));
  assert.equal(preambleFor({ name: "a", side: "local" }), seatPreamble("a", "local"));
  const kept = [];
  const own = nameOnTheWay({ name: "the-seat", nameless: true, keep: (told) => kept.push(told) });
  assert.match(own.note(), /You are seat `the-seat`/);
  assert.equal(own.note(), "");
  own.forgotten();
  assert.match(own.note(), /the-seat/, "a summary may drop the name, so it is said again");
  assert.deepEqual(kept, ["the-seat", "", "the-seat"]);
  assert.equal(nameOnTheWay({ name: "the-seat", nameless: true, told: "the-seat" }).note(), "", "a chat that wakes up already knows");
  assert.match(nameOnTheWay({ name: "new-name", nameless: true, told: "the-seat" }).note(), /new-name/);
  assert.equal(nameOnTheWay({ name: "the-seat" }).note(), "", "a chat born on the normal road reads its name in the instruction");
});

test("before the claim no tool runs and no hook answers", async () => {
  const later = callbacksBoundLater();
  assert.equal((await later.canUseTool()).behavior, "deny");
  assert.deepEqual(await later.promptSubmitted(), {});
  assert.deepEqual(await later.turnStopping(), {});
});

test("a held spare is handed over once", () => {
  assert.equal(takeSpare(), null);
  const one = {};
  holdSpare(one);
  assert.equal(takeSpare(), one);
  assert.equal(takeSpare(), null);
});

test("a parked spare belongs to no chat, and once claimed the process table finds it by the chat's name", () => {
  const command = spareCommand({ hub: "/hub", spare: "/app/server/engine/spare.mjs", id: "ab12", sessionId: "s", idleMs: 1000, owner: 4321, model: "opus", effort: "high", fast: true, compactAt: "200k", stateDir: "/home/.hive", accountDir: "/home/.hive/accounts/work" });
  assert.doesNotMatch(command, /HIVE_SEAT/);
  assert.match(command, /CLAUDE_CONFIG_DIR=/);
  assert.match(command, / --owner 4321 /, "it has to know which Hive it leaves with");
  assert.equal(seatsWithADriver(parseRows(`10 01:00 0:01 ${command}`)).size, 0);
  const title = spareTitle({ driver: "/app/server/engine/driver.mjs", name: "a-chat-with-a-long-name-of-its-own-here", stateDir: "/home/.hive" });
  assert.ok(title.length <= command.slice(command.indexOf("node ")).length, "the title is cut at the length of the first command line");
  const [row] = parseRows(`10 01:00 0:01 ${title}`);
  assert.equal(row.seat, "a-chat-with-a-long-name-of-its-own-here");
  assert.equal(row.hive, "/home/.hive");
  assert.ok(seatsWithADriver([{ command: title }]).has(row.seat));
});
