import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { agyQuestionEcho, agyQuestions, newSessionContext, translate } from "../engine/antigravity-acp.mjs";
import { makeNativeQuestions } from "../engine/tool-questions.mjs";
import { seatSockPath } from "../engine/paths.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const S = "9f8bec2f-0764-4430-ad02-0c4de5293330";
const update = (u) => ({ method: "session/update", params: { sessionId: S, update: u } });
const feed = (ctx, updates) => updates.flatMap((u) => translate(update(u), ctx));

const ASKED = {
  questions: [{
    question: "How do you want to ship the finished changes?",
    is_multi_select: false,
    options: ["(Recommended) Open both PRs and ship to production", "Open both PRs as drafts", "Keep them in the local worktrees"],
  }],
};
const ECHO = "How do you want to ship the finished changes?\n- [1] (Recommended) Open both PRs and ship to production\n- [2] Open both PRs as drafts\n- [3] Keep them in the local worktrees\n";

const texts = (events) => events
  .filter((e) => e.type === "stream_event" || e.type === "assistant")
  .flatMap((e) => (e.type === "assistant" ? e.message.content.filter((b) => b.type === "text").map((b) => b.text) : [e.event?.delta?.text].filter(Boolean)));

test("agy questions take the card shape, with the recommended option marked the Claude way", () => {
  assert.deepEqual(agyQuestions(ASKED), [{
    question: "How do you want to ship the finished changes?",
    header: "",
    multiSelect: false,
    options: [
      { label: "Open both PRs and ship to production (Recommended)", description: "" },
      { label: "Open both PRs as drafts", description: "" },
      { label: "Keep them in the local worktrees", description: "" },
    ],
  }]);
  assert.equal(agyQuestionEcho(ASKED), ECHO.trimEnd());
});

test("an agy ask_question opens a card and hides the plain text agy writes for it", () => {
  const ctx = newSessionContext();
  const out = feed(ctx, [
    { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "All checks passed." } },
    { sessionUpdate: "tool_call", toolCallId: "call_q", name: "ask_question", rawInput: ASKED, status: "in_progress" },
    { sessionUpdate: "agent_message_chunk", content: { type: "text", text: ECHO } },
    { sessionUpdate: "tool_call_update", toolCallId: "call_q", status: "completed", rawOutput: "" },
  ]);
  assert.deepEqual(texts(out), ["All checks passed.", "All checks passed."]);
  assert.equal(ctx.asked.length, 1);
  assert.equal(ctx.asked[0].options[0].label, "Open both PRs and ship to production (Recommended)");
});

test("the echo agy writes after the tool already closed is hidden too, and later text still shows", () => {
  const ctx = newSessionContext();
  const out = feed(ctx, [
    { sessionUpdate: "tool_call", toolCallId: "call_q", name: "ask_question", rawInput: ASKED, status: "completed", rawOutput: "" },
    { sessionUpdate: "agent_message_chunk", content: { type: "text", text: ECHO.slice(0, 30) } },
    { sessionUpdate: "agent_message_chunk", content: { type: "text", text: ECHO.slice(30) } },
    { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Waiting for you." } },
  ]);
  assert.deepEqual(texts(out), ["Waiting for you."]);
});

test("text that starts like the echo and then goes elsewhere comes back whole", () => {
  const ctx = newSessionContext();
  const out = feed(ctx, [
    { sessionUpdate: "tool_call", toolCallId: "call_q", name: "ask_question", rawInput: ASKED, status: "in_progress" },
    { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "How do you want" } },
    { sessionUpdate: "agent_message_chunk", content: { type: "text", text: " me to write the notes first?" } },
    { sessionUpdate: "tool_call_update", toolCallId: "call_q", status: "completed", rawOutput: "" },
  ]);
  assert.deepEqual(texts(out), ["How do you want me to write the notes first?"]);
});

test("a question that does not fit a card stays as the text agy wrote", () => {
  const ctx = newSessionContext();
  const tooMany = { questions: [{ question: "Pick one?", options: ["a", "b", "c", "d", "e"] }] };
  const out = feed(ctx, [
    { sessionUpdate: "tool_call", toolCallId: "call_q", name: "ask_question", rawInput: tooMany, status: "in_progress" },
    { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Pick one?\n- [1] a" } },
  ]);
  assert.deepEqual(texts(out), ["Pick one?\n- [1] a"]);
  assert.equal(ctx.asked, undefined);
});

test("a replayed ask_question opens no card", () => {
  const ctx = { ...newSessionContext(), replaying: true };
  feed(ctx, [{ sessionUpdate: "tool_call", toolCallId: "call_q", name: "ask_question", rawInput: ASKED, status: "completed" }]);
  assert.equal(ctx.asked, undefined);
});

test("a native card sends the pick as the next message and closes when the person types instead", () => {
  const events = [];
  const delivered = [];
  let n = 0;
  const native = makeNativeQuestions({ emit: (e) => events.push(e), deliver: (text) => delivered.push(text), nextId: () => `q${++n}` });
  const id = native.open(agyQuestions(ASKED));
  assert.equal(id, "q1");
  assert.equal(events[0].subtype, "question");
  const replies = [];
  native.answer({ id, answers: { [ASKED.questions[0].question]: "Open both PRs as drafts" } }, (r) => replies.push(r));
  assert.deepEqual(replies, [{ ok: true }]);
  assert.equal(events[1].subtype, "question_answered");
  assert.deepEqual(delivered, ['The person answered your question:\n"How do you want to ship the finished changes?" = "Open both PRs as drafts"']);
  assert.equal(native.size, 0);

  native.open(agyQuestions(ASKED));
  assert.deepEqual(native.dismiss(), ["q2"]);
  assert.equal(events.at(-1).subtype, "question_dismissed");
  assert.equal(delivered.length, 1);
});

function sendSock(sockFile, cmd) {
  return new Promise((resolve, reject) => {
    const conn = createConnection(sockFile);
    let buf = "";
    conn.on("error", reject);
    conn.on("connect", () => conn.write(JSON.stringify(cmd) + "\n"));
    conn.on("data", (chunk) => {
      buf += chunk;
      const nl = buf.indexOf("\n");
      if (nl < 0) return;
      conn.end();
      resolve(JSON.parse(buf.slice(0, nl)));
    });
  });
}

async function waitFor(check, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = check();
    if (value) return value;
    await new Promise((done) => setTimeout(done, 25));
  }
  throw new Error("timed out waiting for driver state");
}

