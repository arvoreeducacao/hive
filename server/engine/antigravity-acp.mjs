import {
  GATEWAY_TOKEN_ENV, initializeParams, mcpServersFor, newSessionParams as baseNewSessionParams,
  loadSessionParams as baseLoadSessionParams, promptBlocks, promptParams,
  resumeFellThrough, newSessionContext as baseNewSessionContext, carryOver as baseCarryOver,
  translate as translateKimiAcp, finishTurn as baseFinishTurn, contextUsage, serverRequestReply,
  stderrTrouble as acpStderrTrouble,
} from "./kimi-acp.mjs";
import { BINARY, LOGIN_HINT, needsLogin, loginTrouble, toolCard, transcriptFile } from "./antigravity-stream.mjs";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { cleanQuestions } from "./tool-questions.mjs";

export {
  BINARY, LOGIN_HINT, GATEWAY_TOKEN_ENV, needsLogin, loginTrouble, initializeParams, mcpServersFor,
  promptBlocks, promptParams, resumeFellThrough,
  contextUsage, serverRequestReply,
};

export const SLASH_COMMANDS = ["model", "effort", "compact", "mcp", "context"];
export const PROGRESS_PROMPT = "Before starting each new batch of tool calls during multi-step work, write one short plain-text sentence in the user's language stating what you found or what you are checking next. Keep it brief and concrete; skip this when answering directly without tools.";

function sessionMeta(systemPromptAppend) {
  const append = String(systemPromptAppend || "").trim();
  return append ? { _meta: { antigravity: { systemPrompt: { append } } } } : {};
}

export function newSessionParams({ cwd, mcpServers = [], systemPromptAppend = PROGRESS_PROMPT }) {
  return { ...baseNewSessionParams({ cwd, mcpServers }), ...sessionMeta(systemPromptAppend) };
}

export function loadSessionParams(sessionId, { cwd, mcpServers = [], systemPromptAppend = PROGRESS_PROMPT }) {
  return { ...baseLoadSessionParams(sessionId, { cwd, mcpServers }), ...sessionMeta(systemPromptAppend) };
}

export function acpArgs() {
  return ["acp", "--dangerously-skip-permissions"];
}

export function setModelParams(sessionId, modelId) {
  return { sessionId, modelId };
}

export function modelOption(configOptions) {
  return (configOptions || []).find((option) => option?.id === "model" || option?.category === "model") || null;
}

export function setModelConfigParams(sessionId, model, configOptions) {
  const option = modelOption(configOptions);
  if (!option) return null;
  return { sessionId, configId: option.id, value: model };
}

export function thinkingOption(configOptions) {
  return (configOptions || []).find((option) => option?.id === "thought_level" || option?.category === "thought_level") || null;
}

export function currentEffort(configOptions) {
  return thinkingOption(configOptions)?.currentValue || "";
}

export function setEffortParams(sessionId, level, configOptions) {
  const option = thinkingOption(configOptions);
  if (!option?.options?.some((row) => row.value === level)) {
    throw new Error(`Antigravity does not offer effort ${level} for this model`);
  }
  return { sessionId, configId: option.id, value: level };
}

const EFFORT_ORDER = ["low", "medium", "high", "xhigh", "max"];
const EFFORT_LABELS = { low: "Low", medium: "Medium", high: "High", xhigh: "Extra", max: "Max" };

function effortRows(thinking) {
  return (thinking?.options || []).map((level) => ({
    value: level.value,
    label: level.name || level.value,
    description: level.description || "",
  }));
}

