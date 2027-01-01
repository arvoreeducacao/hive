import { test } from "node:test";
import assert from "node:assert";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { extract } from "../extract-metrics.mjs";
import { localDate } from "../cost-history.mjs";

const stamp = new Date().toISOString();

function turnOf(entrypoint) {
  if (entrypoint === "cli") return { promptSource: "typed" };
  if (entrypoint === "claude-desktop") return { promptSource: "sdk", origin: { kind: "human" } };
  return { promptSource: "sdk" };
}

function transcript(entrypoint) {
  return [
    JSON.stringify({ type: "user", entrypoint, ...turnOf(entrypoint), timestamp: stamp, message: { role: "user", content: "hello" } }),
    JSON.stringify({ type: "assistant", requestId: `req_${entrypoint}`, timestamp: stamp, message: { model: "claude-opus-5", usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } })
  ].join("\n");
}

async function corpus(entrypoints) {
  const root = await mkdtemp(join(tmpdir(), "hive-usage-"));
  const project = join(root, "-home-me-work");
  await mkdir(project, { recursive: true });
  for (const [i, entrypoint] of entrypoints.entries()) {
    await writeFile(join(project, `session-${i}.jsonl`), `${transcript(entrypoint)}\n`);
  }
  return root;
}

test("a seat opened in the hive counts as a chat, just like the terminal", async () => {
  const root = await corpus(["cli", "sdk-ts"]);
  try {
    const data = await extract({ root });
    assert.equal(data.totals.sessions_with_activity, 2);
    assert.equal(data.totals.automation.runs, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("the headless calls the app makes itself stay out of the chat count", async () => {
  const root = await corpus(["cli", "sdk-ts", "sdk-cli", "sdk-cli"]);
  try {
    const data = await extract({ root });
    assert.equal(data.totals.sessions_with_activity, 2);
    assert.equal(data.totals.automation.runs, 2);
    assert.ok(data.totals.automation.tokens.total > 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a chat typed in the desktop app is a chat, not a background run", async () => {
  const root = await corpus(["claude-desktop", "sdk-cli"]);
  try {
    const data = await extract({ root });
    assert.equal(data.totals.sessions_with_activity, 1);
    assert.equal(data.totals.automation.runs, 1);
    assert.equal(data.totals.human_turns, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

const HIVE_STAMP = new Date().toISOString();

async function hiveCorpus() {
  const root = await mkdtemp(join(tmpdir(), "hive-own-"));
  await mkdir(join(root, "sessions"), { recursive: true });
  await mkdir(join(root, "events"), { recursive: true });
  await writeFile(join(root, "sessions", "bom-dia-kimi.json"), JSON.stringify({ agent: "kimi", cwd: "/home/me/hub", model: "kimi-code/k3", session_id: "session_4b046a2d", title: "saudacao matinal" }));
  await writeFile(join(root, "events", "bom-dia-kimi.ndjson"), [
    JSON.stringify({ seq: 1, ts: HIVE_STAMP, type: "driver", subtype: "started", agent: "kimi" }),
    JSON.stringify({ seq: 2, ts: HIVE_STAMP, type: "system", subtype: "init", model: "kimi-code/k3", replayed: true }),
    JSON.stringify({ seq: 3, ts: HIVE_STAMP, type: "user", subtype: "say", message: { role: "user", content: [{ type: "text", text: "Bom dia" }] } }),
    JSON.stringify({ seq: 4, ts: HIVE_STAMP, type: "stream_event", event: { type: "content_block_delta" } }),
    JSON.stringify({ seq: 5, ts: HIVE_STAMP, type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "Bash", input: {} }] } }),
    JSON.stringify({ seq: 6, ts: HIVE_STAMP, type: "assistant", replayed: true, message: { role: "assistant", content: [{ type: "tool_use", id: "t0", name: "Read", input: {} }] } }),
    JSON.stringify({ seq: 7, ts: HIVE_STAMP, type: "result", subtype: "success", usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 5 } })
  ].join("\n"));
  await writeFile(join(root, "sessions", "claude-seat.json"), JSON.stringify({ cwd: "/home/me/hub", session_id: "3f1c9a2e-1111-4222-8333-444455556666" }));
  await writeFile(join(root, "sessions", "no-events.json"), JSON.stringify({ agent: "kiro", session_id: "3eb09843-2a35" }));
  return root;
}

test("a kimi seat counts alongside the claude sessions: its turns, its tokens, its model and its tools, off the events file", async () => {
  const root = await corpus(["cli"]);
  const hiveRoot = await hiveCorpus();
  try {
    const data = await extract({ root, hiveRoot, since: null });
    assert.equal(data.totals.sessions_with_activity, 2);
    assert.deepEqual(data.totals.agents, { claude: 1, kimi: 1 });
    assert.equal(data.totals.tokens.input, 110);
    assert.equal(data.totals.tokens.output, 25);
    assert.equal(data.totals.tokens.cache_read, 5);
    assert.equal(data.totals.models["kimi-code/k3"], 1);
    assert.deepEqual(data.totals.top_tools, [{ name: "Bash", times: 1 }], "a replayed tool call was counted, or the live one was not");
    const kimi = data.sessions.find((s) => s.agent === "kimi");
    assert.equal(kimi.session, "session_4b046a2d");
    assert.equal(kimi.title, "saudacao matinal");
    assert.equal(kimi.human_turns, 1);
    assert.equal(kimi.replies, 1);
    assert.deepEqual(kimi.cwds, ["/home/me/hub"]);
    assert.equal(data.sessions.find((s) => s.agent === "claude").human_turns, 1);
    assert.equal(data.sessions.some((s) => s.session === "3eb09843-2a35"), false, "a record with no events file has no activity to count");
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(hiveRoot, { recursive: true, force: true });
  }
});

test("a hive folder that is not there is no reason to fail the claude count", async () => {
  const root = await corpus(["cli"]);
  try {
    const data = await extract({ root, hiveRoot: join(root, "no-such-hive") });
    assert.equal(data.totals.sessions_with_activity, 1);
    assert.deepEqual(data.totals.agents, { claude: 1 });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

const NOW = Date.parse("2026-11-30T15:30:00Z");

function line(fields) {
  return JSON.stringify(fields);
}

function reply({ request, model, at, input = 0, output = 0, cacheRead = 0, cacheWrite = 0 }) {
  return line({ type: "assistant", requestId: request, timestamp: at, message: { model, usage: { input_tokens: input, output_tokens: output, cache_read_input_tokens: cacheRead, cache_creation_input_tokens: cacheWrite } } });
}

async function spendCorpus() {
  const root = await mkdtemp(join(tmpdir(), "hive-spend-"));
  const project = join(root, "-home-me-work");
  await mkdir(project, { recursive: true });
  await writeFile(join(project, "chat-one.jsonl"), [
    line({ type: "user", entrypoint: "cli", promptSource: "typed", timestamp: "2026-11-20T12:00:00.000Z", message: { role: "user", content: "hi" } }),
    reply({ request: "req_a", model: "claude-opus-5-5", at: "2026-11-20T12:00:30.000Z", input: 10, output: 5, cacheRead: 100 }),
    reply({ request: "req_a", model: "claude-opus-5-5", at: "2026-11-20T12:00:40.000Z", input: 10, output: 50, cacheRead: 100 }),
    reply({ request: "req_b", model: "claude-haiku-4-5-20251001", at: "2026-11-20T12:01:00.000Z", input: 7, output: 3, cacheWrite: 20 }),
    reply({ request: "req_c", model: "claude-opus-5-5", at: "2026-11-30T13:10:00.000Z", input: 1, output: 2, cacheRead: 300, cacheWrite: 4 })
  ].join("\n"));
  await writeFile(join(project, "headless.jsonl"), [
    line({ type: "user", entrypoint: "sdk-cli", promptSource: "sdk", timestamp: "2026-11-30T13:20:00.000Z", message: { role: "user", content: "title" } }),
    reply({ request: "req_d", model: "claude-sonnet-5-5", at: "2026-11-30T13:20:10.000Z", input: 40, output: 8 })
  ].join("\n"));
  return root;
}

test("every reply lands in a bucket of its day and model, a streamed reply once, and the chats of each day are named", async () => {
  const root = await spendCorpus();
  try {
    const { cost_buckets: buckets } = await extract({ root, now: NOW });
    const first = localDate(Date.parse("2026-11-20T12:00:30.000Z"));
    const last = localDate(Date.parse("2026-11-30T13:10:00.000Z"));
    assert.deepEqual(buckets.days.map((day) => day.date), [first, last]);
    const [early, late] = buckets.days;
    assert.deepEqual(early.models, {
      "claude-opus-5-5": { input: 10, output: 50, cache_read: 100, cache_write: 0 },
      "claude-haiku-4-5-20251001": { input: 7, output: 3, cache_read: 0, cache_write: 20 }
    });
    assert.deepEqual(late.models, {
      "claude-opus-5-5": { input: 1, output: 2, cache_read: 300, cache_write: 4 },
      "claude-sonnet-5-5": { input: 40, output: 8, cache_read: 0, cache_write: 0 }
    }, "a background run spends too, so its tokens are in the day");
    assert.deepEqual(early.sessions, ["chat-one"]);
    assert.deepEqual(late.sessions, ["chat-one"], "a background run is no conversation");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("the last 24 hours come by the hour, and an older reply stays out of them", async () => {
  const root = await spendCorpus();
  try {
    const { cost_buckets: buckets } = await extract({ root, now: NOW });
    assert.deepEqual(buckets.hours, [{
      at: "2026-11-30T13:00:00.000Z",
      sessions: ["chat-one"],
      models: {
        "claude-opus-5-5": { input: 1, output: 2, cache_read: 300, cache_write: 4 },
        "claude-sonnet-5-5": { input: 40, output: 8, cache_read: 0, cache_write: 0 }
      }
    }]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

const WEEK_NOW = Date.parse("2026-11-30T15:30:00Z");
const DAYS_AGO = (days, clock = "12:00:00.000Z") => `${new Date(WEEK_NOW - days * 86_400_000).toISOString().slice(0, 10)}T${clock}`;

const typed = (at, entrypoint = "sdk-ts") => line({ type: "user", entrypoint, promptSource: "typed", origin: { kind: "human" }, timestamp: at, message: { role: "user", content: "go on" } });

function answer({ id, at, model = "claude-opus-5-5", side = false, input = 0, output = 0, cacheRead = 0, cacheWrite = 0 }) {
  return line({ type: "assistant", isSidechain: side, requestId: `req_${id}`, timestamp: at, message: { id: `msg_${id}`, model, role: "assistant", usage: { input_tokens: input, output_tokens: output, cache_read_input_tokens: cacheRead, cache_creation_input_tokens: cacheWrite } } });
}

async function weekOf(files, hive = null) {
  const root = await mkdtemp(join(tmpdir(), "hive-week-"));
  for (const [path, lines] of Object.entries(files)) {
    const file = join(root, "projects", "-home-me-work", path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, lines.join("\n"));
  }
  for (const [path, body] of Object.entries(hive || {})) {
    const file = join(root, "hive", path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body);
  }
  try {
    return (await extract({ root: join(root, "projects"), hiveRoot: hive ? join(root, "hive") : null, now: WEEK_NOW })).chats;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const near = (actual, expected, say) => assert.ok(Math.abs(actual - expected) < 1e-6, `${say || "value"}: ${actual} is not ${expected}`);

test("the week of a chat counts a streamed reply once, day by day, and leaves older replies out", async () => {
  const chats = await weekOf({
    "one.jsonl": [
      typed(DAYS_AGO(9)),
      answer({ id: "old", at: DAYS_AGO(9), output: 1_000_000 }),
      answer({ id: "a", at: DAYS_AGO(2), output: 100_000 }),
      answer({ id: "a", at: DAYS_AGO(2, "12:00:05.000Z"), output: 1_000_000 }),
      answer({ id: "b", at: DAYS_AGO(0), output: 500_000 })
    ]
  });
  assert.equal(chats.days.length, 7);
  assert.equal(chats.days.at(-1), localDate(WEEK_NOW));
  assert.equal(chats.rows.length, 1);
  const [one] = chats.rows;
  near(one.usd, 30);
  assert.deepEqual(one.days, [0, 0, 0, 0, 20, 0, 10]);
  assert.equal(one.last, DAYS_AGO(0));
});

test("what the helpers of a chat spend, nested ones included, falls on the chat that opened them", async () => {
  const chats = await weekOf({
    "lead.jsonl": [typed(DAYS_AGO(1)), answer({ id: "a", at: DAYS_AGO(1), output: 100_000 }), answer({ id: "side", at: DAYS_AGO(1), output: 50_000, side: true })],
    "lead/subagents/agent-1.jsonl": [answer({ id: "h1", at: DAYS_AGO(1), output: 200_000, side: true })],
    "lead/subagents/workflows/wf_1/agent-2.jsonl": [answer({ id: "h2", at: DAYS_AGO(0), output: 300_000, side: true }), answer({ id: "h1", at: DAYS_AGO(0), output: 200_000, side: true })]
  });
  assert.equal(chats.rows.length, 1);
  const [lead] = chats.rows;
  assert.equal(lead.session, "lead");
  near(lead.helpers_usd, 11, "helpers");
  near(lead.reply_usd, 2, "replies");
  near(lead.usd, 13, "all");
});

test("reading the conversation again is told apart from what is new, a lost cache and a summary included", async () => {
  const chats = await weekOf({
    "long.jsonl": [
      typed(DAYS_AGO(1)),
      answer({ id: "a", at: DAYS_AGO(1, "10:00:00.000Z"), cacheWrite: 100_000 }),
      answer({ id: "b", at: DAYS_AGO(1, "10:01:00.000Z"), cacheRead: 100_000, cacheWrite: 20_000, output: 10_000 }),
      answer({ id: "c", at: DAYS_AGO(1, "14:00:00.000Z"), cacheWrite: 160_000 }),
      line({ type: "system", subtype: "compact_boundary", timestamp: DAYS_AGO(1, "14:10:00.000Z") }),
      answer({ id: "d", at: DAYS_AGO(1, "14:11:00.000Z"), cacheWrite: 30_000, output: 1_000 })
    ]
  });
  const [long] = chats.rows;
  near(long.reread_usd, 0.02 + 0.6, "read again");
  near(long.reply_usd, 0.5 + 0.1 + 0.2 + 0.2 + 0.15 + 0.02, "new");
  near(long.reread_usd + long.reply_usd, long.usd, "all");
  assert.equal(long.context, 31_000);
});

test("a reply copied into a second chat is spent once, by the chat that had it first", async () => {
  const chats = await weekOf({
    "a-copy.jsonl": [typed(DAYS_AGO(1)), answer({ id: "later", at: DAYS_AGO(1), output: 10_000 }), answer({ id: "shared", at: DAYS_AGO(1), output: 100_000 })],
    "z-first.jsonl": [typed(DAYS_AGO(3)), answer({ id: "early", at: DAYS_AGO(3), output: 50_000 }), answer({ id: "shared", at: DAYS_AGO(1), output: 100_000 })]
  });
  assert.deepEqual(chats.rows.map((row) => row.session), ["z-first", "a-copy"]);
  near(chats.rows[0].usd, 3);
  near(chats.rows[1].usd, 0.2);
});

test("a chat takes its name and its size from the hive, then the name given to it, and headless runs stay out of the list", async () => {
  const chats = await weekOf({
    "in-hive.jsonl": [typed(DAYS_AGO(1)), line({ type: "ai-title", aiTitle: "Guess" }), answer({ id: "a", at: DAYS_AGO(1), output: 300_000 })],
    "named.jsonl": [typed(DAYS_AGO(1), "cli"), line({ type: "ai-title", aiTitle: "Guess" }), line({ type: "custom-title", customTitle: "Seleção do inverno" }), answer({ id: "b", at: DAYS_AGO(1), output: 200_000 })],
    "guessed.jsonl": [typed(DAYS_AGO(1), "cli"), line({ type: "ai-title", aiTitle: "Páginas" }), answer({ id: "c", at: DAYS_AGO(1), output: 100_000 })],
    "headless.jsonl": [line({ type: "user", entrypoint: "sdk-cli", timestamp: DAYS_AGO(1), message: { role: "user", content: "title it" } }), answer({ id: "d", at: DAYS_AGO(1), output: 400_000 })]
  }, { "sessions/seat-one.json": JSON.stringify({ session_id: "in-hive", title: "Winter list", cwd: "/home/me/hub", idle_compact: { tokens: 412_000 } }) });
  assert.deepEqual(chats.rows.map((row) => row.title), ["Winter list", "Seleção do inverno", "Páginas"]);
  assert.deepEqual(chats.rows.map((row) => row.seat), ["seat-one", "", ""]);
  assert.equal(chats.rows[0].context, 412_000);
  assert.equal(chats.rows[0].cwd, "/home/me/hub");
});

test("an agent that reports no spend is named apart, and one that does joins the list", async () => {
  const turn = (usage) => [
    JSON.stringify({ ts: DAYS_AGO(1), type: "user", subtype: "say", message: { role: "user", content: [] } }),
    JSON.stringify({ ts: DAYS_AGO(1), type: "result", subtype: "success", usage })
  ].join("\n");
  const chats = await weekOf({}, {
    "sessions/quiet.json": JSON.stringify({ agent: "cursor", session_id: "s-quiet", title: "Winter menu", model: "auto" }),
    "events/quiet.ndjson": turn({ input_tokens: 0, output_tokens: 0 }),
    "sessions/loud.json": JSON.stringify({ agent: "codex", session_id: "s-loud", title: "Spring menu", model: "gpt-5" }),
    "events/loud.ndjson": turn({ input_tokens: 1_000_000, output_tokens: 100_000, cache_read_input_tokens: 2_000_000 })
  });
  assert.deepEqual(chats.rows.map((row) => [row.title, row.agent]), [["Spring menu", "codex"]]);
  near(chats.rows[0].reread_usd, 0.25);
  near(chats.rows[0].reply_usd, 2.25);
  assert.deepEqual(chats.silent.map((row) => [row.title, row.agent, row.seat]), [["Winter menu", "cursor", "quiet"]]);
});

test("a tool result that quotes a transcript is not taken for a reply", async () => {
  const quoted = JSON.parse(answer({ id: "quoted", at: DAYS_AGO(1), output: 900_000 }));
  const chats = await weekOf({
    "reader.jsonl": [
      typed(DAYS_AGO(1)),
      line({ type: "user", timestamp: DAYS_AGO(1), message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "read" }] }, toolUseResult: quoted }),
      answer({ id: "a", at: DAYS_AGO(1), output: 100_000 })
    ]
  });
  near(chats.rows[0].usd, 2);
});
