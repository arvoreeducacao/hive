import { createReadStream } from "node:fs";
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { createInterface } from "node:readline";
import { homedir, hostname } from "node:os";
import { join, basename, dirname } from "node:path";
import { findChat, unfoldedPath } from "../lib/chat-fold.mjs";
import { createChatSpend, replyLog } from "./chat-spend.mjs";
import { firstHourOf, localDate } from "./cost-history.mjs";
import { asUtf8, eachLine } from "./transcript-lines.mjs";

const PROJECTS_ROOT = join(homedir(), ".claude", "projects");
const HIVE_ROOT = process.env.HIVE_HOME || join(homedir(), ".hive");
const OWN_AGENT = /^(codex|kimi|kiro|cursor|gemini|antigravity|opencode)$/;
const BUCKET_MS = 60_000;
const HOUR_MS = 3_600_000;

const RE_TIMESTAMP = /"timestamp":"([^"]{20,30})"/;

const SESSION_MARKS = ['-title"', '"type":"pr-link"', '"promptSource":"typed"', '"origin":{"kind":"human"', '"interruptedMessageId"'];

const ENTRYPOINT_MARK = '"entrypoint":"';

const OPENED_BY_HAND = ['cli"', 'sdk-ts"', 'claude-desktop"'];

const ENVELOPE_CHARS = 2000;

function minuteOf(iso) {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : Math.floor(t / BUCKET_MS);
}

function dayOf(minute) {
  return new Date(minute * BUCKET_MS).toISOString().slice(0, 10);
}

function tokensOf(u) {
  if (!u) return null;
  return {
    input: u.input_tokens ?? 0,
    output: u.output_tokens ?? 0,
    cache_read: u.cache_read_input_tokens ?? 0,
    cache_write: u.cache_creation_input_tokens ?? 0,
  };
}

function zeroTokens() {
  return { input: 0, output: 0, cache_read: 0, cache_write: 0 };
}

function add(target, part) {
  for (const k of Object.keys(target)) target[k] += part[k] ?? 0;
}

function totalOf(t) {
  return t.input + t.output + t.cache_read + t.cache_write;
}

function addToBucket(buckets, key, model, usage) {
  let models = buckets.get(key);
  if (!models) {
    models = new Map();
    buckets.set(key, models);
  }
  let tokens = models.get(model);
  if (!tokens) {
    tokens = zeroTokens();
    models.set(model, tokens);
  }
  add(tokens, usage);
}

function addSpend(s, at, model, usage) {
  if (!Number.isFinite(at) || totalOf(usage) === 0) return;
  addToBucket(s.spendByDay, localDate(at), model, usage);
  addToBucket(s.spendByHour, Math.floor(at / HOUR_MS) * HOUR_MS, model, usage);
}

async function listHelpers(sideDir) {
  try {
    const names = await readdir(join(sideDir, "subagents"), { recursive: true });
    return names.filter((name) => name.endsWith(".jsonl")).map((name) => join(sideDir, "subagents", name));
  } catch {
    return [];
  }
}

