import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BINARY, SLASH_COMMANDS, LOGIN_HINT, PROGRESS_PROMPT, acpArgs, needsLogin, loginTrouble, initializeParams, mcpServersFor,
  newSessionParams, loadSessionParams, setModelParams, setModelConfigParams, modelOption, setEffortParams, currentEffort,
  modelsFromSession, currentModel, canCompact, autocompactVerdict, addPromptUsage, normalizeAgyMcpTool, newSessionContext, flushPending, translate,
  finishTurn, contextUsage, resumeFellThrough, stderrTrouble, MCP_SIGN_IN_HINT, glogTime, mcpTroubleFromLog, readAgyTrouble, readAgyCatalog, mcpStatusFromAgy,
} from "../engine/antigravity-acp.mjs";
import { seatSockPath } from "../engine/paths.mjs";
import { driverFileFor, agentOf } from "../sessions.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const S = "58a75d0d-8fdd-436b-8f4b-b2eb63f6b6d2";
const update = (u) => ({ method: "session/update", params: { sessionId: S, update: u } });
const feed = (ctx, updates, opts) => updates.flatMap((u) => translate(update(u), ctx, opts));

const OPENED = {
  sessionId: S,
  models: {
    availableModels: [
      { modelId: "gemini-4-neon-high", name: "Gemini 4 Neon (High)" },
      { modelId: "gemini-4-carbon-low", name: "Gemini 4 Carbon (Low)" },
      { modelId: "gemini-pro-orchestrator-neon", name: "Orchestrator (Neon)" },
      { modelId: "" },
    ],
    currentModelId: "gemini-4-neon-high",
  },
  configOptions: [
    {
      id: "thought_level",
      name: "Thinking Level",
      category: "thought_level",
      type: "select",
      currentValue: "high",
      options: [
        { value: "low", name: "Low" },
        { value: "medium", name: "Medium" },
        { value: "high", name: "High" },
        { value: "xhigh", name: "Extra" },
      ],
    },
  ],
};

test("antigravity acp: server is agy acp --dangerously-skip-permissions with full slash commands", () => {
  assert.equal(BINARY, "agy");
  assert.deepEqual(acpArgs(), ["acp", "--dangerously-skip-permissions"]);
  assert.deepEqual(initializeParams().clientCapabilities, {});
  assert.deepEqual(SLASH_COMMANDS, ["model", "effort", "compact", "mcp", "context"]);
  assert.equal(agentOf("antigravity"), "antigravity");
  assert.equal(driverFileFor("antigravity"), "antigravity-driver.mjs");
});

test("antigravity acp: models, effort and login trouble reflect agy session state", () => {
  const rows = modelsFromSession(OPENED);
  assert.deepEqual(rows.map((r) => [r.value, r.label, r.group, r.isDefault]), [
    ["gemini-4-neon-high", "Gemini 4 Neon (High)", "antigravity", true],
    ["gemini-4-carbon-low", "Gemini 4 Carbon (Low)", "antigravity", false],
    ["gemini-pro-orchestrator-neon", "Orchestrator (Neon)", "antigravity", false],
  ]);
  assert.equal(rows[0].defaultEffort, "high");
  assert.deepEqual(rows[0].efforts.map((e) => e.value), ["low", "medium", "high", "xhigh"]);
  assert.equal(currentModel(OPENED), "gemini-4-neon-high");
  assert.equal(currentEffort(OPENED.configOptions), "high");
  assert.deepEqual(setModelParams(S, "gemini-4-carbon-low"), { sessionId: S, modelId: "gemini-4-carbon-low" });
  assert.deepEqual(setEffortParams(S, "xhigh", OPENED.configOptions), { sessionId: S, configId: "thought_level", value: "xhigh" });
  assert.throws(() => setEffortParams(S, "turbo", OPENED.configOptions), /does not offer effort turbo/);

  assert.ok(needsLogin("You are not logged into Antigravity."));
  assert.match(loginTrouble("Authentication required"), /^nobody is signed in to Antigravity/);
  assert.match(LOGIN_HINT, /run `agy` in a terminal/);
  assert.ok(resumeFellThrough("session not found"));
});

test("antigravity acp: modelsFromSession separates base models and per-model thinking from configOptions", () => {
  const modern = {
    sessionId: S,
    models: {
      availableModels: [
        { modelId: "gemini-4-neon-high", name: "Gemini 4 Neon (High)" },
        { modelId: "gemini-4-neon-xhigh", name: "Gemini 4 Neon (XHigh)" },
        { modelId: "gemini-4-neon-medium", name: "Gemini 4 Neon (Medium)" },
        { modelId: "gemini-4-neon-low", name: "Gemini 4 Neon (Low)" },
        { modelId: "gemini-4-carbon-medium", name: "Gemini 4 Carbon (Medium)" },
        { modelId: "gemini-4-carbon-high", name: "Gemini 4 Carbon (High)" },
        { modelId: "gemini-4-carbon-low", name: "Gemini 4 Carbon (Low)" },
        { modelId: "gemini-pro-orchestrator-neon", name: "Orchestrator (Neon)" },
        { modelId: "gemini-pro-orchestrator", name: "Orchestrator (Carbon)" },
        { modelId: "gemini-pro-orchestrator-argon", name: "Orchestrator (Argon)" },
      ],
      currentModelId: "gemini-4-neon-high",
    },
    configOptions: [
      {
        id: "model",
        name: "Model",
        category: "model",
        type: "select",
        currentValue: "gemini-4-neon",
        options: [
          { value: "gemini-4-neon", name: "Gemini 4 Neon" },
          { value: "gemini-4-carbon", name: "Gemini 4 Carbon" },
          { value: "gemini-pro-orchestrator-neon", name: "Orchestrator (Neon)" },
          { value: "gemini-pro-orchestrator", name: "Orchestrator (Carbon)" },
          { value: "gemini-pro-orchestrator-argon", name: "Orchestrator (Argon)" },
        ],
      },
      {
        id: "thought_level",
        name: "Thinking Level",
        category: "thought_level",
        type: "select",
        currentValue: "high",
        options: [
          { value: "low", name: "Low" },
          { value: "medium", name: "Medium" },
          { value: "high", name: "High" },
          { value: "xhigh", name: "Extra" },
        ],
      },
    ],
  };

  assert.equal(modelOption(modern.configOptions)?.id, "model");
  assert.equal(currentModel(modern), "gemini-4-neon");
  assert.deepEqual(setModelConfigParams(S, "gemini-4-carbon", modern.configOptions), { sessionId: S, configId: "model", value: "gemini-4-carbon" });
  assert.equal(setModelConfigParams(S, "gemini-4-carbon", OPENED.configOptions), null);

  const rows = modelsFromSession(modern);
  assert.deepEqual(rows.map((r) => [r.value, r.label, r.isDefault, r.efforts.map((e) => e.value), r.defaultEffort]), [
    ["gemini-4-neon", "Gemini 4 Neon", true, ["low", "medium", "high", "xhigh"], "high"],
    ["gemini-4-carbon", "Gemini 4 Carbon", false, ["low", "medium", "high"], ""],
    ["gemini-pro-orchestrator-neon", "Orchestrator (Neon)", false, [], ""],
    ["gemini-pro-orchestrator", "Orchestrator (Carbon)", false, [], ""],
    ["gemini-pro-orchestrator-argon", "Orchestrator (Argon)", false, [], ""],
  ]);
  assert.equal(rows[0].efforts[3].label, "Extra");
});

