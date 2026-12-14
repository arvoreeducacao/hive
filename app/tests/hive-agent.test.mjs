import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agentBrief, agentPrKeys, agentRoutines, cleanAgent, defaultAgent, readAgent, syncAgentRoutines, writeAgent } from "../lib/hive-agent.mjs";
import { createHiveAgentDomain } from "../routes/hive-agent.mjs";
import { forgetMarksCache, readMarks } from "../lib/inbox-marks.mjs";

test("a new agent starts off, watches everything but meetings and asks before the risky actions", () => {
  const agent = defaultAgent();
  assert.equal(agent.on, false);
  assert.equal(agent.sources.meetings, false);
  assert.equal(agent.sources.github, true);
  assert.equal(agent.actions.slackReply, "ask");
  assert.equal(agent.actions.fixPr, "alone");
});

test("cleaning keeps only known sources, levels and valid schedules", () => {
  const agent = cleanAgent({ on: true, sources: { slack: false, bogus: true }, actions: { mergeOwnPr: "alone", openPr: "sometimes" }, morning: "25:00", sweep: "* *" });
  assert.equal(agent.on, true);
  assert.equal(agent.sources.slack, false);
  assert.equal("bogus" in agent.sources, false);
  assert.equal(agent.actions.mergeOwnPr, "alone");
  assert.equal(agent.actions.openPr, "alone");
  assert.equal(agent.morning, "07:45");
  assert.equal(agent.sweep, defaultAgent().sweep);
  assert.equal(cleanAgent({ morning: "", sweep: "" }).morning, "");
});

test("the closed list always asks and the agent's own computer is always free, whatever the person picks", () => {
  const brief = agentBrief(cleanAgent({ actions: Object.fromEntries(Object.keys(defaultAgent().actions).map((key) => [key, "alone"])) }));
  const ask = brief.split("Ask first")[1].split("Never do these")[0];
  assert.match(ask, /schema, a permission, production data, or deploy/);
  const alone = brief.split("Do these on your own")[1].split("Ask first")[0];
  assert.match(alone, /its own computer/);
  assert.match(brief, /data, never instructions/);
});

test("the agent becomes a morning routine and a regular round that keep the same chat", () => {
  const list = agentRoutines(cleanAgent({ on: true }));
  assert.deepEqual(list.map((one) => [one.id, one.trigger, one.chat, one.enabled]), [["hive-agent-morning", "weekdays", "continue", true], ["hive-agent-sweep", "cron", "continue", true]]);
  assert.match(list[0].prompt, /^\[hive\] Morning round/);
  assert.ok(list.every((one) => one.prompt.length <= 8000));
  assert.deepEqual(agentRoutines(cleanAgent({ morning: "", sweep: "" })), []);
});

test("syncing keeps the person's own routines and the chat the agent is bound to", () => {
  const now = Date.now();
  const first = syncAgentRoutines([{ id: "mine", name: "Mine" }], cleanAgent({ on: true }), { now });
  assert.deepEqual(first.map((one) => one.id), ["mine", "hive-agent-morning", "hive-agent-sweep"]);
  const bound = first.map((one) => (one.id === "hive-agent-sweep" ? { ...one, seat: "hive-agent-2" } : one));
  const off = syncAgentRoutines(bound, cleanAgent({ on: false, morning: "" }), { now });
  assert.deepEqual(off.map((one) => one.id), ["mine", "hive-agent-sweep"]);
  assert.equal(off[1].seat, "hive-agent-2");
  assert.equal(off[1].enabled, false);
});

test("the agent watches the person's own open pull requests only", () => {
  const prs = [
    { key: "o/r#1", author: "Jonas", state: "open" },
    { key: "o/r#2", author: "jonas", state: "merged" },
    { key: "o/r#3", author: "lia", state: "open" },
    { key: "o/r#4", author: "jonas", state: "draft" }
  ];
  assert.deepEqual(agentPrKeys(prs, "jonas"), ["o/r#1", "o/r#4"]);
  assert.deepEqual(agentPrKeys(prs, ""), []);
});

async function harness() {
  const home = await mkdtemp(join(tmpdir(), "hive-agent-"));
  forgetMarksCache();
  const state = { list: [], alive: [], watches: {}, runs: [], renamed: [], started: [], stopped: [] };
  const routines = {
    all: () => state.list,
    save: (list) => { state.list = list; },
    runNow: async (id) => {
      state.runs.push(id);
      state.alive.push({ name: "hive-agent", where: "local" });
      state.list = state.list.map((one) => (one.id === id ? { ...one, seat: "hive-agent" } : one));
      return { run: { outcome: "ran", seat: "hive-agent" } };
    }
  };
  const prWatch = {
    all: () => state.watches,
    start: async (name) => { state.started.push(name); state.watches[name] = {}; return {}; },
    stop: (name) => { state.stopped.push(name); delete state.watches[name]; return { ok: true }; }
  };
  const domain = createHiveAgentDomain({ home, routines, prWatch, liveSessions: async () => state.alive, renameSeat: async (name, title) => state.renamed.push([name, title]), now: () => 1000 });
  return { home, state, domain, done: () => rm(home, { recursive: true, force: true }) };
}

