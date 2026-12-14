import { test } from "node:test";
import assert from "node:assert/strict";
import { antigravityKnownServers, antigravityServerToAdd } from "../lib/antigravity-mcp.mjs";

const SAMPLE_LIST = [
  "NAME                       TYPE   STATUS   COMMAND/URL",
  "360dialog                  http   enabled  https://mcp.360dialog.com/mcp",
  "hub                        http   enabled  http://127.0.0.1:4671/mcp/hub",
  "team-drive                http   enabled  https://drive.example.com/gateway/drive/mcp",
].join("\n");

const HUB_MCP_JSON = JSON.stringify({
  mcpServers: {
    linear: { type: "http", url: "https://mcp.linear.app/mcp" },
    figma: { url: "https://mcp.figma.com/mcp" },
    local: { type: "stdio", command: "node", args: ["a.mjs"] },
    hub: { type: "http", url: "http://127.0.0.1:4671/mcp/hub" },
  },
});

test("antigravityKnownServers parses agy mcp list table ignoring headers and ANSI escapes", () => {
  assert.deepEqual(antigravityKnownServers(`\x1b[1m${SAMPLE_LIST}\x1b[0m`), ["360dialog", "hub", "team-drive"]);
  assert.deepEqual(antigravityKnownServers(""), []);
});

test("antigravityServerToAdd returns missing http servers from hub .mcp.json", () => {
  assert.deepEqual(antigravityServerToAdd(HUB_MCP_JSON, "linear", ["hub"]), {
    name: "linear",
    url: "https://mcp.linear.app/mcp",
  });
  assert.deepEqual(antigravityServerToAdd(HUB_MCP_JSON, "figma", ["hub"]), {
    name: "figma",
    url: "https://mcp.figma.com/mcp",
  });
  assert.equal(antigravityServerToAdd(HUB_MCP_JSON, "hub", ["hub"]), null);
  assert.equal(antigravityServerToAdd(HUB_MCP_JSON, "local", []), null);
  assert.equal(antigravityServerToAdd(HUB_MCP_JSON, "missing", []), null);
});