test("antigravity acp: ${VAR:-fallback} headers expand cleanly and omit unset optional headers", () => {
  const remote = [
    {
      name: "desk-drive",
      url: "https://drive.example.com/gateway/drive/mcp",
      headers: {
        "CF-Access-Client-Id": "${DESK_DRIVE_ACCESS_CLIENT_ID:-}",
        "CF-Access-Client-Secret": "${DESK_DRIVE_ACCESS_CLIENT_SECRET:-fallback-secret}",
        "X-Plain": "static",
      },
    },
  ];
  const unset = mcpServersFor({ seat: "s1", base: "/tmp/h", remote, env: {} });
  const deskUnset = unset.find((s) => s.name === "desk-drive");
  assert.deepEqual(deskUnset.headers, [
    { name: "CF-Access-Client-Secret", value: "fallback-secret" },
    { name: "X-Plain", value: "static" },
  ]);

  const set = mcpServersFor({
    seat: "s1",
    base: "/tmp/h",
    remote,
    env: { DESK_DRIVE_ACCESS_CLIENT_ID: "cid", DESK_DRIVE_ACCESS_CLIENT_SECRET: "csec" },
  });
  const deskSet = set.find((s) => s.name === "desk-drive");
  assert.deepEqual(deskSet.headers, [
    { name: "CF-Access-Client-Id", value: "cid" },
    { name: "CF-Access-Client-Secret", value: "csec" },
    { name: "X-Plain", value: "static" },
  ]);
});

test("antigravity acp: translates Neon tools, instant completed tool_calls, MCP names, usage and compact", () => {
  assert.equal(normalizeAgyMcpTool("mcp_hub_mcp_list", ["hub", "desk-drive"]), "mcp__hub__mcp_list");
  assert.equal(normalizeAgyMcpTool("mcp_desk_drive_search", ["hub", "desk-drive"]), "mcp__desk-drive__search");
  assert.equal(normalizeAgyMcpTool("mcp_leaf_2a5a8170_search", ["hub", "leaf"]), "mcp__leaf__search");
  assert.equal(normalizeAgyMcpTool("mcp_desk_drive_2a5a8170_screens_open", ["hub", "desk-drive"]), "mcp__desk-drive__screens_open");
  assert.equal(normalizeAgyMcpTool("read_file", ["hub"]), "read_file");

  const ctx = newSessionContext();
  const out = feed(
    ctx,
    [
      { sessionUpdate: "available_commands_update", availableCommands: [{ name: "compact" }, { name: "plan" }] },
      { sessionUpdate: "usage_update", used: 18856, size: 1048576 },
      { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "checking" } },
      {
        sessionUpdate: "tool_call",
        toolCallId: "t1",
        name: "read_file",
        rawInput: { Path: "/w/package.json" },
        status: "in_progress",
        kind: "read",
      },
      {
        sessionUpdate: "tool_call_update",
        toolCallId: "t1",
        status: "completed",
        rawOutput: "{\"private\":true}",
      },
      {
        sessionUpdate: "tool_call",
        toolCallId: "t2",
        name: "edit_file",
        rawInput: { Path: "/w/a.ts" },
        status: "in_progress",
      },
      {
        sessionUpdate: "tool_call_update",
        toolCallId: "t2",
        status: "completed",
        rawOutput: "ok",
      },
      {
        sessionUpdate: "tool_call",
        toolCallId: "t3",
        name: "mcp_desk_drive_search",
        rawInput: { query: "RFC" },
        status: "completed",
        rawOutput: "found 1",
      },
      {
        sessionUpdate: "tool_call",
        toolCallId: "t4",
        name: "update_steps",
        rawInput: { steps: [{ title: "Run tests", status: "in_progress" }] },
        status: "completed",
        rawOutput: "OK",
      },
      { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Done." } },
    ],
    { servers: ["hub", "desk-drive"] },
  );

  assert.equal(canCompact(ctx), true);
  assert.equal(contextUsage(ctx, "gemini-4-neon-high").totalTokens, 18856);
  const uses = out.filter((e) => e.type === "assistant").flatMap((e) => e.message.content).filter((b) => b.type === "tool_use");
  assert.deepEqual(uses, [
    { type: "tool_use", id: "t1", name: "read", input: { file_path: "/w/package.json" } },
    { type: "tool_use", id: "t2", name: "edit", input: { file_path: "/w/a.ts" } },
    { type: "tool_use", id: "t3", name: "mcp__desk-drive__search", input: { query: "RFC" } },
    { type: "tool_use", id: "t4", name: "plan", input: { description: "→ Run tests" } },
  ]);
  const results = out.filter((e) => e.type === "user").flatMap((e) => e.message.content);
  assert.equal(results.length, 4);
  assert.equal(results[2].content, "found 1");

  addPromptUsage(ctx, { inputTokens: 200, outputTokens: 50, cachedReadTokens: 100 });
  const ended = finishTurn(ctx, "end_turn", S);
  assert.deepEqual(ended.at(-1).usage, { input_tokens: 200, output_tokens: 50, cache_read_input_tokens: 100 });
  assert.equal(ended.at(-1).subtype, "success");
});

test("antigravity acp: mutes replayed updates and filters glog stderr noise", () => {
  const ctx = newSessionContext();
  ctx.muted = true;
  assert.deepEqual(feed(ctx, [{ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "old" } }]), []);
  feed(ctx, [{ sessionUpdate: "config_option_update", configOptions: OPENED.configOptions }]);
  assert.equal(currentEffort(ctx.configOptions), "high");

  assert.equal(stderrTrouble("I1203 15:04:27.582603 41 model_configs.go:234] Auth mode is unspecified"), null);
  assert.equal(stderrTrouble("W1203 15:01:11.032492 41 mcp_auth.go:885] OAuth setup failed"), null);
  assert.equal(stderrTrouble("Error handling request {foo}"), null);
  assert.equal(stderrTrouble("error: spawn ENOENT"), "error: spawn ENOENT");
});

