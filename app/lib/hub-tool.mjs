import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { DEFAULT_GATEWAY_PORT } from "./hub-workspace.mjs";

export const HUB_TOOL_WAIT_MS = 60 * 1000;

const NAMED = /^[A-Za-z0-9_.-]{1,80}$/;

export async function gatewayToken(hub, { env = process.env, readText = readFile } = {}) {
  const kept = await readText(join(hub || "", ".mcp-servers", ".token"), "utf8").catch(() => "");
  return String(kept || env.HIVE_MCP_GATEWAY_TOKEN || "").trim();
}

function answerIn(text) {
  const lines = String(text || "").split(/\r?\n/).map((line) => line.replace(/^data:\s?/, "")).filter((line) => line.startsWith("{"));
  for (const line of lines.reverse()) {
    try {
      const said = JSON.parse(line);
      if (said && (said.result || said.error)) return said;
    } catch {}
  }
  return null;
}

const wordsOf = (result) => (Array.isArray(result?.content) ? result.content : [])
  .map((part) => (part?.type === "text" ? String(part.text || "") : ""))
  .filter(Boolean)
  .join("\n")
  .trim();

export async function askHubTool({ server, tool, args = {}, token = "", port = Number(process.env.HIVE_MCP_GATEWAY_PORT) || DEFAULT_GATEWAY_PORT, unattended = false, fetchImpl = fetch, waitMs = HUB_TOOL_WAIT_MS }) {
  if (!NAMED.test(String(server || "")) || !NAMED.test(String(tool || ""))) throw new Error("name the server and the tool as the hub lists them");
  if (!token) throw new Error("no hub on this machine to ask");
  const ask = (path) => fetchImpl(`http://127.0.0.1:${port}/mcp/${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream", ...(unattended ? { "x-hive-unattended": "1" } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args || {} } }),
    signal: AbortSignal.timeout(waitMs)
  });
  let res = await ask(server);
  if (res.status === 404) res = await ask(`remote/${server}`);
  if (res.status === 404) throw new Error(`the hub has no server called ${server}`);
  const said = answerIn(await res.text());
  if (said?.error) throw new Error(String(said.error.message || said.error).slice(0, 300));
  if (!res.ok || !said) throw new Error(`the hub answered ${res.status}`);
  const words = wordsOf(said.result);
  if (said.result?.isError) throw new Error(words.slice(0, 300) || "the tool refused");
  return words;
}
