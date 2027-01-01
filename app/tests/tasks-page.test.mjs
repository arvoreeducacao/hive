import { test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, views } from "./dom.mjs";

const st = await state();
await views();
const sent = [];
let held = {};
let refuse = "";
const reply = (said, status = 200) => ({ ok: status === 200, status, json: async () => said, text: async () => JSON.stringify(said) });
globalThis.fetch = async (path, init) => {
  const at = String(path);
  if (init?.method === "POST") {
    sent.push([at, JSON.parse(init.body)]);
    return refuse ? reply({ error: refuse }, 502) : reply({ ok: true });
  }
  if (!at.startsWith("/api/tasks")) return reply({});
  if (held === "never") return new Promise(() => {});
  if (held === "down") throw new Error("Load failed");
  return reply(held);
};
const { closeTasks, openTasks, tasksOn } = await app("tasks");
const { closePeople, openPeople, peopleOnScreen } = await app("people-place");
await app("cell");
await app("hold-numbers");

const NOW = Date.now();
const HOUR = 3600000;
const EARLIER_TODAY = Math.max(NOW - HOUR, new Date(NOW).setHours(0, 0, 0, 0));
const el = (sel) => document.querySelector(`#tasks ${sel}`);
const all = (sel) => [...document.querySelectorAll(`#tasks ${sel}`)];
const settle = () => new Promise((done) => setTimeout(done, 40));
const press = async (one) => { one.dispatchEvent(new dom.MouseEvent("click", { bubbles: true, cancelable: true })); await settle(); };
const key = async (name, more = {}) => { (document.activeElement || document.body).dispatchEvent(new dom.KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...more })); await settle(); };
const write = async (sel, value) => {
  const box = el(sel);
  box.focus();
  box.value = value;
  box.setSelectionRange(value.length, value.length);
  box.dispatchEvent(new dom.Event("input", { bubbles: true }));
  await settle();
};
const task = (over) => ({ owner: "ana-prado", who: "me", people: [], group: "", seat: "", from: "", prs: [], comments: [], done: false, at: EARLIER_TODAY, ...over });
const group = { id: "g1", name: "Sales page", icon: "i-globe", colour: "blue", image: "", members: ["ana-prado", "rita-moura"], by: "ana-prado" };
const full = {
  me: "ana-prado", shelf: "ok", groups: [group],
  tasks: [
    task({ id: "t1", text: "Check the numbers", who: "people", people: ["rita-moura"], seat: "crm", comments: [{ id: "c1", who: "rita-moura", text: "@crm look", at: NOW }, { id: "c2", who: "crm", agent: true, text: "Done", at: NOW }] }),
    task({ id: "t2", text: "Write the message", who: "team", prs: ["https://github.com/acme/site/pull/9"] }),
    task({ id: "t3", text: "Answer the mail", owner: "rita-moura", who: "people", people: ["ana-prado"] }),
    task({ id: "t4", text: "Old search", done: true, doneAt: EARLIER_TODAY })
  ]
};

function wear(look) {
  document.body.classList.toggle("look-cell", look === "cell");
  document.dispatchEvent(new dom.CustomEvent("hive:look", { detail: look }));
}

async function open(said, check) {
  held = said;
  refuse = "";
  sent.length = 0;
  st.tasks = { me: "", list: [], groups: [], at: 0, warning: "", shelf: "" };
  st.data = { sessions: [{ name: "crm", title: "Orders", state: "working" }, { name: "site", title: "New site", state: "idle" }] };
  wear("cell");
  openTasks();
  await settle();
  if (el('[data-list="mine"]')) await press(el('[data-list="mine"]'));
  try { await check(); } finally {
    closeTasks();
    wear("hive");
  }
}

test("the lists are at the side and the tasks are on the sheet", () => open(full, () => {
  assert.equal(el("#tasks-box").classList.contains("pw"), false);
  assert.deepEqual(all(".mm-side [data-list] .mm-name").map((one) => one.textContent), ["Mine", "Passed to me", "The team's", "Done", "Sales page", "Rita Moura"]);
  assert.equal(document.body.dataset.place, "tasks");
  assert.equal(el(".kp-head h1").textContent, "Mine");
  assert.deepEqual(all(".ta-row b").map((one) => one.textContent), ["Check the numbers", "Write the message"]);
  assert.match(el('[data-task="t1"] .kp-set-text span').textContent, /^With Rita Moura · Today .* · 2 new comments$/);
  assert.equal(el('[data-task="t1"] [data-task-seat]').textContent, "Working");
  assert.ok(el('[data-task="t2"] [data-task-begin]'));
  assert.equal(el('[data-task="t2"] a').textContent, "PR #9");
}));

test("a task opens as a page, takes a comment and goes back with escape", () => open(full, async () => {
  await press(el('[data-task="t1"] .kp-open'));
  assert.equal(el(".mm-read h1").textContent, "Check the numbers");
  assert.deepEqual(all(".ta-comment b").map((one) => one.firstChild.textContent), ["Rita Moura", "Orders"]);
  assert.equal(el('[data-task-who] [aria-pressed="true"]').textContent, "People");
  await write("#tk-in", "It is good now");
  await press(el("[data-tasks-send]"));
  assert.deepEqual(sent, [["/api/tasks/comment", { id: "t1", text: "It is good now" }]]);
  assert.equal(el("#tk-in").value, "");
  await key("Escape");
  assert.equal(el(".mm-read h1").textContent, "Mine");
  assert.ok(tasksOn());
  await key("Escape");
  assert.equal(tasksOn(), false);
}));

