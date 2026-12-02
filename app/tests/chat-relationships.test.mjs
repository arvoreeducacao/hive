import { after, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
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
await app("side-panel");
await app("chat-bar");
const { getStructured } = await app("chat-stretches");
const { structPool } = await app("structured-seats");
const { noteSubagentEvent } = await app("subagent-runs");
await app("subagent-tab");
const { chatRelationships, closeRelationships } = await app("chat-relationships");

document.body.classList.add("experience-raycast");

const HERE = fileURLToPath(new URL("..", import.meta.url));
const server = readFileSync(join(HERE, "server.mjs"), "utf8");

const API = [{ repo: "api", path: "/r/api", main: true }];
const seat = (name, extra = {}) => ({ name, where: "local", kind: "chat", structured: true, model: "Opus 5.5", state: "done", title: name, agent: "claude", cwd: `/tmp/${name}`, trees: [], ...extra });

const sessions = () => [
  seat("planner", { title: "Plan the school year", state: "done", trees: API }),
  seat("classes", { title: "Classes with student totals", by: "planner", state: "working", trees: API }),
  seat("classes-fork", { title: "Classes without paging", forkOf: "classes", state: "ready", trees: API }),
  seat("front", { title: "Update the list screen", by: "classes", state: "working", trees: [{ repo: "front", path: "/r/front", main: true }] }),
  seat("alone", { title: "Nothing related" })
];

function lay({ open = "", keys = ["planner", "classes-fork", "alone"] } = {}) {
  closeRelationships(false);
  st.LIMIT = 4;
  st.data = { sessions: sessions(), spawning: [], archived: [], pod: { up: false, name: "" } };
  st.spaces = [{ id: "w0", name: "" }];
  st.space = "w0";
  st.blocks = [{ id: "b0", ws: "w0", label: "", manual: true, keys }];
  st.block = 0;
  st.focus = 0;
  st.open = open;
  st.seatsKnown = true;
  st.prs = [];
  render();
}

const settle = async () => {
  for (let hop = 0; hop < 6; hop++) await new Promise((done) => setTimeout(done, 5));
  render();
  for (let hop = 0; hop < 4; hop++) await new Promise((done) => setTimeout(done, 20));
};

const call = (id, input) => ({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id, name: "Agent", input }] } });
const answer = (id, text) => ({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: [{ type: "text", text }] }] } });

function withSubagents() {
  const e = getStructured({ name: "classes", where: "local" });
  e.at = Date.now();
  noteSubagentEvent(e, call("toolu_e1", { subagent_type: "Explore", description: "Where the count lives", prompt: "Where?" }));
  noteSubagentEvent(e, answer("toolu_e1", "In classes.repository.ts."));
  noteSubagentEvent(e, call("toolu_t1", { subagent_type: "test-reviewer", description: "Review the class tests", prompt: "Which cases are missing?", run_in_background: true }));
  noteSubagentEvent(e, answer("toolu_t1", "Async agent launched successfully. (This tool result is internal)"));
  noteSubagentEvent(e, { type: "system", subtype: "task_started", task_id: "tt1", tool_use_id: "toolu_t1", task_type: "local_agent" });
  return e;
}

function wire(e) {
  const sent = [];
  e.ws = {
    readyState: 1,
    send(raw) {
      const cmd = JSON.parse(raw);
      sent.push(cmd);
      queueMicrotask(() => e.pending.get(cmd.cid)?.({ ok: true }));
    }
  };
  return sent;
}

const forget = () => {
  closeRelationships(false);
  structPool.delete("classes");
};

const pop = () => document.querySelector(".kin-pop");
const heads = () => [...pop().querySelectorAll(".kin-h")].map((one) => one.textContent);
const rowsIn = (head) => [...pop().querySelectorAll(".kin-sec")].find((one) => one.querySelector(".kin-h").textContent === head);
const press = (el, key) => el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

test("a chat's relationships come in four sections, empty ones left out, and the running subagent first", () => {
  lay();
  withSubagents();
  const kin = chatRelationships("classes");
  assert.deepEqual(kin.sections.map((one) => one.key), ["parent", "forks", "subagents", "delegated"]);
  assert.deepEqual(kin.sections.map((one) => one.rows.map((row) => row.name || row.id)), [["planner"], ["classes-fork"], ["toolu_t1", "toolu_e1"], ["front"]]);
  assert.equal(kin.total, 5);
  assert.equal(kin.running, 2, "the delegated chat that works and the subagent that runs");
  const [reviewer, explore] = kin.sections[2].rows;
  assert.equal(reviewer.title, "test-reviewer · Review the class tests");
  assert.equal(reviewer.stop, "can", "a background subagent that runs can be stopped");
  assert.equal(explore.stop, "", "a finished subagent has nothing to stop");
  assert.equal(kin.sections[0].rows[0].project, "", "the parent in the same project does not repeat it");
  assert.equal(kin.sections[3].rows[0].project, "front");
  assert.deepEqual(chatRelationships("classes-fork").sections.map((one) => [one.key, one.rows.map((row) => `${row.kind}:${row.name}`)]), [["parent", ["source:classes"]]], "a fork's parent is the chat it came from");
  assert.equal(chatRelationships("alone").total, 0);
  forget();
});