async function listTranscripts(root) {
  const found = [];
  let projects;
  try {
    projects = await readdir(root, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const project of projects) {
    if (!project.isDirectory()) continue;
    const projectDir = join(root, project.name);
    for (const entry of await readdir(projectDir, { withFileTypes: true })) {
      const path = join(projectDir, entry.name);
      if (entry.isFile() && unfoldedPath(entry.name).endsWith(".jsonl")) {
        found.push({ project: project.name, session: basename(unfoldedPath(entry.name), ".jsonl"), path, helper: false });
      } else if (entry.isDirectory()) {
        for (const helper of await listHelpers(path)) found.push({ project: project.name, session: entry.name, path: helper, helper: true });
      }
    }
  }
  return found;
}

async function countSubagents(jsonlPath) {
  const sideDir = unfoldedPath(jsonlPath).replace(/\.jsonl$/, "");
  try {
    const files = await readdir(join(sideDir, "subagents"));
    const metas = files.filter((f) => f.endsWith(".meta.json"));
    const kinds = {};
    for (const m of metas) {
      try {
        const o = JSON.parse(await readFile(join(sideDir, "subagents", m), "utf8"));
        const t = o.agentType || "unknown";
        kinds[t] = (kinds[t] ?? 0) + 1;
      } catch {
        kinds.unreadable = (kinds.unreadable ?? 0) + 1;
      }
    }
    return { total: metas.length, kinds };
  } catch {
    return { total: 0, kinds: {} };
  }
}

/* the other agents keep no transcript under ~/.claude; what the hive holds for them is the
   record their driver writes and the events file, which carries every turn, every reply's
   usage and every tool call — enough to count them the way a Claude session is counted. */
async function listHiveChats(root) {
  const own = [];
  const seats = new Map();
  let files;
  try {
    files = await readdir(join(root, "sessions"), { withFileTypes: true });
  } catch {
    return { own, seats };
  }
  for (const f of files) {
    if (!f.isFile() || !f.name.endsWith(".json")) continue;
    let meta;
    try {
      meta = JSON.parse(await readFile(join(root, "sessions", f.name), "utf8"));
    } catch {
      continue;
    }
    const agent = String(meta?.agent || "");
    const name = f.name.replace(/\.json$/, "");
    const session = String(meta?.session_id || name);
    const seat = { name, title: meta?.title || "", cwd: meta?.cwd || "", model: meta?.model || "", updated: String(meta?.updated || ""), context: Number(meta?.idle_compact?.tokens || meta?.context_gauge?.used) || 0 };
    if (!seats.has(session) || seats.get(session).updated <= seat.updated) seats.set(session, seat);
    if (!OWN_AGENT.test(agent)) continue;
    own.push({ session, project: "hive", path: join(root, "events", `${name}.ndjson`), agent, meta });
  }
  return { own, seats };
}

async function readOwnSession(item, spend) {
  const s = {
    session: item.session,
    project: item.project,
    path: item.path,
    agent: item.agent,
    title: item.meta.title || null,
    cwds: new Set(item.meta.cwd ? [item.meta.cwd] : []),
    branches: new Set(),
    models: new Map(),
    tools: new Map(),
    prs: new Set(),
    human_turns: 0,
    replies: 0,
    interruptions: 0,
    api_errors: 0,
    lines: 0,
    interactive: true,
    minutes: new Set(),
    first: null,
    last: null,
    tokens: zeroTokens(),
    spendByDay: new Map(),
    spendByHour: new Map(),
    subagents: { total: 0, kinds: {} },
  };
  let model = item.meta.model || "";
  let stream;
  try {
    stream = createReadStream(item.path, { encoding: "utf8" });
  } catch {
    return s;
  }
  const reader = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of reader) {
      if (line.length < 2) continue;
      s.lines += 1;
      let o;
      try {
        o = JSON.parse(line);
      } catch {
        continue;
      }
      if (o.replayed || o.type === "stream_event") continue;
      const min = minuteOf(o.ts || "");
      if (min !== null && (o.type === "user" || o.type === "assistant" || o.type === "result")) {
        s.minutes.add(min);
        if (s.first === null || min < s.first) s.first = min;
        if (s.last === null || min > s.last) s.last = min;
      }
      if (o.type === "system" && o.subtype === "init" && o.model) model = o.model;
      if (o.type === "user" && o.subtype === "say") s.human_turns += 1;
      if (o.type === "assistant" && Array.isArray(o.message?.content)) {
        for (const chunk of o.message.content) {
          if (chunk && chunk.type === "tool_use" && chunk.name) s.tools.set(chunk.name, (s.tools.get(chunk.name) ?? 0) + 1);
        }
      }
      if (o.type === "result") {
        s.replies += 1;
        if (o.subtype === "interrupted") s.interruptions += 1;
        if (o.is_error) s.api_errors += 1;
        const usage = tokensOf(o.usage);
        if (usage) {
          add(s.tokens, usage);
          s.models.set(model || "unknown", (s.models.get(model || "unknown") ?? 0) + 1);
          addSpend(s, Date.parse(o.ts || ""), model || "unknown", usage);
        }
        spend.addTurn(item.session, { at: Date.parse(o.ts || ""), model: model || "unknown", tokens: usage || zeroTokens() });
      }
    }
  } catch {
    return s;
  }
  return s;
}

