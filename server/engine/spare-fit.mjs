import { statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { PEER_SERVER } from "../gateway/mcp-gateway.mjs";
import { claudeConfigPath, readClaudeConfig } from "./mcp-routing.mjs";

function without(value, names) {
  const kept = Object.entries(value || {}).filter(([name]) => !names.includes(name));
  return kept.length ? Object.fromEntries(kept) : undefined;
}

export const WORN_AT_THE_CLAIM = ["model", "effortLevel", "fastMode", "session-id", "remote-control"];

export function shapeOf(options = {}) {
  const { model, settings, extraArgs, mcpServers, hooks, ...rest } = options;
  const shape = {};
  for (const [name, value] of Object.entries(rest)) if (value !== undefined) shape[name] = typeof value === "function" ? "function" : value;
  shape.settings = without(settings, WORN_AT_THE_CLAIM);
  shape.extraArgs = without(extraArgs, WORN_AT_THE_CLAIM);
  shape.mcpServers = without(mcpServers, [PEER_SERVER]);
  shape.hooks = Object.fromEntries(Object.entries(hooks || {}).map(([event, groups]) => [event, groups.map((group) => ({ ...group, hooks: group.hooks.length }))]));
  return shape;
}

const stampOf = (path) => {
  try {
    const { mtimeMs, size } = statSync(path);
    return `${mtimeMs}:${size}`;
  } catch {
    return "";
  }
};

export function configFaces({ configDir = "", cwd, hub = "", home = homedir() }) {
  const files = [
    join(configDir || join(home, ".claude"), "settings.json"),
    ...[...new Set([cwd, hub].filter(Boolean))].flatMap((dir) => [join(dir, ".claude", "settings.json"), join(dir, ".claude", "settings.local.json"), join(dir, ".mcp.json")]),
  ];
  const config = readClaudeConfig(configDir ? claudeConfigPath(configDir) : join(home, ".claude.json"));
  const project = config.projects?.[cwd] || {};
  return {
    settings: Object.fromEntries(files.map((path) => [path, stampOf(path)])),
    servers: [config.mcpServers, project.mcpServers, project.enabledMcpjsonServers, project.disabledMcpjsonServers],
  };
}

const sorted = (value) => {
  if (Array.isArray(value)) return value.map(sorted);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map((name) => [name, sorted(value[name])]));
};

const said = (value) => JSON.stringify(sorted(value)) ?? "";

export function misfitOf(held = {}, wanted = {}) {
  for (const name of new Set([...Object.keys(held), ...Object.keys(wanted)])) {
    if (said(held[name]) !== said(wanted[name])) return name;
  }
  return "";
}
