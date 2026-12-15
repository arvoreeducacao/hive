import { test } from "node:test";
import assert from "node:assert/strict";
import { CHAT_COMPLETIONS_URL, DECISIONS_URL, JEV_MODEL, MISSION_QUESTION, STEER_QUESTION, TURN_QUESTION, ROUTER_DEFAULTS, askJev, cleanRouter, effortCommand, formatSteerInput, hiveNotice, probabilityOf, routeSpawn, routeSteer, routeSubagent, routeTurn, routerFrom, routineReply } from "../engine/routing.mjs";

const says = (name, probability) => async ({ questions }) => ({ answers: [{ type: "predicate", name: questions[0].name === name ? name : questions[0].name, probability }] });
const fails = (error) => async () => ({ error });
const never = async () => { throw new Error("the decision model was asked when it should not be"); };

test("a spawn goes on Sonnet only when the decision model is at least 0.6 sure the mission is routine", async () => {
  const routine = await routeSpawn({ mission: "Rename the field fooBar to foo_bar in app/lib/x.mjs and run its test.", key: "k", ask: says("routineMission", 0.86) });
  assert.equal(routine.model, "sonnet");
  assert.equal(routine.source, "router");
  assert.equal(routine.probability, 0.86);
  assert.equal((await routeSpawn({ mission: "Fix the flaky login.", key: "k", ask: says("routineMission", 0.6) })).model, "sonnet");
  const close = await routeSpawn({ mission: "Fix the flaky login.", key: "k", ask: says("routineMission", 0.59) });
  assert.equal(close.model, "", "below 0.6 the account default (Opus) stays");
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

test("every router value comes from the person's setting, then the team's hive.json, then the built-in default, and says which", () => {
  const plain = routerFrom({});
  assert.deepEqual([plain.model, plain.certainty, plain.effort], [ROUTER_DEFAULTS.model, ROUTER_DEFAULTS.certainty, ROUTER_DEFAULTS.effort]);
  assert.deepEqual(ROUTER_DEFAULTS, {
    model: { routine: "sonnet", other: "default", readOnly: "haiku", writes: "sonnet", steer: JEV_MODEL },
    certainty: { routine: 60, hard: 80, readOnly: 80, steer: 75 },
    effort: { light: "medium", regular: "high", hard: "xhigh" },
  });
  assert.equal(plain.from.certainty.routine, "default");
  const team = { certainty: { routine: 70, readOnly: 90 }, model: { readOnly: "claude-haiku-5-5" }, effort: { hard: "max" } };
  const mixed = routerFrom({ router: { certainty: { routine: 55 }, effort: { regular: "medium" } } }, { team });
  assert.deepEqual(mixed.certainty, { routine: 55, hard: 80, readOnly: 90, steer: 75 });
  assert.deepEqual(mixed.from.certainty, { routine: "you", hard: "default", readOnly: "team", steer: "default" });
  assert.deepEqual(mixed.effort, { light: "medium", regular: "medium", hard: "max" });
  assert.deepEqual(mixed.from.effort, { light: "default", regular: "you", hard: "team" });
  assert.equal(mixed.model.readOnly, "claude-haiku-5-5");
  assert.equal(mixed.from.model.readOnly, "team");
  const wrong = routerFrom({ router: { certainty: { routine: 30 }, effort: { light: "turbo" }, model: { routine: "../x" } } }, { team: { certainty: { routine: 120 } } });
  assert.deepEqual([wrong.certainty.routine, wrong.effort.light, wrong.model.routine], [60, "medium", "sonnet"], "values out of shape fall through to the default");
});

test("a router value out of shape is reported, and an empty one means take the next level", () => {
  const problems = [];
  assert.deepEqual(cleanRouter({ certainty: { routine: 65, hard: "" }, model: { other: null, routine: "opus" } }, "config", problems), { certainty: { routine: 65 }, model: { routine: "opus" } });
  assert.deepEqual(problems, []);
  cleanRouter({ certainty: { routine: 40, turbo: 70 }, effort: { light: "huge" }, speed: {} }, "config", problems);
  assert.equal(problems.length, 4);
  const inherited = [];
  assert.deepEqual(cleanRouter({ constructor: { a: 1 }, model: { toString: "opus", hasOwnProperty: "x" } }, "config", inherited), {});
  assert.equal(inherited.length, 3, "names every object inherits are not router settings");
  assert.deepEqual(cleanRouter({ model: { readOnly: "us.anthropic.claude-haiku-5-5-v1:0", writes: "anthropic/claude-sonnet-5-5" } }, "config", []), { model: { readOnly: "us.anthropic.claude-haiku-5-5-v1:0", writes: "anthropic/claude-sonnet-5-5" } });
});

test("the router handed in picks every model and effort", async () => {
  const router = routerFrom({ router: { certainty: { routine: 70, hard: 60, readOnly: 60 }, model: { routine: "claude-sonnet-5-5", other: "opus", readOnly: "claude-haiku-5-5", writes: "opus" }, effort: { light: "low", regular: "medium", hard: "max" } } });
  assert.equal((await routeSpawn({ mission: "Rename a field.", key: "k", ask: says("routineMission", 0.65), router })).model, "opus");
  assert.equal((await routeSpawn({ mission: "Rename a field.", key: "k", ask: says("routineMission", 0.75), router })).model, "claude-sonnet-5-5");
  assert.equal((await routeSpawn({ mission: "Rename a field.", key: "k", ask: says("routineMission", 0.5) })).model, "", "the account's own model stays by default");
  assert.equal((await routeTurn({ text: "Plan the new billing service across api and web.", key: "k", ask: says("hardTask", 0.65), router })).effort, "max");
  assert.equal((await routeTurn({ text: "Rename it.", key: "k", ask: says("hardTask", 0.1), router })).effort, "medium");
  assert.equal((await routeTurn({ text: "ok", router })).effort, "low");
  assert.equal((await routeTurn({ text: "Plan the new billing service across api and web.", key: "k", ask: says("hardTask", 0.65) })).effort, "high");
  assert.equal((await routeSubagent({ input: { subagent_type: "general-purpose", prompt: "List the files that import foo." }, key: "k", ask: says("readOnlyTask", 0.65), router })).model, "claude-haiku-5-5");
  assert.equal((await routeSubagent({ input: { subagent_type: "general-purpose", prompt: "Edit foo." }, key: "k", ask: says("readOnlyTask", 0.1), router })).model, "opus");
  assert.equal((await routeSubagent({ input: { subagent_type: "explore", prompt: "Find foo." }, router })).model, "claude-haiku-5-5");
  assert.equal((await routeSubagent({ input: { subagent_type: "general-purpose", prompt: "List the files that import foo." }, key: "k", ask: says("readOnlyTask", 0.65) })).model, "sonnet");
});

test("routeSteer steers only when Jev is sure the queued message fits the active turn", async () => {
  const ctx = "Task: Fix the badge alignment on the card\n\nRecent steps:\n- Edit app/assets/composer.css";
  const steered = await routeSteer({ text: "it looks like there are 2 icons overlapping here", images: 1, context: ctx, key: "k", ask: says("steerCurrentTurn", 0.89) });
  assert.equal(steered.steer, true);
  assert.equal(steered.action, "steer");
  assert.equal(steered.source, "router");
  assert.equal(steered.probability, 0.89);

  const queued = await routeSteer({ text: "after that, open the pull request", context: ctx, key: "k", ask: says("steerCurrentTurn", 0.21) });
  assert.equal(queued.steer, false);
  assert.equal(queued.action, "queue");
  assert.equal(queued.source, "router");

  const custom = routerFrom({ router: { certainty: { steer: 60 } } });
  const lower = await routeSteer({ text: "also check dark mode", context: ctx, key: "k", ask: says("steerCurrentTurn", 0.65), router: custom });
  assert.equal(lower.steer, true);
});

test("routeSteer skips Jev for commands, notices, short acks, missing context, and routing off", async () => {
  const ctx = "Task: Refactor queue";
  assert.equal((await routeSteer({ text: "fix it", context: ctx, on: false, key: "k", ask: never })).source, "off");
  assert.equal((await routeSteer({ text: "/compact", context: ctx, key: "k", ask: never })).source, "rule");
  assert.equal((await routeSteer({ text: "[hive] message from crm", context: ctx, key: "k", ask: never })).source, "rule");
  assert.equal((await routeSteer({ text: "ok", context: ctx, key: "k", ask: never })).source, "rule");
  assert.equal((await routeSteer({ text: "[Image #1]", images: 1, context: ctx, key: "k", ask: never })).source, "rule");
  assert.equal((await routeSteer({ text: "(image)", images: 1, context: ctx, key: "k", ask: never })).source, "rule");
  assert.equal((await routeSteer({ text: "", images: 1, context: ctx, key: "k", ask: never })).source, "rule");
  assert.equal((await routeSteer({ text: "fix it", context: "", key: "k", ask: never })).source, "skipped");
  assert.equal((await routeSteer({ text: "fix it", context: ctx, key: "k", ask: fails("timeout") })).source, "fallback");
  assert.equal((await routeSteer({ text: "fix it", context: ctx, key: "k", ask: fails("timeout") })).steer, false);
});

test("formatSteerInput clips long context and includes image count cleanly", () => {
  const input = formatSteerInput({ text: "looks like 2 buttons here", images: 2, context: "x".repeat(5000) });
  assert.ok(input.length <= 3200);
  assert.match(input, /\[Attached 2 images\]/);
  assert.match(input, /looks like 2 buttons here/);
  assert.equal(STEER_QUESTION.name, "steerCurrentTurn");
});

test("routeSteer can be turned off or pointed at another AI Gateway model", async () => {
  const ctx = "Task: Adjust queue styles";
  const off = routerFrom({ router: { model: { steer: "off" } } });
  const disabled = await routeSteer({ text: "looks like 2 icons here", context: ctx, key: "k", ask: never, router: off });
  assert.equal(disabled.steer, false);
  assert.equal(disabled.source, "off");
  assert.equal(disabled.model, "off");

  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"answer": true, "probability": 0.88}' } }] }) };
  };
  const custom = routerFrom({ router: { model: { steer: "google/gemini-2.5-flash-lite" } } });
  const said = await routeSteer({
    text: "actually keep the dashed border",
    context: ctx,
    key: "secret",
    router: custom,
    ask: (asked) => askJev({ ...asked, fetchImpl }),
  });
  assert.equal(said.steer, true);
  assert.equal(said.model, "google/gemini-2.5-flash-lite");
  assert.equal(said.probability, 0.88);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, CHAT_COMPLETIONS_URL);
  assert.equal(calls[0].body.model, "google/gemini-2.5-flash-lite");
});