function blankSession(item) {
  return {
    session: item.session,
    project: item.project,
    path: item.path,
    agent: "claude",
    title: null,
    named: "",
    cwds: new Set(),
    branches: new Set(),
    models: new Map(),
    tools: new Map(),
    prs: new Set(),
    human_turns: 0,
    replies: 0,
    interruptions: 0,
    api_errors: 0,
    lines: 0,
    interactive: false,
    minutes: new Set(),
    first: null,
    last: null,
    tokens: zeroTokens(),
    spendByDay: new Map(),
    spendByHour: new Map(),
  };
}

function openedByHand(line) {
  const at = line.indexOf(ENTRYPOINT_MARK);
  return at !== -1 && OPENED_BY_HAND.some((mark) => line.startsWith(mark, at + ENTRYPOINT_MARK.length));
}

function isToolResult(line) {
  const envelope = line.slice(0, ENVELOPE_CHARS);
  return envelope.includes('"role":"user"') && envelope.includes('"type":"tool_result"');
}

function parsed(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

async function readTranscript(item, { whole, insights, spend }) {
  const s = whole ? blankSession(item) : null;
  const usageByRequest = new Map();
  const log = replyLog();

  await eachLine(item.path, (line) => {
    if (line.length < 2) return;

    if (s) {
      s.lines += 1;
      const mt = RE_TIMESTAMP.exec(line);
      if (mt) {
        const min = minuteOf(mt[1]);
        if (min !== null) {
          s.minutes.add(min);
          if (s.first === null || min < s.first) s.first = min;
          if (s.last === null || min > s.last) s.last = min;
        }
      }
      if (!s.interactive && openedByHand(line)) s.interactive = true;
    }

    if (isToolResult(line)) return;
    const isAssistant = line.includes('"type":"assistant"');
    if (!isAssistant) {
      if (spend && line.includes('"subtype":"compact_boundary"')) log.restart();
      if (!s || !SESSION_MARKS.some((mark) => line.includes(mark))) return;
    }

    const o = parsed(line);
    if (!o) return;

    if (s) {
      if (o.cwd) s.cwds.add(asUtf8(o.cwd));
      if (o.gitBranch) s.branches.add(asUtf8(o.gitBranch));
      if (o.type === "ai-title" && o.aiTitle && !s.title) s.title = asUtf8(o.aiTitle);
      if (o.type === "custom-title" && o.customTitle) s.named = asUtf8(o.customTitle);
      if (o.type === "pr-link" && o.prUrl) s.prs.add(asUtf8(o.prUrl));
      if (o.type === "user") {
        if ((o.promptSource === "typed" || o.origin?.kind === "human") && !o.isMeta) s.human_turns += 1;
        if (o.interruptedMessageId) s.interruptions += 1;
      }
    }

    if (o.type !== "assistant") return;

    const msg = o.message ?? {};
    const tokens = tokensOf(msg.usage);
    const at = Date.parse(o.timestamp ?? "");

    if (tokens && insights) insights.take(item, o, tokens, at);
    if (tokens && spend) log.take({ key: msg.id || o.requestId || o.uuid, at, model: msg.model ?? "unknown", tokens, helper: o.isSidechain });
    if (!s) return;

    if (o.isApiErrorMessage) s.api_errors += 1;
    const key = o.requestId || o.uuid;
    if (tokens && key) {
      const previous = usageByRequest.get(key);
      if (!previous || totalOf(tokens) > totalOf(previous.usage)) usageByRequest.set(key, { usage: tokens, model: msg.model ?? "unknown", at });
    }

    if (Array.isArray(msg.content)) {
      for (const chunk of msg.content) {
        if (chunk && chunk.type === "tool_use" && chunk.name) {
          s.tools.set(chunk.name, (s.tools.get(chunk.name) ?? 0) + 1);
        }
      }
    }
  });

  if (spend) spend.addTranscript(item.session, log, { helper: item.helper });
  if (!s) return null;

  s.replies = usageByRequest.size;
  for (const { usage, model, at } of usageByRequest.values()) {
    add(s.tokens, usage);
    s.models.set(model, (s.models.get(model) ?? 0) + 1);
    addSpend(s, at, model, usage);
  }

  s.subagents = await countSubagents(item.path);
  return s;
}

function longestStreak(days) {
  const sorted = [...days].sort();
  let best = 0;
  let current = 0;
  let previous = null;
  for (const d of sorted) {
    const today = Date.parse(`${d}T00:00:00Z`);
    current = previous !== null && today - previous === 86_400_000 ? current + 1 : 1;
    if (current > best) best = current;
    previous = today;
  }
  return best;
}

function currentStreak(days, today) {
  const set = new Set(days);
  let n = 0;
  let cursor = Date.parse(`${today}T00:00:00Z`);
  if (!set.has(new Date(cursor).toISOString().slice(0, 10))) cursor -= 86_400_000;
  while (set.has(new Date(cursor).toISOString().slice(0, 10))) {
    n += 1;
    cursor -= 86_400_000;
  }
  return n;
}

function topN(map, n) {
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, times]) => ({ name, times }));
}

