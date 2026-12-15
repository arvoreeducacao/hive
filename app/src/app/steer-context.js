import { lastTurnAt } from "./timeline-rows.js";

const TASK_CHARS = 600;
const STEER_CHARS = 200;
const SAID_CHARS = 700;
const THINK_CHARS = 300;
const TOOL_ARG_CHARS = 120;
const MAX_TOOLS = 5;
const MAX_STEERS = 2;
const MAX_TOTAL_CHARS = 2000;

const compact = (text) => String(text || "").replace(/\s+/g, " ").trim();

const head = (text, max) => {
  const clean = compact(text);
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

const tail = (text, max) => {
  const clean = compact(text);
  return clean.length > max ? `…${clean.slice(clean.length - max + 1)}` : clean;
};

const plainFromParts = (parts) => {
  if (!Array.isArray(parts)) return "";
  return parts
    .map((part) => String(part?.html || part?.text || "").replace(/<[^>]+>/g, " "))
    .join(" ");
};

const toolSummary = (block) => {
  const name = compact(block?.name || block?.tool || "tool");
  const arg = head(block?.arg || "", TOOL_ARG_CHARS);
  const state = block?.running ? " (running)" : block?.stat === "bad" ? " (failed)" : "";
  return arg ? `- ${name}: ${arg}${state}` : `- ${name}${state}`;
};

function extractTurnContext(e) {
  const blocks = e?.conv?.blocks;
  if (!Array.isArray(blocks) || !blocks.length) return "";
  const steers = e.conv?.steers || new Set();
  const start = lastTurnAt(blocks, { steers });
  if (start < 0) return "";
  const turn = blocks.slice(start);
  const ask = turn[0];
  const entries = turn.slice(1);
  const sections = [];

  const task = head(ask?.text || "", TASK_CHARS);
  if (task) sections.push(`Task: ${task}`);

  const priorSteers = entries
    .filter((b) => b.kind === "bubble" && b.dataset?.cid && steers.has(b.dataset.cid))
    .slice(-MAX_STEERS)
    .map((b) => head(b.text || "", STEER_CHARS))
    .filter(Boolean);
  if (priorSteers.length) sections.push(`Earlier steers:\n${priorSteers.map((one) => `- ${one}`).join("\n")}`);

  const tools = entries.filter((b) => b.kind === "tool").slice(-MAX_TOOLS);
  if (tools.length) sections.push(`Recent steps:\n${tools.map(toolSummary).join("\n")}`);

  const latestSaid = entries.findLast((b) => b.kind === "said");
  const saidRaw = latestSaid
    ? (latestSaid === e.draft?.block && e.draft?.raw ? e.draft.raw : latestSaid.raw || plainFromParts(latestSaid.parts))
    : "";
  const saidTail = tail(saidRaw, SAID_CHARS);
  if (saidTail) sections.push(`Latest response:\n${saidTail}`);
  else {
    const liveThought = e.conv?.thinking?.text || entries.findLast((b) => b.kind === "think")?.body || "";
    const thoughtTail = tail(liveThought, THINK_CHARS);
    if (thoughtTail) sections.push(`Current thought:\n${thoughtTail}`);
  }

  return sections.join("\n\n").slice(0, MAX_TOTAL_CHARS);
}

export { MAX_TOTAL_CHARS, extractTurnContext };
