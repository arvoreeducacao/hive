import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  commentOnTask, editGroup, editTask, GROUP_IMAGE_MAX, imageFromDataUrl, newGroup, readGroups, writeGroup, isShared, keptTasks, mentionsIn, newTask, readLocalTasks, readSharedTasks, seatOfErrand,
  seatsToTell, seesTask, sharedTaskFile, TASK_KEPT_DONE, taskMission, tasksOf, tasksShelfUnlessDrive, writeLocalTasks, writeSharedTask
} from "../lib/tasks.mjs";

const home = () => mkdtempSync(join(tmpdir(), "hive-tasks-"));

test("a task is born private to the person who wrote it", () => {
  const { task } = newTask({ text: "  trocar o token   do cofre ", owner: "renan", at: 10 });
  assert.equal(task.text, "trocar o token do cofre");
  assert.equal(task.who, "me");
  assert.deepEqual(task.people, []);
  assert.match(task.id, /^t-[0-9a-f]{10}$/);
  assert.equal(isShared(task), false);
});

test("a task without words, or without a name for the person, is refused", () => {
  assert.ok(newTask({ text: "   ", owner: "renan" }).error);
  assert.ok(newTask({ text: "algo", owner: "" }).error);
});

test("sharing with people needs at least one person, and never the owner", () => {
  assert.ok(newTask({ text: "x", owner: "renan", who: "people", people: ["renan"] }).error);
  const { task } = newTask({ text: "x", owner: "renan", who: "people", people: ["mari", "Mari", "renan", "no way"] });
  assert.deepEqual(task.people, ["mari"]);
});

test("who sees a task: the owner always, the team when shared, the people picked by name", () => {
  const mine = newTask({ text: "a", owner: "renan" }).task;
  const team = newTask({ text: "b", owner: "renan", who: "team" }).task;
  const picked = newTask({ text: "c", owner: "renan", who: "people", people: ["mari"] }).task;
  assert.equal(seesTask(mine, "mari"), false);
  assert.equal(seesTask(team, "mari"), true);
  assert.equal(seesTask(picked, "mari"), true);
  assert.equal(seesTask(picked, "jonas"), false);
  assert.equal(seesTask(mine, "renan"), true);
});

test("only the owner edits, closes or reshares a task", () => {
  const { task } = newTask({ text: "a", owner: "renan", who: "team" });
  assert.ok(editTask(task, { done: true }, { me: "mari" }).error);
  const closed = editTask(task, { done: true }, { me: "renan", at: 5 }).task;
  assert.equal(closed.done, true);
  assert.equal(closed.doneAt, 5);
  const reopened = editTask(closed, { done: false }, { me: "renan" }).task;
  assert.equal(reopened.done, false);
  assert.equal(reopened.doneAt, undefined);
  const back = editTask(task, { who: "me" }, { me: "renan" }).task;
  assert.equal(back.who, "me");
  assert.deepEqual(back.people, []);
});

test("a comment keeps who said it, and a chat's comment is marked as the chat's", () => {
  const { task } = newTask({ text: "a", owner: "renan" });
  const said = commentOnTask(task, { who: "doacoes-capas", text: "subi 11 de 12", agent: true, at: 3 });
  assert.equal(said.task.comments.length, 1);
  assert.equal(said.comment.agent, true);
  assert.ok(commentOnTask(task, { who: "renan", text: "  " }).error);
});

test("a comment reaches a chat only when it calls the chat by name, on the owner's machine", () => {
  const { task } = newTask({ text: "a", owner: "renan" });
  const loose = commentOnTask(task, { who: "mari", text: "lembra das capas em PDF" }).comment;
  const called = commentOnTask(task, { who: "mari", text: "@doacoes-capas pode seguir sem a 88" }).comment;
  assert.deepEqual(mentionsIn(called.text), ["doacoes-capas"]);
  assert.deepEqual(seatsToTell(task, loose, { alive: ["doacoes-capas"], me: "renan" }), []);
  assert.deepEqual(seatsToTell(task, called, { alive: ["doacoes-capas"], me: "renan" }), ["doacoes-capas"]);
  assert.deepEqual(seatsToTell(task, called, { alive: ["doacoes-capas"], me: "mari" }), [], "a teammate's machine never types into the owner's chats");
  assert.deepEqual(seatsToTell(task, called, { alive: [], me: "renan" }), []);
  assert.deepEqual(mentionsIn("mande pra alguem@example.com"), [], "an e-mail is not a mention");
});

test("private tasks stay in the hive home, shared ones in the shelf, one file each", () => {
  const here = home();
  const shelf = home();
  const mine = newTask({ text: "a", owner: "renan" }).task;
  const team = newTask({ text: "b", owner: "mari", who: "team" }).task;
  writeLocalTasks(here, [mine]);
  writeSharedTask(shelf, team);
  assert.deepEqual(readLocalTasks(here).map((one) => one.id), [mine.id]);
  assert.ok(existsSync(sharedTaskFile(shelf, team.id)));
  assert.equal(JSON.parse(readFileSync(sharedTaskFile(shelf, team.id), "utf8")).owner, "mari");
  assert.deepEqual(readSharedTasks(shelf).map((one) => one.id), [team.id]);
  assert.deepEqual(readSharedTasks(""), []);
});

