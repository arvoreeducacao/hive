import { readFile, statfs } from "node:fs/promises";
import os from "node:os";
import { exec, sameHive } from "../../server/engine/leftovers.mjs";
import { agentRests } from "../../server/sleep.mjs";

export const MEMORY_HOT_PERCENT = 80;
export const MEMORY_FULL_PERCENT = 92;
export const DISK_HOT_FREE_PERCENT = 10;
export const DISK_FULL_FREE_PERCENT = 5;
export const REPORT_FRESH_MS = 4000;

const UNIT_BYTES = { K: 1024, M: 1024 ** 2, G: 1024 ** 3, T: 1024 ** 4 };
const DARWIN_PRESSURE = { 1: "normal", 2: "warn", 4: "critical" };
const DARWIN_KEYS = ["kern.memorystatus_level", "kern.memorystatus_vm_pressure_level", "vm.swapusage", "hw.memsize"];
const BUSY_STATES = new Set(["working", "needs"]);

const percentOf = (part, whole) => (whole > 0 ? Math.max(0, Math.min(100, Math.round((part / whole) * 100))) : 0);

function sized(text) {
  const found = /([\d.]+)\s*([KMGT])/i.exec(String(text || ""));
  return found ? Math.round(Number(found[1]) * UNIT_BYTES[found[2].toUpperCase()]) : 0;
}

export function parseSwap(text) {
  const said = String(text || "");
  return { swapTotal: sized(/total\s*=\s*([\d.]+\s*[KMGT])/i.exec(said)?.[1]), swapUsed: sized(/used\s*=\s*([\d.]+\s*[KMGT])/i.exec(said)?.[1]) };
}

export function memoryFromSysctl(text, { total = 0, free = 0 } = {}) {
  const said = new Map();
  for (const line of String(text || "").split("\n")) {
    const cut = line.indexOf(":");
    if (cut > 0) said.set(line.slice(0, cut).trim(), line.slice(cut + 1).trim());
  }
  const size = Number(said.get("hw.memsize")) || total;
  const level = said.get("kern.memorystatus_level");
  const freePercent = level !== undefined && Number.isFinite(Number(level)) ? Number(level) : percentOf(free, size);
  return {
    total: size,
    usedPercent: Math.max(0, Math.min(100, 100 - freePercent)),
    pressure: DARWIN_PRESSURE[Number(said.get("kern.memorystatus_vm_pressure_level"))] || "",
    ...parseSwap(said.get("vm.swapusage"))
  };
}

export function memoryFromMeminfo(text) {
  const kb = (name) => Number(new RegExp(`^${name}:\\s+(\\d+)`, "m").exec(String(text || ""))?.[1] || 0) * 1024;
  const total = kb("MemTotal");
  const swapTotal = kb("SwapTotal");
  return { total, usedPercent: percentOf(total - kb("MemAvailable"), total), pressure: "", swapTotal, swapUsed: Math.max(0, swapTotal - kb("SwapFree")) };
}

export function memoryHeat(memory) {
  if (!memory) return "";
  if (memory.pressure === "critical" || memory.usedPercent >= MEMORY_FULL_PERCENT) return "full";
  if (memory.pressure === "warn" || memory.usedPercent >= MEMORY_HOT_PERCENT) return "hot";
  return "";
}

export function diskHeat(disk) {
  if (!disk?.total) return "";
  const freePercent = (disk.free / disk.total) * 100;
  if (freePercent < DISK_FULL_FREE_PERCENT) return "full";
  if (freePercent < DISK_HOT_FREE_PERCENT) return "hot";
  return "";
}

export async function readMemory({ platform = process.platform, run = exec, read = readFile, host = os } = {}) {
  const plain = { total: host.totalmem(), free: host.freemem() };
  if (platform === "darwin") return memoryFromSysctl((await run("sysctl", DARWIN_KEYS)).out, plain);
  if (platform === "linux") {
    try { return memoryFromMeminfo(await read("/proc/meminfo", "utf8")); } catch {}
  }
  return { total: plain.total, usedPercent: percentOf(plain.total - plain.free, plain.total), pressure: "", swapTotal: 0, swapUsed: 0 };
}

export async function readDisk(path, { stat = statfs } = {}) {
  try {
    const said = await stat(path);
    return { total: Number(said.blocks) * Number(said.bsize), free: Number(said.bavail) * Number(said.bsize) };
  } catch { return { total: 0, free: 0 }; }
}

export function parseRss(text) {
  const bytes = new Map();
  for (const line of String(text || "").split("\n")) {
    const found = /^\s*(\d+)\s+(\d+)\s*$/.exec(line);
    if (found) bytes.set(Number(found[1]), Number(found[2]) * 1024);
  }
  return bytes;
}

const WINDOWS_PROCESSES = "Get-CimInstance Win32_Process | ForEach-Object { '{0} {1} {2}' -f $_.ProcessId, $_.ParentProcessId, $_.WorkingSetSize }";

