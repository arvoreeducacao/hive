import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

const st = await state();
const { $ } = await app("core");
const { detached, hidden } = await app("blocks");
const mirror = await app("mirror");
const { structPool } = await app("seat-pool");
const { currentSubagents, forgetSubagentRuns, noteSubagentEvent, stopRunsOfAnEndedProcess } = await app("subagent-runs");
if (!mirror.railSolid) (await app("shared")).bootSolid();

const frames = [];
globalThis.requestAnimationFrame = (fn) => frames.push(fn);
const nextFrame = () => { for (const fn of frames.splice(0)) fn(0); };

const flag = (on) => {
  const was = document.body.classList.contains("experience-raycast") ? "raycast" : "current";
  document.body.classList.toggle("experience-raycast", on);
  document.dispatchEvent(new CustomEvent("hive:experience", { detail: { experience: on ? "raycast" : "current", was } }));
};

const seat = (name, over = {}) => ({ name, where: "local", state: "idle", ...over });

function world() {
  flag(true);
  hidden.clear();
  detached.clear();
  st.subchatsShut.clear();
  st.data = { pod: { up: false, name: "" }, archived: [], spawning: [], sessions: [seat("turmas", { title: "Turmas", state: "working" }), seat("other", { title: "Other" })] };
  st.blocks = [{ id: "b1", ws: "w0", keys: ["turmas", "other"] }];
  st.block = 0;
  st.space = "w0";
  st.open = null;
  st.focus = 0;
  st.seatsKnown = true;
  st.railShows = "all";
  st.railQuery = "";
  st.railSearching = false;
  st.threadRules = { ...st.threadRules, workingSection: false };
}

let seq = 100;

const say = (text) => ({ type: "user", subtype: "say", message: { role: "user", content: [{ type: "text", text }] } });
const call = (id, input) => ({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id, name: "Agent", input }] } });
const answer = (id, text, bad = false) => ({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: [{ type: "text", text }], is_error: bad }] } });
const launched = (id) => answer(id, "Async agent launched successfully. (This tool result is internal)");
const step = (parent, id) => ({ type: "assistant", parent_tool_use_id: parent, message: { role: "assistant", content: [{ type: "tool_use", id, name: "Grep", input: { pattern: "count" } }] } });
const finished = (task) => ({ type: "system", subtype: "task_notification", task_id: task, status: "completed" });
const taskStarted = (task, id) => ({ type: "system", subtype: "task_started", task_id: task, tool_use_id: id, task_type: "local_agent" });

function feed(e, ...events) {
  for (const ev of events) noteSubagentEvent(e, { seq: ++seq, ts: new Date(Date.now() + seq).toISOString(), ...ev });
}

function chat(name) {
  const e = { name, at: Date.now(), host: document.createElement("div") };
  structPool.set(name, e);
  return e;
}

function busyTurn() {
  const e = chat("turmas");
  feed(e,
    say("list the classes of the school with their student count"),
    call("toolu_e1", { subagent_type: "Explore", description: "Where the count lives", prompt: "Where is the count done?" }),
    answer("toolu_e1", "In classes.repository.ts:88."),
    call("toolu_t1", { subagent_type: "test-reviewer", prompt: "Which cases are missing?", run_in_background: true }),
    launched("toolu_t1"),
    taskStarted("tt1", "toolu_t1"),
    call("toolu_f1", { description: "Broken lookup", prompt: "Look this up." }),
    answer("toolu_f1", "It broke.", true)
  );
  return e;
}

const turmasRow = () => mirror.railViewModel().groups.flatMap((g) => g.items).find((row) => row.key === "turmas");

const subsSaid = () => (turmasRow().subs?.items || []).map((one) => [one.title, one.state]);

test("a chat's running subagents and the ones that ended in its latest turn sit under it, in the order they started", () => {
  world();
  busyTurn();
  const row = turmasRow();
  assert.deepEqual(subsSaid(), [["Where the count lives", "done"], ["test-reviewer", "running"], ["Broken lookup", "failed"]], "the title names a subagent, and its type stands in when it has none");
  assert.equal(row.subs.said, "subagents of Turmas");
  assert.deepEqual(row.subs.items.map((one) => one.tag), ["sub", "sub", "sub"]);
  assert.deepEqual(row.subs.items.map((one) => one.openSay), [
    "Open subagent Where the count lives (Finished)",
    "Open subagent test-reviewer (Running)",
    "Open subagent Broken lookup (Failed)"
  ]);
  assert.equal(row.subs.items[0].hint, "Where the count lives — Explore · Finished");
  assert.equal(row.subs.items[1].hint, "test-reviewer — Running", "a subagent with no title does not say its type twice");
  assert.equal(row.subs.items[2].hint, "Broken lookup — subagent · Failed");
  const other = mirror.railViewModel().groups.flatMap((g) => g.items).find((one) => one.key === "other");
  assert.equal(other.subs, null, "a chat that runs no subagent has no nest");
  mirror.paintRail();
  assert.deepEqual(mirror.railKeys(), ["turmas", "other"], "a subagent is not a chat, so the keyboard search never lands on it");
  structPool.delete("turmas");
});

