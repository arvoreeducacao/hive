import { execFile } from "node:child_process";
import { existsSync, readFileSync, statSync, utimesSync } from "node:fs";
import { basename, join, sep } from "node:path";
import { liveServerRoot, shippedServerRoot } from "./engine/peer-module.mjs";

export const SLEEP_AFTER_MS = 30 * 60 * 1000;
export const SLEEP_UNWATCHED_MS = 15 * 60 * 1000;
export const REBIRTH_CHILD_GRACE_MS = 10000;
export const NEWER_LOOK_MS = 60 * 1000;
export const RESTING_AGENTS = ["claude", "codex", "kimi", "kiro", "cursor", "gemini", "antigravity", "opencode"];

export function agentRests(agent = "claude") {
  return RESTING_AGENTS.includes(agent || "claude");
}

const ARGS_A_REBIRTH_DROPS = new Set(["--prompt-file", "--session-id", "--resume-id"]);

export function rebornArgs(argv, sessionId, script = argv[0]) {
  const kept = [script];
  for (let i = 1; i < argv.length; i++) {
    const one = argv[i];
    if (one === "--asleep") continue;
    if (ARGS_A_REBIRTH_DROPS.has(one)) { i += 1; continue; }
    kept.push(one);
  }
  return [...kept, "--resume-id", sessionId, "--asleep"];
}

export function rebornScript(script, { home = "", shipped = "", read, exists = existsSync } = {}) {
  const bundle = shippedServerRoot(shipped);
  const fromTheApp = [home && join(home, "js"), bundle].some((dir) => dir && String(script).startsWith(dir + sep));
  const root = fromTheApp ? liveServerRoot({ shipped, home, read, exists }) || bundle : "";
  const now = root ? join(root, "engine", basename(script)) : "";
  return now && exists(now) ? now : script;
}

export function canBeReborn({ execve, platform } = {}, env = {}, sessionId = "") {
  if (env.HIVE_SLEEP_REBIRTH === "0") return false;
  if (typeof execve !== "function" || platform === "win32") return false;
  return !!sessionId;
}

export function movesWhileAsleep({ sleeping = false, leaving = false, answering = 0, queued = 0, able = false, script = "", live = "" } = {}) {
  return sleeping && !leaving && !answering && !queued && able && !!live && live !== script;
}

export function touchedAt(file) {
  try { return statSync(file).mtime; } catch { return null; }
}

export function keepTouchedAt(file, at) {
  if (!at) return;
  try { utimesSync(file, at, at); } catch {}
}

export async function childrenGone({ pid, graceMs, list = childrenOf, wait = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now, everyMs = 250 }) {
  const until = now() + graceMs;
  while ((await list(pid)).length) {
    if (now() >= until) return false;
    await wait(everyMs);
  }
  return true;
}

function childrenOf(pid) {
  return new Promise((answer) => {
    execFile("pgrep", ["-P", String(pid)], (wrong, out) => answer(wrong ? [] : String(out).split("\n").filter(Boolean)));
  });
}

function millisOr(raw, fallback) {
  if (raw === undefined || raw === "") return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return parsed;
}

export function warmedActivityAt(now, afterMs, graceMs) {
  return now - Math.max(0, afterMs - graceMs);
}

export function sleepAfterMs(env = process.env, { watched = true } = {}) {
  if (watched) return millisOr(env.HIVE_SLEEP_AFTER_MS, SLEEP_AFTER_MS);
  return millisOr(env.HIVE_SLEEP_UNWATCHED_MS, millisOr(env.HIVE_SLEEP_AFTER_MS, SLEEP_UNWATCHED_MS));
}

export function restingState({ metaFile, diary }) {
  let meta = {};
  try { meta = JSON.parse(readFileSync(metaFile, "utf8")) || {}; } catch {}
  let lastActivity = 0;
  try { lastActivity = statSync(diary).mtimeMs; } catch {}
  return { asleep: meta.asleep === true, queued: Array.isArray(meta.queue) ? meta.queue.length : 0, lastActivity };
}

export function comesBackAsleep(seat, { stateDir, env = process.env, now = Date.now() }) {
  const name = String(seat?.name || "");
  if (!name) return false;
  return bootsAsleep({
    structured: seat.kind === "structured",
    agent: seat.agent || "claude",
    ...restingState({ metaFile: join(stateDir, "sessions", `${name}.json`), diary: join(stateDir, "events", `${name}.ndjson`) }),
    now,
    afterMs: sleepAfterMs(env, { watched: false })
  });
}

export function bootsAsleep({ structured = false, agent = "claude", asleep = false, queued = 0, lastActivity = 0, now, afterMs }) {
  if (!structured || !agentRests(agent) || !afterMs || queued > 0) return false;
  if (asleep) return true;
  return lastActivity > 0 && now - lastActivity >= afterMs;
}

export function sleepVerdict({
  now,
  lastActivity,
  afterMs,
  sleeping = false,
  leaving = false,
  sessionId = "",
  busy = false,
  queued = 0,
  questions = 0,
  tasks = 0,
}) {
  if (!afterMs) return { sleep: false, why: "desligado" };
  if (leaving) return { sleep: false, why: "saindo" };
  if (sleeping) return { sleep: false, why: "ja dorme" };
  if (!sessionId) return { sleep: false, why: "sem sessao para retomar" };
  if (busy) return { sleep: false, why: "turno em andamento", retry: true };
  if (queued > 0) return { sleep: false, why: "fila pendente", retry: true };
  if (questions > 0) return { sleep: false, why: "pergunta aberta", retry: true };
  if (tasks > 0) return { sleep: false, why: "tarefa em segundo plano", retry: true };
  const idle = now - lastActivity;
  if (idle < afterMs) return { sleep: false, why: "ainda recente", retry: true, inMs: afterMs - idle };
  return { sleep: true, why: "parado", idle };
}

export const REST_REFUSALS = {
  anonymous: "an anonymous chat never sleeps",
  leaving: "this chat is closing",
  session: "this chat has no conversation to come back to yet",
  busy: "this chat is in the middle of a turn",
  queued: "this chat has a message waiting in its queue",
  questions: "this chat is waiting for an answer from you",
  tasks: "this chat has work running in the background"
};

export function restVerdict({ anonymous = false, sleeping = false, leaving = false, sessionId = "", busy = false, queued = 0, questions = 0, tasks = 0 } = {}) {
  if (sleeping) return { rest: false, asleep: true };
  const why = anonymous ? "anonymous" : leaving ? "leaving" : !sessionId ? "session" : busy ? "busy" : queued > 0 ? "queued" : questions > 0 ? "questions" : tasks > 0 ? "tasks" : "";
  if (why) return { rest: false, asleep: false, why, error: REST_REFUSALS[why] };
  return { rest: true, asleep: false };
}
