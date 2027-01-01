import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TASKS_PULL_EVERY, registerTaskRoutes } from "../routes/tasks.mjs";
import { newTask, readLocalTasks, readSharedTasks, writeSharedTask } from "../lib/tasks.mjs";

function harness({ me = "renan", alive = [], pullError = "", pull } = {}) {
  const routes = new Map();
  const home = mkdtempSync(join(tmpdir(), "hive-task-home-"));
  const shelfHome = mkdtempSync(join(tmpdir(), "hive-task-shelf-"));
  const calls = { pushed: [], said: [], spawned: [], pulls: 0 };
  const time = { at: 1000 };
  const state = { me, alive };

  registerTaskRoutes((method, path, handler) => routes.set(`${method} ${path}`, handler), {
    bodyOf: async (req) => req.body || {},
    home,
    me: () => state.me,
    shelf: {
      home: () => shelfHome,
      turn: (job) => job(),
      pull: pull || (async () => { calls.pulls += 1; return pullError ? { error: pullError } : { home: shelfHome }; }),
      push: async (message, paths) => { calls.pushed.push({ message, paths }); return { committed: true, pushed: true }; }
    },
    deliverSay: async (seat, from, text) => { calls.said.push({ seat, from, text }); return { ok: true }; },
    spawnSeat: async (asked) => { calls.spawned.push(asked); return { name: "capas", id: "n1" }; },
    liveSeats: () => state.alive,
    readErrands: () => ({}),
    prsOf: () => [],
    now: () => (time.at += 1)
  });

  const call = async (method, path, body = {}) => {
    let answer = null;
    const url = new URL(`http://hive${path}`);
    await routes.get(`${method} ${url.pathname}`)({ body }, {}, url, (value, status = 200) => { answer = { value, status }; });
    return answer;
  };

  return { call, calls, home, shelfHome, state, time };
}

const drained = () => new Promise((resolve) => setImmediate(resolve));

test("a private task is kept on this machine and never touches the team's repo", async () => {
  const h = harness();
  const made = await h.call("POST", "/api/tasks", { text: "trocar o token do cofre" });
  assert.equal(made.status, 200);
  assert.equal(readLocalTasks(h.home).length, 1);
  assert.equal(h.calls.pushed.length, 0);
  const listed = await h.call("GET", "/api/tasks");
  assert.deepEqual(listed.value.tasks.map((one) => one.text), ["trocar o token do cofre"]);
  assert.equal(listed.value.me, "renan");
});

test("a team task goes to the shelf, pushed from its own folder", async () => {
  const h = harness();
  const made = await h.call("POST", "/api/tasks", { text: "revisar o RFC", who: "team" });
  assert.equal(made.status, 200);
  assert.equal(readSharedTasks(h.shelfHome).length, 1);
  assert.equal(readLocalTasks(h.home).length, 0);
  assert.deepEqual(h.calls.pushed[0].paths, ["t"]);
  assert.match(h.calls.pushed[0].message, /^tarefas: t-/);
});

test("moving a task from private to the team and back moves the file, not a copy", async () => {
  const h = harness();
  const { value } = await h.call("POST", "/api/tasks", { text: "a" });
  await h.call("POST", "/api/tasks/edit", { id: value.task.id, who: "team" });
  assert.equal(readLocalTasks(h.home).length, 0);
  assert.equal(readSharedTasks(h.shelfHome).length, 1);
  await h.call("POST", "/api/tasks/edit", { id: value.task.id, who: "me" });
  assert.equal(readLocalTasks(h.home).length, 1);
  assert.equal(readSharedTasks(h.shelfHome).length, 0);
});

test("the team's repo out of reach refuses a shared task instead of pretending it was shared", async () => {
  const h = harness({ pullError: "network is down" });
  const made = await h.call("POST", "/api/tasks", { text: "b", who: "team" });
  assert.equal(made.status, 502);
  assert.match(made.value.why, /network is down/);
  assert.equal(readSharedTasks(h.shelfHome).length, 0);
});

test("a teammate comments on a team task but cannot close it", async () => {
  const h = harness();
  const { value } = await h.call("POST", "/api/tasks", { text: "revisar", who: "team" });
  h.state.me = "mari";
  const closed = await h.call("POST", "/api/tasks/edit", { id: value.task.id, done: true });
  assert.equal(closed.status, 403);
  const said = await h.call("POST", "/api/tasks/comment", { id: value.task.id, text: "olhei, faltou o print" });
  assert.equal(said.status, 200);
  assert.equal(readSharedTasks(h.shelfHome)[0].comments[0].who, "mari");
});

