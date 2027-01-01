import { after, afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { app, state, views } from "./dom.mjs";

const answered = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const realFetch = globalThis.fetch;
globalThis.fetch = () => Promise.resolve(answered({ sessions: [], ok: true, turns: [] }));
window.hiveLink = { open: () => ({ send() {}, close() {} }) };
after(() => { globalThis.fetch = realFetch; });

await views();

const st = await state();
const { render } = await app("arrange");
await app("hold-numbers");
const panel = await app("side-panel");
await app("chat-bar");
await app("cell-beside");
const { getStructured } = await app("chat-stretches");
const { structPool } = await app("structured-seats");
const { noteSubagentEvent, subagentRun } = await app("subagent-runs");
const { openSubagent } = await app("subagent-tab");
const { subagentRows } = await app("subagent-lines");

const NAME = "parent";

const seat = (name) => ({ name, where: "local", kind: "chat", structured: true, model: "Opus 5.5", state: "done", title: "Turmas", agent: "claude", cwd: `/tmp/${name}`, trees: [] });

const settle = async () => {
  for (let hop = 0; hop < 6; hop++) await new Promise((done) => setTimeout(done, 5));
  render();
  for (let hop = 0; hop < 4; hop++) await new Promise((done) => setTimeout(done, 5));
};

const work = () => document.querySelector(`.art.sp[data-name="${NAME}"] .sp-pane[data-surface="work"]:not([hidden])`);
const who = () => [...work().querySelectorAll(".cell-who > *")].map((one) => (one.matches("h6") ? `# ${one.textContent}` : `${one.classList.contains("on") ? "> " : ""}${one.querySelector("b").textContent}`));
const lines = () => work().querySelector(".cell-lines");
const button = (run) => work().querySelector(`[data-who="sub:${run}"]`);

const T0 = Date.now() - 600000;
const stamped = (at, ev) => ({ ...ev, ts: new Date(T0 + at).toISOString() });
const call = (id, input) => ({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id, name: "Agent", input }] } });
const childTool = (parent, id, name, input) => ({ type: "assistant", parent_tool_use_id: parent, message: { role: "assistant", model: "claude-opus-5-5", content: [{ type: "tool_use", id, name, input }] } });
const childLanded = (parent, id, content, bad = false) => ({ type: "user", parent_tool_use_id: parent, message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content, is_error: bad }] } });
const childSays = (parent, text) => ({ type: "assistant", parent_tool_use_id: parent, message: { role: "assistant", content: [{ type: "text", text }] } });
const answer = (id, text) => ({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: [{ type: "text", text }] }] } });

let e = null;

const hears = (at, ev) => noteSubagentEvent(e, stamped(at, ev));

function counts(id, title) {
  hears(0, call(id, { subagent_type: "Explore", description: title, prompt: "Where is the student count per class done?" }));
  hears(1000, childSays(id, "I will look for the count first."));
  hears(2000, childTool(id, `${id}-a`, "Grep", { pattern: "countStudents", path: "src" }));
  hears(3000, childLanded(id, `${id}-a`, "src/classes.repository.ts:88"));
  hears(4000, childTool(id, `${id}-b`, "Bash", { command: "npm run count", description: "Count" }));
}

function lands(id) {
  hears(60000, childLanded(id, `${id}-b`, "42 students"));
  hears(90000, answer(id, "It lives in `classes.repository.ts`."));
}

beforeEach(() => {
  document.body.classList.add("look-cell");
  st.LIMIT = 4;
  st.data = { sessions: [seat(NAME)], spawning: [], archived: [], pod: { up: false, name: "" } };
  st.blocks = [{ id: "b0", label: "", manual: true, keys: [NAME] }];
  Object.assign(st, { block: 0, focus: 0, open: NAME, seatsKnown: true, prs: [] });
  render();
  e = getStructured({ name: NAME, where: "local" });
  e.at = Date.now();
});

afterEach(() => {
  panel.closeTabs(NAME, "all");
  structPool.delete(NAME);
  document.body.classList.remove("look-cell");
});

test("opening a subagent shows it in Work: what it was asked, its steps folded, and the answer", async () => {
  counts("toolu_1", "Where the count lives");
  lands("toolu_1");
  assert.equal(openSubagent(NAME, "toolu_1"), true);
  await settle();
  assert.ok(work(), "it opens Work, not a tab of its own");
  assert.deepEqual(who(), ["This chat", "# Subagents", "> Where the count lives"]);
  assert.equal(button("toolu_1").querySelector("small").textContent, "Explore · 1m 30s");
  assert.equal(lines().querySelector(".sv-user").textContent.trim(), "Where is the student count per class done?");
  assert.equal(lines().querySelector(".tl-fold button").textContent.trim(), "Worked for 1m 30s · 2 steps");
  assert.deepEqual([...lines().querySelectorAll(".sv-msg")].map((one) => one.textContent.trim()), ["It lives in classes.repository.ts."]);
  assert.match(work().querySelector(".cell-run").textContent, /^finished · 1m 30s · opus 5\.5$/);
});

test("the fold gives back every step, with what each command printed", async () => {
  counts("toolu_2", "Where the count lives");
  lands("toolu_2");
  openSubagent(NAME, "toolu_2");
  await settle();
  lines().querySelector(".tl-fold button").click();
  await settle();
  assert.equal(lines().querySelectorAll(".sv-msg").length, 2, "what it said on the way comes back too");
  lines().querySelector(".tl-work button").click();
  await settle();
  const tools = [...lines().querySelectorAll(".sv-tool")];
  assert.equal(tools.length, 2);
  tools[1].open = true;
  tools[1].dispatchEvent(new window.Event("toggle"));
  await settle();
  assert.match(lines().textContent, /42 students/);
});