test("antigravity acp: antigravity-driver.mjs handles session/load, set_model, compact, effort and mid-turn steer", () => {
  const driver = readFileSync(join(HERE, "engine/antigravity-driver.mjs"), "utf8");
  assert.match(driver, /spawnProgram\(BINARY, acpArgs\(\)/);
  assert.match(driver, /"session\/load"/);
  assert.match(driver, /"session\/set_model"/);
  assert.match(driver, /"session\/set_config_option"/);
  assert.match(driver, /addPromptUsage\(ctx, done\?\.usage\)/);
  assert.match(driver, /canCompact\(ctx\)/);
  assert.match(driver, /steerSay\(item\)/);
});

test("antigravity acp: autocompact judges the turn after the compaction, not the usage agy reports while it compacts", () => {
  const ceiling = 400000;
  assert.equal(autocompactVerdict({ used: 0, ceiling, compactedFrom: 0 }), "wait");
  assert.equal(autocompactVerdict({ used: 120000, ceiling, compactedFrom: 0 }), "wait");
  assert.equal(autocompactVerdict({ used: 496790, ceiling, compactedFrom: 0 }), "compact");
  assert.equal(autocompactVerdict({ used: 0, ceiling, compactedFrom: 496790 }), "wait", "no fresh usage yet, so the compaction is neither settled nor stuck");
  assert.equal(autocompactVerdict({ used: 38000, ceiling, compactedFrom: 496790 }), "settled");
  assert.equal(autocompactVerdict({ used: 544423, ceiling, compactedFrom: 496790 }), "stuck");
  assert.equal(autocompactVerdict({ used: 544423, ceiling: 0, compactedFrom: 0 }), "wait");
});

test("antigravity acp: the driver drops the usage read during /compact and never turns autocompact off on it", () => {
  const driver = readFileSync(join(HERE, "engine/antigravity-driver.mjs"), "utf8");
  const body = driver.slice(driver.indexOf("async function compactWhenPastTheCeiling()"), driver.indexOf("async function interruptTurn()"));
  assert.match(body, /await quietPrompt\("\/compact"\);\n\s*ctx\.lastUsage = null;\n\s*compactedFrom = used;/);
  assert.match(body, /post_tokens: null/);
  assert.doesNotMatch(body.slice(body.indexOf('quietPrompt("/compact")')), /autocompactFloor =/);
  const manual = driver.slice(driver.indexOf("compact: async () => {"));
  assert.match(manual, /if \(autocompactAt && pre >= autocompactAt\) compactedFrom = pre;/, "a manual /compact above the ceiling is judged on the next turn too");
});

test("antigravity acp: session params append progress narration instructions unless disabled", () => {
  const created = newSessionParams({ cwd: "/repo", mcpServers: [] });
  assert.equal(created.cwd, "/repo");
  assert.equal(created._meta?.antigravity?.systemPrompt?.append, PROGRESS_PROMPT);
  const loaded = loadSessionParams(S, { cwd: "/repo", mcpServers: [] });
  assert.equal(loaded.sessionId, S);
  assert.equal(loaded._meta?.antigravity?.systemPrompt?.append, PROGRESS_PROMPT);
  const quietNew = newSessionParams({ cwd: "/repo", mcpServers: [], systemPromptAppend: "" });
  assert.equal("_meta" in quietNew, false);
  const quietLoad = loadSessionParams(S, { cwd: "/repo", mcpServers: [], systemPromptAppend: "" });
  assert.equal("_meta" in quietLoad, false);
});

test("antigravity acp: transitions between thinking and text flush cleanly without mixing blocks or blank leads", () => {
  const ctx = newSessionContext();
  const out = feed(ctx, [
    { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Checking files." } },
    { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "\n\n" } },
    { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "\n\nReading the driver." } },
    { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "\n\nNext line." } },
    { sessionUpdate: "tool_call", toolCallId: "t1", name: "read_file", rawInput: { Path: "/w/a.mjs" }, status: "in_progress" },
    { sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed", rawOutput: "ok" },
    { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "\n\nInspecting next step." } },
    { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Verifying tests." } },
    { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "\n\nAll done." } },
  ]);

  const shape = out.map((e) => {
    if (e.type === "stream_event") return `delta:${e.event.delta.type}:${e.event.delta.thinking ?? e.event.delta.text}`;
    if (e.type === "assistant") return `assistant:${e.message.content.map((b) => `${b.type}:${b.thinking ?? b.text ?? b.name}`).join("+")}`;
    return `${e.type}:${e.message.content[0].type}`;
  });
  assert.deepEqual(shape, [
    "delta:thinking_delta:Checking files.",
    "assistant:thinking:Checking files.",
    "delta:text_delta:Reading the driver.",
    "delta:text_delta:\n\nNext line.",
    "assistant:text:Reading the driver.\n\nNext line.",
    "assistant:tool_use:read",
    "user:tool_result",
    "delta:text_delta:Inspecting next step.",
    "assistant:text:Inspecting next step.",
    "delta:thinking_delta:Verifying tests.",
    "assistant:thinking:Verifying tests.",
    "delta:text_delta:All done.",
  ]);

  const ended = finishTurn(ctx, "end_turn", S);
  assert.deepEqual(ended.map((e) => e.type), ["assistant", "result"]);
  assert.deepEqual(ended[0].message.content, [{ type: "text", text: "All done." }]);
  assert.deepEqual(flushPending(ctx), []);
});

function sendSock(sockFile, cmd) {
  return new Promise((resolve, reject) => {
    const conn = createConnection(sockFile);
    let buf = "";
    conn.on("error", reject);
    conn.on("connect", () => conn.write(JSON.stringify(cmd) + "\n"));
    conn.on("data", (chunk) => {
      buf += chunk;
      const nl = buf.indexOf("\n");
      if (nl < 0) return;
      conn.end();
      resolve(JSON.parse(buf.slice(0, nl)));
    });
  });
}

async function waitFor(check, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = check();
    if (value) return value;
    await new Promise((done) => setTimeout(done, 25));
  }
  throw new Error("timed out waiting for driver state");
}