function aggregateConcurrency(sessions) {
  const byMinute = new Map();
  for (const s of sessions) {
    for (const min of s.minutes) {
      let set = byMinute.get(min);
      if (!set) {
        set = new Set();
        byMinute.set(min, set);
      }
      set.add(s.session);
    }
  }

  const distribution = new Map();
  const byDay = new Map();
  let peak = 0;
  let at = null;
  let concurrencySum = 0;

  for (const [min, set] of byMinute) {
    const c = set.size;
    concurrencySum += c;
    distribution.set(c, (distribution.get(c) ?? 0) + 1);
    if (c > peak) {
      peak = c;
      at = new Date(min * BUCKET_MS).toISOString();
    }
    const day = dayOf(min);
    let d = byDay.get(day);
    if (!d) {
      d = { date: day, active_minutes: 0, sum: 0, peak: 0, sessions: new Set() };
      byDay.set(day, d);
    }
    d.active_minutes += 1;
    d.sum += c;
    if (c > d.peak) d.peak = c;
    for (const id of set) d.sessions.add(id);
  }

  const activeMinutes = byMinute.size;
  return {
    byMinute,
    byDay,
    summary: {
      bucket_minutes: BUCKET_MS / 60_000,
      active_minutes: activeMinutes,
      peak,
      at,
      mean_when_active: activeMinutes ? Number((concurrencySum / activeMinutes).toFixed(2)) : 0,
      distribution: Object.fromEntries([...distribution.entries()].sort((a, b) => a[0] - b[0])),
      minutes_with_2_plus: [...distribution.entries()].reduce((acc, [c, m]) => (c >= 2 ? acc + m : acc), 0),
    },
  };
}

const INSIGHT_WINDOW_HOURS = 24;
const INSIGHT_MIN_PERCENT = 10;
const INSIGHT_OVERSIZED_BYTES = 209_715_200;
const CACHE_MISS_TOKENS = 100_000;
const LONG_CONTEXT_TOKENS = 150_000;
const PARALLEL_BUCKET_MS = 300_000;
const PARALLEL_FROM = 4;
const SUBAGENT_REQUESTS_FROM = 3;
const SUBAGENT_COST_SHARE = 0.5;
const CRON_HOURS_FROM = 8;

