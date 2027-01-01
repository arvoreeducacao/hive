import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";
import { seatSockPath } from "../engine/paths.mjs";
import { NO_ANSWER_IN_TIME, QUESTION_TOOL_NAME, cleanQuestions, makeToolQuestions, questionWaitMs } from "../engine/tool-questions.mjs";
import { DIRECT_TOOLS, peerCalls, toolsFor } from "../peer/peer-tools.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));

const ASKED = [{
  question: "Which path should we take?",
  header: "Path",
  options: [{ label: "Fix everything (Recommended)", description: "one PR" }, { label: "Only the bugs", description: "leave the layout alone" }],
}];

function seat() {
  const events = [];
  const replies = [];
  let n = 0;
  const questions = makeToolQuestions({ emit: (event) => events.push(event), nextId: () => `q${++n}` });
  return { events, replies, questions, reply: (body) => replies.push(body) };
}

test("an ask opens the same question card a Claude seat opens and returns the pick to the tool", () => {
  const s = seat();
  s.questions.ask({ questions: ASKED }, s.reply);
  assert.equal(s.events[0].subtype, "question");
  assert.equal(s.events[0].id, "q1");
  assert.deepEqual(s.events[0].questions[0].options.map((o) => o.label), ["Fix everything (Recommended)", "Only the bugs"]);
  assert.deepEqual(s.questions.ids(), ["q1"]);
  assert.equal(s.replies.length, 0, "the tool waits for the person");

  const answered = [];
  s.questions.answer({ id: "q1", answers: { "Which path should we take?": "Only the bugs" } }, (body) => answered.push(body));
  assert.deepEqual(answered, [{ ok: true }]);
  assert.equal(s.replies[0].ok, true);
  assert.equal(s.replies[0].text, "\"Which path should we take?\" = \"Only the bugs\"");
  assert.equal(s.events.at(-1).subtype, "question_answered");
  assert.equal(s.questions.size, 0);
});

test("a message typed while the card is open closes it and reaches the tool as the answer", () => {
  const s = seat();
  s.questions.ask({ questions: ASKED }, s.reply);
  assert.deepEqual(s.questions.dismiss("do only the first one"), ["q1"]);
  assert.equal(s.events.at(-1).subtype, "question_dismissed");
  assert.equal(s.replies[0].dismissed, true);
  assert.match(s.replies[0].text, /do only the first one/);
  assert.deepEqual(s.questions.dismiss("again"), []);
});

test("a card nobody answers closes by itself and tells the tool so", async () => {
  const s = seat();
  s.questions.ask({ questions: ASKED, wait_ms: 5 }, s.reply);
  await new Promise((go) => setTimeout(go, 30));
  assert.equal(s.replies[0].expired, true);
  assert.equal(s.replies[0].text, NO_ANSWER_IN_TIME);
  assert.equal(s.events.at(-1).subtype, "question_dismissed");
  assert.equal(s.questions.size, 0);
});

test("a malformed ask is refused before any card opens", () => {
  assert.match(cleanQuestions([]).error, /at least one/);
  assert.match(cleanQuestions([{ question: "A?", options: [{ label: "only one" }] }]).error, /from 2 to/);
  assert.match(cleanQuestions([ASKED[0], ASKED[0]]).error, /repeated/);
  assert.equal(cleanQuestions([{ ...ASKED[0], header: "a label far too long" }]).questions[0].header.length, 12);
  const s = seat();
  s.questions.ask({ questions: [] }, s.reply);
  assert.equal(s.replies[0].ok, false);
  assert.equal(s.events.length, 0);
});

test("the wait is clamped between 30 seconds and 30 minutes", () => {
  assert.equal(questionWaitMs(), 600000);
  assert.equal(questionWaitMs(1), 30000);
  assert.equal(questionWaitMs(99999), 1800000);
});

async function hive(agent) {
  const base = await mkdtemp(join(tmpdir(), "hive-questions-"));
  for (const dir of ["sessions", "sock", "status", "events"]) await mkdir(join(base, dir), { recursive: true });
  await writeFile(join(base, "sessions", "asker.json"), JSON.stringify({ session_id: "s1", cwd: "/w/asker", ...(agent ? { agent } : {}) }));
  return base;
}

for (const agent of ["antigravity", "gemini", "kimi", "kiro", "cursor"]) {
  test(`a ${agent} seat sees ask_user_question as a direct tool`, async () => {
    const base = await hive(agent);
    try {
      const env = { HIVE_STATE_DIR: base, HIVE_SEAT: "asker", PATH: "" };
      const names = toolsFor("read", env).map((tool) => tool.name);
      assert.ok(names.includes(QUESTION_TOOL_NAME));
      assert.ok(!DIRECT_TOOLS.has(QUESTION_TOOL_NAME));
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });
}

for (const agent of [null, "claude", "codex", "opencode"]) {
  test(`a ${agent || "default"} seat keeps its own question cards and never sees ask_user_question`, async () => {
    const base = await hive(agent);
    try {
      const env = { HIVE_STATE_DIR: base, HIVE_SEAT: "asker", PATH: "" };
      assert.ok(!toolsFor("full", env).some((tool) => tool.name === QUESTION_TOOL_NAME));
      const refused = await peerCalls(env)[QUESTION_TOOL_NAME]({ questions: ASKED });
      assert.equal(refused.isError, true);
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });
}

test("every seat without native cards answers ask and answer on its socket", () => {
  for (const agent of ["antigravity", "gemini", "kimi", "kiro", "cursor"]) {
    const body = readFileSync(join(HERE, "engine", `${agent}-driver.mjs`), "utf8");
    assert.match(body, /cmd\.type === "ask"\) return toolQuestions\.ask\(cmd, reply\)/, agent);
    assert.match(body, /cmd\.type === "answer"\) return (?:nativeQuestions\.has\(cmd\.id\) \? nativeQuestions\.answer\(cmd, reply\) : )?toolQuestions\.answer\(cmd, reply\)/, agent);
    assert.match(body, /const dropped = answersAQuestion\(\{ from, aside: cmd\.aside, text \}\) \? toolQuestions\.dismiss\(text\) : \[\]/, agent);
    assert.match(body, /questions: (?:toolQuestions\.ids\(\)|questionIds\(\))/, agent);
    assert.doesNotMatch(body, /have no question cards to answer/, agent);
  }
});

test("the tool reaches its own seat's driver over the socket and returns what the person picked", async () => {
  const base = await hive("antigravity");
  const s = seat();
  const server = createServer((conn) => {
    let buf = "";
    conn.on("data", (data) => {
      buf += data;
      const nl = buf.indexOf("\n");
      if (nl < 0) return;
      const cmd = JSON.parse(buf.slice(0, nl));
      if (cmd.type === "ask") s.questions.ask(cmd, (body) => conn.write(`${JSON.stringify(body)}\n`));
    });
  });
  await new Promise((go) => server.listen(seatSockPath(base, "asker"), go));
  try {
    const env = { HIVE_STATE_DIR: base, HIVE_SEAT: "asker", PATH: "" };
    const pending = peerCalls(env)[QUESTION_TOOL_NAME]({ questions: ASKED });
    while (!s.questions.size) await new Promise((go) => setTimeout(go, 5));
    s.questions.answer({ id: "q1", answers: { "Which path should we take?": "Fix everything (Recommended)" } }, () => {});
    const got = await pending;
    assert.ok(!got.isError);
    assert.equal(got.content[0].text, "\"Which path should we take?\" = \"Fix everything (Recommended)\"");
  } finally {
    server.close();
    await rm(base, { recursive: true, force: true });
  }
});