function inferredEfforts(baseId, availableModels, baseIds, knownLabels) {
  const prefix = `${baseId}-`;
  const found = [];
  for (const row of availableModels || []) {
    const id = String(row?.modelId || "");
    if (!id.startsWith(prefix) || baseIds.has(id)) continue;
    const value = id.slice(prefix.length);
    if (!value || found.some((item) => item.value === value)) continue;
    const known = knownLabels.get(value);
    const paren = /\(([^)]+)\)\s*$/.exec(String(row?.name || ""))?.[1] || "";
    found.push({
      value,
      label: known?.label || EFFORT_LABELS[value] || paren || value,
      description: known?.description || "",
    });
  }
  found.sort((a, b) => {
    const ia = EFFORT_ORDER.indexOf(a.value);
    const ib = EFFORT_ORDER.indexOf(b.value);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return 0;
  });
  return found;
}

export function modelsFromSession(result) {
  const options = Array.isArray(result) ? result : result?.configOptions;
  const option = modelOption(options);
  const thinking = thinkingOption(options);
  const activeEfforts = effortRows(thinking);
  const defaultEffort = currentEffort(options);
  if (option) {
    const rows = (option.options || []).filter((row) => row?.value);
    const baseIds = new Set(rows.map((row) => row.value));
    const knownLabels = new Map(activeEfforts.map((level) => [level.value, level]));
    const available = result?.models?.availableModels;
    return rows.map((row) => {
      const active = row.value === option.currentValue;
      return {
        value: row.value,
        label: row.name || row.value,
        description: row.description || "",
        group: "antigravity",
        isDefault: active,
        efforts: active ? activeEfforts : inferredEfforts(row.value, available, baseIds, knownLabels),
        defaultEffort: active ? defaultEffort : "",
        badges: [],
      };
    });
  }
  const models = result?.models || {};
  return (models.availableModels || []).map((row) => {
    const active = row.modelId === models.currentModelId;
    return {
      value: row.modelId,
      label: row.name || row.modelId,
      description: row.description || "",
      group: "antigravity",
      isDefault: active,
      efforts: active ? activeEfforts : [],
      defaultEffort: active ? defaultEffort : "",
      badges: [],
    };
  }).filter((row) => row.value);
}

export function currentModel(result) {
  const options = Array.isArray(result) ? result : result?.configOptions;
  return modelOption(options)?.currentValue || result?.models?.currentModelId || "";
}

export function canCompact(ctx) {
  return Array.isArray(ctx?.commands) && ctx.commands.includes("compact");
}

export function autocompactVerdict({ used, ceiling, compactedFrom }) {
  if (!ceiling || !used) return "wait";
  if (used < ceiling) return compactedFrom ? "settled" : "wait";
  return compactedFrom ? "stuck" : "compact";
}

export const MEDIA_COMPACT_BYTES = 4 * 1024 * 1024;
const MEDIA_INLINE_MAX_BYTES = 20 * 1024 * 1024;

export async function mediaCarried(home, conversationId) {
  const file = transcriptFile(home, conversationId);
  if (!file) return 0;
  const text = await readFile(file, "utf8").catch(() => "");
  let paths = [];
  for (const line of text.split("\n")) {
    if (!line.includes('"media"') && !line.includes('"CHECKPOINT"')) continue;
    let step;
    try { step = JSON.parse(line); } catch { continue; }
    if (step?.type === "CHECKPOINT") paths = [];
    else if (Array.isArray(step?.media)) paths.push(...step.media.map((one) => one?.uri).filter((uri) => typeof uri === "string" && uri));
  }
  const sizes = await Promise.all(paths.map((path) => stat(path).then((found) => found.size, () => 0)));
  return sizes.reduce((sum, size) => sum + (size <= MEDIA_INLINE_MAX_BYTES ? size : 0), 0);
}

export function addPromptUsage(ctx, usage) {
  if (!ctx?.usage || !usage || typeof usage !== "object") return;
  ctx.usage.input_tokens += Number(usage.inputTokens ?? usage.input_tokens) || 0;
  ctx.usage.output_tokens += Number(usage.outputTokens ?? usage.output_tokens) || 0;
  ctx.usage.cache_read_input_tokens += Number(usage.cachedReadTokens ?? usage.cache_read_tokens) || 0;
}

