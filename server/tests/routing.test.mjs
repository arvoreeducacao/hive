import { test } from "node:test";
import assert from "node:assert/strict";
import { DECISIONS_URL, JEV_MODEL, MISSION_QUESTION, TURN_QUESTION, askJev, effortCommand, hiveNotice, probabilityOf, routeSpawn, routeSubagent, routeTurn, routineReply } from "../engine/routing.mjs";

const says = (name, probability) => async ({ questions }) => ({ answers: [{ type: "predicate", name: questions[0].name === name ? name : questions[0].name, probability }] });
const fails = (error) => async () => ({ error });
const never = async () => { throw new Error("the decision model was asked when it should not be"); };

test("a spawn goes on Sonnet only when the decision model is at least 0.8 sure the mission is routine", async () => {
  const routine = await routeSpawn({ mission: "Rename the field fooBar to foo_bar in app/lib/x.mjs and run its test.", key: "k", ask: says("routineMission", 0.86) });
  assert.equal(routine.model, "sonnet");
  assert.equal(routine.source, "router");
  assert.equal(routine.probability, 0.86);
  const close = await routeSpawn({ mission: "Fix the flaky login.", key: "k", ask: says("routineMission", 0.79) });
  assert.equal(close.model, "", "below 0.8 the account default (Opus) stays");
  assert.equal(close.source, "router");
});

test("the opener's model always wins and the decision model is not asked", async () => {
  const said = await routeSpawn({ mission: "anything", model: "opus", key: "k", ask: never });
  assert.deepEqual([said.model, said.source], ["opus", "opener"]);
});

test("a spawn never lands on Haiku, whatever the decision model says", async () => {
  const said = await routeSpawn({ mission: "Look up one row.", key: "k", ask: says("routineMission", 1) });
  assert.equal(said.model, "sonnet");
});

test("no key, a timeout, an error, routing off or another agent all keep today's model", async () => {
  for (const ask of [fails("no key"), fails("timeout"), fails("HTTP 500"), async () => ({ answers: [] })]) {
    const said = await routeSpawn({ mission: "Run the script.", key: "k", ask });
    assert.equal(said.model, "");
    assert.equal(said.source, "fallback");
  }
  assert.equal((await routeSpawn({ mission: "Run the script.", on: false, ask: never })).source, "off");
  assert.equal((await routeSpawn({ mission: "Run the script.", agent: "codex", ask: never })).source, "skipped");
});

test("notices, messages from other chats and short replies run on medium without asking anyone", async () => {
  for (const text of ["[hive] message from seat crm (local). Answer it by name.\n\ndone", "(the hive, for x: finished and sent you nothing itself)", "ok", "Segue", "pode ir", "status?", "e aí?", "👍", "ok, segue", "beleza, pode ir"]) {
    const said = await routeTurn({ text, key: "k", ask: never });
    assert.equal(said.effort, "medium", text);
    assert.equal(said.source, "rule");
  }
});

test("a person's turn is high by default and xhigh only when the decision model is sure it is hard", async () => {
  assert.equal((await routeTurn({ text: "Add a column to the table view.", key: "k", ask: says("hardTask", 0.3) })).effort, "high");
  assert.equal((await routeTurn({ text: "Plan the migration across api and front.", key: "k", ask: says("hardTask", 0.92) })).effort, "xhigh");
  assert.equal((await routeTurn({ text: "Maybe hard?", key: "k", ask: says("hardTask", 0.6) })).effort, "high", "in doubt, high");
});

test("a mission is judged even when it starts like a notice, as a race does", async () => {
  const said = await routeTurn({ text: "[hive] race: you are chat 1 of 2 on the same mission.\n\nDesign the new board.", mission: true, key: "k", ask: says("hardTask", 0.9) });
  assert.equal(said.effort, "xhigh");
  assert.equal(hiveNotice("[hive] race: you are chat 1 of 2"), false);
});

test("a pinned chat, routing off, a command or a silent decision model leave the effort as it is", async () => {
  assert.deepEqual([(await routeTurn({ text: "ok", pinned: true, ask: never })).source], ["pinned"]);
  assert.equal((await routeTurn({ text: "ok", on: false, ask: never })).source, "off");
  assert.equal((await routeTurn({ text: "/compact", ask: never })).source, "skipped");
  const silent = await routeTurn({ text: "Write the RFC.", key: "k", ask: fails("timeout") });
  assert.deepEqual([silent.effort, silent.source], ["", "fallback"]);
});

