import { test } from "node:test";
import assert from "node:assert/strict";
import { canRest, chatMood, chatRows, restsAfterReopen, diskHeat, driverRoots, freeable, memoryByRoot, memoryBySeat, parseWindowsProcesses, readRss, readWindowsProcesses, memoryFromMeminfo, memoryFromSysctl, memoryHeat, parseRss, parseSwap, readDisk, readMemory, resourcesReport } from "../lib/resources.mjs";

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

const SYSCTL = [
  "kern.memorystatus_level: 40",
  "kern.memorystatus_vm_pressure_level: 2",
  "vm.swapusage: total = 10240.00M  used = 9190.81M  free = 1049.19M  (encrypted)",
  "hw.memsize: 17179869184"
].join("\n");

test("a mac says how full its memory is by the level the system itself keeps, not by what one process holds", () => {
  const memory = memoryFromSysctl(SYSCTL);
  assert.equal(memory.total, 16 * GIB);
  assert.equal(memory.usedPercent, 60);
  assert.equal(memory.pressure, "warn");
  assert.equal(memory.swapTotal, 10240 * MIB);
  assert.equal(memory.swapUsed, Math.round(9190.81 * MIB));
});

test("a mac whose sysctl says nothing falls back to what node sees and names no pressure", () => {
  const memory = memoryFromSysctl("", { total: 8 * GIB, free: 2 * GIB });
  assert.deepEqual(memory, { total: 8 * GIB, usedPercent: 75, pressure: "", swapTotal: 0, swapUsed: 0 });
});

test("swap is read in whatever unit the system prints it", () => {
  assert.deepEqual(parseSwap("total = 2.00G  used = 512.00M  free = 1.50G"), { swapTotal: 2 * GIB, swapUsed: 512 * MIB });
  assert.deepEqual(parseSwap(""), { swapTotal: 0, swapUsed: 0 });
});

test("linux counts what is available, so cache the kernel would give back is not called used", () => {
  const memory = memoryFromMeminfo("MemTotal:       16000000 kB\nMemFree:          200000 kB\nMemAvailable:    4000000 kB\nSwapTotal:       2000000 kB\nSwapFree:        1500000 kB\n");
  assert.equal(memory.usedPercent, 75);
  assert.equal(memory.swapUsed, 500000 * 1024);
  assert.equal(memory.pressure, "");
});

test("memory turns hot when the system warns or passes 80%, and full when it is critical or passes 92%", () => {
  assert.equal(memoryHeat({ usedPercent: 60, pressure: "normal" }), "");
  assert.equal(memoryHeat({ usedPercent: 60, pressure: "warn" }), "hot");
  assert.equal(memoryHeat({ usedPercent: 81, pressure: "" }), "hot");
  assert.equal(memoryHeat({ usedPercent: 60, pressure: "critical" }), "full");
  assert.equal(memoryHeat({ usedPercent: 93, pressure: "" }), "full");
  assert.equal(memoryHeat(null), "");
});

test("the disk turns hot under a tenth free and full under a twentieth, and a disk nobody could read stays quiet", () => {
  assert.equal(diskHeat({ total: 460 * GIB, free: 100 * GIB }), "");
  assert.equal(diskHeat({ total: 460 * GIB, free: 43 * GIB }), "hot");
  assert.equal(diskHeat({ total: 460 * GIB, free: 20 * GIB }), "full");
  assert.equal(diskHeat({ total: 0, free: 0 }), "");
});

test("each platform is read through its own door", async () => {
  const host = { totalmem: () => 16 * GIB, freemem: () => 4 * GIB };
  const asked = [];
  const mac = await readMemory({ platform: "darwin", host, run: async (cmd, args) => { asked.push([cmd, ...args]); return { ok: true, out: SYSCTL }; } });
  assert.equal(mac.pressure, "warn");
  assert.equal(asked[0][0], "sysctl");
  const linux = await readMemory({ platform: "linux", host, read: async () => "MemTotal: 1000 kB\nMemAvailable: 500 kB\n" });
  assert.equal(linux.usedPercent, 50);
  const windows = await readMemory({ platform: "win32", host });
  assert.deepEqual(windows, { total: 16 * GIB, usedPercent: 75, pressure: "", swapTotal: 0, swapUsed: 0 });
  assert.deepEqual(await readDisk("/x", { stat: async () => ({ blocks: 1000, bavail: 250, bsize: 4096 }) }), { total: 4096000, free: 1024000 });
  assert.deepEqual(await readDisk("/x", { stat: async () => { throw new Error("gone"); } }), { total: 0, free: 0 });
});