function modelTierOf(model) {
  const m = model.toLowerCase();
  if (m.includes("opus")) return 5;
  if (m.includes("haiku")) return 1;
  return 3;
}

function insightCostOf(tokens, tier) {
  return (tokens.cache_read + tokens.input * 10 + tokens.cache_write * 12.5 + tokens.output * 50) * tier;
}

function limitsInsights(now) {
  const cutoffMs = now - INSIGHT_WINDOW_HOURS * 3_600_000;
  const seen = new Set();
  let total = 0;
  let cacheMiss = 0;
  let longContext = 0;
  const bySession = new Map();
  const byBucket = new Map();
  const bySkill = new Map();
  const byServer = new Map();

  const covers = (file) => file.mtimeMs >= cutoffMs && file.size <= INSIGHT_OVERSIZED_BYTES;

  function take(item, o, tokens, ts) {
    if (Number.isNaN(ts) || ts < cutoffMs || totalOf(tokens) === 0) return;
    const key = o.requestId || o.message?.id || o.uuid;
    if (key) {
      if (seen.has(key)) return;
      seen.add(key);
    }
    const sessionId = o.sessionId || basename(unfoldedPath(item.path), ".jsonl");
    const cost = insightCostOf(tokens, modelTierOf(o.message?.model ?? ""));
    total += cost;
    if (tokens.input > CACHE_MISS_TOKENS) cacheMiss += cost;
    if (totalOf(tokens) - tokens.output > LONG_CONTEXT_TOKENS) longContext += cost;

    let session = bySession.get(sessionId);
    if (!session) {
      session = { cost: 0, subCost: 0, subCount: 0, hours: new Set() };
      bySession.set(sessionId, session);
    }
    session.cost += cost;
    if (o.isSidechain) {
      session.subCost += cost;
      session.subCount += 1;
    }
    session.hours.add(Math.floor(ts / 3_600_000));

    const bucketKey = Math.floor(ts / PARALLEL_BUCKET_MS);
    let bucket = byBucket.get(bucketKey);
    if (!bucket) {
      bucket = { sids: new Set(), cost: 0 };
      byBucket.set(bucketKey, bucket);
    }
    bucket.sids.add(sessionId);
    bucket.cost += cost;

    if (o.attributionSkill) bySkill.set(o.attributionSkill, (bySkill.get(o.attributionSkill) ?? 0) + cost);
    if (o.attributionMcpServer) byServer.set(o.attributionMcpServer, (byServer.get(o.attributionMcpServer) ?? 0) + cost);
  }

  return { covers, take, summary: () => insightSummary({ total, cacheMiss, longContext, bySession, byBucket, bySkill, byServer }) };
}

function insightSummary({ total, cacheMiss, longContext, bySession, byBucket, bySkill, byServer }) {
  if (!total) return null;

  let highParallel = 0;
  for (const bucket of byBucket.values()) if (bucket.sids.size >= PARALLEL_FROM) highParallel += bucket.cost;

  let subagentHeavy = 0;
  let cron = 0;
  for (const session of bySession.values()) {
    if (session.subCount >= SUBAGENT_REQUESTS_FROM || (session.cost > 0 && session.subCost / session.cost > SUBAGENT_COST_SHARE)) subagentHeavy += session.cost;
    if (session.hours.size >= CRON_HOURS_FROM) cron += session.cost;
  }

  const pct = (cost) => Math.round((cost / total) * 100);
  const items = [
    { kind: "cache_miss", percent: pct(cacheMiss) },
    { kind: "long_context", percent: pct(longContext) },
    { kind: "subagent_heavy", percent: pct(subagentHeavy) },
    { kind: "high_parallel", percent: pct(highParallel) },
    { kind: "cron", percent: pct(cron) },
    ...[...bySkill.entries()].map(([name, cost]) => ({ kind: "skill", name: asUtf8(name), percent: pct(cost) })),
    ...[...byServer.entries()].map(([name, cost]) => ({ kind: "mcp", name: asUtf8(name), percent: pct(cost) })),
  ]
    .filter((i) => i.percent >= INSIGHT_MIN_PERCENT)
    .sort((a, b) => b.percent - a.percent);
  return items.length ? { window_hours: INSIGHT_WINDOW_HOURS, items } : null;
}

