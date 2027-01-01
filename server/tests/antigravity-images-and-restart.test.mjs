import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MEDIA_COMPACT_BYTES, mediaCarried } from "../engine/antigravity-acp.mjs";
import { transcriptFile } from "../engine/antigravity-stream.mjs";
import { seatSockPath } from "../engine/paths.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const S = "58a75d0d-8fdd-436b-8f4b-b2eb63f6b6d2";
const MB = 1024 * 1024;

const FAKE_AGY = `#!${process.execPath}
import { appendFileSync, existsSync } from "node:fs";
import { createInterface } from "node:readline";

const sid = "${S}";
const send = (obj) => process.stdout.write(JSON.stringify(obj) + "\\n");
const notify = (update) => send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: sid, update } });
const log = (entry) => appendFileSync(process.env.FAKE_AGY_LOG, JSON.stringify(entry) + "\\n");
const step = (entry) => appendFileSync(process.env.FAKE_AGY_TRANSCRIPT, JSON.stringify(entry) + "\\n");
let hanging = null;

createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  const msg = JSON.parse(line);
  const text = msg.params?.prompt?.map((part) => part.text || "").join("") || "";
  log({ method: msg.method, text });
  if (msg.method === "initialize") return send({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: 1, agentCapabilities: {} } });
  if (msg.method === "session/cancel" && hanging !== null) return send({ jsonrpc: "2.0", id: hanging, result: { stopReason: "cancelled" } });
  if (msg.method === "session/new" || msg.method === "session/load") {
    send({ jsonrpc: "2.0", id: msg.id, result: { sessionId: sid, models: { availableModels: [{ modelId: "gemini-4-neon", name: "Gemini 4 Neon" }], currentModelId: "gemini-4-neon" }, configOptions: [] } });
    return notify({ sessionUpdate: "available_commands_update", availableCommands: [{ name: "compact" }] });
  }
  if (msg.method !== "session/prompt") return;
  if (text.endsWith("hang")) {
    hanging = msg.id;
    return notify({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Working on it." } });
  }
  if (text.endsWith("/compact")) {
    if (process.env.FAKE_AGY_COMPACT === "refuse") return send({ jsonrpc: "2.0", id: msg.id, error: { code: -1, message: "no room to compact" } });
    step({ type: "CHECKPOINT" });
  }
  if (text.endsWith("look")) step({ type: "GENERIC", media: [{ mime_type: "image/png", uri: process.env.FAKE_AGY_IMAGE }] });
  notify({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "ok" } });
  send({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "end_turn", usage: { inputTokens: 10, outputTokens: 1 } } });
});
`;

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

async function waitFor(check, what, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = check();
    if (value) return value;
    await new Promise((done) => setTimeout(done, 25));
  }
  throw new Error(`timed out waiting for ${what}`);
}

const jsonLines = (file) => (existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) : []);