test("the control shows in the head of a tile only when the chat has a relationship, and counts what runs", async () => {
  lay();
  await settle();
  const trigger = (name) => document.querySelector(`.tile[data-name="${name}"] .t-head > .t-kin`);
  assert.equal(trigger("alone").hidden, true);
  assert.equal(trigger("planner").hidden, false);
  assert.equal(trigger("planner").querySelector(".tx").textContent, "relationships · 1 running");
  assert.equal(trigger("planner").getAttribute("aria-label"), "relationships · 1 running");
  assert.equal(trigger("classes-fork").querySelector(".tx").textContent, "relationships · 1 running");
  trigger("classes-fork").click();
  assert.ok(pop(), "the popover opened");
  assert.equal(trigger("classes-fork").getAttribute("aria-expanded"), "true");
  assert.equal(pop().getAttribute("role"), "dialog");
  assert.equal(pop().querySelector(".kin-title").textContent, "Relationships of this chat");
  assert.deepEqual(heads(), ["parent"]);
  const parent = rowsIn("parent").querySelector(".kin-row");
  assert.equal(parent.dataset.kinGo, "classes");
  assert.equal(parent.title, "Forked from Classes with student totals");
  assert.equal(document.activeElement, parent, "the first row takes the focus");
  trigger("classes-fork").click();
  assert.equal(pop(), null, "a second click closes it");
  assert.equal(trigger("classes-fork").getAttribute("aria-expanded"), "false");
});

test("an open chat carries the control in its toolbar, and the popover lists every section in order", async () => {
  lay({ open: "classes", keys: ["planner", "classes-fork"] });
  withSubagents();
  await settle();
  const trigger = document.querySelector('.tile[data-name="classes"] .chat-ctl > .cb-kin');
  assert.ok(trigger, "the toolbar has the control");
  assert.equal(trigger.querySelector(".tx").textContent, "relationships · 2 running");
  trigger.click();
  assert.deepEqual(heads(), ["parent", "forks", "subagents", "delegated tasks"]);
  assert.deepEqual([...rowsIn("subagents").querySelectorAll(".kin-line")].map((line) => [line.dataset.state, !!line.querySelector(".kin-stop")]), [["running", true], ["done", false]]);
  assert.equal(rowsIn("delegated tasks").querySelector(".kin-meta").textContent, "frontworking");
  assert.equal(rowsIn("parent").querySelector(".kin-meta").textContent, "done");
  forget();
});

test("the keyboard opens the popover, moves through the rows, and Escape closes it without leaving the chat", async () => {
  lay({ open: "classes", keys: ["planner", "classes-fork"] });
  withSubagents();
  await settle();
  const trigger = document.querySelector('.tile[data-name="classes"] .chat-ctl > .cb-kin');
  trigger.focus();
  press(trigger, "Enter");
  assert.ok(pop(), "Enter on the control opens the popover");
  assert.equal(document.activeElement.dataset.kinGo, "planner");
  press(document.activeElement, "ArrowDown");
  assert.equal(document.activeElement.dataset.kinGo, "classes-fork");
  press(document.activeElement, "ArrowDown");
  assert.equal(document.activeElement.dataset.kinSub, "toolu_t1");
  press(document.activeElement, "Tab");
  assert.equal(document.activeElement.dataset.kinStop, "toolu_t1", "Tab reaches the Stop of the row");
  press(document.activeElement, "End");
  assert.equal(document.activeElement.dataset.kinGo, "front");
  press(document.activeElement, "Escape");
  assert.equal(pop(), null);
  assert.equal(st.open, "classes", "Escape closed the popover, not the chat");
  assert.equal(document.activeElement.dataset.act, "chat-relationships", "the focus is back on the control");
  press(document.activeElement, " ");
  assert.ok(pop(), "Space opens it too");
  forget();
});

test("a chat row goes to that chat, a subagent row opens its tab, and Stop asks the driver to stop the task", async () => {
  lay({ open: "classes", keys: ["planner", "classes-fork"] });
  const e = withSubagents();
  const sent = wire(e);
  await settle();
  const trigger = () => document.querySelector('.tile[data-name="classes"] .chat-ctl > .cb-kin');
  trigger().click();
  pop().querySelector('[data-kin-stop="toolu_t1"]').click();
  await settle();
  assert.deepEqual(sent.filter((cmd) => cmd.type === "stop_task").map((cmd) => cmd.task_ids), [["tt1"]]);
  assert.ok(pop(), "Stop keeps the popover open");
  pop().querySelector('[data-kin-sub="toolu_e1"]').click();
  await settle();
  assert.equal(pop(), null);
  assert.ok(document.querySelector('.art.sp[data-name="classes"] .sp-tab[data-tab="sub:toolu_e1"]'), "the subagent opened in a tab of the side panel");
  trigger().click();
  pop().querySelector('[data-kin-go="front"]').click();
  await settle();
  assert.equal(pop(), null);
  assert.equal(st.open, "front", "the delegated chat is the one open now");
  forget();
});

test("a fork records the chat it came from on its seat, and the session list hands it to the app", () => {
  assert.match(server, /open: \(\{ id, cwd, title, events, meta, forkOf \}\) => reviveSession\(\{[^}]*\}, \{ events, meta, forkOf \}\)/, "the fork route does not hand the source to the seat it opens");
  const revive = server.slice(server.indexOf("async function reviveSession("), server.indexOf("const PREVIEW_TAIL_BYTES"));
  assert.match(revive, /rememberSeat\(\{[\s\S]*\.\.\.\(seed\?\.forkOf \? \{ forkOf: seed\.forkOf \} : \{\}\)[\s\S]*\}\);/, "the seat record forgot where the fork came from");
  const build = server.slice(server.indexOf("function build(name, where,"), server.indexOf("const BY_EXTENSION"));
  assert.match(build, /\.\.\.\(seat\?\.forkOf \? \{ forkOf: seat\.forkOf \} : \{\}\)/, "the session list does not say where a fork came from");
});