test("the list a person sees: their own, the team's, the ones passed to them; closed ones leave after 14 days", () => {
  const now = 100 * TASK_KEPT_DONE;
  const mine = newTask({ text: "a", owner: "renan", at: 1 }).task;
  const hidden = newTask({ text: "b", owner: "mari", who: "people", people: ["jonas"], at: 2 }).task;
  const passed = newTask({ text: "c", owner: "mari", who: "people", people: ["renan"], at: 3 }).task;
  const old = { ...newTask({ text: "d", owner: "renan", at: 4 }).task, done: true, doneAt: now - TASK_KEPT_DONE - 1 };
  const seen = tasksOf({ local: [mine, old], shared: [hidden, passed], me: "renan", now });
  assert.deepEqual(seen.map((one) => one.text), ["c", "a"]);
  assert.equal(keptTasks([old], now).length, 0);
});

test("a chat opened from a task is found again by the task's line, even after its name settles", () => {
  const errands = { "capas-1": { errand: "subir as capas", at: 1 }, "capas-2": { errand: "subir as capas", at: 5 }, other: { errand: "x", at: 9 } };
  assert.equal(seatOfErrand(errands, "subir as capas"), "capas-2");
  assert.equal(seatOfErrand(errands, "ninguém"), "");
});

test("the mission a chat gets carries the task and what was said on it", () => {
  const { task } = newTask({ text: "subir as capas", owner: "renan" });
  const talked = commentOnTask(task, { who: "mari", text: "converte pra JPG antes" }).task;
  const mission = taskMission(talked, { me: "renan" });
  assert.match(mission, /^subir as capas/);
  assert.match(mission, /mari: converte pra JPG antes/);
  assert.match(mission, new RegExp(task.id));
});

test("a group always has its creator, a known icon and colour, and no picture until one is sent", () => {
  const { group } = newGroup({ name: " Leitura ", icon: "i-nope", colour: "pink", members: ["mari", "Mari", "no way"], by: "renan" });
  assert.equal(group.name, "Leitura");
  assert.deepEqual(group.members, ["renan", "mari"]);
  assert.equal(group.icon, "i-book");
  assert.equal(group.colour, "accent");
  assert.equal(group.image, "");
  assert.ok(newGroup({ name: "  ", by: "renan" }).error);
});

test("a group task is seen by the group's people and nobody else", () => {
  const { group } = newGroup({ name: "Leitura", members: ["mari"], by: "renan" });
  const { task } = newTask({ text: "a", owner: "renan", who: "group", group: group.id });
  assert.equal(seesTask(task, "mari", [group]), true);
  assert.equal(seesTask(task, "jonas", [group]), false);
  assert.ok(newTask({ text: "a", owner: "renan", who: "group" }).error, "a group task names its group");
  const moved = editTask(task, { who: "me" }, { me: "renan" }).task;
  assert.equal(moved.group, undefined);
});

test("only people in a group change it", () => {
  const { group } = newGroup({ name: "Leitura", members: ["mari"], by: "renan" });
  assert.ok(editGroup(group, { name: "x" }, { me: "jonas" }).error);
  assert.equal(editGroup(group, { name: "Leitura BR" }, { me: "mari" }).group.name, "Leitura BR");
  assert.ok(editGroup(group, { members: [] }, { me: "mari" }).error);
});

test("a group picture is a small png, jpg or webp, checked by its bytes and not by its name", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  assert.equal(imageFromDataUrl(`data:image/png;base64,${png.toString("base64")}`).kind, "png");
  assert.ok(imageFromDataUrl(`data:image/png;base64,${Buffer.from("<svg onload=x>").toString("base64")}`).error);
  assert.ok(imageFromDataUrl("data:image/svg+xml;base64,PHN2Zz4=").error);
  const big = Buffer.concat([png, Buffer.alloc(GROUP_IMAGE_MAX)]);
  assert.ok(imageFromDataUrl(`data:image/png;base64,${big.toString("base64")}`).error);
});

test("groups live next to the team's tasks and are never read as tasks", () => {
  const shelf = home();
  const { group } = newGroup({ name: "Hive", by: "renan" });
  writeGroup(shelf, group);
  assert.deepEqual(readGroups(shelf).map((one) => one.id), [group.id]);
  assert.deepEqual(readSharedTasks(shelf), []);
});

test("with a company Drive the tasks shelf is personal, and without one it is the team's shelf as before", async () => {
  const calls = [];
  const shelf = {
    home: () => "/shelf",
    turn: (work) => work(),
    pull: async () => { calls.push("pull"); return { ok: true }; },
    push: async (line) => { calls.push(`push ${line}`); return { ok: true }; }
  };
  let drive = true;
  const tasks = tasksShelfUnlessDrive({ shelf, hasDrive: async () => drive, refusal: "personal" });
  await tasks.ready;
  assert.equal(tasks.home(), "");
  assert.deepEqual(await tasks.pull(), { error: "personal" });
  assert.deepEqual(await tasks.push("add"), { error: "personal" });
  assert.deepEqual(calls, []);
  drive = false;
  assert.deepEqual(await tasks.pull(), { ok: true });
  assert.equal(tasks.home(), "/shelf");
  assert.deepEqual(await tasks.push("add"), { ok: true });
  assert.deepEqual(calls, ["pull", "push add"]);
});

test("a Drive setting that cannot be read leaves the tasks on the team's shelf", async () => {
  const shelf = { home: () => "/shelf", turn: (work) => work(), pull: async () => ({ ok: true }), push: async () => ({ ok: true }) };
  const tasks = tasksShelfUnlessDrive({ shelf, hasDrive: () => { throw new Error("unreadable"); }, refusal: "personal" });
  await tasks.ready;
  assert.equal(tasks.home(), "/shelf");
  assert.deepEqual(await tasks.pull(), { ok: true });
});
