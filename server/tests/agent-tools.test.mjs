import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agentToolsFile, isDeviceTool, readAgentTools, shareAgentTools } from "../peer/agent-tools.mjs";
import { peerCalls, toolsFor } from "../peer/peer-tools.mjs";

const fresh = () => mkdtempSync(join(tmpdir(), "agent-tools-"));

test("with no file, agents keep the device tools, as today", () => {
  assert.deepEqual(readAgentTools(fresh()), { devices: true });
});

test("the app writes the switch only when it changes, and the peer reads it back", () => {
  const base = fresh();
  assert.equal(shareAgentTools(base, { devices: true, deviceAgents: false }), true);
  assert.deepEqual(readAgentTools(base), { devices: false });
  assert.equal(shareAgentTools(base, { devices: true, deviceAgents: false }), false, "the same answer is not written twice");
  assert.equal(shareAgentTools(base, { devices: false }), false, "devices off reads the same for agents: no tools");
  assert.equal(shareAgentTools(base, {}), true);
  assert.deepEqual(JSON.parse(readFileSync(agentToolsFile(base), "utf8")), { devices: true });
});

test("a chat opened with the switch off is not offered the device_ tools, and the rest stays", () => {
  const base = fresh();
  const env = { HIVE_STATE_DIR: base, HIVE_SEAT: "olhador", PATH: "" };
  const deferredOf = (tools) => tools.find((tool) => tool.name === "call_tool")?.inputSchema?.properties?.name?.enum || [];
  assert.ok(deferredOf(toolsFor("full", env)).includes("device_open"));
  shareAgentTools(base, { deviceAgents: false });
  const tools = toolsFor("full", env);
  const names = tools.map((tool) => tool.name);
  const deferred = deferredOf(tools);
  assert.equal(names.some(isDeviceTool), false);
  assert.equal(deferred.some(isDeviceTool), false);
  assert.ok(deferred.includes("browser_navigate"));
  assert.ok(names.includes("message"));
  shareAgentTools(base, {});
});

test("a chat that already holds the tools is refused while the switch is off", async () => {
  const base = fresh();
  shareAgentTools(base, { deviceAgents: false });
  const calls = peerCalls({ HIVE_STATE_DIR: base, HIVE_SEAT: "olhador", PATH: "" });
  const said = await calls.device_screenshot({});
  assert.equal(said.isError, true);
  assert.match(said.content[0].text, /turned the device tools off/);
  const viaGateway = await calls.call_tool({ name: "device_screenshot", arguments: {} });
  assert.equal(viaGateway.isError, true);
  assert.match(viaGateway.content[0].text, /turned the device tools off/);
  const described = await calls.describe_tools({ names: ["device_open", "device_"] });
  assert.equal(described.isError, undefined);
  assert.match(described.content[0].text, /turned off for agents/);
  assert.match(described.content[0].text, /no available tool starts with this prefix/);
  shareAgentTools(base, {});
});
