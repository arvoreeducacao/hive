import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { adoptResources, closeResPop, freeMemory, openResPop, pickRow, pickedToFree, pullResources, resPopOpen, resPopViewModel, resourceAlertModel } = await app("resources");

const $ = (id) => document.getElementById(id);
const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

const chat = (name, extra = {}) => ({ name, title: `title of ${name}`, mood: "idle", canRest: false, bytes: 100 * MIB, idleMs: 0, servers: [], ...extra });

function report({ usedPercent = 40, pressure = "normal", heat = "", free = 200 * GIB, diskHeat = "", chats = [] } = {}) {
  const resting = chats.filter((one) => one.canRest);
  const servers = chats.flatMap((one) => one.servers.filter((server) => server.canStop).map((server) => ({ seat: one.name, pid: server.pid })));
  return {
    at: 1,
    memory: { total: 16 * GIB, usedPercent, pressure, swapTotal: 10 * GIB, swapUsed: 9 * GIB, heat },
    disk: { total: 460 * GIB, free, heat: diskHeat },
    chats,
    freeable: { chats: resting.map((one) => one.name), chatBytes: 0, servers, serverBytes: 0 }
  };
}

const crowded = () => report({
  usedPercent: 86, pressure: "warn", heat: "hot",
  chats: [
    chat("busy", { mood: "working", bytes: 300 * MIB, servers: [{ pid: 71, port: 3001, command: "next dev", bytes: 90 * MIB, canStop: false }] }),
    chat("resting", { canRest: true, bytes: 200 * MIB, idleMs: 25 * 60000, servers: [{ pid: 70, port: 3000, command: "next dev", bytes: 700 * MIB, canStop: true }] }),
    chat("sleeper", { mood: "asleep", bytes: 4 * MIB })
  ]
});

let posted = [];
let answer = null;
const realFetch = globalThis.fetch;
globalThis.fetch = async (path, options = {}) => {
  if (options.method === "POST") {
    posted.push({ path: String(path), body: JSON.parse(options.body) });
    return new Response(JSON.stringify(answer), { headers: { "content-type": "application/json" } });
  }
  return new Response(JSON.stringify(st.resources), { headers: { "content-type": "application/json" } });
};
test.after(() => { globalThis.fetch = realFetch; });

function show(next) {
  closeResPop();
  adoptResources(next);
}

test("with memory and disk at ease both icons stay on the top bar, plain", () => {
  show(report());
  assert.equal(resourceAlertModel("memory").hidden, false);
  for (const id of ["btn-memory", "btn-disk"]) {
    assert.equal($(id).hidden, false);
    assert.ok(!$(id).classList.contains("hot"));
    assert.ok(!$(id).classList.contains("full"));
  }
});

test("before the first reading lands neither icon is on the top bar", () => {
  closeResPop();
  assert.deepEqual(resourceAlertModel("memory", null), { hidden: true, heat: "", title: "" });
  assert.equal(resourceAlertModel("disk", null).hidden, true);
});

test("tight memory raises its own icon, yellow, and the hint says the number and what the system said", () => {
  show(crowded());
  assert.equal($("btn-memory").hidden, false);
  assert.ok($("btn-memory").classList.contains("hot"));
  assert.ok(!$("btn-memory").classList.contains("full"));
  assert.equal($("btn-disk").hidden, false, "the disk is fine, so its icon stays plain");
  assert.ok(!$("btn-disk").classList.contains("hot"));
  assert.deepEqual($("btn-memory").title.split("\n"), ["memory: 86% used", "the system says memory is getting tight", "click for the whole picture"]);
});

test("a disk almost out of room turns its icon red", () => {
  show(report({ free: 20 * GIB, diskHeat: "full" }));
  assert.equal($("btn-disk").hidden, false);
  assert.ok($("btn-disk").classList.contains("full"));
  assert.equal($("btn-disk").title.split("\n")[0], "disk: 20.0 GB free of 460.0 GB");
});

test("the memory popover offers the chats at rest and their servers, ticked, and lists the rest as in use", () => {
  show(crowded());
  openResPop("memory");
  const model = resPopViewModel();
  assert.equal(model.said, "86% used");
  assert.equal(model.heat, "hot");
  assert.deepEqual(model.notes, ["the system says memory is getting tight", "swap 9.0 GB of 10.0 GB"]);
  assert.deepEqual(model.groups.map((group) => group.key), ["free", "kept"]);
  const [free, kept] = model.groups;
  assert.deepEqual(free.rows.map((row) => [row.name, row.sub, row.size, row.pick.checked]), [
    ["title of resting", "quiet for 25 min", "200 MB", true],
    ["server on port 3000", "title of resting", "700 MB", true]
  ]);
  assert.deepEqual(kept.rows.map((row) => [row.name, row.sub, row.pick]), [["title of busy", "working", null], ["title of sleeper", "asleep", null]]);
  assert.deepEqual(model.act, { label: "Free about 900 MB", disabled: false });
  assert.equal($("respop").hidden, false);
  assert.equal($("btn-memory").getAttribute("aria-expanded"), "true");
  assert.equal($("respop").querySelectorAll(".rs-rows input[type=checkbox]").length, 2);
  closeResPop();
});

