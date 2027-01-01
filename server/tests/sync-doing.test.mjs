import { test } from "node:test";
import assert from "node:assert/strict";
import { afterTail, createDoing, doingOf } from "../sync/doing.mjs";

const NOW = Date.parse("2027-01-10T12:00:00Z");
const at = (seconds) => new Date(NOW - seconds * 1000).toISOString();
const says = (text, more = {}) => ({ type: "assistant", ts: at(60), message: { content: [{ type: "text", text }] }, ...more });
const uses = (name, input = {}, id = "t1") => ({ type: "assistant", ts: at(60), message: { content: [{ type: "tool_use", id, name, input }] } });
const lands = (id = "t1", seconds = 1) => ({ type: "user", ts: at(seconds), message: { content: [{ type: "tool_result", tool_use_id: id, content: "ok" }] } });
const plan = (...states) => uses("TodoWrite", { todos: states.map((status, n) => ({ status, content: `step ${n}`, activeForm: `Doing step ${n}` })) });
const asks = { type: "user", subtype: "say", ts: at(2), message: { content: [{ type: "text", text: "go on" }] } };
const tail = (...events) => events.map((one) => JSON.stringify(one)).join("\n");
const seen = (...events) => doingOf(afterTail(tail(...events)), NOW);

test("the line is the last thing the chat did, in its own words when it has some", () => {
  assert.deepEqual(seen(says("I will look first.")), { kind: "says", text: "I will look first." });
  assert.deepEqual(seen(uses("Bash", { command: "ffmpeg -i a.mp4", description: "Look at the video frame by frame" })), { kind: "said", text: "Look at the video frame by frame" });
  assert.deepEqual(seen(uses("Bash", { command: "cd /tmp && npm run build" })), { kind: "run", text: "cd /tmp && npm run build" });
  assert.deepEqual(seen(uses("Read", { file_path: "/Users/someone/secret-place/page.tsx" })), { kind: "read", text: "page.tsx" });
  assert.deepEqual(seen(uses("WebFetch", { url: "https://www.example.com/a?token=1" })), { kind: "read", text: "example.com" });
  assert.deepEqual(seen(uses("mcp__hive__call_tool", { name: "browser_click", arguments: {} })), { kind: "browse", text: "" });
  assert.deepEqual(seen(uses("mcp__hub__mcp_call", { server: "sentry", tool: "list" })), { kind: "use", text: "sentry" });
  assert.deepEqual(seen(uses("Edit", { file_path: "a.js" }), uses("ToolSearch", { query: "x" })), { kind: "edit", text: "a.js" }, "a step that says nothing leaves the line alone");
});

test("a subchat, a replay and a past turn never speak for the chat", () => {
  assert.deepEqual(seen(says("Mine."), says("Not mine.", { parent_tool_use_id: "t9" }), says("Old.", { replayed: true })), { kind: "says", text: "Mine." });
  assert.deepEqual(seen(says("Done."), { type: "result" }), { kind: "says", text: "Done." }, "it stands until the next turn, so the end does not blink");
  assert.deepEqual(seen(says("Done."), { type: "result" }, asks), { kind: "think", text: "" });
});

test("a step that ended a while ago is not what the chat does now", () => {
  assert.equal(seen(uses("Edit", { file_path: "a.js" }), lands("t1", 3)).kind, "edit");
  assert.equal(seen(uses("Edit", { file_path: "a.js" }), lands("t1", 30)).kind, "think");
  assert.equal(seen(uses("Edit", { file_path: "a.js" }, "t1"), uses("Bash", { command: "ls" }, "t2"), lands("t1", 30)).kind, "run", "another one is still going");
});

test("the plan counts what is done, speaks for the chat and outlives the turn until it is complete", () => {
  assert.deepEqual(seen(plan("completed", "in_progress", "pending")), { kind: "said", text: "Doing step 1", plan: { done: 1, total: 3 } });
  assert.deepEqual(seen(plan("completed", "pending"), { type: "result" }, asks), { kind: "think", text: "", plan: { done: 1, total: 2 } });
  assert.deepEqual(seen(plan("completed", "completed"), { type: "result" }, asks), { kind: "think", text: "" });
  assert.deepEqual(seen(plan("completed", "pending"), { type: "driver", subtype: "started" }), { kind: "think", text: "" });
});

test("a chat is read from its file once and then heard, and nobody pays for one that is not followed", async () => {
  const reads = [];
  const doing = createDoing({ now: () => NOW, tailOf: async (name) => { reads.push(name); return tail(plan("completed", "pending"), says("From the file.")); } });
  doing.hear("a", says("Nobody asked yet."));
  assert.equal((await doing.of("a")).text, "From the file.");
  doing.hear("a", says("Heard."));
  assert.deepEqual(await doing.of("a"), { kind: "says", text: "Heard.", plan: { done: 1, total: 2 } });
  assert.deepEqual(reads, ["a"]);
});

test("what is heard while the file is read wins, and the plan of the file stays", async () => {
  let give;
  const doing = createDoing({ now: () => NOW, tailOf: () => new Promise((done) => { give = done; }) });
  const asked = doing.of("a");
  doing.hear("a", says("Newer."));
  give(tail(plan("completed", "pending"), says("Older.")));
  assert.deepEqual(await asked, { kind: "says", text: "Newer.", plan: { done: 1, total: 2 } });
});

test("a chat on a server is read from the tail it sent", () => {
  const doing = createDoing({ now: () => NOW, tailOf: async () => "" });
  assert.equal(doing.ofTail("c", tail(says("One."))).text, "One.");
  assert.equal(doing.ofTail("c", tail(says("One."), says("Two."))).text, "Two.");
});

test("a chat that left the fleet is forgotten, and one that stayed is not read again", async () => {
  const reads = [];
  const doing = createDoing({ now: () => NOW, tailOf: async (name) => { reads.push(name); return tail(says(`From ${name}.`)); } });
  await doing.of("gone");
  await doing.of("here");
  doing.keepOnly(new Set(["here"]));
  await doing.of("here");
  assert.equal((await doing.of("gone")).text, "From gone.");
  assert.deepEqual(reads, ["gone", "here", "gone"]);
});

test("a chat that leaves while its file is read still gets its answer", async () => {
  let give;
  const doing = createDoing({ now: () => NOW, tailOf: () => new Promise((done) => { give = done; }) });
  const asked = doing.of("a");
  doing.keepOnly(new Set());
  give(tail(says("Last words.")));
  assert.equal((await asked).text, "Last words.");
});