test("a private task of someone else is not there to comment on", async () => {
  const h = harness();
  const { value } = await h.call("POST", "/api/tasks", { text: "só minha" });
  h.state.me = "mari";
  const said = await h.call("POST", "/api/tasks/comment", { id: value.task.id, text: "oi" });
  assert.equal(said.status, 403);
});

test("a comment is typed into a chat only when it calls that chat with @", async () => {
  const h = harness({ alive: ["capas"] });
  const { value } = await h.call("POST", "/api/tasks", { text: "subir capas" });
  await h.call("POST", "/api/tasks/comment", { id: value.task.id, text: "lembra do JPG" });
  assert.equal(h.calls.said.length, 0);
  await h.call("POST", "/api/tasks/comment", { id: value.task.id, text: "@capas pode seguir sem a 88" });
  assert.equal(h.calls.said.length, 1);
  assert.equal(h.calls.said[0].seat, "capas");
  await h.call("GET", "/api/tasks");
  assert.equal(h.calls.said.length, 1, "the same comment is never delivered twice");
});

test("starting a chat hands it the task as its mission and links the two", async () => {
  const h = harness();
  const { value } = await h.call("POST", "/api/tasks", { text: "subir as capas" });
  const started = await h.call("POST", "/api/tasks/start", { id: value.task.id });
  assert.equal(started.status, 200);
  assert.equal(h.calls.spawned[0].errand, "subir as capas");
  assert.match(h.calls.spawned[0].prompt, /^subir as capas/);
  assert.equal(readLocalTasks(h.home)[0].seat, "capas");
});

test("handing a task to an open chat tells that chat, and refuses a chat that is not open", async () => {
  const h = harness({ alive: ["capas"] });
  const { value } = await h.call("POST", "/api/tasks", { text: "subir as capas" });
  const refused = await h.call("POST", "/api/tasks/assign", { id: value.task.id, seat: "outro" });
  assert.equal(refused.status, 400);
  const handed = await h.call("POST", "/api/tasks/assign", { id: value.task.id, seat: "capas" });
  assert.equal(handed.status, 200);
  assert.equal(h.calls.said[0].seat, "capas");
  assert.match(h.calls.said[0].text, /subir as capas/);
});

test("a chat writes a task only into the person's own list, marked as coming from it", async () => {
  const h = harness();
  const made = await h.call("POST", "/api/tasks", { text: "pedir o arquivo da doação 88", from: "capas" });
  assert.equal(made.value.task.from, "capas");
  assert.equal(made.value.task.who, "me");
});

test("a group is created on the shelf, and its tasks reach its people", async () => {
  const h = harness();
  const made = await h.call("POST", "/api/tasks/groups", { name: "Leitura", icon: "i-tree", colour: "green", members: ["mari"] });
  assert.equal(made.status, 200);
  assert.deepEqual(made.value.group.members, ["renan", "mari"]);
  assert.match(h.calls.pushed.at(-1).message, /grupo novo · Leitura/);
  const task = await h.call("POST", "/api/tasks", { text: "revisar o RFC", who: "group", group: made.value.group.id });
  assert.equal(task.status, 200);
  h.state.me = "mari";
  const seen = await h.call("GET", "/api/tasks");
  assert.deepEqual(seen.value.tasks.map((one) => one.text), ["revisar o RFC"]);
  assert.equal(seen.value.groups.length, 1);
  h.state.me = "jonas";
  assert.deepEqual((await h.call("GET", "/api/tasks")).value.tasks, []);
});

test("a group picture is kept beside the group and served back, and a data url never lands in the file", async () => {
  const h = harness();
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 9, 9, 9]);
  const made = await h.call("POST", "/api/tasks/groups", { name: "Hive", imageData: `data:image/png;base64,${png.toString("base64")}` });
  assert.equal(made.status, 200);
  assert.equal(made.value.group.image, `${made.value.group.id}.png`);
  assert.equal(made.value.group.imageData, undefined);
  const refused = await h.call("POST", "/api/tasks/groups", { name: "x", imageData: "data:image/svg+xml;base64,PHN2Zz4=" });
  assert.equal(refused.status, 400);
});

test("someone outside a group cannot rename it", async () => {
  const h = harness();
  const made = await h.call("POST", "/api/tasks/groups", { name: "Leitura" });
  h.state.me = "jonas";
  const edited = await h.call("POST", "/api/tasks/groups/edit", { id: made.value.group.id, name: "meu" });
  assert.equal(edited.status, 403);
});