test("unticking a row takes its weight off the button, and with nothing ticked the button waits", () => {
  show(crowded());
  openResPop("memory");
  pickRow("server-70", false);
  assert.equal(resPopViewModel().act.label, "Free about 200 MB");
  assert.deepEqual(pickedToFree(), { chats: ["resting"], servers: [] });
  pickRow("chat-resting", false);
  assert.deepEqual(resPopViewModel().act, { label: "Free about 0 MB", disabled: true });
  pickRow("chat-resting", true);
  assert.deepEqual(pickedToFree(), { chats: ["resting"], servers: [] });
  closeResPop();
});

test("freeing sends only what is ticked, and the popover follows the numbers that came back", async () => {
  show(crowded());
  openResPop("memory");
  posted = [];
  answer = { rested: ["resting"], stopped: [{ seat: "resting", pid: 70 }], refused: [], freedBytes: 900 * MIB, resources: report({ usedPercent: 71, chats: [chat("resting", { mood: "asleep", bytes: 4 * MIB })] }) };
  await freeMemory();
  assert.deepEqual(posted, [{ path: "/api/resources/free", body: { chats: ["resting"], servers: [{ seat: "resting", pid: 70 }] } }]);
  assert.equal(st.resources.memory.usedPercent, 71);
  const model = resPopViewModel();
  assert.equal(model.act, null, "nothing is left to free");
  assert.ok(model.notes.includes("nothing here can be freed without stopping work"));
  assert.equal(resPopOpen(), true, "the popover stays open on the new numbers");
  assert.equal($("btn-memory").hidden, false);
  assert.ok(!$("btn-memory").classList.contains("hot"), "memory at ease again turns its icon plain");
  closeResPop();
  assert.equal($("btn-memory").hidden, false);
});

test("with nothing ticked, freeing asks the machine for nothing", async () => {
  show(crowded());
  openResPop("memory");
  pickRow("chat-resting", false);
  pickRow("server-70", false);
  posted = [];
  await freeMemory();
  assert.deepEqual(posted, []);
  closeResPop();
});

test("the disk popover says how much room is left and points at the worktrees", () => {
  show(report({ free: 43 * GIB, diskHeat: "hot" }));
  openResPop("disk");
  const model = resPopViewModel();
  assert.equal(model.kind, "disk");
  assert.equal(model.said, "43.0 GB free of 460.0 GB");
  assert.equal(model.width, "91%");
  assert.deepEqual(model.notes, ["under a tenth of the disk is free"]);
  assert.deepEqual(model.link, { label: "see the worktrees on this machine", goes: "worktrees" });
  assert.equal(model.act, null);
  assert.equal($("btn-disk").getAttribute("aria-expanded"), "true");
  closeResPop();
  assert.equal($("btn-disk").getAttribute("aria-expanded"), "false");
});

test("closing the popover hands the focus back to its icon", () => {
  show(report());
  openResPop("memory");
  $("respop").querySelector(".rs-body").setAttribute("tabindex", "-1");
  $("respop").querySelector(".rs-body").focus();
  closeResPop();
  assert.equal($("btn-memory").hidden, false);
  assert.ok(document.activeElement === $("btn-memory"));
});

test("a report the machine could not give leaves the last one on the screen", async () => {
  show(crowded());
  const was = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("offline"); };
  try { await pullResources(); } finally { globalThis.fetch = was; }
  assert.equal(st.resources.memory.usedPercent, 86);
  assert.equal($("btn-memory").hidden, false);
});


test("an answer that was asked before newer numbers landed is dropped, so the screen never steps back", async () => {
  show(report({ usedPercent: 40 }));
  let release = null;
  const was = globalThis.fetch;
  globalThis.fetch = () => new Promise((answered) => { release = () => answered(new Response(JSON.stringify(report({ usedPercent: 12 })), { headers: { "content-type": "application/json" } })); });
  let slow = null;
  try {
    slow = pullResources();
    adoptResources(crowded());
    release();
    await slow;
  } finally { globalThis.fetch = was; }
  assert.equal(st.resources.memory.usedPercent, 86);
  assert.equal($("btn-memory").hidden, false);
});

test("of two answers on the way, the one asked later wins whichever lands first", async () => {
  show(report({ usedPercent: 40 }));
  const waiting = [];
  const was = globalThis.fetch;
  globalThis.fetch = () => new Promise((answered) => { waiting.push((percent) => answered(new Response(JSON.stringify(report({ usedPercent: percent })), { headers: { "content-type": "application/json" } }))); });
  try {
    const older = pullResources();
    const newer = pullResources();
    waiting[0](50);
    await older;
    assert.equal(st.resources.memory.usedPercent, 50, "the older answer shows while nothing newer has landed");
    waiting[1](60);
    await newer;
    assert.equal(st.resources.memory.usedPercent, 60, "the newer answer is not thrown away because the older one landed first");
    const first = pullResources();
    const second = pullResources();
    waiting[3](70);
    await second;
    waiting[2](65);
    await first;
    assert.equal(st.resources.memory.usedPercent, 70, "and an older answer that lands last never steps the screen back");
  } finally { globalThis.fetch = was; }
});