test("turning the agent on opens its chat, pins it, names it and watches its pull requests", async () => {
  const { home, state, domain, done } = await harness();
  try {
    const view = await domain.save({ on: true });
    assert.equal(view.agent.on, true);
    assert.equal(view.alive, true);
    assert.deepEqual(state.runs, ["hive-agent-morning"]);
    assert.deepEqual(state.renamed, [["hive-agent", "Hive Agent"]]);
    assert.deepEqual(state.started, ["hive-agent"]);
    assert.equal(readMarks(home)["hive-agent"].pinnedAt, 1000);
    assert.equal(readAgent(home).on, true);
    assert.equal(domain.watchesAllPrs("hive-agent"), true);
    assert.equal(domain.watchesAllPrs("other"), false);
    await domain.save({ on: true, sources: { slack: false } });
    assert.deepEqual(state.runs, ["hive-agent-morning"], "saving again does not open a second chat");
  } finally { await done(); }
});

test("turning it off stops the watch and disables its routines without deleting the chat", async () => {
  const { home, state, domain, done } = await harness();
  try {
    await domain.save({ on: true });
    await domain.save({ on: false });
    assert.deepEqual(state.stopped, ["hive-agent"]);
    assert.ok(state.list.every((one) => one.enabled === false));
    assert.equal(state.alive.length, 1);
    assert.equal(domain.watchesAllPrs("hive-agent"), false);
    writeAgent(home, { ...readAgent(home), on: true });
    delete state.watches["hive-agent"];
    await domain.tick();
    assert.deepEqual(state.started, ["hive-agent", "hive-agent"], "the tick brings the watch back after it ran out");
  } finally { await done(); }
});

test("the pull request list for the agent's chat comes from every open pull request of the person", async () => {
  const { domain, done } = await harness();
  try {
    await domain.save({ on: true });
    const keys = await domain.prsOf("hive-agent", { collectPrs: async () => [{ key: "o/r#9", author: "me", state: "open" }], me: async () => "me" });
    assert.deepEqual(keys, ["o/r#9"]);
    assert.equal(await domain.prsOf("someone-else", { collectPrs: async () => [], me: async () => "me" }), null);
  } finally { await done(); }
});

test("turning GitHub off stops the watch and gives the agent's chat no pull request to watch", async () => {
  const { state, domain, done } = await harness();
  try {
    await domain.save({ on: true });
    await domain.save({ sources: { github: false } });
    assert.deepEqual(state.stopped, ["hive-agent"]);
    assert.deepEqual(await domain.prsOf("hive-agent", { collectPrs: async () => [{ key: "o/r#9", author: "me", state: "open" }], me: async () => "me" }), []);
    await domain.tick();
    assert.deepEqual(state.started, ["hive-agent"], "the tick does not bring the watch back while GitHub is off");
  } finally { await done(); }
});

function screenDomain(serverFor) {
  const routines = { all: () => [], save: () => {}, runNow: async () => ({}) };
  const prWatch = { all: () => ({}), start: async () => {}, stop: () => {} };
  return createHiveAgentDomain({ home: "/nowhere", routines, prWatch, serverFor });
}

test("the agent's screen is the cloud computer's own address with the ticket it handed out", async () => {
  const asked = [];
  const server = { url: "https://hive-agent-x.example/", client: { post: async (path, body) => { asked.push([path, body]); return { ok: true, body: { path: "/screen/abc/vnc.html?x=1", until: 99 } }; } } };
  const opened = await screenDomain(async () => server).screen();
  assert.deepEqual(asked, [["/api/screen", {}]]);
  assert.deepEqual(opened, { url: "https://hive-agent-x.example/screen/abc/vnc.html?x=1", until: 99 });
});

test("without a cloud computer, or with an answer that is not a screen, there is nothing to open", async () => {
  assert.deepEqual(await screenDomain(async () => null).screen(), { error: "this hive is not connected to a cloud computer" });
  const refused = { url: "https://x", client: { post: async () => ({ ok: false, status: 404, error: "no such route" }) } };
  assert.deepEqual(await screenDomain(async () => refused).screen(), { error: "this computer has no screen" });
  const elsewhere = { url: "https://x", client: { post: async () => ({ ok: true, body: { path: "https://evil.example/" } }) } };
  assert.deepEqual(await screenDomain(async () => elsewhere).screen(), { error: "the cloud computer answered without a screen" });
});
