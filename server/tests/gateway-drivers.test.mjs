import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { mcpServersFor } from "../engine/kimi-acp.mjs";
import { gatewayMcpConfig, peerMcpConfig } from "../engine/codex-app-server.mjs";
import { opencodeMcpConfig } from "../engine/agents.mjs";
import { mcpConfig } from "../engine/antigravity-stream.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));

test("all gateway adapters retain individual URLs while an older gateway is running", () => {
  const gateway = { port: 4671, servers: ["one-two", "second"], hub: false };
  const expected = ["http://127.0.0.1:4671/mcp/one-two", "http://127.0.0.1:4671/mcp/second"];
  assert.deepEqual(mcpServersFor({ gateway }).map((server) => server.url), expected);
  assert.deepEqual(Object.values(JSON.parse(opencodeMcpConfig({ gateway })).mcp).map((server) => server.url), expected);
  const config = gatewayMcpConfig(gateway.servers, gateway.port, gateway.hub);
  assert.equal(config.length, 2);
  assert.ok(config[0].includes('mcp_servers.one_two={url="' + expected[0] + '"'));
});

test("an upgraded empty gateway is still connected so servers added later can be discovered", () => {
  const gateway = { port: 4671, servers: [], hub: true };
  assert.equal(mcpServersFor({ gateway })[0].name, "hub");
  assert.ok(JSON.parse(opencodeMcpConfig({ gateway })).mcp.hub);
  assert.equal(gatewayMcpConfig([], 4671, true).length, 1);
});

test("every provider routes hive through the gateway when peer is announced and falls back to stdio otherwise", () => {
  const up = { ok: true, port: 4671, servers: [], hub: true, peer: true, token: "gw-secret" };
  const env = { HIVE_MCP_GATEWAY_TOKEN: "gw-secret" };

  const acpUp = mcpServersFor({ seat: "orca", side: "local", base: "/s", gateway: up, env });
  assert.equal(acpUp[0].type, "http");
  assert.equal(acpUp[0].url, "http://127.0.0.1:4671/mcp/hive");

  const ocUp = JSON.parse(opencodeMcpConfig({ seat: "orca", side: "local", base: "/s", peerMcp: "/p.mjs", gateway: up, env }));
  assert.equal(ocUp.mcp.hive.type, "remote");
  assert.equal(ocUp.mcp.hive.url, "http://127.0.0.1:4671/mcp/hive");

  const agyUp = mcpConfig({ seat: "orca", side: "local", base: "/s", peerMcp: "/p.mjs", gateway: up, env });
  assert.equal(agyUp.mcpServers.hive.serverUrl, "http://127.0.0.1:4671/mcp/hive");

  const codexUp = peerMcpConfig("orca", "/s", { side: "local", gateway: up, env });
  assert.match(codexUp, /url="http:\/\/127\.0\.0\.1:4671\/mcp\/hive"/);
  assert.match(codexUp, /bearer_token_env_var="HIVE_MCP_GATEWAY_TOKEN"/);
  assert.doesNotMatch(codexUp, /gw-secret/);

  for (const down of [null, { ok: false }, { ok: true, port: 4671, hub: true, peer: false, token: "gw-secret" }]) {
    assert.equal(mcpServersFor({ seat: "orca", side: "local", base: "/s", gateway: down, env })[0].type, undefined);
    assert.equal(JSON.parse(opencodeMcpConfig({ seat: "orca", side: "local", base: "/s", peerMcp: "/p.mjs", gateway: down, env })).mcp.hive.type, "local");
    assert.ok(mcpConfig({ seat: "orca", side: "local", base: "/s", peerMcp: "/p.mjs", gateway: down, env }).mcpServers.hive.command);
    assert.match(peerMcpConfig("orca", "/s", { side: "local", gateway: down, env }), /command=/);
  }
});

test("every driver records mcp_peer so callers can tell gateway from stdio", () => {
  for (const file of [
    "claude-options.mjs", "codex-driver.mjs", "antigravity-driver.mjs", "kimi-driver.mjs",
    "kiro-driver.mjs", "cursor-driver.mjs", "gemini-driver.mjs", "opencode-driver.mjs", "turn-driver.mjs",
  ]) {
    const src = readFileSync(join(HERE, "engine", file), "utf8");
    assert.match(src, /mcp_peer|mcpPeerEvent/, `${file} does not emit mcp_peer`);
  }
});