test("antigravity driver: agy's ask_question shows as a card and the pick goes back as the next prompt", async () => {
  const root = mkdtempSync(join(tmpdir(), "hive-agy-question-"));
  const binDir = join(root, "bin");
  const stateDir = join(root, "state");
  const cwd = join(root, "work");
  const logFile = join(root, "fake-agy.jsonl");
  mkdirSync(binDir, { recursive: true });
  mkdirSync(stateDir, { recursive: true });
  mkdirSync(cwd, { recursive: true });

  const fakeAgy = join(binDir, "agy");
  writeFileSync(fakeAgy, `#!${process.execPath}
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const logFile = process.env.FAKE_AGY_LOG;
const sid = "${S}";
const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");
const notify = (update) => send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update } });
const asked = ${JSON.stringify(ASKED)};
const echo = ${JSON.stringify(ECHO)};
let prompts = 0;

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  appendFileSync(logFile, JSON.stringify({ method: msg.method, params: msg.params }) + "\\n");
  if (msg.method === "initialize") return send({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: 1, agentCapabilities: {} } });
  if (msg.method === "session/new") {
    return send({ jsonrpc: "2.0", id: msg.id, result: { sessionId: sid, models: { availableModels: [{ modelId: "gemini-4-neon", name: "Gemini 4 Neon" }], currentModelId: "gemini-4-neon" }, configOptions: [] } });
  }
  if (msg.method === "session/prompt") {
    prompts += 1;
    if (prompts === 1) {
      notify({ sessionUpdate: "tool_call", toolCallId: "call_q", name: "ask_question", rawInput: asked, status: "in_progress" });
      notify({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: echo } });
      notify({ sessionUpdate: "tool_call_update", toolCallId: "call_q", status: "completed", rawOutput: "" });
    } else {
      notify({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Opening drafts." } });
    }
    send({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "end_turn" } });
  }
});
`);
  chmodSync(fakeAgy, 0o755);

  const driver = spawn(process.execPath, [join(HERE, "engine/antigravity-driver.mjs"), "--name", "ask-seat", "--cwd", cwd], {
    cwd,
    env: { ...process.env, PATH: `${binDir}:${process.env.PATH || ""}`, HIVE_STATE_DIR: stateDir, HIVE_MCP_GATEWAY_PORT: "1", FAKE_AGY_LOG: logFile },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const sockFile = seatSockPath(stateDir, "ask-seat");
  const eventsFile = join(stateDir, "events", "ask-seat.ndjson");
  const readEvents = () => (existsSync(eventsFile) ? readFileSync(eventsFile, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) : []);
  const prompts = () => (existsSync(logFile) ? readFileSync(logFile, "utf8").trim().split("\n").map((line) => JSON.parse(line)).filter((e) => e.method === "session/prompt") : []);

  try {
    await waitFor(() => existsSync(sockFile));
    assert.equal((await sendSock(sockFile, { type: "say", text: "finish it", cid: "c1" })).ok, true);
    const card = await waitFor(() => readEvents().find((e) => e.type === "driver" && e.subtype === "question"));
    await waitFor(() => readEvents().some((e) => e.type === "result"));
    assert.equal(card.questions[0].options[1].label, "Open both PRs as drafts");
    assert.deepEqual(texts(readEvents()), []);

    const state = await sendSock(sockFile, { type: "state" });
    assert.deepEqual(state.questions, [card.id]);

    const answered = await sendSock(sockFile, { type: "answer", id: card.id, answers: { [card.questions[0].question]: "Open both PRs as drafts" } });
    assert.deepEqual(answered, { ok: true });
    await waitFor(() => prompts().length === 2);
    const second = JSON.stringify(prompts()[1].params.prompt);
    assert.match(second, /Open both PRs as drafts/);
    await waitFor(() => texts(readEvents()).includes("Opening drafts."));
    assert.ok(readEvents().some((e) => e.type === "driver" && e.subtype === "question_answered" && e.id === card.id));
  } finally {
    driver.kill("SIGTERM");
    await new Promise((done) => driver.once("close", done));
    rmSync(root, { recursive: true, force: true });
  }
});