test("subagents: the caller's model wins, explore goes to Haiku, read tasks to Haiku, the rest to Sonnet", async () => {
  assert.equal((await routeSubagent({ input: { model: "opus", subagent_type: "general-purpose" }, ask: never })).model, "");
  assert.equal((await routeSubagent({ input: { subagent_type: "Explore", prompt: "find x" }, ask: never })).model, "haiku");
  assert.equal((await routeSubagent({ input: { subagent_type: "general-purpose", prompt: "find where x is defined" }, key: "k", ask: says("readOnlyTask", 0.9) })).model, "haiku");
  assert.equal((await routeSubagent({ input: { subagent_type: "general-purpose", prompt: "edit the file" }, key: "k", ask: says("readOnlyTask", 0.2) })).model, "sonnet");
  assert.equal((await routeSubagent({ input: { subagent_type: "general-purpose", prompt: "edit" }, key: "", ask: fails("no key") })).model, "sonnet");
});

test("subagents: a fork, an agent whose definition names a model, or routing off are left alone", async () => {
  assert.equal((await routeSubagent({ input: { subagent_type: "fork" }, ask: never })).model, "");
  assert.equal((await routeSubagent({ input: { subagent_type: "design-review" }, agents: [{ name: "design-review", model: "opus" }], ask: never })).source, "definition");
  assert.equal((await routeSubagent({ input: { subagent_type: "helper" }, agents: [{ name: "helper", model: "inherit" }], key: "k", ask: says("readOnlyTask", 0.1) })).model, "sonnet");
  assert.equal((await routeSubagent({ input: { subagent_type: "Explore" }, on: false, ask: never })).model, "");
});

test("Jev is asked on the decisions endpoint with the predicate, and its answer is read by name", async () => {
  let seen = null;
  const fetchImpl = async (url, init) => {
    seen = { url, init, body: JSON.parse(init.body) };
    return { ok: true, json: async () => ({ answers: [{ type: "predicate", name: "hardTask", probability: 0.7 }] }) };
  };
  const said = await askJev({ key: "secret", input: "x".repeat(10000), questions: [TURN_QUESTION], fetchImpl });
  assert.equal(seen.url, DECISIONS_URL);
  assert.equal(seen.init.headers.authorization, "Bearer secret");
  assert.equal(seen.body.model, JEV_MODEL);
  assert.equal(seen.body.input.length, 6000);
  assert.equal(seen.body.questions[0].type, "predicate");
  assert.ok(seen.init.signal, "the call carries its own timeout");
  assert.equal(probabilityOf(said.answers, "hardTask"), 0.7);
  assert.equal(probabilityOf([{ type: "refusal", name: "hardTask" }], "hardTask"), null);
});

test("Jev failures come back as an error, never as a throw", async () => {
  assert.deepEqual(await askJev({ key: "", input: "x", questions: [MISSION_QUESTION] }), { error: "no key" });
  assert.deepEqual(await askJev({ key: "k", input: "x", questions: [MISSION_QUESTION], fetchImpl: async () => ({ ok: false, status: 429 }) }), { error: "HTTP 429" });
  const timeout = Object.assign(new Error("slow"), { name: "TimeoutError" });
  assert.deepEqual(await askJev({ key: "k", input: "x", questions: [MISSION_QUESTION], fetchImpl: async () => { throw timeout; } }), { error: "timeout" });
  const hold = setTimeout(() => {}, 1000);
  const slow = await askJev({ key: "k", input: "x", questions: [MISSION_QUESTION], timeoutMs: 20, fetchImpl: (url, init) => new Promise((resolve, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason))) });
  clearTimeout(hold);
  assert.equal(slow.error, "timeout");
});

test("only a short routine line counts as routine, and only /effort pins", () => {
  assert.equal(routineReply("ok, mas antes troca o nome da tabela e roda os testes de novo por favor"), false);
  assert.equal(routineReply("Faz o deploy"), false);
  assert.equal(routineReply(""), false);
  assert.equal(effortCommand("/effort high"), true);
  assert.equal(effortCommand("/effort"), true);
  assert.equal(effortCommand("/efforts"), false);
  assert.equal(effortCommand("please /effort"), false);
});