test("the list answers from the last pull at once and fetches the team's repo behind the answer", async () => {
  const pulls = [];
  const h = harness({ pull: () => new Promise((resolve) => pulls.push(resolve)) });
  const first = h.call("GET", "/api/tasks");
  assert.equal(pulls.length, 1, "the very first list waits for one pull");
  pulls[0]({ home: h.shelfHome });
  assert.equal((await first).value.shelf, "ok");
  await h.call("GET", "/api/tasks");
  assert.equal(pulls.length, 1, "a pull younger than its window is reused");
  h.time.at += TASKS_PULL_EVERY;
  const listed = await h.call("GET", "/api/tasks");
  assert.equal(listed.status, 200, "the answer did not wait for the fetch");
  assert.equal(listed.value.shelf, "ok");
  assert.equal(pulls.length, 2, "an old pull is refreshed behind the answer");
  await h.call("GET", "/api/tasks");
  assert.equal(pulls.length, 2, "a fetch already running is never started twice");
});

test("opening the tasks fetches the team's repo again but answers with what is here now", async () => {
  const pulls = [];
  const h = harness({ pull: () => new Promise((resolve) => pulls.push(resolve)) });
  const first = h.call("GET", "/api/tasks");
  pulls[0]({ home: h.shelfHome });
  await first;
  await h.call("POST", "/api/tasks", { text: "local" });
  const opened = await h.call("GET", "/api/tasks?fresh=1");
  assert.deepEqual(opened.value.tasks.map((one) => one.text), ["local"]);
  assert.equal(pulls.length, 2, "the open asks for a new fetch");
});

test("a failed pull marks the shelf offline and warns once for each pull that failed", async () => {
  const h = harness({ pullError: "network is down" });
  const first = await h.call("GET", "/api/tasks");
  assert.equal(first.value.shelf, "offline");
  assert.equal(first.value.warning, "network is down");
  const again = await h.call("GET", "/api/tasks");
  assert.equal(again.value.shelf, "offline");
  assert.equal(again.value.warning, undefined, "the same failed pull is not told twice");
  h.time.at += TASKS_PULL_EVERY;
  await h.call("GET", "/api/tasks");
  await drained();
  assert.equal(h.calls.pulls, 2);
  const later = await h.call("GET", "/api/tasks");
  assert.equal(later.value.warning, "network is down", "a new failed pull is told");
});

test("a write that just pulled the team's repo counts as the pull of the list", async () => {
  const h = harness();
  await h.call("POST", "/api/tasks", { text: "revisar o RFC", who: "team" });
  assert.equal(h.calls.pulls, 1);
  const listed = await h.call("GET", "/api/tasks");
  assert.deepEqual(listed.value.tasks.map((one) => one.text), ["revisar o RFC"]);
  assert.equal(h.calls.pulls, 1);
});

test("opening answers at once saying the team's fetch is running, and the next list carries what that fetch brought", async () => {
  const pulls = [];
  const h = harness({ pull: () => new Promise((resolve) => pulls.push(resolve)) });
  const first = h.call("GET", "/api/tasks");
  pulls[0]({ home: h.shelfHome });
  const before = (await first).value;
  assert.equal(before.refreshing, false);
  const opened = (await h.call("GET", "/api/tasks?fresh=1")).value;
  assert.equal(opened.refreshing, true);
  assert.equal(opened.pulledAt, before.pulledAt);
  assert.deepEqual(opened.tasks, []);
  assert.deepEqual((await h.call("GET", "/api/tasks")).value.refreshing, true, "a follow-up while the fetch runs still says so");
  writeSharedTask(h.shelfHome, newTask({ text: "veio do time", owner: "mari", who: "team", at: 5 }).task);
  pulls[1]({ home: h.shelfHome });
  await drained();
  const next = (await h.call("GET", "/api/tasks")).value;
  assert.equal(next.refreshing, false);
  assert.ok(next.pulledAt > before.pulledAt);
  assert.deepEqual(next.tasks.map((one) => one.text), ["veio do time"]);
});

test("without a shelf repo tasks are personal: the list says there is none and a team task is refused, while a private one still saves", async () => {
  const personal = "no shelf repo yet: write the address of a private repo under 'shelf' in ~/.hive/config.jsonc";
  const h = harness({ pull: async () => ({ error: personal }) });
  const listed = await h.call("GET", "/api/tasks");
  assert.equal(listed.value.shelf, "none");
  assert.equal(listed.value.warning, undefined);
  const team = await h.call("POST", "/api/tasks", { text: "revisar o RFC", who: "team" });
  assert.ok(team.value.error, "a task for the team has nowhere to go");
  assert.equal(h.calls.pushed.length, 0);
  const mine = await h.call("POST", "/api/tasks", { text: "trocar o token" });
  assert.equal(mine.status, 200);
  assert.equal(readLocalTasks(h.home).length, 1);
});