export function newSessionContext() {
  return { ...baseNewSessionContext(), configOptions: [] };
}

export function carryOver(ctx) {
  return { ...baseCarryOver(ctx), configOptions: Array.isArray(ctx?.configOptions) ? ctx.configOptions : [] };
}

export function normalizeAgyMcpTool(name, knownServers = []) {
  const raw = String(name || "").trim();
  if (!raw.startsWith("mcp_") || raw.startsWith("mcp__")) return raw;
  const sorted = [...new Set((knownServers || []).map((s) => String(s || "").trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  for (const server of sorted) {
    const slug = server.replace(/-/g, "_");
    for (const candidate of [server, slug]) {
      const prefix = `mcp_${candidate}_`;
      if (raw.startsWith(prefix) && raw.length > prefix.length) {
        const rest = raw.slice(prefix.length);
        const suffixed = /^[0-9a-f]{8}_(.+)$/.exec(rest);
        return `mcp__${server}__${suffixed ? suffixed[1] : rest}`;
      }
    }
  }
  const fallback = /^mcp_([a-z0-9-]+?)_(?:[0-9a-f]{8}_)?(.+)$/i.exec(raw);
  return fallback ? `mcp__${fallback[1]}__${fallback[2]}` : raw;
}

function assistant(blocks) {
  return { type: "assistant", message: { role: "assistant", content: blocks }, parent_tool_use_id: null };
}

function toolResult(id, output, failed) {
  const content = typeof output === "string" ? output : JSON.stringify(output ?? "");
  return {
    type: "user",
    message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content, is_error: !!failed }] },
    parent_tool_use_id: null,
  };
}

function streamDelta(kind, text) {
  const delta = kind === "thinking" ? { type: "thinking_delta", thinking: text } : { type: "text_delta", text };
  return { type: "stream_event", event: { type: "content_block_delta", index: 0, delta }, parent_tool_use_id: null };
}

function flushThought(ctx) {
  if (!ctx.thought) return [];
  const thinking = ctx.thought;
  ctx.thought = "";
  return [assistant([{ type: "thinking", thinking }])];
}

function flushMessage(ctx) {
  if (!ctx.text) return [];
  const text = ctx.text;
  ctx.text = "";
  return [assistant([{ type: "text", text }])];
}

export function flushPending(ctx) {
  return [...flushThought(ctx), ...flushMessage(ctx)];
}

const contentText = (content) => (Array.isArray(content) ? content : [])
  .map((c) => (c?.type === "content" ? c.content?.text || "" : c?.type === "diff" ? `${c.path || ""}\n${c.newText || ""}` : ""))
  .join("");

function resolveCard(held, servers) {
  const rawName = String(held.name || "").trim();
  const params = held.rawInput ?? held.args;
  const normalizedMcp = normalizeAgyMcpTool(rawName, servers);
  let card;
  if (normalizedMcp.startsWith("mcp__")) {
    card = { name: normalizedMcp, input: params && typeof params === "object" ? params : {} };
  } else {
    card = toolCard(rawName || held.kind || held.title, params);
  }
  if ((card.name === "read" || card.name === "edit" || card.name === "write") && !card.input?.file_path && held.path) {
    card = { ...card, input: { ...card.input, file_path: held.path } };
  }
  if (card.input && typeof card.input === "object" && Object.keys(card.input).length === 1 && card.input.description && held.title && card.input.description === rawName) {
    card = { ...card, input: { description: held.title } };
  }
  return card;
}

export const AGY_QUESTION_TOOL = "ask_question";
const RECOMMENDED_FIRST = /^\s*\(recommended\)\s*/i;

function agyOption(raw) {
  if (typeof raw === "string") return { label: raw.trim(), description: "" };
  if (!raw || typeof raw !== "object") return { label: "", description: "" };
  const label = String(raw.label ?? raw.text ?? raw.title ?? "").trim();
  return { label, description: String(raw.description ?? "").trim() };
}