test("a chat weighs what every process born under its name holds, and another hive's processes are not its own", () => {
  const rss = parseRss("  10   2048\n  11   1024\n  12   4096\nnoise\n  13 512\n");
  assert.equal(rss.get(10), 2048 * 1024);
  const rows = [
    { pid: 10, seat: "alpha", hive: "/home/me/.hive" },
    { pid: 11, seat: "alpha", hive: "/home/me/.hive" },
    { pid: 12, seat: "beta", hive: "/home/me/.hive" },
    { pid: 13, seat: "alpha", hive: "/tmp/other-hive" },
    { pid: 14, seat: "", hive: "" }
  ];
  const bytes = memoryBySeat(rows, rss, { hive: "/home/me/.hive" });
  assert.equal(bytes.get("alpha"), 3072 * 1024);
  assert.equal(bytes.get("beta"), 4096 * 1024);
});

const claude = (name, extra = {}) => ({ name, where: "local", kind: "structured", agent: "claude", state: "idle", title: `title of ${name}`, ...extra });
const awake = { ok: true, rests: true, session_id: "abc", asleep: false, working: false, questions: [], queued: 0, tasks: 0 };

test("a chat at rest can be put to sleep: a turn, a question, a queue, background work or the per-turn driver keeps it awake", () => {
  assert.equal(canRest(claude("a"), awake), true);
  assert.equal(canRest(claude("a"), { ...awake, working: true }), false);
  assert.equal(canRest(claude("a"), { ...awake, questions: ["q1"] }), false);
  assert.equal(canRest(claude("a"), { ...awake, queued: 1 }), false);
  assert.equal(canRest(claude("a"), { ...awake, tasks: 1 }), false);
  assert.equal(canRest(claude("a"), { ...awake, asleep: true }), false);
  assert.equal(canRest(claude("a", { state: "needs" }), awake), false);
  assert.equal(canRest(claude("a", { agent: "codex" }), awake), true);
  assert.equal(canRest(claude("a", { agent: "gemini" }), awake), true);
  assert.equal(canRest(claude("a", { agent: "aider" }), awake), false);
  assert.equal(canRest(claude("a", { kind: "" }), awake), false);
  assert.equal(canRest(claude("a"), null), false, "a chat whose driver did not answer is left alone");
  assert.equal(canRest(claude("a"), { ...awake, session_id: "" }), false, "a chat that never had a turn has no conversation to wake up on");
  const old = { ...awake, rests: undefined };
  assert.equal(canRest(claude("a"), old), false, "a chat opened by an older hive does not know how to rest on request");
  assert.equal(restsAfterReopen(claude("a"), old), true);
  assert.equal(restsAfterReopen(claude("a"), awake), false);
  assert.equal(restsAfterReopen(claude("a", { agent: "codex" }), old), true, "a codex driver from before rests once it is reopened");
  assert.equal(restsAfterReopen(claude("a", { agent: "aider" }), old), false);
  assert.equal(canRest(claude("a"), { ok: false }), false);
});

test("the mood of a chat is what its driver says first, and what its screen says when the driver is silent", () => {
  assert.equal(chatMood(claude("a"), { ...awake, asleep: true }), "asleep");
  assert.equal(chatMood(claude("a"), { ...awake, working: true }), "working");
  assert.equal(chatMood(claude("a", { state: "needs" }), awake), "needs");
  assert.equal(chatMood(claude("a", { state: "working" }), null), "working");
  assert.equal(chatMood(claude("a"), awake), "idle");
});