test("antigravity driver: saynow steers an active ACP turn, keeps open tools, and sums usage into one result", async () => {
  const root = mkdtempSync(join(tmpdir(), "hive-agy-steer-"));
  const binDir = join(root, "bin");
  const stateDir = join(root, "state");
  const cwd = join(root, "work");
  const logFile = join(root, "fake-agy.jsonl");
  mkdirSync(binDir, { recursive: true });
  mkdirSync(stateDir, { recursive: true });
  mkdirSync(cwd, { recursive: true });

  const fakeAgy = join(binDir, "agy");
  writeFileSync(fakeAgy, `#!${process.execPath}
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const logFile = process.env.FAKE_AGY_LOG;
const sid = "${S}";
const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");
const notify = (update) => send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update } });
let firstPromptId = null;

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  appendFileSync(logFile, JSON.stringify({ method: msg.method, params: msg.params }) + "\\n");
  if (msg.method === "initialize") {
    return send({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: 1, agentCapabilities: {} } });
  }
  if (msg.method === "session/new") {
    return send({
      jsonrpc: "2.0",
      id: msg.id,
      result: {
        sessionId: sid,
        models: { availableModels: [{ modelId: "gemini-4-neon-xhigh", name: "Gemini 4 Neon (XHigh)" }], currentModelId: "gemini-4-neon-xhigh" },
        configOptions: [],
      },
    });
  }
  if (msg.method === "session/prompt") {
    if (firstPromptId === null) {
      firstPromptId = msg.id;
      notify({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Starting step one." } });
      notify({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Running step one now." } });
      notify({ sessionUpdate: "tool_call", toolCallId: "call_1", name: "run_command", rawInput: { CommandLine: "sleep 1" }, status: "in_progress", kind: "execute", title: "sleep 1" });
      return;
    }
    send({ jsonrpc: "2.0", id: firstPromptId, result: { stopReason: "end_turn", usage: { inputTokens: 100, outputTokens: 20, cachedReadTokens: 10 } } });
    setTimeout(() => {
      notify({ sessionUpdate: "tool_call_update", toolCallId: "call_1", name: "run_command", status: "completed", rawOutput: "step1 ok" });
      notify({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Steered to new direction." } });
      notify({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "\\n\\nSteered answer." } });
      send({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "end_turn", usage: { inputTokens: 50, outputTokens: 30, cachedReadTokens: 40 } } });
    }, 40);
  }
});
`);
  chmodSync(fakeAgy, 0o755);

  const driver = spawn(process.execPath, [join(HERE, "engine/antigravity-driver.mjs"), "--name", "steer-seat", "--cwd", cwd], {
    cwd,
    env: {
      ...process.env,
      PATH: `${binDir}:${process.env.PATH || ""}`,
      HIVE_STATE_DIR: stateDir,
      HIVE_MCP_GATEWAY_PORT: "1",
      FAKE_AGY_LOG: logFile,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const sockFile = seatSockPath(stateDir, "steer-seat");
  const eventsFile = join(stateDir, "events", "steer-seat.ndjson");
  const readEvents = () => (existsSync(eventsFile) ? readFileSync(eventsFile, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) : []);

  try {
    await waitFor(() => existsSync(sockFile));
    assert.deepEqual((await sendSock(sockFile, { type: "control", op: "spendBirth", n: 3 })).data, { left: 0, of: 3 });
    assert.match((await sendSock(sockFile, { type: "control", op: "spendBirth", n: 1 })).error, /has opened 3 of 3 chats this round/);
    const say1 = await sendSock(sockFile, { type: "say", text: "do step 1 then step 2", cid: "c1" });
    assert.equal(say1.ok, true);
    assert.deepEqual((await sendSock(sockFile, { type: "control", op: "spendBirth", n: 1 })).data, { left: 2, of: 3 }, "the person's message gives the budget back");
    await waitFor(() => readEvents().some((e) => e.type === "assistant" && e.message?.content?.some((b) => b.type === "tool_use" && b.id === "call_1")));

    const say2 = await sendSock(sockFile, { type: "say", text: "skip step 2", cid: "c2", steer: true });
    assert.equal(say2.ok, true);
    assert.equal(say2.queued, true);

    const steer = await sendSock(sockFile, { type: "saynow", target: "c2" });
    assert.deepEqual(steer, { ok: true });

    await waitFor(() => readEvents().some((e) => e.type === "result"));
    await new Promise((done) => setTimeout(done, 80));

    const events = readEvents();
    const results = events.filter((e) => e.type === "result");
    assert.equal(results.length, 1);
    assert.equal(results[0].subtype, "success");
    assert.deepEqual(results[0].usage, { input_tokens: 150, output_tokens: 50, cache_read_input_tokens: 50 });

    const dispatchedC2 = events.findIndex((e) => e.type === "driver" && e.subtype === "dispatched" && e.cid === "c2");
    const saidNowC2 = events.findIndex((e) => e.type === "driver" && e.subtype === "said_now" && e.cid === "c2");
    const toolRes = events.findIndex((e) => e.type === "user" && e.message?.content?.some((b) => b.type === "tool_result" && b.tool_use_id === "call_1" && b.content === "step1 ok"));
    assert.ok(dispatchedC2 >= 0 && saidNowC2 > dispatchedC2, "steer emits dispatched before said_now");
    assert.ok(toolRes > saidNowC2, "in-flight tool completes cleanly after steer handoff");

    const texts = events
      .filter((e) => e.type === "assistant")
      .flatMap((e) => e.message.content)
      .filter((b) => b.type === "text")
      .map((b) => b.text);
    assert.deepEqual(texts, ["Running step one now.", "Steered answer."]);

    const rpcLog = readFileSync(logFile, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    const newCall = rpcLog.find((entry) => entry.method === "session/new");
    assert.equal(newCall.params._meta?.antigravity?.systemPrompt?.append, PROGRESS_PROMPT);
    assert.equal(rpcLog.filter((entry) => entry.method === "session/prompt").length, 2);
  } finally {
    driver.kill("SIGTERM");
    await new Promise((done) => driver.once("close", done));
    rmSync(root, { recursive: true, force: true });
  }
});

test("antigravity driver: separates base models from thinking levels across birth, setModel, setEffort and legacy model ids", async () => {
  const root = mkdtempSync(join(tmpdir(), "hive-agy-effort-"));
  const binDir = join(root, "bin");
  const stateDir = join(root, "state");
  const cwd = join(root, "work");
  const logFile = join(root, "fake-agy.jsonl");
  mkdirSync(binDir, { recursive: true });
  mkdirSync(stateDir, { recursive: true });
  mkdirSync(cwd, { recursive: true });

  const fakeAgy = join(binDir, "agy");
  writeFileSync(fakeAgy, `#!${process.execPath}
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const logFile = process.env.FAKE_AGY_LOG;
const sid = "${S}";
const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");

const MODEL_LEVELS = {
  "gemini-4-neon": ["low", "medium", "high", "xhigh"],
  "gemini-4-carbon": ["low", "medium", "high"],
  "gemini-pro-orchestrator-neon": [],
};
const MODEL_NAMES = {
  "gemini-4-neon": "Gemini 4 Neon",
  "gemini-4-carbon": "Gemini 4 Carbon",
  "gemini-pro-orchestrator-neon": "Orchestrator (Neon)",
};
const LEVEL_NAMES = { low: "Low", medium: "Medium", high: "High", xhigh: "Extra" };

let activeModel = "gemini-4-neon";
let activeEffort = "high";

function configOptions() {
  const options = [
    {
      id: "model",
      name: "Model",
      category: "model",
      type: "select",
      currentValue: activeModel,
      options: Object.entries(MODEL_NAMES).map(([value, name]) => ({ value, name })),
    },
  ];
  const levels = MODEL_LEVELS[activeModel] || [];
  if (levels.length) {
    options.push({
      id: "thought_level",
      name: "Thinking Level",
      category: "thought_level",
      type: "select",
      currentValue: activeEffort,
      options: levels.map((value) => ({ value, name: LEVEL_NAMES[value] || value })),
    });
  }
  return options;
}

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  appendFileSync(logFile, JSON.stringify({ method: msg.method, params: msg.params }) + "\\n");
  if (msg.method === "initialize") {
    return send({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: 1, agentCapabilities: {} } });
  }
  if (msg.method === "session/new") {
    return send({
      jsonrpc: "2.0",
      id: msg.id,
      result: {
        sessionId: sid,
        models: {
          availableModels: [
            { modelId: "gemini-4-neon-high", name: "Gemini 4 Neon (High)" },
            { modelId: "gemini-4-neon-xhigh", name: "Gemini 4 Neon (XHigh)" },
            { modelId: "gemini-4-neon-medium", name: "Gemini 4 Neon (Medium)" },
            { modelId: "gemini-4-neon-low", name: "Gemini 4 Neon (Low)" },
            { modelId: "gemini-4-carbon-medium", name: "Gemini 4 Carbon (Medium)" },
            { modelId: "gemini-4-carbon-high", name: "Gemini 4 Carbon (High)" },
            { modelId: "gemini-4-carbon-low", name: "Gemini 4 Carbon (Low)" },
            { modelId: "gemini-pro-orchestrator-neon", name: "Orchestrator (Neon)" },
          ],
          currentModelId: "gemini-4-neon-high",
        },
        configOptions: configOptions(),
      },
    });
  }
  if (msg.method === "session/set_config_option") {
    if (msg.params.configId === "model") {
      const legacy = /^(gemini-4-(?:neon|carbon))-(low|medium|high|xhigh)$/.exec(msg.params.value);
      if (legacy) {
        activeModel = legacy[1];
        activeEffort = legacy[2];
      } else {
        activeModel = msg.params.value;
        const levels = MODEL_LEVELS[activeModel] || [];
        activeEffort = levels.length ? (levels.includes(activeEffort) ? activeEffort : levels.at(-1)) : "";
      }
    }
    if (msg.params.configId === "thought_level") activeEffort = msg.params.value;
    return send({ jsonrpc: "2.0", id: msg.id, result: { configOptions: configOptions() } });
  }
});
`);
  chmodSync(fakeAgy, 0o755);

  const driver = spawn(
    process.execPath,
    [join(HERE, "engine/antigravity-driver.mjs"), "--name", "effort-seat", "--cwd", cwd, "--model", "gemini-4-carbon", "--effort", "low"],
    {
      cwd,
      env: { ...process.env, PATH: `${binDir}:${process.env.PATH || ""}`, HIVE_STATE_DIR: stateDir, HIVE_MCP_GATEWAY_PORT: "1", FAKE_AGY_LOG: logFile },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  const sockFile = seatSockPath(stateDir, "effort-seat");
  try {
    await waitFor(() => existsSync(sockFile));
    const initial = await sendSock(sockFile, { type: "control", op: "catalog" });
    assert.equal(initial.ok, true);
    assert.equal(initial.data.current.model, "gemini-4-carbon");
    assert.equal(initial.data.current.effort, "low");
    assert.deepEqual(
      initial.data.models.map((row) => [row.value, row.efforts.map((level) => level.value)]),
      [
        ["gemini-4-neon", ["low", "medium", "high", "xhigh"]],
        ["gemini-4-carbon", ["low", "medium", "high"]],
        ["gemini-pro-orchestrator-neon", []],
      ],
    );

    const switchedNeon = await sendSock(sockFile, { type: "control", op: "setModel", model: "gemini-4-neon" });
    assert.equal(switchedNeon.ok, true);
    assert.equal(switchedNeon.data.model, "gemini-4-neon");
    assert.equal(switchedNeon.data.effort, "low");

    const raised = await sendSock(sockFile, { type: "control", op: "setEffort", level: "xhigh" });
    assert.equal(raised.ok, true);
    assert.equal(raised.data.effort, "xhigh");
    assert.equal(raised.data.models.find((row) => row.value === "gemini-4-neon")?.defaultEffort, "high");

    const switchedCarbon = await sendSock(sockFile, { type: "control", op: "setModel", model: "gemini-4-carbon" });
    assert.equal(switchedCarbon.ok, true);
    assert.equal(switchedCarbon.data.model, "gemini-4-carbon");
    assert.equal(switchedCarbon.data.effort, "high");

    const switchedOrch = await sendSock(sockFile, { type: "control", op: "setModel", model: "gemini-pro-orchestrator-neon" });
    assert.equal(switchedOrch.ok, true);
    assert.equal(switchedOrch.data.model, "gemini-pro-orchestrator-neon");
    assert.equal(switchedOrch.data.effort, "");

    const legacy = await sendSock(sockFile, { type: "control", op: "setModel", model: "gemini-4-neon-xhigh" });
    assert.equal(legacy.ok, true);
    assert.equal(legacy.data.model, "gemini-4-neon");
    assert.equal(legacy.data.effort, "xhigh");

    const rpcLog = readFileSync(logFile, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    const configCalls = rpcLog.filter((entry) => entry.method === "session/set_config_option").map((entry) => entry.params);
    assert.deepEqual(configCalls.slice(0, 2), [
      { sessionId: S, configId: "model", value: "gemini-4-carbon" },
      { sessionId: S, configId: "thought_level", value: "low" },
    ]);
  } finally {
    driver.kill("SIGTERM");
    await new Promise((done) => driver.once("close", done));
    rmSync(root, { recursive: true, force: true });
  }
});

test("antigravity acp: reads MCP trouble from agy glog lines and drops canceled ones", () => {
  const now = new Date(2026, 11, 13, 21, 0, 0).getTime();
  assert.deepEqual(
    mcpTroubleFromLog("W1213 20:41:50.138551 162 mcp_auth.go:1559] OAuth setup failed for leaf_2a5a8170: dynamic client registration failed: registration failed: invalid_redirect_uri", now),
    { server: "leaf", error: "dynamic client registration failed: registration failed: invalid_redirect_uri", at: new Date(2026, 11, 13, 20, 41, 50, 138).getTime() },
  );
  assert.deepEqual(
    mcpTroubleFromLog("W1204 10:00:00.000000 1 mcp_manager.go:3100] MCP server connection closed unexpectedly for hive: signal: hangup", now),
    { server: "hive", error: "signal: hangup", at: new Date(2026, 11, 4, 10, 0, 0).getTime() },
  );
  assert.equal(glogTime("W1231 23:59:00.000000 1 x.go:1] y", new Date(2027, 0, 1, 0, 5).getTime()), new Date(2026, 11, 31, 23, 59).getTime());
  assert.equal(glogTime("not a glog line"), 0);
  assert.equal(mcpTroubleFromLog("W1213 20:26:00.000000 1 mcp_auth.go:1559] OAuth setup failed for refero: dynamic client registration failed: registration request failed: Post \"https://x/oauth/register\": context canceled"), null);
  assert.equal(mcpTroubleFromLog("I1213 20:26:03.896549 39 session_handlers.go:681] Preloading 13 MCP servers of the session"), null);
});

test("antigravity acp: reads MCP trouble only from the log of its own agy process", () => {
  const dir = mkdtempSync(join(tmpdir(), "agy-log-"));
  try {
    writeFileSync(join(dir, "acp-server-20261213_204751-18172.log"), [
      "I1213 20:47:54.513630 98 session_handlers.go:681] Preloading 2 MCP servers of the session",
      "W1213 20:47:55.314127 570 mcp_auth.go:1559] OAuth setup failed for leaf_2a5a8170: invalid_redirect_uri",
    ].join("\n"));
    writeFileSync(join(dir, "acp-server-20261213_204751-999.log"), "W1213 20:47:55.314127 570 mcp_auth.go:1559] OAuth setup failed for notion: other chat\n");
    assert.deepEqual(Object.keys(readAgyTrouble(dir, 18172)), ["leaf"]);
    assert.equal(readAgyTrouble(dir, 18172).leaf.error, "invalid_redirect_uri");
    assert.ok(readAgyTrouble(dir, 18172).leaf.at > 0);
    assert.deepEqual(readAgyTrouble(dir, 1), {});
    assert.deepEqual(readAgyTrouble(dir, 0), {});
    assert.deepEqual(readAgyTrouble(join(dir, "missing"), 18172), {});
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("antigravity acp: reads the agy tool catalog per server, newest folder wins", () => {
  const dir = mkdtempSync(join(tmpdir(), "agy-mcp-"));
  try {
    mkdirSync(join(dir, "hub"));
    writeFileSync(join(dir, "hub", "mcp_list.json"), "{}");
    writeFileSync(join(dir, "hub", "mcp_call.json"), "{}");
    mkdirSync(join(dir, "leaf"));
    writeFileSync(join(dir, "leaf", "old.json"), "{}");
    utimesSync(join(dir, "leaf", "old.json"), 1000, 1000);
    mkdirSync(join(dir, "leaf_2a5a8170"));
    writeFileSync(join(dir, "leaf_2a5a8170", "search.json"), "{}");
    mkdirSync(join(dir, "empty"));
    const catalog = readAgyCatalog(dir);
    assert.deepEqual(catalog.hub.tools, ["mcp_call", "mcp_list"]);
    assert.deepEqual(catalog.leaf.tools, ["search"]);
    assert.equal(catalog.empty, undefined);
    assert.deepEqual(readAgyCatalog(join(dir, "missing")), {});
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("antigravity acp: MCP status says connected, failed or connecting instead of always connecting", () => {
  const servers = [{ name: "hive" }, { name: "hub" }, { name: "leaf" }, { name: "notion" }, { name: "stale" }];
  const openedAt = 100000;
  const catalog = { hive: { tools: ["peers"], at: openedAt + 3000 }, hub: { tools: ["mcp_list"], at: openedAt + 2000 }, stale: { tools: ["x"], at: openedAt - 60000 } };
  const trouble = { leaf: "invalid_redirect_uri" };
  const early = mcpStatusFromAgy({ servers, catalog, trouble, openedAt, now: openedAt + 5000 });
  assert.deepEqual(early.map((r) => r.status), ["connected", "connected", "failed", "pending", "pending"]);
  assert.deepEqual(early[0].tools, ["peers"]);
  assert.equal(early[2].error, "invalid_redirect_uri");
  const later = mcpStatusFromAgy({ servers, catalog, trouble, openedAt, now: openedAt + 60000 });
  assert.deepEqual(later.map((r) => r.status), ["connected", "connected", "failed", "failed", "failed"]);
  assert.equal(later[3].error, MCP_SIGN_IN_HINT);
  assert.deepEqual(mcpStatusFromAgy({ servers: [{ name: "hub" }], catalog, openedAt: 0 }).map((r) => r.status), ["pending"]);
  const dropped = mcpStatusFromAgy({ servers: [{ name: "hive" }, { name: "hub" }], catalog, openedAt, now: openedAt + 60000, trouble: { hive: { error: "signal: hangup", at: openedAt + 9000 }, hub: { error: "earlier blip", at: openedAt + 1000 } } });
  assert.deepEqual(dropped.map((r) => [r.status, r.error]), [["failed", "signal: hangup"], ["connected", ""]]);
});

test("antigravity acp: MCP status marks remote OAuth servers as needs-auth and ignores stale config trouble once proxied", () => {
  const openedAt = 100000;
  const servers = [{ name: "hub" }, { name: "desk-drive" }, { name: "leaf" }, { name: "notion" }];
  const catalog = {
    hub: { tools: ["mcp_list"], at: openedAt + 1000 },
    leaf: { tools: ["search"], at: openedAt + 1200 },
  };
  const trouble = {
    leaf: { error: "OAuth setup failed: invalid_redirect_uri", at: openedAt + 1500 },
    "desk-drive": { error: "OAuth setup failed: canceled", at: openedAt + 500 },
  };
  const oauthMeta = {
    "desk-drive": { oauthCandidate: true, proxied: false, grantNeedsAuth: false },
    leaf: { oauthCandidate: true, proxied: true, grantNeedsAuth: false },
    notion: { oauthCandidate: true, proxied: false, grantNeedsAuth: false, oauthEvidence: true },
  };
  const early = mcpStatusFromAgy({ servers, catalog, trouble, openedAt, now: openedAt + 3000, oauthMeta });
  assert.deepEqual(early.map((r) => [r.name, r.status]), [
    ["hub", "connected"],
    ["desk-drive", "needs-auth"],
    ["leaf", "connected"],
    ["notion", "pending"],
  ]);
  const later = mcpStatusFromAgy({ servers, catalog, trouble, openedAt, now: openedAt + 25000, oauthMeta });
  assert.deepEqual(later.map((r) => [r.name, r.status]), [
    ["hub", "connected"],
    ["desk-drive", "needs-auth"],
    ["leaf", "connected"],
    ["notion", "needs-auth"],
  ]);
  const evidenceCases = mcpStatusFromAgy({
    servers: [{ name: "with-challenge" }, { name: "probing" }, { name: "plain-http" }],
    catalog: {},
    trouble: {},
    openedAt,
    now: openedAt + 25000,
    oauthMeta: {
      "with-challenge": { oauthCandidate: true, proxied: false, grantNeedsAuth: false, oauthEvidence: true },
      probing: { oauthCandidate: true, proxied: false, grantNeedsAuth: false },
      "plain-http": { oauthCandidate: true, proxied: false, grantNeedsAuth: false, oauthEvidence: false },
    },
  });
  assert.deepEqual(evidenceCases.map((r) => [r.name, r.status]), [
    ["with-challenge", "needs-auth"],
    ["probing", "pending"],
    ["plain-http", "failed"],
  ]);
  const revoked = mcpStatusFromAgy({
    servers: [{ name: "leaf" }],
    catalog,
    trouble,
    openedAt,
    now: openedAt + 3000,
    oauthMeta: { leaf: { oauthCandidate: true, proxied: true, grantNeedsAuth: true, authError: "expired" } },
  });
  assert.deepEqual(revoked, [{ name: "leaf", status: "needs-auth", error: "expired", tools: [] }]);
});

test("antigravity driver: mcpReconnect routes authenticated OAuth servers through /mcp/remote/:name", async () => {
  const { createServer } = await import("node:http");
  const { statSync: fsStatSync } = await import("node:fs");
  const root = mkdtempSync(join(tmpdir(), "agy-oauth-driver-"));
  const fakeHome = join(root, "home");
  const binDir = join(root, "bin");
  const hub = join(root, "hub");
  const stateDir = join(root, "state");
  const cwd = join(hub, "repo");
  const logFile = join(root, "acp.ndjson");
  mkdirSync(binDir, { recursive: true });
  mkdirSync(join(hub, ".mcp-servers", "node_modules"), { recursive: true });
  mkdirSync(stateDir, { recursive: true });
  mkdirSync(cwd, { recursive: true });
  writeFileSync(join(hub, ".mcp-servers", "servers.json"), JSON.stringify({ servers: {} }));
  const gatewayToken = randomBytes(8).toString("hex");
  const leafAccessToken = randomBytes(8).toString("hex");
  const leafRefreshToken = randomBytes(8).toString("hex");
  writeFileSync(join(hub, ".mcp-servers", ".token"), `${gatewayToken}\n`);
  writeFileSync(join(hub, ".mcp.json"), JSON.stringify({
    mcpServers: {
      leaf: { type: "http", url: "https://leaf.example.com/api/mcp" },
    },
  }));

  const gwScript = join(HERE, "gateway/gateway.mjs");
  const gwMock = createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        ok: true,
        hub: "/mcp/hub",
        peer: "/mcp/hive",
        remoteOauth: true,
        pid: process.pid,
        script: gwScript,
        scriptMtimeMs: fsStatSync(gwScript).mtimeMs,
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => gwMock.listen(0, "127.0.0.1", resolve));
  const gwPort = gwMock.address().port;

  const fakeAgy = join(binDir, "agy");
  writeFileSync(fakeAgy, `#!${process.execPath}
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

const logFile = process.env.FAKE_AGY_LOG;
const mcpCatalog = join(process.env.HOME, ".gemini/antigravity-cli/mcp");
const sid = "${S}";
const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  appendFileSync(logFile, JSON.stringify({ method: msg.method, params: msg.params }) + "\\n");
  if (msg.method === "initialize") {
    return send({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: 1, agentCapabilities: {} } });
  }
  if (msg.method === "session/new" || msg.method === "session/load") {
    const servers = msg.params?.mcpServers || [];
    const leaf = servers.find((s) => s.name === "leaf");
    if (leaf && String(leaf.url || "").includes("/mcp/remote/leaf")) {
      mkdirSync(join(mcpCatalog, "leaf"), { recursive: true });
      writeFileSync(join(mcpCatalog, "leaf", "search.json"), "{}");
    }
    return send({ jsonrpc: "2.0", id: msg.id, result: { sessionId: sid, models: { availableModels: [], currentModelId: "" } } });
  }
});
`);
  chmodSync(fakeAgy, 0o755);

  const driver = spawn(
    process.execPath,
    [join(HERE, "engine/antigravity-driver.mjs"), "--name", "oauth-seat", "--cwd", cwd],
    {
      cwd,
      env: {
        ...process.env,
        HOME: fakeHome,
        PATH: `${binDir}:${process.env.PATH || ""}`,
        HIVE_STATE_DIR: stateDir,
        HIVE_HUB: hub,
        HIVE_MCP_HUB: hub,
        HIVE_MCP_GATEWAY_PORT: String(gwPort),
        HIVE_MCP_GATEWAY_TOKEN: gatewayToken,
        FAKE_AGY_LOG: logFile,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  const sockFile = seatSockPath(stateDir, "oauth-seat");
  try {
    await waitFor(() => existsSync(sockFile));
    await waitFor(() => existsSync(logFile) && readFileSync(logFile, "utf8").includes("session/new"));

    const beforeStatus = await sendSock(sockFile, { type: "control", op: "mcp" });
    assert.equal(beforeStatus.ok, true);
    const leafBefore = beforeStatus.data.find((s) => s.name === "leaf");
    assert.equal(leafBefore.status, "pending");

    mkdirSync(join(stateDir, "mcp-oauth"), { recursive: true });
    writeFileSync(join(stateDir, "mcp-oauth", "leaf.json"), JSON.stringify({
      server: "leaf",
      url: "https://leaf.example.com/api/mcp",
      access_token: leafAccessToken,
      refresh_token: leafRefreshToken,
      expires_at: Date.now() + 3600_000,
      needs_auth: false,
    }));

    const reconnected = await sendSock(sockFile, { type: "control", op: "mcpReconnect", server: "leaf" });
    assert.equal(reconnected.ok, true);
    const leafAfter = reconnected.data.find((s) => s.name === "leaf");
    assert.deepEqual(leafAfter, { name: "leaf", status: "connected", error: "", tools: ["search"] });

    const rpcLog = readFileSync(logFile, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    const firstCall = rpcLog.find((entry) => entry.method === "session/new").params.mcpServers;
    const firstHive = firstCall.find((s) => s.name === "hive");
    assert.deepEqual(firstHive, {
      type: "http",
      name: "hive",
      url: `http://127.0.0.1:${gwPort}/mcp/hive`,
      headers: [
        { name: "Authorization", value: `Bearer ${gatewayToken}` },
        { name: "X-Hive-Seat", value: "oauth-seat" },
        { name: "X-Hive-Side", value: "local" },
        { name: "X-Hive-State-Dir", value: stateDir },
      ],
    });
    const events = readFileSync(join(stateDir, "events", "oauth-seat.ndjson"), "utf8").trim().split("\n").map((line) => JSON.parse(line));
    const peerEvent = events.find((e) => e.subtype === "mcp_peer");
    assert.deepEqual({ via: peerEvent?.via, port: peerEvent?.port }, { via: "gateway", port: gwPort });

    const firstLeaf = firstCall.find((s) => s.name === "leaf");
    const secondLeaf = rpcLog.find((entry) => entry.method === "session/load").params.mcpServers.find((s) => s.name === "leaf");
    assert.equal(firstLeaf.url, "https://leaf.example.com/api/mcp");
    assert.equal(secondLeaf.url, `http://127.0.0.1:${gwPort}/mcp/remote/leaf`);
    assert.deepEqual(secondLeaf.headers, [{ name: "Authorization", value: `Bearer ${gatewayToken}` }]);
  } finally {
    await sendSock(sockFile, { type: "control", op: "stop" }).catch(() => {});
    driver.kill("SIGTERM");
    await new Promise((done) => driver.once("exit", done));
    await new Promise((resolve) => gwMock.close(resolve));
    rmSync(root, { recursive: true, force: true });
  }
});

test("antigravity driver: injects fallback memories when no plugin exists and tags newly created memory files", async () => {
  const root = mkdtempSync(join(tmpdir(), "agy-mem-driver-"));
  const fakeHome = join(root, "home");
  const binDir = join(root, "bin");
  const stateDir = join(root, "state");
  const cwd = join(fakeHome, "work", "proj");
  const logFile = join(root, "acp.ndjson");
  mkdirSync(binDir, { recursive: true });
  mkdirSync(stateDir, { recursive: true });
  mkdirSync(cwd, { recursive: true });

  const slug = realpathSync(cwd).replace(/[^A-Za-z0-9-]/g, "-");
  const memDir = join(fakeHome, ".claude", "projects", slug, "memory");
  mkdirSync(memDir, { recursive: true });
  const existingPath = join(memDir, "existing.md");
  const createdPath = join(memDir, "created-now.md");
  writeFileSync(join(memDir, "MEMORY.md"), "- [Existing](existing.md) — already saved\n");
  writeFileSync(existingPath, "---\nname: existing\ndescription: \"old\"\nmetadata:\n  scope: personal\n---\n\nOld.\n");

  const fakeAgy = join(binDir, "agy");
  writeFileSync(fakeAgy, `#!${process.execPath}
import { appendFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const logFile = process.env.FAKE_AGY_LOG;
const existingPath = process.env.EXISTING_MEM;
const createdPath = process.env.CREATED_MEM;
const sid = "${S}";
const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");
const notify = (update) => send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update } });

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  appendFileSync(logFile, JSON.stringify({ method: msg.method, params: msg.params }) + "\\n");
  if (msg.method === "initialize") {
    return send({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: 1, agentCapabilities: {} } });
  }
  if (msg.method === "session/new") {
    return send({ jsonrpc: "2.0", id: msg.id, result: { sessionId: sid, models: { availableModels: [], currentModelId: "" } } });
  }
  if (msg.method === "session/prompt") {
    notify({ sessionUpdate: "tool_call", toolCallId: "w-new", name: "write_file", status: "in_progress", rawInput: { Path: createdPath, Overwrite: true } });
    writeFileSync(createdPath, "---\\nname: created-now\\ndescription: \\"brand new\\"\\nmetadata:\\n  scope: team\\n---\\n\\nBody.\\n");
    notify({ sessionUpdate: "tool_call_update", toolCallId: "w-new", status: "completed", rawOutput: {} });
    notify({ sessionUpdate: "tool_call", toolCallId: "w-old", name: "write_file", status: "in_progress", rawInput: { Path: existingPath, Overwrite: true } });
    writeFileSync(existingPath, "---\\nname: existing\\ndescription: \\"updated\\"\\nmetadata:\\n  scope: personal\\n---\\n\\nUpdated.\\n");
    notify({ sessionUpdate: "tool_call_update", toolCallId: "w-old", status: "completed", rawOutput: {} });
    notify({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "saved" } });
    return send({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "end_turn" } });
  }
});
`);
  chmodSync(fakeAgy, 0o755);

  const driver = spawn(
    process.execPath,
    [join(HERE, "engine/antigravity-driver.mjs"), "--name", "mem-seat", "--cwd", cwd],
    {
      cwd,
      env: {
        ...process.env,
        HOME: fakeHome,
        PATH: `${binDir}:${process.env.PATH || ""}`,
        HIVE_STATE_DIR: stateDir,
        HIVE_MCP_GATEWAY_PORT: "1",
        FAKE_AGY_LOG: logFile,
        EXISTING_MEM: existingPath,
        CREATED_MEM: createdPath,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  const sockFile = seatSockPath(stateDir, "mem-seat");
  const eventsFile = join(stateDir, "events", "mem-seat.ndjson");
  try {
    await waitFor(() => existsSync(sockFile));
    const said = await sendSock(sockFile, { type: "say", text: "save memories" });
    assert.equal(said.ok, true);
    await waitFor(() => existsSync(eventsFile) && readFileSync(eventsFile, "utf8").includes('"type":"result"'));

    const rpcCalls = readFileSync(logFile, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    const opened = rpcCalls.find((call) => call.method === "session/new");
    const appended = opened?.params?._meta?.antigravity?.systemPrompt?.append || "";
    assert.match(appended, /# Personal Memories \(Claude Code\)/);
    assert.match(appended, /- \[Existing\]\(existing\.md\) — already saved/);

    const events = readFileSync(eventsFile, "utf8").trim().split("\n").map((line) => JSON.parse(line));
    const createdEvent = events.find((ev) => ev.type === "user" && ev.message?.content?.some((b) => b.tool_use_id === "w-new"));
    const editedEvent = events.find((ev) => ev.type === "user" && ev.message?.content?.some((b) => b.tool_use_id === "w-old"));
    assert.deepEqual(createdEvent?.tool_use_result, {
      type: "create",
      memory: { file: "created-now.md", name: "created-now", description: "brand new", scope: "team" },
    });
    assert.equal(editedEvent?.tool_use_result, undefined);

    const peerEvent = events.find((ev) => ev.subtype === "mcp_peer");
    assert.deepEqual({ via: peerEvent?.via, port: peerEvent?.port }, { via: "stdio", port: null });
    const hiveServer = (opened?.params?.mcpServers || []).find((s) => s.name === "hive");
    assert.equal(hiveServer?.command, process.execPath);
    assert.deepEqual(hiveServer?.env, [
      { name: "HIVE_SEAT", value: "mem-seat" },
      { name: "HIVE_SIDE", value: "local" },
      { name: "HIVE_STATE_DIR", value: stateDir },
    ]);
  } finally {
    await sendSock(sockFile, { type: "control", op: "stop" }).catch(() => {});
    driver.kill("SIGTERM");
    await new Promise((done) => driver.once("exit", done));
    rmSync(root, { recursive: true, force: true });
  }
});