function recommendedLast(option) {
  if (!RECOMMENDED_FIRST.test(option.label)) return option;
  return { ...option, label: `${option.label.replace(RECOMMENDED_FIRST, "")} (Recommended)` };
}

export function agyQuestions(input) {
  const list = Array.isArray(input?.questions) ? input.questions : [];
  const questions = [];
  for (const q of list) {
    const question = String(q?.question ?? "").trim();
    const options = (Array.isArray(q?.options) ? q.options : []).map(agyOption).filter((o) => o.label).map(recommendedLast);
    if (!question || options.length < 2) continue;
    const header = String(q?.header ?? "").trim();
    questions.push({ question, header, options, multiSelect: q?.is_multi_select === true || q?.multiSelect === true });
  }
  return questions;
}

export function agyQuestionEcho(input) {
  const list = Array.isArray(input?.questions) ? input.questions : [];
  return list.map((q) => {
    const options = (Array.isArray(q?.options) ? q.options : []).map(agyOption).filter((o) => o.label);
    return [String(q?.question ?? "").trim(), ...options.map((o, at) => `- [${at + 1}] ${o.label}`)].join("\n");
  }).join("\n");
}

const squeezed = (text) => String(text || "").replace(/\s+/g, " ").trim();

function pastEcho(ctx, chunk) {
  if (typeof ctx.echo !== "string") return chunk;
  const heard = ctx.echoHeard + chunk;
  const echo = squeezed(ctx.echo);
  if (echo.startsWith(squeezed(heard))) {
    ctx.echoHeard = heard;
    if (squeezed(heard) === echo) {
      ctx.echo = null;
      ctx.echoHeard = "";
    }
    return "";
  }
  ctx.echo = null;
  ctx.echoHeard = "";
  return heard;
}

function openAgyTool(ctx, id, held, servers) {
  const card = resolveCard(held, servers);
  held.resolvedName = card.name;
  held.emitted = true;
  if (card.name === AGY_QUESTION_TOOL && !ctx.replaying) {
    const cleaned = cleanQuestions(agyQuestions(card.input));
    if (!cleaned.error) {
      ctx.asked = cleaned.questions;
      ctx.echo = agyQuestionEcho(card.input);
      ctx.echoHeard = "";
    }
  }
  return [...flushPending(ctx), assistant([{ type: "tool_use", id, name: card.name, input: card.input }])];
}

function outputOfUpdate(update) {
  if (update.rawOutput !== undefined) {
    return typeof update.rawOutput === "object" ? JSON.stringify(update.rawOutput) : String(update.rawOutput);
  }
  return contentText(update.content);
}