test("the report lists this machine's chats heaviest first, and offers to stop a server only when its chat rests", () => {
  const sessions = [
    claude("busy", { state: "working" }),
    claude("resting"),
    claude("sleeper"),
    claude("remote", { where: "cloud" }),
    claude("ghost", { anon: true }),
    { name: "term", where: "local", kind: "shell", state: "idle" }
  ];
  const drivers = new Map([["busy", { ...awake, working: true }], ["resting", awake], ["sleeper", { ...awake, asleep: true }]]);
  const bytes = new Map([["busy", 300 * MIB], ["resting", 200 * MIB], ["sleeper", 4 * MIB]]);
  const rss = new Map([[70, 700 * MIB], [71, 90 * MIB]]);
  const servers = new Map([["busy", [{ pid: 71, port: 3001, command: "next dev" }]], ["resting", [{ pid: 70, port: 3000, command: "next dev" }]]]);
  const chats = chatRows({ sessions, bytes, rss, drivers, servers, lastActiveAt: (one) => (one.name === "resting" ? 1000 : 0), now: 61000 });
  assert.deepEqual(chats.map((one) => one.name), ["busy", "resting", "sleeper"]);
  const [busy, resting, sleeper] = chats;
  assert.equal(busy.canRest, false);
  assert.equal(busy.servers[0].canStop, false, "a working chat keeps the server it is using");
  assert.equal(resting.canRest, true);
  assert.equal(resting.idleMs, 60000);
  assert.equal(resting.restsAfterReopen, false);
  assert.deepEqual(resting.servers, [{ pid: 70, port: 3000, command: "next dev", bytes: 700 * MIB, canStop: true }]);
  assert.equal(sleeper.mood, "asleep");
  assert.equal(sleeper.idleMs, 0, "a chat with no known last activity says no time at all");
  assert.deepEqual(freeable(chats), { chats: ["resting"], chatBytes: 200 * MIB, servers: [{ seat: "resting", pid: 70 }], serverBytes: 700 * MIB });
  const report = resourcesReport({ memory: { total: 16 * GIB, usedPercent: 60, pressure: "warn", swapTotal: 0, swapUsed: 0 }, disk: { total: 460 * GIB, free: 43 * GIB }, chats, now: 5 });
  assert.equal(report.memory.heat, "hot");
  assert.equal(report.disk.heat, "hot");
  assert.equal(report.at, 5);
  assert.equal(report.freeable.chatBytes, 200 * MIB);
});

test("a windows process list reads pid, parent and working set, and skips noise", () => {
  const rows = parseWindowsProcesses("4 0 1000\r\n100 4 2048\r\nnot a row\r\n  200 100 4096  \r\n");
  assert.deepEqual(rows, [{ pid: 4, ppid: 0, bytes: 1000 }, { pid: 100, ppid: 4, bytes: 2048 }, { pid: 200, ppid: 100, bytes: 4096 }]);
});

test("on windows the process list comes from powershell without a profile", async () => {
  let asked = null;
  const rows = await readWindowsProcesses({ run: async (cmd, args) => { asked = { cmd, args }; return { ok: true, out: "10 1 512\n" }; } });
  assert.equal(asked.cmd, "powershell.exe");
  assert.ok(asked.args.includes("-NoProfile"));
  assert.deepEqual(rows, [{ pid: 10, ppid: 1, bytes: 512 }]);
});

test("a chat holds its driver and every process below it, once each", () => {
  const rows = [
    { pid: 10, ppid: 1, bytes: 100 },
    { pid: 11, ppid: 10, bytes: 200 },
    { pid: 12, ppid: 11, bytes: 300 },
    { pid: 20, ppid: 1, bytes: 50 },
    { pid: 21, ppid: 20, bytes: 5 },
    { pid: 30, ppid: 30, bytes: 7 }
  ];
  const held = memoryByRoot(new Map([["alpha", 10], ["beta", 20], ["gone", 99], ["self", 30]]), rows);
  assert.equal(held.get("alpha"), 600);
  assert.equal(held.get("beta"), 55);
  assert.equal(held.has("gone"), false);
  assert.equal(held.get("self"), 7);
});

test("a chat is rooted at the pid its driver reports, and a driver without one is left out", () => {
  const roots = driverRoots(new Map([["alpha", { ok: true, pid: 10 }], ["beta", { ok: true }], ["gamma", null], ["delta", { pid: 1 }]]));
  assert.deepEqual([...roots], [["alpha", 10]]);
});

test("on windows the ps reading stays empty", async () => {
  const rss = await readRss({ platform: "win32", run: async () => { throw new Error("ps must not run"); } });
  assert.equal(rss.size, 0);
});