test("calling someone who does not see the task asks before it is sent", () => open(full, async () => {
  await press(el('[data-task="t1"] .kp-open'));
  st.team = { ...st.team, devs: [{ dev: "caio-lemos" }, { dev: "rita-moura" }] };
  await write("#tk-in", "See this @cai");
  assert.deepEqual(all(".ta-calls .mm-name").map((one) => one.textContent), ["Caio Lemos"]);
  await key("Enter");
  assert.match(el("#tk-in").value, /@caio-lemos/);
  await press(el("[data-tasks-send]"));
  assert.equal(sent.length, 0);
  assert.equal(el(".ta-ask p").textContent, "Caio Lemos does not see this task.");
  await key("Escape");
  assert.equal(el(".ta-ask"), null);
  assert.ok(el(".ta-head"), "the task is still open");
}));

test("a task written in a list belongs to that list", () => open(full, async () => {
  await press(el('[data-list="team"]'));
  await write("#tk-in", "Tell the team");
  await press(el("[data-tasks-send]"));
  await press(el('[data-list="group:g1"]'));
  await write("#tk-in", "Change the prices");
  await press(el("[data-tasks-send]"));
  await press(el('[data-list="mine"]'));
  await write("#tk-in", "Buy the tickets");
  await press(el("[data-tasks-send]"));
  assert.deepEqual(sent.map(([, body]) => body), [{ text: "Tell the team", who: "team" }, { text: "Change the prices", who: "group", group: "g1" }, { text: "Buy the tickets", who: "me" }]);
  await press(el('[data-list="done"]'));
  assert.equal(el("#tk-in"), null, "nothing is written in the list of what is done");
}));

test("the search filters the open list and the arrows walk it", () => open(full, async () => {
  document.activeElement?.blur();
  await key("ArrowDown");
  assert.equal(document.activeElement.textContent.includes("Check the numbers"), true);
  await key("ArrowDown");
  assert.equal(document.activeElement.textContent.includes("Write the message"), true);
  await write("[data-tasks-search]", "message");
  assert.deepEqual(all(".ta-row b").map((one) => one.textContent), ["Write the message"]);
  await write("[data-tasks-search]", "zzz");
  assert.equal(el(".ta-none b").textContent, "Nothing matches.");
}));

test("removing a task asks first", () => open(full, async () => {
  await press(el('[data-task="t2"] .kp-open'));
  await press(el("[data-task-remove]"));
  assert.equal(document.getElementById("c-title").textContent, "Remove the task?");
  await press(document.getElementById("c-no"));
  assert.equal(sent.length, 0);
  await press(el("[data-task-remove]"));
  await press(document.getElementById("c-yes"));
  assert.deepEqual(sent, [["/api/tasks/remove", { id: "t2" }]]);
}));

test("a refused write keeps the words and says why, and the line can be closed", () => open(full, async () => {
  refuse = "the drive did not answer";
  await write("#tk-in", "Buy the tickets");
  await press(el("[data-tasks-send]"));
  assert.equal(el('.mm-told [role="alert"]').textContent, "The drive did not answer");
  assert.equal(el("#tk-in").value, "Buy the tickets");
  await press(el(".mm-told .cell-ib"));
  assert.equal(el(".mm-told"), null);
}));

test("a group is written on the sheet and saved from the foot", () => open(full, async () => {
  await press(el("[data-new-group]"));
  await write("[data-group-name]", "Mobile");
  await press(el('[data-group-mode] [data-key="letter"]'));
  assert.equal(el(".ta-mark.big").textContent, "M");
  assert.equal(el("[data-group-name]").value, "Mobile");
  await press(el("[data-group-save]"));
  assert.equal(sent[0][0], "/api/tasks/groups");
  assert.equal(sent[0][1].name, "Mobile");
}));

test("without a company drive only the person's own lists show", () => open({ ...full, shelf: "none", groups: [], tasks: [full.tasks[3]] }, () => {
  assert.deepEqual(all(".mm-side [data-list] .mm-name").map((one) => one.textContent), ["Mine", "Done"]);
  assert.equal(el("[data-new-group]"), null);
  assert.equal(el(".ta-foot select"), null);
}));

test("only one page is on the screen, whichever way the next one opens", () => open(full, async () => {
  openPeople();
  await settle();
  assert.equal(tasksOn(), false);
  assert.ok(peopleOnScreen());
  openTasks();
  await settle();
  assert.equal(peopleOnScreen(), false);
  assert.equal(document.body.dataset.place, "tasks");
  closePeople();
}));

test("the page waits, says when nothing came and tries again", async () => {
  await open("never", () => assert.ok(el(".kp-wait")));
  await open("down", async () => {
    assert.match(el(".mm-read").textContent, /The tasks did not load/);
    assert.equal(el("[data-tasks-search]"), null);
    assert.match(el(".mm-read").textContent, /The Hive did not answer\. Try again in a moment\./);
    held = full;
    await press(all(".mm-read .cell-bt").find((one) => one.textContent === "Try again"));
    await press(el('[data-list="mine"]'));
    assert.equal(all(".ta-row").length, 2);
  });
  await open({ me: "", tasks: [], error: "this hive has no name for you yet — set HIVE_DEV before writing tasks" }, () => assert.match(el(".mm-read").textContent, /This Hive does not know your name yet/));
});