function bench(seat) {
  const root = mkdtempSync(join(tmpdir(), "hive-agy-img-"));
  const at = (...parts) => join(root, ...parts);
  for (const dir of ["bin", "state", "work", "home"]) mkdirSync(at(dir), { recursive: true });
  const transcript = transcriptFile(at("home"), S);
  mkdirSync(dirname(transcript), { recursive: true });
  writeFileSync(at("bin", "agy"), FAKE_AGY);
  chmodSync(at("bin", "agy"), 0o755);
  writeFileSync(at("shot.png"), Buffer.alloc(MEDIA_COMPACT_BYTES + 1));
  const sockFile = seatSockPath(at("state"), seat);
  let child = null;
  return {
    at,
    sockFile,
    events: () => jsonLines(at("state", "events", `${seat}.ndjson`)),
    prompts: () => jsonLines(at("calls.jsonl")).filter((call) => call.method === "session/prompt").map((call) => call.text),
    say: (text) => sendSock(sockFile, { type: "say", text }),
    async start(env = {}) {
      child = spawn(process.execPath, [join(HERE, "engine/antigravity-driver.mjs"), "--name", seat, "--cwd", at("work")], {
        cwd: at("work"),
        env: { ...process.env, HOME: at("home"), PATH: `${at("bin")}:${process.env.PATH || ""}`, HIVE_STATE_DIR: at("state"), HIVE_MCP_GATEWAY_PORT: "1", FAKE_AGY_LOG: at("calls.jsonl"), FAKE_AGY_TRANSCRIPT: transcript, FAKE_AGY_IMAGE: at("shot.png"), ...env },
        stdio: "ignore",
      });
      await waitFor(() => existsSync(sockFile), "the seat's socket");
    },
    async stop(signal = "SIGTERM") {
      if (!child || child.exitCode !== null || child.signalCode) return;
      const gone = new Promise((done) => child.once("exit", done));
      child.kill(signal);
      await gone;
      rmSync(sockFile, { force: true });
    },
    async clear() {
      await this.stop();
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const results = (b) => b.events().filter((e) => e.type === "result").length;
const compactions = (b) => b.prompts().filter((text) => text.endsWith("/compact")).length;

test("the images a conversation carries are the ones read after its last compaction", async () => {
  const home = mkdtempSync(join(tmpdir(), "hive-agy-media-"));
  try {
    const file = transcriptFile(home, S);
    mkdirSync(dirname(file), { recursive: true });
    const shot = (name, size) => {
      writeFileSync(join(home, name), Buffer.alloc(size));
      return { mime_type: "image/png", uri: join(home, name) };
    };
    const write = (...steps) => writeFileSync(file, steps.map((step) => (typeof step === "string" ? step : JSON.stringify(step))).join("\n"));
    write({ type: "GENERIC", media: [shot("a", MB), shot("b", 2 * MB)] }, 'a cut line with "media"', { type: "GENERIC", media: [{ uri: join(home, "gone") }, {}] });
    assert.equal(await mediaCarried(home, S), 3 * MB);
    write({ type: "GENERIC", media: [shot("a", MB)] }, { type: "CHECKPOINT" }, { type: "GENERIC", media: [shot("c", 7)] });
    assert.equal(await mediaCarried(home, S), 7);
    write({ type: "GENERIC", media: [shot("video", 21 * MB)] });
    assert.equal(await mediaCarried(home, S), 0, "agy leaves a file this large out of the request");
    assert.equal(await mediaCarried(home, "../../etc"), 0);
    assert.equal(await mediaCarried(home, "never-written"), 0);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a turn that leaves heavy images behind compacts once, and the next turn does not", async () => {
  const b = bench("images-seat");
  try {
    await b.start();
    await b.say("hello");
    await waitFor(() => results(b) === 1, "the first turn");
    await b.say("look");
    const boundary = await waitFor(() => b.events().find((e) => e.subtype === "compact_boundary"), "the compaction");
    assert.deepEqual([boundary.compact_metadata.trigger, boundary.compact_metadata.media_bytes], ["images", MEDIA_COMPACT_BYTES + 1]);
    await b.say("carry on");
    await waitFor(() => results(b) === 3, "the turn after the compaction");
    await waitFor(() => b.prompts().length === 4, "every prompt");
    assert.equal(compactions(b), 1);
  } finally {
    await b.clear();
  }
});

test("a compaction agy refuses is not asked again after every turn", async () => {
  const b = bench("refused-seat");
  try {
    await b.start({ FAKE_AGY_COMPACT: "refuse" });
    await b.say("look");
    await waitFor(() => b.events().some((e) => e.subtype === "warning" && /did not compact the images away/.test(e.message)), "the refusal");
    await b.say("carry on");
    await waitFor(() => results(b) === 2, "the next turn");
    await b.say("and on");
    await waitFor(() => results(b) === 3, "the last turn");
    assert.equal(compactions(b), 1);
  } finally {
    await b.clear();
  }
});

for (const signal of ["SIGTERM", "SIGKILL"]) {
  test(`a turn cut by a restart (${signal}) starts again by itself, and an ended one does not`, async () => {
    const b = bench("restart-seat");
    try {
      await b.start();
      await b.say("hang");
      await waitFor(() => b.prompts().length === 1 && b.events().some((e) => e.type === "stream_event"), "the turn to open");
      await b.stop(signal);
      assert.equal(results(b), 0, "leaving does not close the turn");
      await b.start();
      await waitFor(() => results(b) === 1, "the continued turn");
      assert.deepEqual(b.events().filter((e) => e.subtype === "restart_continued").map((e) => e.reason), ["cut"]);
      assert.match(b.prompts()[1], /The Hive restarted while this chat was working/);
      await b.stop(signal);
      await b.start();
      await b.say("hello");
      await waitFor(() => results(b) === 2, "the person's turn");
      assert.equal(b.prompts().length, 3);
      assert.equal(b.events().filter((e) => e.subtype === "restart_continued").length, 1);
    } finally {
      await b.clear();
    }
  });
}

test("a turn cut by a restart starts again even with a message in the queue, which goes in after it", async () => {
  const b = bench("queued-seat");
  try {
    await b.start();
    await b.say("hang");
    await waitFor(() => b.prompts().length === 1 && b.events().some((e) => e.type === "stream_event"), "the turn to open");
    await b.say("and then this");
    await b.stop("SIGTERM");
    await b.start();
    await waitFor(() => results(b) === 2, "the continued turn and the queued one");
    assert.match(b.prompts()[1], /The Hive restarted while this chat was working/);
    assert.match(b.prompts()[2], /and then this/);
  } finally {
    await b.clear();
  }
});

test("a chat stays put after a restart when the setting is off", async () => {
  const b = bench("off-seat");
  try {
    await b.start();
    await b.say("hang");
    await waitFor(() => b.prompts().length === 1, "the turn to open");
    await b.stop("SIGKILL");
    await b.start({ HIVE_CONTINUE_AFTER_RESTART: "0" });
    await b.say("hello");
    await waitFor(() => results(b) === 1, "the person's turn");
    assert.equal(b.prompts().length, 2);
  } finally {
    await b.clear();
  }
});
