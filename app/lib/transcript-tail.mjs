import { open } from "node:fs/promises";
import { asConversation, asTheyStand } from "../../server/engine/messages.mjs";
import { fromTheHive } from "../../server/engine/talk.mjs";
import { noteSender } from "../assets/archive-search.mjs";

const FIRST_READ = 512 * 1024;
const CHUNK = 4 * 1024 * 1024;
const READ_MOST = 128 * 1024 * 1024;
const ANSWER_MOST = 4000;
const NEW_LINE = 0x0a;
const WORDS_MOST = 4000;

const TOOL_ANSWER = '"type":"tool_result"';

const WRITTEN_MEANWHILE = '"type":"queued_command"';

export function holdsTalk(line) {
  if (line.includes(WRITTEN_MEANWHILE)) return true;
  if (line.includes('"type":"user"')) return !line.includes(TOOL_ANSWER) || (line.length < ANSWER_MOST && line.includes("Message "));
  return line.includes('"type":"assistant"') && (line.includes('"type":"text"') || line.includes("mcp__hive__say") || line.includes('"told"'));
}

const saidIn = ({ message }) => String(typeof message?.content === "string" ? message.content
  : Array.isArray(message?.content) ? message.content.filter((one) => one?.type === "text").map((one) => one.text).join("\n") : "").trim();

const isTalk = (entry) => (entry?.type === "user" || entry?.type === "assistant") && !entry.isMeta && !entry.isCompactSummary;

function asSaid(entry) {
  const { type, commandMode, prompt, timestamp } = entry?.attachment || {};
  if (type !== "queued_command" || commandMode !== "prompt") return entry;
  return { type: "user", message: { role: "user", content: prompt }, timestamp: timestamp || entry.timestamp };
}

const byAMachine = (text) => text.startsWith("<") || (fromTheHive(text) && !noteSender(text));

export function transcriptMessages(raw, cap = 40) {
  const entries = [];
  for (const line of String(raw || "").split("\n")) {
    if (!line.trim()) continue;
    try {
      const entry = asSaid(JSON.parse(line));
      if (isTalk(entry)) entries.push(entry);
    } catch {}
  }
  const out = [];
  for (const entry of asTheyStand(asConversation(entries))) {
    const text = saidIn(entry);
    if (!text || (entry.type === "user" && byAMachine(text))) continue;
    const before = out.at(-1);
    if (before && before.role === entry.type && before.text === text.slice(0, WORDS_MOST)) continue;
    out.push({ role: entry.type, text: text.slice(0, WORDS_MOST), at: entry.timestamp || "" });
  }
  return out.slice(-cap);
}

async function piece(file, from, to) {
  const buffer = Buffer.alloc(to - from);
  const { bytesRead } = await file.read(buffer, 0, buffer.length, from);
  return buffer.subarray(0, bytesRead);
}

export async function talkInTail(path, read, { enough = 40, first = FIRST_READ, chunk = CHUNK, most = READ_MOST } = {}) {
  const file = await open(path, "r");
  try {
    const { size } = await file.stat();
    let at = size;
    let cut = Buffer.alloc(0);
    let kept = [];
    let check = first;
    for (;;) {
      const from = Math.max(0, at - (at === size ? first : chunk));
      const raw = Buffer.concat([await piece(file, from, at), cut]);
      at = from;
      const start = at > 0 ? raw.indexOf(NEW_LINE) + 1 : 0;
      const whole = at === 0 || start > 0;
      cut = whole ? raw.subarray(0, start) : raw;
      if (whole) kept = [...raw.toString("utf8", start).split("\n").filter(holdsTalk), ...kept];
      const taken = size - at;
      const last = at === 0 || taken >= most;
      if (!last && taken < check) continue;
      const said = read(kept.join("\n"));
      if (last || said.length >= enough) return said;
      check = taken * 2;
    }
  } finally {
    await file.close();
  }
}