export function parseWindowsProcesses(text) {
  const rows = [];
  for (const line of String(text || "").split("\n")) {
    const found = /^\s*(\d+)\s+(\d+)\s+(\d+)\s*$/.exec(line);
    if (found) rows.push({ pid: Number(found[1]), ppid: Number(found[2]), bytes: Number(found[3]) });
  }
  return rows;
}

export async function readWindowsProcesses({ run = exec } = {}) {
  return parseWindowsProcesses((await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_PROCESSES])).out);
}

export function memoryByRoot(roots, rows) {
  const children = new Map();
  const bytesOf = new Map();
  for (const row of rows || []) {
    bytesOf.set(row.pid, row.bytes);
    if (row.ppid === row.pid) continue;
    if (!children.has(row.ppid)) children.set(row.ppid, []);
    children.get(row.ppid).push(row.pid);
  }
  const held = new Map();
  for (const [seat, root] of roots) {
    if (!bytesOf.has(root)) continue;
    const seen = new Set([root]);
    const queue = [root];
    let sum = 0;
    for (let at = 0; at < queue.length; at += 1) {
      const pid = queue[at];
      sum += bytesOf.get(pid) || 0;
      for (const child of children.get(pid) || []) if (!seen.has(child)) { seen.add(child); queue.push(child); }
    }
    held.set(seat, (held.get(seat) || 0) + sum);
  }
  return held;
}

export function driverRoots(drivers) {
  const roots = new Map();
  for (const [seat, driver] of drivers || []) if (Number.isInteger(driver?.pid) && driver.pid > 1) roots.set(seat, driver.pid);
  return roots;
}

export async function readRss({ platform = process.platform, run = exec } = {}) {
  if (platform === "win32") return new Map();
  return parseRss((await run("ps", ["-axo", "pid=,rss="])).out);
}

export function memoryBySeat(rows, rss, { hive = "" } = {}) {
  const bytes = new Map();
  for (const row of rows || []) {
    if (!row.seat || !sameHive(row, hive)) continue;
    bytes.set(row.seat, (bytes.get(row.seat) || 0) + (rss.get(row.pid) || 0));
  }
  return bytes;
}

export function chatMood(session, driver) {
  if (driver?.asleep) return "asleep";
  if (driver?.working || session.state === "working") return "working";
  if ((driver?.questions || []).length || session.state === "needs") return "needs";
  return "idle";
}

export function canRest(session, driver) {
  if (session.kind !== "structured" || !agentRests(session.agent) || session.anon) return false;
  if (!driver?.ok || driver.rests !== true || !driver.session_id || driver.asleep || driver.working) return false;
  if ((driver.questions || []).length || Number(driver.queued) > 0 || Number(driver.tasks) > 0) return false;
  return !BUSY_STATES.has(session.state);
}

export function restsAfterReopen(session, driver) {
  return session.kind === "structured" && agentRests(session.agent) && !!driver?.ok && driver.rests !== true;
}

export function chatRows({ sessions = [], bytes = new Map(), rss = new Map(), drivers = new Map(), servers = new Map(), lastActiveAt = () => 0, now = Date.now() } = {}) {
  return sessions
    .filter((one) => one.where === "local" && !one.anon && one.kind !== "shell")
    .map((session) => {
      const driver = drivers.get(session.name);
      const mood = chatMood(session, driver);
      const rests = canRest(session, driver);
      const at = Number(lastActiveAt(session)) || 0;
      const quiet = mood === "asleep" || rests;
      return {
        name: session.name,
        title: session.title || session.name,
        mood,
        canRest: rests,
        restsAfterReopen: restsAfterReopen(session, driver),
        bytes: bytes.get(session.name) || 0,
        idleMs: at > 0 ? Math.max(0, now - at) : 0,
        servers: (servers.get(session.name) || []).map((one) => ({ pid: one.pid, port: one.port, command: one.command, bytes: rss.get(one.pid) || 0, canStop: quiet }))
      };
    })
    .sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
}

export function freeable(chats) {
  const resting = chats.filter((one) => one.canRest);
  const stopping = chats.flatMap((one) => one.servers.filter((server) => server.canStop).map((server) => ({ ...server, seat: one.name, title: one.title })));
  return {
    chats: resting.map((one) => one.name),
    chatBytes: resting.reduce((sum, one) => sum + one.bytes, 0),
    servers: stopping.map((one) => ({ seat: one.seat, pid: one.pid })),
    serverBytes: stopping.reduce((sum, one) => sum + one.bytes, 0)
  };
}

export function resourcesReport({ memory, disk, chats, now = Date.now() }) {
  return { at: now, memory: { ...memory, heat: memoryHeat(memory) }, disk: { ...disk, heat: diskHeat(disk) }, chats, freeable: freeable(chats) };
}