test("a new message drops the subagents that ended before it and keeps the running ones, which stay once they end in the new turn", () => {
  world();
  const e = busyTurn();
  feed(e, say("now write the endpoint"));
  assert.deepEqual(subsSaid(), [["test-reviewer", "running"]]);
  feed(e, finished("tt1"));
  assert.deepEqual(subsSaid(), [["test-reviewer", "done"]], "a subagent that ends after the latest message belongs to that turn");
  feed(e, say("thanks"));
  assert.equal(turmasRow().subs, null);
  noteSubagentEvent(e, { seq: 3, ...say("an earlier turn read back") });
  noteSubagentEvent(e, { seq: 4, ...call("toolu_old", { subagent_type: "Explore", description: "Old look" }) });
  noteSubagentEvent(e, { seq: 5, ...answer("toolu_old", "old") });
  assert.equal(turmasRow().subs, null, "loading earlier turns neither brings old subagents back nor moves the latest turn");
  feed(e, call("toolu_n1", { subagent_type: "Explore", description: "Next look" }));
  assert.deepEqual(subsSaid(), [["Next look", "running"]]);
  structPool.delete("turmas");
});

test("a driver that ends stops its subagents in the turn it ended, and a diary that starts over forgets them", () => {
  world();
  const e = busyTurn();
  stopRunsOfAnEndedProcess(e, { seq: ++seq, type: "driver", subtype: "started" });
  assert.deepEqual(subsSaid(), [["Where the count lives", "done"], ["test-reviewer", "stopped"], ["Broken lookup", "failed"]]);
  forgetSubagentRuns(e);
  assert.deepEqual(currentSubagents(e), []);
  assert.equal(turmasRow().subs, null);
  noteSubagentEvent(e, { seq: 1, ...say("again") });
  noteSubagentEvent(e, { seq: 2, ...call("toolu_r1", { subagent_type: "Explore", description: "Fresh look" }) });
  noteSubagentEvent(e, { seq: 3, ...answer("toolu_r1", "done") });
  assert.deepEqual(subsSaid(), [["Fresh look", "done"]], "the count of messages starts over with the diary");
  structPool.delete("turmas");
});

test("the rail draws each subagent as a button under its chat, and a click opens it in the side panel, filling the screen with Cmd or Ctrl", () => {
  world();
  busyTurn();
  mirror.paintRail();
  const host = $("rail-sessions");
  const group = host.querySelector(".rail-subs");
  assert.ok(group, "the subagents have a nest of their own");
  assert.equal(group.getAttribute("role"), "group");
  assert.equal(group.getAttribute("aria-label"), "subagents of Turmas");
  assert.equal(group.previousElementSibling.dataset.name, "turmas", "the nest sits right under the chat that runs it");
  const rows = [...group.querySelectorAll(".item.sub")];
  assert.deepEqual(rows.map((one) => one.tagName), ["BUTTON", "BUTTON", "BUTTON"]);
  assert.deepEqual(rows.map((one) => one.dataset.state), ["done", "running", "failed"]);
  assert.deepEqual(rows.map((one) => one.querySelector(".name").textContent), ["Where the count lives", "test-reviewer", "Broken lookup"]);
  assert.deepEqual(rows.map((one) => one.querySelector(".rsub-tag").textContent), ["sub", "sub", "sub"]);
  assert.equal(rows[1].getAttribute("aria-label"), "Open subagent test-reviewer (Running)");
  assert.ok(rows.every((one) => one.querySelector("use").getAttribute("href") === "#i-bot"));
  assert.ok(document.getElementById("i-bot"), "the bot glyph is in the sprite");
  assert.ok(rows.every((one) => !one.dataset.name), "a subagent row is never taken for a chat");
  const opened = [];
  const listen = (event) => opened.push(event.detail);
  document.addEventListener("hive:open-subagent", listen);
  rows[0].dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  rows[1].dispatchEvent(new window.MouseEvent("click", { bubbles: true, metaKey: true }));
  rows[2].dispatchEvent(new window.MouseEvent("click", { bubbles: true, ctrlKey: true }));
  rows[1].dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  document.removeEventListener("hive:open-subagent", listen);
  assert.deepEqual(opened, [
    { name: "turmas", id: "toolu_e1", wide: false },
    { name: "turmas", id: "toolu_t1", wide: true },
    { name: "turmas", id: "toolu_f1", wide: true },
    { name: "turmas", id: "toolu_t1", wide: false }
  ]);
  assert.equal(st.open, null, "the rail never opens a subagent as a tile");
  structPool.delete("turmas");
});

test("subagents moving repaint the rail once per frame, and a step inside a subagent does not repaint it", () => {
  world();
  nextFrame();
  const e = chat("turmas");
  mirror.paintRail();
  let paints = 0;
  const show = mirror.railSolid.show;
  mirror.railSolid.show = (model) => {
    paints++;
    show(model);
  };
  const names = () => [...$("rail-sessions").querySelectorAll(".rail-subs .item.sub")].map((one) => `${one.querySelector(".name").textContent}:${one.dataset.state}`);
  try {
    feed(e, say("audit the routes and the panel"), call("toolu_a1", { subagent_type: "Explore", description: "Audit the routes" }), call("toolu_a2", { subagent_type: "Explore", description: "Audit the panel" }));
    assert.equal(paints, 0, "the repaint waits for the frame");
    nextFrame();
    assert.equal(paints, 1, "three changes in one frame paint the rail once");
    assert.deepEqual(names(), ["Audit the routes:running", "Audit the panel:running"]);
    feed(e, step("toolu_a1", "toolu_a1a"));
    nextFrame();
    assert.equal(paints, 1, "a step does not change what the rail shows");
    feed(e, answer("toolu_a1", "212 routes"));
    nextFrame();
    assert.equal(paints, 2);
    assert.deepEqual(names(), ["Audit the routes:done", "Audit the panel:running"]);
    feed(e, say("and the guards?"));
    nextFrame();
    assert.equal(paints, 3, "a new message repaints the rail so the ended subagent leaves it");
    assert.deepEqual(names(), ["Audit the panel:running"]);
  } finally {
    mirror.railSolid.show = show;
    structPool.delete("turmas");
  }
});