function hourProfile(byMinute) {
  const hours = Array.from({ length: 24 }, () => ({ active_minutes: 0, concurrency_sum: 0 }));
  for (const [min, set] of byMinute) {
    const h = new Date(min * BUCKET_MS).getUTCHours();
    hours[h].active_minutes += 1;
    hours[h].concurrency_sum += set.size;
  }
  return hours.map((h, i) => ({
    hour_utc: i,
    active_minutes: h.active_minutes,
    mean_concurrency: h.active_minutes ? Number((h.concurrency_sum / h.active_minutes).toFixed(2)) : 0,
  }));
}

function bucketOf(map, key) {
  let bucket = map.get(key);
  if (!bucket) {
    bucket = { sessions: new Set(), models: new Map() };
    map.set(key, bucket);
  }
  return bucket;
}

function mergeModels(into, models) {
  for (const [model, tokens] of models) {
    const held = into.get(model);
    if (held) add(held, tokens);
    else into.set(model, { ...tokens });
  }
}

function bucketRows(map, keyName, keyOf) {
  return [...map.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([key, bucket]) => ({ [keyName]: keyOf(key), sessions: [...bucket.sessions].sort(), models: Object.fromEntries(bucket.models) }));
}

function spendBuckets(active, chats, now) {
  const firstHour = firstHourOf(now);
  const days = new Map();
  const hours = new Map();
  for (const s of active) {
    for (const [date, models] of s.spendByDay) mergeModels(bucketOf(days, date).models, models);
    for (const [hour, models] of s.spendByHour) if (hour >= firstHour && hour <= now) mergeModels(bucketOf(hours, hour).models, models);
  }
  for (const s of chats) {
    for (const min of s.minutes) {
      const at = min * BUCKET_MS;
      bucketOf(days, localDate(at)).sessions.add(s.session);
      const hour = Math.floor(at / HOUR_MS) * HOUR_MS;
      if (hour >= firstHour && hour <= now) bucketOf(hours, hour).sessions.add(s.session);
    }
  }
  return {
    days: bucketRows(days, "date", (date) => date),
    hours: bucketRows(hours, "at", (hour) => new Date(hour).toISOString()),
  };
}

function chatRows(spend, sessions, seats) {
  const known = new Map(sessions.map((s) => [s.session, s]));
  const chats = [];
  const silent = [];
  for (const { silent: unreported, ...row } of spend.rows()) {
    const session = known.get(row.session);
    const seat = seats.get(row.session);
    if (!seat && !session?.interactive) continue;
    const chat = {
      ...row,
      context: seat?.context || row.context,
      seat: seat?.name || "",
      title: seat?.title || session?.named || session?.title || "",
      agent: session?.agent || "claude",
      cwd: seat?.cwd || [...(session?.cwds || [])][0] || "",
      model: seat?.model || "",
    };
    if (unreported) silent.push(chat);
    else if (row.usd > 0) chats.push(chat);
  }
  return { days: spend.window.dates, rows: chats, silent };
}

function defaultPerson() {
  return (process.env.HIVE_PERSON || basename(homedir()) || "unknown")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function parseArgs(argv) {
  const options = { since: null, out: null, person: defaultPerson(), sessions: false, limit: 0, hiveRoot: "" };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--since") options.since = argv[++i];
    else if (a === "--out") options.out = argv[++i];
    else if (a === "--person") options.person = argv[++i];
    else if (a === "--limit") options.limit = Number(argv[++i]);
    else if (a === "--hive") options.hiveRoot = argv[++i];
    else if (a === "--sessions") options.sessions = true;
  }
  return options;
}