test("a running subagent comes first, and its answer folds the steps when it ends", async () => {
  counts("toolu_3", "An older one");
  lands("toolu_3");
  counts("toolu_4", "A newer one");
  openSubagent(NAME, "toolu_3");
  await settle();
  assert.deepEqual(who(), ["This chat", "# Subagents", "A newer one", "> An older one"]);
  button("toolu_4").click();
  await settle();
  assert.deepEqual(who(), ["This chat", "# Subagents", "> A newer one", "An older one"]);
  assert.equal(lines().querySelector(".tl-fold"), null, "the steps of a running one are in view");
  assert.match(work().querySelector(".cell-run").textContent, /^working for /);
  const held = button("toolu_4");
  lands("toolu_4");
  await new Promise((done) => setTimeout(done, 220));
  await settle();
  assert.ok(lines().querySelector(".tl-fold"));
  assert.equal(button("toolu_4"), held, "the button under the pointer is still the same one");
  work().querySelector(`[data-who="${NAME}"]`).click();
  await settle();
  assert.ok(who().includes("> This chat"));
});

test("the step a subagent is on is said in plain words, not by the name of the tool", async () => {
  hears(0, call("toolu_plain", { subagent_type: "Explore", description: "Who shows it", prompt: "Which screens show it?" }));
  hears(1000, childTool("toolu_plain", "toolu_plain-a", "Read", { file_path: "/tmp/parent/shelf.tsx" }));
  openSubagent(NAME, "toolu_plain");
  await settle();
  assert.match(lines().querySelector(".tl-live .tl-label").textContent, /^File .*shelf\.tsx$/);
});

test("in the classic look a subagent still opens in its own tab", async () => {
  document.body.classList.remove("look-cell");
  counts("toolu_5", "Where the count lives");
  openSubagent(NAME, "toolu_5");
  await settle();
  assert.ok(document.querySelector(`.art.sp[data-name="${NAME}"] .sp-tab[data-tab="sub:toolu_5"]`));
});

test("a chat with many long subagents forgets what the steps printed before it forgets a subagent", () => {
  const long = "x".repeat(60000);
  for (let n = 0; n < 40; n++) {
    const id = `toolu_m${n}`;
    hears(0, call(id, { subagent_type: "Explore", description: `run ${n}`, prompt: "Look" }));
    for (let k = 0; k < 12; k++) {
      hears(1, childTool(id, `${id}-${k}`, "Bash", { command: long }));
      hears(2, childLanded(id, `${id}-${k}`, long));
    }
    hears(3, answer(id, "Done"));
  }
  const first = subagentRun(e, "toolu_m0");
  assert.ok(first, "the oldest one is still there");
  assert.equal(first.entries[0].content, undefined);
  const last = subagentRun(e, "toolu_m39").entries[0];
  assert.ok(last.content.length < 7000, "a long output keeps its start and its end");
  assert.ok(last.input.command.length < 7000);
});

test("a very wide output is cut while it is copied", () => {
  hears(0, call("toolu_w", { subagent_type: "Explore", description: "wide", prompt: "Look" }));
  hears(1, childTool("toolu_w", "toolu_w-a", "Read", Object.fromEntries(Array.from({ length: 5000 }, (_, n) => [`key${n}`, n]))));
  hears(2, childLanded("toolu_w", "toolu_w-a", Array.from({ length: 5000 }, () => ({ type: "text", text: "y".repeat(500) }))));
  const [entry] = subagentRun(e, "toolu_w").entries;
  assert.ok(Object.keys(entry.input).length <= 400);
  assert.ok(entry.content.length <= 60);
  assert.ok(entry.room < 60000);
});

test("a subagent that works for hours keeps its last steps, and says how many there were", async () => {
  hears(0, call("toolu_h", { subagent_type: "Explore", description: "Hours of work", prompt: "Look at every file" }));
  openSubagent(NAME, "toolu_h");
  for (let n = 0; n < 650; n++) {
    hears(1000 + n, childTool("toolu_h", `h${n}`, "Read", { file_path: `/tmp/file-${n}.js` }));
    hears(1000 + n, childLanded("toolu_h", `h${n}`, "ok"));
    if (n === 590) await settle();
  }
  hears(90000, answer("toolu_h", "All read."));
  await settle();
  const run = subagentRun(e, "toolu_h");
  assert.ok(run.entries.length <= 600);
  assert.equal(lines().querySelector(".tl-fold button").textContent.trim(), "Worked for 1m 30s · 650 steps");
  const rows = subagentRows(e, run, { steps: true, expanded: { has: () => true } });
  const blocks = JSON.stringify(rows);
  assert.ok(blocks.includes("file-649.js"));
  assert.ok(!blocks.includes("file-40.js"), "what left the memory left the page too");
  assert.ok(blocks.includes("Look at every file"), "what was asked stays");
});

test("the conversation shows neither the subagents nor the line of a summary", () => {
  const hidden = readFileSync(new URL("../assets/cell.css", import.meta.url), "utf8").split("\n").find((line) => line.startsWith("body.look-cell .sv-scroll > :is(.tl-group,"));
  assert.match(hidden, /\.tl-sub, \.sv-compacted\) \{ display: none; \}$/);
});