export function translate(msg, ctx, { servers = [] } = {}) {
  if (msg?.method !== "session/update") return [];
  const update = msg.params?.update || {};
  const kind = update.sessionUpdate;
  if (kind === "config_option_update" && Array.isArray(update.configOptions)) {
    ctx.configOptions = update.configOptions;
    return [];
  }
  if (ctx.muted) return [];
  if (kind === "agent_message_chunk") {
    const raw = update.content?.type === "text" ? update.content.text || "" : "";
    const shown = raw ? pastEcho(ctx, raw) : "";
    if (!shown) return [];
    const text = ctx.text ? shown : shown.replace(/^(?:\r?\n)+/, "");
    if (!text || (!ctx.text && !text.trim())) return [];
    const out = flushThought(ctx);
    ctx.text += text;
    out.push(streamDelta("text", text));
    return out;
  }
  if (kind === "agent_thought_chunk") {
    const text = update.content?.type === "text" ? update.content.text || "" : "";
    if (!text) return [];
    const out = flushMessage(ctx);
    ctx.thought += text;
    out.push(streamDelta("thinking", text));
    return out;
  }
  if (kind === "tool_call") {
    const id = update.toolCallId;
    if (!id) return [];
    const held = {
      name: update.name || "",
      title: update.title || "",
      kind: update.kind || "",
      args: update.args,
      rawInput: update.rawInput,
      path: update.locations?.[0]?.path || "",
      output: "",
      emitted: false,
    };
    const out = [];
    const hasPayload = (held.rawInput && typeof held.rawInput === "object")
      || (held.args && typeof held.args === "object")
      || !!held.path
      || !!held.title
      || !!held.name;
    const finished = update.status === "completed" || update.status === "failed";
    if (hasPayload || finished) out.push(...openAgyTool(ctx, id, held, servers));
    if (finished) {
      out.push(toolResult(id, outputOfUpdate(update), update.status === "failed"));
    } else {
      ctx.open.set(id, held);
    }
    return out;
  }
  if (kind === "tool_call_update") {
    const id = update.toolCallId;
    const held = ctx.open.get(id);
    if (!held) return [];
    if (update.name) held.name = update.name;
    if (update.title) held.title = update.title;
    if (update.kind) held.kind = update.kind;
    if (update.args && typeof update.args === "object") held.args = update.args;
    if (update.rawInput && typeof update.rawInput === "object") held.rawInput = update.rawInput;
    if (!held.path && update.locations?.[0]?.path) held.path = update.locations[0].path;
    const out = [];
    if (update.status === "completed" || update.status === "failed") {
      if (!held.emitted) out.push(...openAgyTool(ctx, id, held, servers));
      ctx.open.delete(id);
      out.push(toolResult(id, outputOfUpdate(update), update.status === "failed"));
      return out;
    }
    if (!held.emitted && (held.rawInput || held.args)) {
      out.push(...openAgyTool(ctx, id, held, servers));
    }
    return out;
  }
  return translateKimiAcp(msg, ctx);
}

export function finishTurn(ctx, stopReason, sessionId = "", error = "") {
  return [...flushPending(ctx), ...baseFinishTurn(ctx, stopReason, sessionId, error)];
}

const GLOG_NOISE = /^[IW]\d{4}\s/;
const RPC_ECHO_NOISE = /^\s*Error handling (?:request|notification)\b/i;

export function stderrTrouble(rawLine) {
  const line = String(rawLine || "").trim();
  if (!line || GLOG_NOISE.test(line) || RPC_ECHO_NOISE.test(line)) return null;
  return acpStderrTrouble(line);
}

export const AGY_MCP_CATALOG = ".gemini/antigravity-cli/mcp";
export const AGY_LOG_DIR = ".gemini/antigravity-cli/log";
export const MCP_GRACE_MS = 20000;
export const MCP_SIGN_IN_HINT = "agy listed no tools for this server. If it needs a login, run agy in a terminal in the hub folder, type /mcp, authenticate it, then reopen this chat.";

const SUFFIXED = /_[0-9a-f]{8}$/;
const MCP_LOG_TROUBLE = [
  /OAuth setup failed for (\S+?): (.+)$/,
  /MCP server connection closed unexpectedly for (\S+?): (.+)$/,
];

const GLOG_STAMP = /^[IWEF](\d{2})(\d{2})\s+(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?/;

export function glogTime(line, now = Date.now()) {
  const hit = GLOG_STAMP.exec(String(line || "").trim());
  if (!hit) return 0;
  const [, month, day, hour, minute, second, fraction = "0"] = hit;
  const year = new Date(now).getFullYear();
  const at = (y) => new Date(y, Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second), Math.floor(Number(fraction.padEnd(6, "0")) / 1000)).getTime();
  const guess = at(year);
  return guess > now + 86400000 ? at(year - 1) : guess;
}

export function mcpTroubleFromLog(rawLine, now = Date.now()) {
  const line = String(rawLine || "").trim();
  for (const pattern of MCP_LOG_TROUBLE) {
    const hit = pattern.exec(line);
    if (!hit || /context canceled\s*$/.test(hit[2])) continue;
    return { server: hit[1].replace(SUFFIXED, ""), error: hit[2].trim(), at: glogTime(line, now) };
  }
  return null;
}

