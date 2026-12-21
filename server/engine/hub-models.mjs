import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hubClaudeModelsOf } from "./agents.mjs";
import { stateDir } from "./paths.mjs";

const HUB_LINE = /^\s*HIVE_HUB=(.*)$/m;

function readText(file) {
  try { return readFileSync(file, "utf8"); } catch { return ""; }
}

export function hubOfMachine(env = process.env, read = readText) {
  if (env.HIVE_HUB) return env.HIVE_HUB;
  if (env.HIVE_MCP_HUB) return env.HIVE_MCP_HUB;
  const found = HUB_LINE.exec(read(join(stateDir(env), "config")));
  return found ? found[1].replace(/^["']|["']$/g, "").trim() : "";
}

export function hubClaudeModels(env = process.env, read = readText) {
  const hub = hubOfMachine(env, read);
  if (!hub) return [];
  try { return hubClaudeModelsOf(JSON.parse(read(join(hub, "hive.json")))); } catch { return []; }
}