export async function extract({ since = null, person = defaultPerson(), limit = 0, root = PROJECTS_ROOT, hiveRoot = null, now = Date.now() } = {}) {
  const transcripts = await listTranscripts(root);
  const { own, seats } = hiveRoot ? await listHiveChats(hiveRoot) : { own: [], seats: new Map() };
  const cutoff = since ? Date.parse(`${since}T00:00:00Z`) : null;
  const insights = limitsInsights(now);
  const spend = createChatSpend({ now });

  const sessions = [];
  let counted = 0;
  for (const listed of [...transcripts, ...own]) {
    const found = await findChat(listed.path);
    if (!found) continue;
    const file = found.held;
    const item = { ...listed, path: found.path };
    const whole = !item.helper && (cutoff === null || file.mtimeMs >= cutoff) && (limit <= 0 || counted < limit);
    if (whole) counted += 1;
    const forInsights = !item.agent && insights.covers(file) ? insights : null;
    const forSpend = file.mtimeMs >= spend.window.since ? spend : null;
    if (!whole && !forInsights && !forSpend) continue;
    try {
      if (item.agent) {
        if (whole) sessions.push(await readOwnSession(item, spend));
        continue;
      }
      const session = await readTranscript(item, { whole, insights: forInsights, spend: forSpend });
      if (session) sessions.push(session);
    } catch (error) {
      process.stderr.write(`failed ${item.session}: ${error.message}\n`);
    }
  }

  const active = sessions.filter((s) => s.minutes.size > 0);
  const withActivity = active.filter((s) => s.interactive);
  const automated = active.filter((s) => !s.interactive);
  const { byMinute, byDay, summary } = aggregateConcurrency(withActivity);

  const automationTokens = zeroTokens();
  let automationMinutes = 0;
  for (const s of automated) {
    add(automationTokens, s.tokens);
    automationMinutes += s.minutes.size;
  }

  const tokens = zeroTokens();
  const models = new Map();
  const tools = new Map();
  const prs = new Set();
  const agents = new Map();
  let turns = 0;
  let replies = 0;
  let interruptions = 0;
  let apiErrors = 0;
  let subagents = 0;
  const subagentKinds = new Map();

  for (const s of withActivity) {
    add(tokens, s.tokens);
    agents.set(s.agent, (agents.get(s.agent) ?? 0) + 1);
    for (const [m, n] of s.models) models.set(m, (models.get(m) ?? 0) + n);
    for (const [f, n] of s.tools) tools.set(f, (tools.get(f) ?? 0) + n);
    for (const p of s.prs) prs.add(p);
    turns += s.human_turns;
    replies += s.replies;
    interruptions += s.interruptions;
    apiErrors += s.api_errors;
    subagents += s.subagents.total;
    for (const [t, n] of Object.entries(s.subagents.kinds)) subagentKinds.set(t, (subagentKinds.get(t) ?? 0) + n);
  }

  const tokensByDay = new Map();
  for (const s of withActivity) {
    const sessionTotal = totalOf(s.tokens);
    if (sessionTotal === 0 || s.minutes.size === 0) continue;
    const perMinute = sessionTotal / s.minutes.size;
    for (const min of s.minutes) {
      const day = dayOf(min);
      tokensByDay.set(day, (tokensByDay.get(day) ?? 0) + perMinute);
    }
  }

  const heatmap = [...byDay.values()]
    .map((d) => ({
      date: d.date,
      active_minutes: d.active_minutes,
      sessions: d.sessions.size,
      peak_concurrency: d.peak,
      mean_concurrency: Number((d.sum / d.active_minutes).toFixed(2)),
      estimated_tokens: Math.round(tokensByDay.get(d.date) ?? 0),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const days = heatmap.map((d) => d.date);
  const today = new Date().toISOString().slice(0, 10);
  const busiestDay = [...heatmap].sort((a, b) => b.active_minutes - a.active_minutes)[0] ?? null;
  const longest = [...withActivity].sort((a, b) => b.minutes.size - a.minutes.size)[0] ?? null;
  const windowDays = days.length ? Math.round((Date.parse(days.at(-1)) - Date.parse(days[0])) / 86_400_000) + 1 : 0;

  return {
    generated_at: new Date().toISOString(),
    machine: hostname(),
    person,
    source: root,
    hive: hiveRoot,
    window: { from: days[0] ?? null, to: days.at(-1) ?? null, calendar_days: windowDays },
    totals: {
      sessions_read: sessions.length,
      sessions_with_activity: withActivity.length,
      automation: {
        runs: automated.length,
        session_minutes: automationMinutes,
        tokens: { ...automationTokens, total: totalOf(automationTokens) },
      },
      active_minutes: summary.active_minutes,
      active_hours: Number((summary.active_minutes / 60).toFixed(1)),
      active_days: days.length,
      human_turns: turns,
      model_replies: replies,
      interruptions,
      api_errors: apiErrors,
      subagents_spawned: subagents,
      subagent_kinds: Object.fromEntries([...subagentKinds.entries()].sort((a, b) => b[1] - a[1])),
      prs_touched: prs.size,
      tokens: { ...tokens, total: totalOf(tokens) },
      agents: Object.fromEntries([...agents.entries()].sort((a, b) => b[1] - a[1])),
      top_model: topN(models, 1)[0]?.name ?? null,
      models: Object.fromEntries([...models.entries()].sort((a, b) => b[1] - a[1])),
      top_tools: topN(tools, 12),
      longest_streak_days: longestStreak(days),
      current_streak_days: currentStreak(days, today),
      busiest_day: busiestDay,
      longest_session: longest
        ? {
            session: longest.session,
            title: longest.title,
            active_minutes: longest.minutes.size,
            span_minutes: longest.last - longest.first + 1,
          }
        : null,
    },
    concurrency: summary,
    limits_insights: insights.summary(),
    heatmap,
    hour_of_day: hourProfile(byMinute),
    cost_buckets: spendBuckets(active, withActivity, now),
    chats: chatRows(spend, sessions, seats),
    sessions: withActivity
      .map((s) => ({
        session: s.session,
        project: s.project,
        agent: s.agent,
        title: s.title,
        start: new Date(s.first * BUCKET_MS).toISOString(),
        end: new Date(s.last * BUCKET_MS).toISOString(),
        active_minutes: s.minutes.size,
        span_minutes: s.last - s.first + 1,
        occupancy: Number((s.minutes.size / (s.last - s.first + 1)).toFixed(3)),
        human_turns: s.human_turns,
        replies: s.replies,
        tokens: { ...s.tokens, total: totalOf(s.tokens) },
        models: Object.fromEntries(s.models),
        subagents: s.subagents.total,
        prs: [...s.prs],
        branches: [...s.branches],
        cwds: [...s.cwds],
        transcript_lines: s.lines,
      }))
      .sort((a, b) => a.start.localeCompare(b.start)),
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const start = Date.now();
  const data = await extract({ ...options, hiveRoot: options.hiveRoot || HIVE_ROOT });
  if (!options.sessions) delete data.sessions;
  const text = JSON.stringify(data, null, 2);
  if (options.out) {
    await mkdir(dirname(options.out), { recursive: true });
    await writeFile(options.out, `${text}\n`);
    process.stderr.write(`${options.out} — ${data.totals.sessions_with_activity} sessions in ${((Date.now() - start) / 1000).toFixed(1)}s\n`);
  } else {
    process.stdout.write(`${text}\n`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    process.stderr.write(`${error.stack}\n`);
    process.exit(1);
  });
}