export function readAgyTrouble(logDir, pid) {
  const trouble = {};
  if (!pid) return trouble;
  let file = "";
  try { file = readdirSync(logDir).find((one) => one.startsWith("acp-server-") && one.endsWith(`-${pid}.log`)) || ""; } catch { return trouble; }
  if (!file) return trouble;
  let text = "";
  try { text = readFileSync(join(logDir, file), "utf8"); } catch { return trouble; }
  for (const line of text.split("\n")) {
    const hit = mcpTroubleFromLog(line);
    if (hit) trouble[hit.server] = { error: hit.error, at: hit.at };
  }
  return trouble;
}

export function readAgyCatalog(dir) {
  const catalog = {};
  let names = [];
  try { names = readdirSync(dir); } catch { return catalog; }
  for (const folder of names) {
    const tools = [];
    let at = 0;
    let files = [];
    try { files = readdirSync(join(dir, folder)); } catch { continue; }
    for (const file of files) {
      if (!file.endsWith(".json")) continue;
      tools.push(basename(file, ".json"));
      try { at = Math.max(at, statSync(join(dir, folder, file)).mtimeMs); } catch {}
    }
    const server = folder.replace(SUFFIXED, "");
    if (tools.length && (!catalog[server] || catalog[server].at < at)) catalog[server] = { tools: tools.sort(), at };
  }
  return catalog;
}

export function mcpStatusFromAgy({ servers = [], catalog = {}, trouble = {}, openedAt = 0, now = Date.now(), graceMs = MCP_GRACE_MS, oauthMeta = {} } = {}) {
  return (servers || []).map((s) => {
    const name = s?.name || "";
    const listed = catalog[name];
    const said = trouble[name];
    const failure = typeof said === "string" ? { error: said, at: 0 } : said;
    const fresh = openedAt && listed && listed.at >= openedAt - 2000;
    const meta = oauthMeta?.[name];
    if (meta?.proxied) {
      if (meta.grantNeedsAuth) return { name, status: "needs-auth", error: meta.authError || "", tools: [] };
      if (fresh) return { name, status: "connected", error: "", tools: listed.tools };
      if (!openedAt || now - openedAt < graceMs) return { name, status: "pending", error: "", tools: [] };
      if (failure) return { name, status: "failed", error: failure.error, tools: [] };
      return { name, status: "failed", error: MCP_SIGN_IN_HINT, tools: [] };
    }
    if (meta?.oauthCandidate) {
      if (fresh && !(failure && failure.at > listed.at)) return { name, status: "connected", error: "", tools: listed.tools };
      if (meta.grantNeedsAuth) return { name, status: "needs-auth", error: meta.authError || "", tools: [] };
      if (failure) {
        if (/OAuth setup failed|unauthorized|401/i.test(failure.error)) return { name, status: "needs-auth", error: "", tools: [] };
        return { name, status: "failed", error: failure.error, tools: [] };
      }
      if (!openedAt || now - openedAt < graceMs) return { name, status: "pending", error: "", tools: [] };
      if (meta.oauthEvidence === true) return { name, status: "needs-auth", error: "", tools: [] };
      if (meta.oauthEvidence === undefined) return { name, status: "pending", error: "", tools: [] };
      return { name, status: "failed", error: MCP_SIGN_IN_HINT, tools: [] };
    }
    if (fresh && !(failure && failure.at > listed.at)) return { name, status: "connected", error: "", tools: listed.tools };
    if (failure) return { name, status: "failed", error: failure.error, tools: [] };
    if (!openedAt || now - openedAt < graceMs) return { name, status: "pending", error: "", tools: [] };
    return { name, status: "failed", error: MCP_SIGN_IN_HINT, tools: [] };
  });
}
