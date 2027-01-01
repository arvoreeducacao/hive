import { transferText, transferResult, transferEvent } from "./transfer-context.mjs";
import { continueWanted, cutWork, endsOnlyATaskNote, restartPlan, shelvedIn } from "./restart-continuation.mjs";
import { contextGauge, startOverBudget, startOverDue } from "./start-over.mjs";
import { prepareContext } from "../provider-transfer.mjs";
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, readFile, readdir, writeFile, rm, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { connect } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { accountRanDry, assistantRanDry, compactRanDry, answerInput, dismissNote, endedOnApiError, eventLine, lastSeq, compactLine, noConversationToResume, untilSessionLetsGo, sayEvent, sayGate, queueMiss, resayCommand, hookFate, staleInterrupt, weaveImageMarks, imageEdge, IMAGE_EDGE_CEILING, birthBudget, peerSayText, unpackShots, shotsToForget, seatTitle, answerHold, transcriptTail, transcriptFileOf, transcriptEntries, forkPoint, EDIT_NO_RECORD, queueKeeper, FORCE_STOPPED, answersAQuestion } from "./protocol.mjs";
import { DEFAULT_ACCOUNT, noteSpent } from "./accounts.mjs";
import { accountFailover } from "./failover.mjs";
import { internetWait } from "./internet.mjs";
import { apiLoginEnv, apiRoom, budgetRefusal, costMeter, envWithoutApiLogin, noteApiSpend, readApiLogin, SMALLEST_BUDGET_LEFT_USD } from "./api-login.mjs";
import { normalizeClaudeModels, withHubClaudeModels, effortFromSettings, pickModelRow, withAppliedDefault, codeModeWanted, codeModeRefusesLogin } from "./agents.mjs";
import { claudeEnv, claudeMcpServers, claudeOptions, preambleFor } from "./claude-options.mjs";
import { ensureGateway, hubFor } from "../gateway/mcp-gateway.mjs";
import { readsOnly, wakesTheSeat, answerWhileAsleep } from "./seat-memory.mjs";
import { sleepVerdict, restVerdict, sleepAfterMs, rebornArgs, rebornScript, canBeReborn, childrenGone, REBIRTH_CHILD_GRACE_MS, NEWER_LOOK_MS, movesWhileAsleep, touchedAt, keepTouchedAt, warmedActivityAt } from "../sleep.mjs";
import { idleCompactSettings, idleCompactVerdict, noteForIdleCompact, idleTagged } from "../idle-compact.mjs";
import { stateDir, sideOf, hiveRoot, seatSockPath } from "./paths.mjs";
import { hubClaudeModels } from "./hub-models.mjs";
import { builtinClaudePath, chosenClaude, unmountable } from "./claude-binary.mjs";
import { importSdk } from "./sdk-module.mjs";
import { callResultOf, captureMcpApp, mcpAppOps, mightCarryApp } from "./mcp-apps.mjs";
import { prepareShellEnv, shellEnvFileFor } from "./shell-env.mjs";
import { ROUTE_WAIT_MS, askRouter, subagentRewrite, within } from "./route-door.mjs";
import { effortCommand } from "./routing.mjs";
import { onThePhone, talkOnTheWay } from "./talk.mjs";
import { asConversation, makeMessages } from "./messages.mjs";
import { boardDesk, makeBoard, openedByAnotherChat } from "./board.mjs";
import { nameOnTheWay } from "./seat-name.mjs";
import { configFaces } from "./spare-fit.mjs";
import { takeSpare, wearSpare } from "./warm-session.mjs";
import { aBirthCarriesAMission, aFullPaneMustNeverWedgeTheSeat, arg, forgetWhatTheNameHeld, missionShots, tailOfFile, makeSessionStore, makeWarnOnce, makeEventsTrouble, createSeatServer, makeDirsTrail, inputDirs } from "./seat-core.mjs";

aFullPaneMustNeverWedgeTheSeat();

const name = arg("--name");
if (!name || !/^[a-z0-9][a-z0-9_-]*$/i.test(name)) {
  console.error("usage: node driver.mjs --name <seat> [--cwd <dir>] [--model <model>] [--effort <level>] [--prompt-file <path>] [--session-id <id> | --resume-id <session>]");
  process.exit(2);
}

const base = stateDir();
const cwd = arg("--cwd", process.cwd());
const model = arg("--model");
let currentModel = model || "";
let chosenModel = model || "";
let effortLevel = arg("--effort", "");
const promptFile = arg("--prompt-file");
const bornAsleep = process.argv.includes("--asleep");
const anonymous = process.argv.includes("--anon");
const bornFast = process.argv.includes("--fast");

let query = null;
async function loadSdk() {
  if (query) return;
  ({ query } = await importSdk());
}

const eventsFile = join(base, "events", `${name}.ndjson`);
const sockFile = seatSockPath(base, name);
const sessionFile = join(base, "sessions", `${name}.json`);
const shotsDir = join(base, "shots", name);
const logins = accountFailover({
  base,
  bornIn: process.env.CLAUDE_CONFIG_DIR || "",
  leavesGoneLogin: true,
  emit: (event) => emit(event),
  persist: (patch) => persistSession(patch),
  apply: ({ dir }) => sessionTakesLogin(dir),
  redo: () => { if (lastSaid) dispatchSay(underAFreshName(lastSaid)); return !!lastSaid; },
  keep: () => (lastSaid ? { text: lastSaid.text, images: lastSaid.images || [] } : null),
  busy: () => gate.busy || gate.queued || pendingQuestions.size > 0,
  refuses: (account, dir) => codeModeRefusesLogin({ codeMode, apiKey: !!readApiLogin(dir) }),
});

await mkdir(join(base, "events"), { recursive: true });
await mkdir(join(base, "sock"), { recursive: true });
await mkdir(join(base, "sessions"), { recursive: true });
await mkdir(shotsDir, { recursive: true });

const ANOTHER_DRIVER_OWNS_THE_SEAT = 75;

function seatAnswers() {
  return new Promise((answer) => {
    const probe = connect(sockFile);
    const settle = (taken) => { probe.destroy(); answer(taken); };
    const giveUp = setTimeout(() => settle(true), 1500);
    probe.on("connect", () => { clearTimeout(giveUp); settle(true); });
    probe.on("error", () => { clearTimeout(giveUp); settle(false); });
  });
}

if (existsSync(sockFile) && await seatAnswers()) {
  console.error(`another driver already answers for ${name}; this one is leaving the seat alone`);
  process.exit(ANOTHER_DRIVER_OWNS_THE_SEAT);
}
await rm(sockFile, { force: true });

if (base === hiveRoot()) process.env.IS_SANDBOX = "1";

const side = sideOf(base);
process.env.HIVE_SEAT = name;
process.env.HIVE_SIDE = side;
process.env.HIVE_STATE_DIR = base;
if (!process.env.CLAUDE_ENV_FILE) {
  try { process.env.CLAUDE_ENV_FILE = await prepareShellEnv(shellEnvFileFor(base, name)); } catch {}
}

const bornNow = aBirthCarriesAMission({ promptFile, resumeId: arg("--resume-id") });
const nameHadAChatBefore = bornNow && await forgetWhatTheNameHeld({ sessionFile, eventsFile, shotsDir });
if (nameHadAChatBefore) await mkdir(shotsDir, { recursive: true });

let seq = lastSeq(await tailOfFile(eventsFile));
const workAtBirth = cutWork(await tailOfFile(eventsFile));
const freshEventsFile = seq === 0;
const diaryTouchedAt = bornAsleep ? touchedAt(eventsFile) : null;
let appendChain = Promise.resolve();

async function keepShots(shots) {
  for (const shot of shots) {
    try { await writeFile(shot.path, Buffer.from(shot.data, "base64")); } catch {}
  }
}

const SHOTS_KEPT = 150;

async function forgetOldShots(keep = SHOTS_KEPT) {
  try {
    const names = await readdir(shotsDir);
    if (names.length <= keep) return;
    const dated = [];
    for (const shot of names) {
      try { dated.push({ name: shot, at: (await stat(join(shotsDir, shot))).mtimeMs }); } catch {}
    }
    for (const gone of shotsToForget(dated, keep)) await rm(join(shotsDir, gone), { force: true });
  } catch {}
}

const eventsTrouble = makeEventsTrouble(eventsFile);

let messages = null;

function emit(written) {
  let event = messages ? messages.rewrite(written) : written;
  if (!event) return seq;
  if (event.type === "user") event = transferEvent(event, sessionStore);
  if (event.type === "result") transferResult(event, sessionStore);
  seq += 1;
  const { event: lean, shots } = unpackShots(event, shotsDir, seq);
  const line = eventLine(seq, lean) + "\n";
  appendChain = appendChain.then(async () => {
    if (shots.length) await keepShots(shots);
    await appendFile(eventsFile, line);
  }).catch((e) => eventsTrouble.note(e));
  const short = compactLine(lean);
  if (short && !event.replayed) console.log(short);
  return seq;
}

for (const key of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"]) {
  if (process.env[key]) {
    delete process.env[key];
    emit({ type: "driver", subtype: "warning", message: `${key} was set and would bypass the subscription; removed from this session's environment` });
  }
}

claudeEnv(process.env);

if (nameHadAChatBefore) {
  emit({ type: "driver", subtype: "warning", message: `a chat named ${name} lived here before and was closed; this one starts empty — the old conversation is still in the history, to revive` });
}

let resumeId = "";
let storedSession = {};
try {
  storedSession = JSON.parse(await readFile(sessionFile, "utf8"));
  resumeId = storedSession.session_id || "";
} catch {}
if (storedSession.home) logins.setHome(storedSession.home);
if (storedSession.effort) effortLevel = storedSession.effort;
let fastMode = typeof storedSession.fast === "boolean" ? storedSession.fast : bornFast;
if (!chosenModel && storedSession.model) chosenModel = currentModel = storedSession.model;
if (!resumeId) resumeId = arg("--resume-id");
const sessionTrouble = makeWarnOnce((message) => emit({ type: "driver", subtype: "warning", message }));
const costs = costMeter(storedSession.cost_seen);
const sessionStore = makeSessionStore(sessionFile, storedSession, (e) => sessionTrouble(`the session file stopped taking writes — a restart would lose this conversation: ${String(e?.message || e)}`));
const persistSession = sessionStore.persist;
const births = birthBudget(sessionStore);
const dirsTrail = makeDirsTrail(storedSession.dirs, persistSession);

const talk = talkOnTheWay({ told: storedSession.talk_told, keep: (told) => persistSession({ talk_told: told }) });
const phone = onThePhone();
const board = makeBoard({ stored: storedSession.board, on: !anonymous && talk.born, keep: (kept) => persistSession({ board: kept }), emit, waits: (target) => gate.waits(target), enter: enterTheTurn });
const toAChat = !anonymous && openedByAnotherChat(base, name);
messages = makeMessages({ stored: storedSession.messages, keep: (kept) => persistSession({ messages: kept }), emit, on: () => !anonymous && talk.says, toAChat });
let missionOfAChat = "";
const spare = takeSpare();
let nameless = resumeId ? storedSession.nameless === true : !!spare;
let ownName = nameOnTheWay({ name, nameless, told: resumeId ? storedSession.told_name : "", keep: (told) => persistSession({ told_name: told }) });

function channel() {
  const values = [];
  const waiters = [];
  let closed = false;
  return {
    push(v) {
      if (closed) return;
      const w = waiters.shift();
      if (w) w({ value: v, done: false });
      else values.push(v);
    },
    close() {
      closed = true;
      for (const w of waiters.splice(0)) w({ value: undefined, done: true });
    },
    [Symbol.asyncIterator]() {
      return {
        next() {
          if (values.length) return Promise.resolve({ value: values.shift(), done: false });
          if (closed) return Promise.resolve({ value: undefined, done: true });
          return new Promise((resolve) => waiters.push(resolve));
        },
      };
    },
  };
}

let input = channel();

let session = null;
let generation = 0;
let suspect = false;
let sleeping = false;
let watched = false;
const backgroundTasks = new Map();
let sleptAt = 0;
let lastActivity = Date.now();
let sleepTimer = null;
const sleepAfter = () => sleepAfterMs(process.env, { watched });
const idleCompacting = idleCompactSettings();
let idleMark = storedSession.idle_compact || {};
let idleCompactTimer = null;
let idleCompactTurn = false;
let asleepBeforeIdleCompact = false;

const IMAGE_MEDIA = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };

async function imageBlock(path) {
  const ext = String(path).split(".").pop().toLowerCase();
  const media = IMAGE_MEDIA[ext];
  try {
    if (!media) throw new Error("not an image");
    const bytes = await readFile(path);
    if (bytes.length > 8 * 1024 * 1024) throw new Error("too big");
    if (imageEdge(bytes) > IMAGE_EDGE_CEILING) throw new Error("wider than a conversation of many images takes");
    return { type: "image", source: { type: "base64", media_type: media, data: bytes.toString("base64") } };
  } catch {
    return { type: "text", text: String(path) };
  }
}

async function userMessage(text, images = [], uuid = "") {
  const blocks = [];
  for (const piece of weaveImageMarks(text, images.slice(0, 8))) {
    if (piece.image !== undefined) blocks.push(await imageBlock(piece.image));
    else blocks.push({ type: "text", text: piece.text });
  }
  if (!blocks.length && text) blocks.push({ type: "text", text });
  const message = { type: "user", message: { role: "user", content: blocks }, parent_tool_use_id: null };
  if (uuid) message.uuid = uuid;
  return message;
}

const gate = sayGate({ kept: storedSession.queue, keptHeld: storedSession.queue_held === true, onChange: queueKeeper(persistSession, (event) => emit(event)) });
let lastSaid = null;
const plannedResume = storedSession.resume_after_limit;
if (plannedResume?.said?.text && logins.restoreResume(plannedResume)) lastSaid = { text: plannedResume.said.text, images: plannedResume.said.images || [], providerContext: true };
let compactRefused = null;
let assistantRefused = null;
let pendingEdit = null;
let spendUnwritten = "";

const internet = internetWait({
  emit: (event) => emit(event),
  resume: (text) => dispatchSay({ text, images: [], cid: null }),
  close: () => {
    emit({ type: "result", subtype: "interrupted", is_error: false, num_turns: 0, session_id: sessionId });
    emit({ type: "driver", subtype: "interrupted", ms: 0 });
    dispatchSay(gate.turnEnded());
  },
});

function heardThem(text) {
  if (!missionOfAChat || String(text ?? "").trim() !== missionOfAChat) messages.heard(text);
}

function dispatchSay(item) {
  if (!item) return;
  if (!item.providerContext) item = { ...item, text: transferText(item.text, sessionStore), providerContext: true };
  lastSaid = item;
  heardThem(item.text);
  ensureAwake();
  const budgetGone = budgetGoneHere();
  if (budgetGone) return void refuseForBudget(item, budgetGone);
  watchForSilence(item);
  if (item.cid) {
    gate.left(item.cid);
    emit({ type: "driver", subtype: "dispatched", cid: item.cid });
  }
  sending = sending
    .then(() => routeTheTurn(item))
    .catch(() => {})
    .then(() => userMessage(item.text, item.images, item.uuid))
    .then((message) => input.push(message));
}

function sayNow(item) {
  internet.drop();
  dispatchSay(item);
  if (item.cid) emit({ type: "driver", subtype: "said_now", cid: item.cid });
}

function enterTheTurn(target) {
  const item = gate.held ? null : gate.take(target);
  if (item) sayNow(item);
  return !!item;
}

const SILENCE_IS_A_WEDGE_MS = 180000;
const SILENCE_AFTER_AN_API_ERROR_MS = 30000;

let sending = Promise.resolve();
let routedEffort = "";
let midTurn = false;
let turnRuns = false;

const effortPinned = () => sessionStore.meta.effort_pinned === true;

function levelOffered(level) {
  try {
    const catalog = remembered.get("catalog");
    if (!catalog?.models?.length) return true;
    const row = pickModelRow(catalog.models, currentModel);
    const levels = (row?.efforts || []).map((one) => one.value);
    return levels.includes(level);
  } catch {
    return true;
  }
}

let sessionWaiters = [];

function sessionUp() {
  if (session) return Promise.resolve();
  return new Promise((resolve) => sessionWaiters.push(resolve));
}

function sessionArrived() {
  const waiting = sessionWaiters;
  sessionWaiters = [];
  for (const resolve of waiting) resolve();
}

async function routeTheTurn(item) {
  const running = midTurn;
  midTurn = true;
  if (running || anonymous || effortPinned()) return;
  if (!session) await within(sessionUp(), ROUTE_WAIT_MS);
  if (!session) return;
  midTurn = true;
  const said = await askRouter({ base, path: "/api/route/turn", payload: { seat: name, text: item.text, mission: item.mission === true } });
  if (said?.source === "pinned" || said?.source === "skipped") return;
  const wanted = said?.effort && levelOffered(said.effort) ? said.effort : "";
  if (wanted) return wearRoutedEffort(wanted, said);
  if (!routedEffort) return;
  const back = effortLevel || (await settingsEffort()) || null;
  return wearRoutedEffort(back, said || { source: "fallback", reason: "the router did not answer, account default kept" }, true);
}

async function wearRoutedEffort(level, said, leaving = false) {
  if (!leaving && level === routedEffort) return;
  const asked = session;
  let refused = false;
  const applied = await within(asked.applyFlagSettings({ effortLevel: level }).catch(() => { refused = true; }));
  if (applied.late || refused || asked !== session) return;
  routedEffort = leaving ? "" : level;
  emit({ type: "driver", subtype: "effort_routed", level: level || "", source: said?.source || "", reason: said?.reason || "", ...(Number.isFinite(said?.probability) ? { probability: said.probability } : {}) });
}

function pinEffort(reason) {
  if (effortPinned()) return;
  routedEffort = "";
  persistSession({ effort_pinned: true });
  if (!anonymous) askRouter({ base, path: "/api/route/pin", payload: { seat: name, reason } }).catch(() => {});
}

async function routeSubagent(hookInput) {
  if (anonymous || hookInput?.tool_input?.model) return {};
  const agents = agentsHeld || [];
  const said = await askRouter({ base, path: "/api/route/subagent", payload: { seat: name, input: hookInput?.tool_input || {}, agents } });
  const rewrite = subagentRewrite(hookInput, said);
  if (rewrite.hookSpecificOutput) emit({ type: "driver", subtype: "subagent_routed", model: said.model, source: said.source || "", reason: said.reason || "" });
  return rewrite;
}

let agentsHeld = null;

async function agentDefinitions() {
  if (agentsHeld) return agentsHeld;
  const asked = session;
  const listed = await Promise.race([
    Promise.resolve(asked?.supportedAgents?.()).catch(() => null),
    new Promise((resolve) => setTimeout(() => resolve(null), 1000).unref?.()),
  ]);
  const rows = Array.isArray(listed) ? listed.map((one) => ({ name: String(one?.name || ""), model: String(one?.model || "") })) : [];
  if (rows.length && asked === session) agentsHeld = rows;
  return rows;
}

let silenceTimer = null;
let awaited = null;
let reopenedForIt = false;

function watchForSilence(item) {
  awaited = item;
  if (silenceTimer) clearTimeout(silenceTimer);
  silenceTimer = setTimeout(theSessionWentMute, suspect ? SILENCE_AFTER_AN_API_ERROR_MS : SILENCE_IS_A_WEDGE_MS);
  silenceTimer.unref?.();
}

function heardFromSession() {
  if (silenceTimer) clearTimeout(silenceTimer);
  silenceTimer = null;
  awaited = null;
  suspect = false;
  reopenedForIt = false;
}

function theSessionWentMute() {
  silenceTimer = null;
  const item = awaited;
  if (!item || leaving) return;
  if (!reopenedForIt) {
    reopenedForIt = true;
    emit({ type: "driver", subtype: "warning", message: "this seat handed a message over and the session answered nothing at all — opening a fresh one on the same conversation and saying it again" });
    retire("mute session");
    dispatchSay(underAFreshName(item));
    return;
  }
  awaited = null;
  reopenedForIt = false;
  emit({ type: "driver", subtype: "warning", message: "the fresh session went mute too — closing this turn so the seat stops reading as busy; say it again to try once more" });
  emit({ type: "result", subtype: "error", is_error: true, num_turns: 0, session_id: sessionId, result: "the session stopped answering" });
  retire("mute session");
  dispatchSay(gate.turnEnded());
}

function underAFreshName(item) {
  if (!item?.uuid) return item;
  const uuid = randomUUID();
  emit({ type: "driver", subtype: "said_as", was: item.uuid, uuid });
  return { ...item, uuid };
}

async function deliverMission() {
  if (!promptFile || !existsSync(promptFile)) return;
  const mission = (await readFile(promptFile, "utf8")).trim();
  const images = missionShots(promptFile);
  if (!mission && !images.length) return;
  const said = sayEvent(mission, images);
  emit(said);
  if (toAChat) missionOfAChat = mission;
  else board.heard({ text: mission, uuid: said.uuid });
  dispatchSay(gate.push({ text: mission, images, uuid: said.uuid, mission: true }));
}

if (!resumeId) await deliverMission();

const pendingQuestions = new Map();

/* a message typed while a card is open is the answer: the question is dropped with the words in it,
   so the model reads them inside the same turn instead of waiting for options nobody will pick. */
function dismissQuestions(text) {
  const dropped = [...pendingQuestions.keys()];
  for (const id of dropped) {
    const settle = pendingQuestions.get(id);
    pendingQuestions.delete(id);
    settle({ dismissed: dismissNote(text) });
  }
  return dropped;
}

async function canUseTool(toolName, toolInput, options) {
  if (toolName !== "AskUserQuestion") return { behavior: "allow", updatedInput: toolInput };
  const id = options?.toolUseID || `q-${seq + 1}`;
  emit({ type: "driver", subtype: "question", id, questions: toolInput.questions });
  messages.asked();
  const settled = await new Promise((resolve) => pendingQuestions.set(id, resolve));
  if (settled?.dismissed) {
    emit({ type: "driver", subtype: "question_dismissed", id });
    return { behavior: "deny", message: settled.dismissed, toolUseID: options?.toolUseID };
  }
  const filled = answerInput(toolInput, settled.answers);
  if (filled.error) {
    emit({ type: "driver", subtype: "question_failed", id, error: filled.error });
    return { behavior: "deny", message: filled.error, toolUseID: options?.toolUseID };
  }
  emit({ type: "driver", subtype: "question_answered", id, answers: settled.answers });
  messages.heard("answered");
  return { behavior: "allow", updatedInput: filled.input, toolUseID: options?.toolUseID };
}

let sessionId = resumeId;

const gateway = anonymous ? { ok: false, reason: "anonymous seat" } : await ensureGateway({ hub: hubFor(cwd) }).catch((e) => ({ ok: false, reason: String(e?.message || e) }));
emit({ type: "driver", subtype: "mcp_gateway", ok: !!gateway.ok, started: !!gateway.started, replaced: gateway.replaced || null, port: gateway.port || null, reason: gateway.reason || null });

async function promptSubmitted(asked) {
  heardThem(asked?.prompt);
  const note = anonymous ? "" : [ownName.note(), talk.note(asked?.prompt), phone.note(), board.note()].filter(Boolean).join("\n\n");
  return note ? { hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: note } } : {};
}

async function toolDone(hookInput) {
  dirsTrail.note(hookInput.cwd, ...inputDirs(hookInput.tool_input, hookInput.cwd || cwd));
  const owed = hookInput.agent_id ? "" : [talk.owes(), board.owes()].filter(Boolean).join("\n\n");
  return owed ? { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: owed } } : {};
}

async function turnStopping(hookInput) {
  const reason = hookInput?.agent_id ? "" : messages.stopping(hookInput);
  return reason ? { decision: "block", reason } : {};
}

function seatMcpServers(configDir) {
  if (anonymous) return {};
  return claudeMcpServers({ name, side, base, cwd, configDir, gateway, emit });
}

const codeMode = codeModeWanted({ env: process.env, anonymous, bornWith: resumeId ? storedSession.codeMode : undefined });
const mcpServers = seatMcpServers(logins.dir || process.env.CLAUDE_CONFIG_DIR || "");
if (anonymous) persistSession({ anon: true });
if (!resumeId && !anonymous) persistSession({ codeMode });
const builtinClaude = builtinClaudePath();
const claude = chosenClaude({ builtin: builtinClaude });
const claudePath = claude.path && claude.path !== builtinClaude ? claude.path : "";
const callbacks = { canUseTool, promptSubmitted, routeSubagent, toolDone, turnStopping };
const options = claudeOptions({
  cwd,
  name,
  side,
  nameless,
  anonymous,
  codeMode,
  mcpServers,
  model: chosenModel,
  resumeId,
  sessionId: arg("--session-id"),
  effortLevel,
  fastMode,
  autocompactAsked: arg("--autocompact"),
  claudePath,
  ...callbacks,
  warn: makeWarnOnce((message) => emit({ type: "driver", subtype: "warning", message })),
});
if (claudePath) {
  emit({ type: "driver", subtype: "claude_binary", path: claude.path, from: claude.from, version: claude.version });
} else if (builtinClaude && unmountable(builtinClaude)) {
  emit({ type: "driver", subtype: "warning", message: `this seat runs claude straight off the app bundle at ${builtinClaude} — an update that replaces the bundle will take the seat down with it` });
}

if (logins.lost || readApiLogin(logins.dir)) wearLogin(logins.dir);
if (logins.lost) {
  persistSession({ account: logins.name });
  emit({ type: "driver", subtype: "warning", message: `this chat ran on the login ${logins.lost}, which is no longer on this machine, so it opens on ${logins.name || DEFAULT_ACCOUNT}` });
}

/* the level a seat runs at when nobody set one this session is the level Claude
   Code itself would pick: the settings files, later file winning. Read fresh —
   three small files, and a stale answer is exactly the lie to avoid. */
function settingsFiles() {
  return [
    join(logins.dir || join(homedir(), ".claude"), "settings.json"),
    join(cwd, ".claude", "settings.json"),
    join(cwd, ".claude", "settings.local.json"),
  ];
}

async function appliedEffort() {
  try {
    return (await session.getSettings?.())?.applied?.effort ?? null;
  } catch {
    return null;
  }
}

async function claudeModels() {
  return withHubClaudeModels(await session.supportedModels(), hubClaudeModels());
}

async function settingsEffort() {
  const texts = [];
  for (const file of settingsFiles()) {
    try { texts.push(await readFile(file, "utf8")); } catch { texts.push(""); }
  }
  return effortFromSettings(texts);
}

async function wearFastMode(on) {
  if (session) await session.applyFlagSettings({ fastMode: on });
  const changed = fastMode !== on;
  fastMode = on;
  options.settings = { ...(options.settings || {}), fastMode: on };
  persistSession({ fast: on });
  if (changed) emit({ type: "driver", subtype: "fast_changed", on });
  return fastMode;
}

let effortRestored = false;

function restoreEffort() {
  if (effortRestored || !effortLevel || routedEffort) return;
  effortRestored = true;
  persistSession({ effort: effortLevel });
  const mine = generation;
  session.applyFlagSettings({ effortLevel }).catch((e) => {
    if (mine !== generation || sleeping || leaving) return;
    emit({ type: "driver", subtype: "warning", message: `could not put this seat back on ${effortLevel} effort: ${String(e?.message || e)}` });
  });
}

function openSession(withFreshInput = false, pickUpAt = "", worn = null) {
  if (withFreshInput) input = channel();
  const fresh = { ...options };
  if (sessionId) fresh.resume = sessionId;
  if (fresh.resume && pickUpAt) fresh.resumeSessionAt = pickUpAt;
  if (fresh.resume && fresh.extraArgs) {
    const { "session-id": discarded, ...rest } = fresh.extraArgs;
    fresh.extraArgs = rest;
  }
  if (!fresh.resume) costs.restart();
  routedEffort = "";
  effortRestored = false;
  midTurn = false;
  turnRuns = false;
  agentsHeld = null;
  generation += 1;
  suspect = false;
  backgroundTasks.clear();
  if (worn) session = worn;
  else session = query({ prompt: input, options: fresh });
  sessionArrived();
}

async function openOnTheSpare() {
  if (!spare) return false;
  const askedAt = Date.now();
  const configDir = logins.dir || process.env.CLAUDE_CONFIG_DIR || "";
  const worn = await wearSpare({
    spare,
    options,
    faces: { ...configFaces({ configDir, cwd, hub: hubFor(cwd) }), claude: claude.version || "" },
    env: { HIVE_SEAT: name, ...(process.env.CLAUDE_ENV_FILE ? { CLAUDE_ENV_FILE: process.env.CLAUDE_ENV_FILE } : {}) },
    callbacks,
    input,
  });
  if (!worn.session) {
    nameless = false;
    ownName = nameOnTheWay({ name });
    options.systemPrompt.append = preambleFor({ name, side });
    emit({ type: "driver", subtype: "spare_dropped", reason: worn.reason, ms: Date.now() - askedAt });
    return false;
  }
  persistSession({ nameless: true });
  openSession(false, "", worn.session);
  emit({ type: "driver", subtype: "spare_worn", ms: Date.now() - askedAt, waited_ms: askedAt - spare.startedAt });
  return true;
}

function touch() {
  lastActivity = Date.now();
  armSleep();
}

const WARM_GRACE_MS = 3 * 60 * 1000;

function touchBriefly(graceMs) {
  lastActivity = warmedActivityAt(Date.now(), sleepAfter(), graceMs);
  armSleep(graceMs);
}

function warmUp() {
  if (!sleeping || leaving) return false;
  ensureAwake({ graceMs: WARM_GRACE_MS });
  return true;
}

function armSleep(inMs = sleepAfter()) {
  if (sleepTimer) clearTimeout(sleepTimer);
  sleepTimer = null;
  if (anonymous || !sleepAfter()) return;
  sleepTimer = setTimeout(trySleep, Math.max(1000, inMs));
  sleepTimer.unref?.();
}

function seatOccupation() {
  return { sleeping, leaving, sessionId, busy: gate.busy || turnRuns, queued: gate.queued, questions: pendingQuestions.size, tasks: backgroundTasks.size };
}

function trySleep() {
  sleepTimer = null;
  const verdict = sleepVerdict({ ...seatOccupation(), now: Date.now(), lastActivity, afterMs: sleepAfter() });
  if (!verdict.sleep) {
    if (verdict.retry) armSleep(verdict.inMs ?? 60000);
    return;
  }
  retire("idle", verdict.idle);
}

function armIdleCompact(inMs = 0) {
  if (idleCompactTimer) clearTimeout(idleCompactTimer);
  idleCompactTimer = null;
  if (anonymous || !idleCompacting.on) return;
  idleCompactTimer = setTimeout(tryIdleCompact, Math.max(1000, inMs));
  idleCompactTimer.unref?.();
}

function tryIdleCompact() {
  idleCompactTimer = null;
  const verdict = idleCompactVerdict({ ...seatOccupation(), now: Date.now(), settings: idleCompacting, mark: idleMark });
  if (!verdict.fire) {
    if (verdict.inMs) armIdleCompact(verdict.inMs);
    return;
  }
  if (sleeping && !query) {
    loadSdk().then(tryIdleCompact, (e) => emit({ type: "driver", subtype: "warning", message: `this seat could not load the agent sdk to compact while idle: ${String(e?.message || e)}` }));
    return;
  }
  const item = gate.push({ text: "/compact", images: [], cid: null });
  if (!item) return;
  idleMark = { ...idleMark, tried_for: idleMark.turn_at };
  persistSession({ idle_compact: idleMark });
  idleCompactTurn = true;
  asleepBeforeIdleCompact = sleeping;
  emit({ type: "driver", subtype: "compact_asked", focus: null, queued: false, idle: true, tokens: verdict.tokens });
  dispatchSay(item);
}

/* a seat woken only to compact goes back to sleep as soon as it is done,
   unless the person said something in the meantime. */
function idleCompactSettled() {
  idleCompactTurn = false;
  if (!asleepBeforeIdleCompact) return;
  asleepBeforeIdleCompact = false;
  setTimeout(() => {
    const verdict = sleepVerdict({ ...seatOccupation(), now: Date.now(), lastActivity: 0, afterMs: sleepAfter() });
    if (verdict.sleep) retire("compacted while idle");
  }, 1000).unref?.();
}

function noteIdleCompact(message) {
  const was = idleMark;
  idleMark = noteForIdleCompact(idleMark, message, { idle: idleCompactTurn });
  if (message.type === "result" || message.subtype === "compact_boundary") persistSession({ idle_compact: idleMark });
  if (message.subtype === "compact_boundary") {
    talk.forgotten();
    ownName.forgotten();
    board.forgotten();
  }
  if (message.type !== "result") return;
  if (idleCompactTurn) idleCompactSettled();
  else if (idleMark.turn_at !== was.turn_at) armIdleCompact();
}

function retire(why, idleMs = Date.now() - lastActivity) {
  if (sleeping || leaving) return;
  sleeping = true;
  sleptAt = Date.now();
  persistSession({ asleep: true });
  const reborn = canBeReborn(process, process.env, sessionId);
  emit({ type: "driver", subtype: "slept", idle_ms: idleMs, reason: why, session_id: sessionId, watched, reborn });
  input.close();
  if (reborn) rebornAsleep().catch((e) => emit({ type: "driver", subtype: "warning", message: `this seat sleeps with the sdk still loaded: it could not be reborn (${String(e?.message || e)})` }));
}

const liveScript = () => rebornScript(process.argv[1], { home: base, shipped: process.env.HIVE_APP_SHIPPED || "" });

let moving = false;

function moveWhileAsleep() {
  if (moving || !movesWhileAsleep({ sleeping, leaving, answering: server.answering(), queued: gate.queued, able: canBeReborn(process, process.env, sessionId), script: process.argv[1], live: liveScript() })) return;
  moving = true;
  rebornAsleep()
    .catch((e) => emit({ type: "driver", subtype: "warning", message: `this seat sleeps on an older version of the hive: it could not move to the new one (${String(e?.message || e)})` }))
    .finally(() => { moving = false; });
}

async function rebornAsleep() {
  await childrenGone({ pid: process.pid, graceMs: REBIRTH_CHILD_GRACE_MS });
  if (!sleeping || leaving) return;
  const script = liveScript();
  await sessionStore.flush();
  await appendChain;
  if (!sleeping || leaving || server.answering()) return;
  server.close();
  const rebornEnv = envWithoutApiLogin(options.env || process.env);
  process.execve(process.execPath, [process.execPath, ...rebornArgs(process.argv.slice(1), sessionId, script)], rebornEnv);
}

function ensureAwake({ graceMs = 0 } = {}) {
  if (!sleeping) return;
  sleeping = false;
  emit({ type: "driver", subtype: "woke", slept_ms: Date.now() - sleptAt, sdk_loaded: !!query, warm: graceMs > 0 });
  persistSession({ asleep: false });
  const settle = () => (graceMs ? touchBriefly(graceMs) : touch());
  if (query) {
    openSession(true);
    runConsume();
    settle();
    return;
  }
  const fresh = input;
  loadSdk().then(() => {
    if (sleeping || input !== fresh) return;
    openSession(false);
    runConsume();
    settle();
  }).catch((e) => {
    sleeping = true;
    emit({ type: "driver", subtype: "error", error: `the seat could not load the agent sdk to wake up: ${String(e?.message || e)}` });
  });
}

const MCP_TOOL_USES_KEPT = 200;
const mcpToolUses = new Map();

function noteMcpApps(message) {
  const blocks = Array.isArray(message?.message?.content) ? message.message.content : [];
  if (message.type === "assistant") {
    for (const block of blocks) if (block?.type === "tool_use" && mightCarryApp(block.name)) mcpToolUses.set(block.id, { id: block.id, name: block.name, input: block.input });
    while (mcpToolUses.size > MCP_TOOL_USES_KEPT) mcpToolUses.delete(mcpToolUses.keys().next().value);
    return;
  }
  if (message.type !== "user") return;
  for (const block of blocks) {
    const toolUse = block?.type === "tool_result" ? mcpToolUses.get(block.tool_use_id) : null;
    if (!toolUse) continue;
    mcpToolUses.delete(block.tool_use_id);
    const asked = session;
    captureMcpApp({ session: asked, base, seat: name, toolUse, result: callResultOf(message, block) })
      .then((event) => { if (event) emit(event); })
      .catch((e) => emit({ type: "driver", subtype: "warning", message: `the app of ${toolUse.name} did not load: ${String(e?.message || e)}` }));
  }
}

function noteTasks(message) {
  if (message.subtype !== "background_tasks_changed") return;
  backgroundTasks.clear();
  for (const task of message.tasks || []) {
    if (!task.ambient && task.task_id) backgroundTasks.set(task.task_id, task.description || task.task_type || "");
  }
}

if (bornAsleep) {
  sleeping = true;
  sleptAt = Date.now();
} else {
  await loadSdk();
  if (!(await openOnTheSpare())) openSession();
}

const expecting = answerHold({
  deliver: ({ from, text, images, side }) => {
    const item = gate.push({ text: peerSayText(from, text, side), images, cid: null });
    if (item) dispatchSay(item);
  },
});

function wearLogin(dir) {
  const inherited = { ...process.env };
  if (dir) inherited.CLAUDE_CONFIG_DIR = dir;
  else delete inherited.CLAUDE_CONFIG_DIR;
  const apiLogin = readApiLogin(dir);
  if (apiLogin) Object.assign(inherited, apiLoginEnv(apiLogin));
  options.env = inherited;
  const room = apiLogin ? apiRoom(dir) : null;
  if (room) options.maxBudgetUsd = Math.max(SMALLEST_BUDGET_LEFT_USD, room.leftUsd);
  else delete options.maxBudgetUsd;
}

function budgetGoneHere() {
  const room = apiRoom(logins.dir);
  if (room && spendUnwritten === logins.dir) return { ...budgetRefusal(room), says: "the hive could not write what a turn on this API key cost, so it stops using the key" };
  return room?.dry ? budgetRefusal(room) : null;
}

function budgetRanDry(message) {
  if (message?.subtype !== "error_max_budget_usd") return null;
  return budgetRefusal(apiRoom(logins.dir));
}

async function refuseForBudget(item, refusal) {
  await loadSdk().catch(() => {});
  if (item.cid) {
    gate.left(item.cid);
    emit({ type: "driver", subtype: "dispatched", cid: item.cid });
  }
  if (await logins.turnEnded(refusal).catch(() => false)) return;
  emit({ type: "result", subtype: "error", is_error: true, num_turns: 0, session_id: sessionId, result: refusal.says });
  dispatchSay(gate.turnEnded());
}

function countTheCost(message) {
  const grew = costs.read(message.total_cost_usd);
  persistSession({ cost_seen: costs.seen });
  if (!(grew > 0) || !readApiLogin(logins.dir)) return;
  try {
    noteApiSpend(logins.dir, grew, { seat: name });
  } catch (trouble) {
    spendUnwritten = logins.dir;
    const room = apiRoom(logins.dir);
    emit({ type: "driver", subtype: "warning", message: `the hive could not write what this turn cost on the API key, so it stops using the key: ${String(trouble?.message || trouble)}` });
    noteSpent(base, logins.name || DEFAULT_ACCOUNT, { until: room?.until || 0, why: "budget", says: "the spend of this API key could not be written" }).catch(() => {});
  }
}

function reopenOnceTheOldSessionLetsGo() {
  const stale = session;
  const staleInput = input;
  const fresh = channel();
  input = fresh;
  generation += 1;
  staleInput.close();
  if (sleeping) return;
  untilSessionLetsGo(stale).then(() => {
    if (sleeping || leaving || input !== fresh) return;
    openSession(false);
    runConsume();
  });
}

function sessionTakesLogin(dir) {
  wearLogin(dir);
  options.mcpServers = seatMcpServers(dir);
  reopenOnceTheOldSessionLetsGo();
}

function sessionRereadsMcp() {
  options.mcpServers = seatMcpServers(logins.dir || process.env.CLAUDE_CONFIG_DIR || "");
  reopenOnceTheOldSessionLetsGo();
}

function moveToAccount(wanted, why = "asked") {
  return logins.moveTo(wanted, why);
}

const refusalIn = (message) => accountRanDry(message) || budgetRanDry(message) || compactRefused || (endedOnApiError(message) ? assistantRefused : null);

async function waitsForTheInternet(message) {
  if (idleCompactTurn || pendingEdit || gate.held || !endedOnApiError(message) || refusalIn(message)) return false;
  if (!await internet.takes(message)) return false;
  suspect = true;
  midTurn = false;
  countTheCost(message);
  return true;
}

async function theTurnEnded(message) {
  const spent = refusalIn(message);
  compactRefused = null;
  assistantRefused = null;
  if (await logins.turnEnded(spent)) return true;
  if (endedOnApiError(message)) suspect = true;
  if (pendingEdit && await editNow()) return true;
  dispatchSay(gate.turnEnded());
  return false;
}

const transcriptHomes = () => [...new Set([logins.dir, process.env.CLAUDE_CONFIG_DIR, join(homedir(), ".claude")].filter(Boolean))];

async function editNow(reply = () => {}) {
  const edit = pendingEdit;
  pendingEdit = null;
  const refuse = (error) => {
    emit({ type: "driver", subtype: "edit_failed", target: edit.target, error });
    reply({ ok: false, error });
    return false;
  };
  const file = await transcriptFileOf(sessionId, transcriptHomes()).catch(() => "");
  if (!file) return refuse(EDIT_NO_RECORD);
  const point = forkPoint(await transcriptEntries(file).catch(() => []), edit.target);
  if (!point.found) return refuse(point.error);
  pickUpAt(point.at);
  const said = sayEvent(edit.text, edit.images, edit.cid);
  emit({ type: "driver", subtype: "rewound", target: edit.target });
  emit({ ...said, edited: true });
  dispatchSay({ text: edit.text, images: edit.images, cid: edit.cid, uuid: said.uuid });
  reply({ ok: true, uuid: said.uuid });
  return true;
}

const startOverExtract = startOverBudget(process.env);
let startingOver = null;

function keepContextGauge(usage) {
  const gauge = contextGauge(usage);
  if (gauge) persistSession({ context_gauge: gauge });
}

function startOverWanted(text, images) {
  if (!startOverExtract || leaving || !sessionId || gate.busy || pendingQuestions.size || pendingEdit) return false;
  return startOverDue({ usage: remembered.get("context") || sessionStore.meta.context_gauge, text, images, budget: startOverExtract });
}

async function startOverForRoom() {
  await appendChain;
  const context = await prepareContext({ eventsFile, directory: join(base, "transfers", name, `full-${randomUUID()}`), source: { cwd }, target: { agent: "claude" }, budget: startOverExtract, fresh: true, full: true });
  sessionStore.transferContextText = undefined;
  sessionStore.transferInFlight = false;
  remembered.delete("context");
  persistSession({ provider_context: { path: context.path, history: context.history, delivered: false }, context_gauge: null });
  if (sleeping) startAfresh();
  else pickUpAt(null);
  emit({ type: "driver", subtype: "started_fresh", auto: true, carried: context.carried, history: context.history });
}

function handleWithRoom(cmd, reply) {
  if (cmd.type === "tell") return reply(messages.tell(cmd));
  if (cmd.type !== "say") return handleCommand(cmd, reply);
  if (startingOver) return void startingOver.then(() => handleWithRoom(cmd, reply));
  const images = Array.isArray(cmd.images) ? cmd.images.filter((p) => typeof p === "string") : [];
  const text = String(cmd.text || "").trim();
  const from = typeof cmd.from === "string" && cmd.from.trim() ? cmd.from.trim() : null;
  if ((!text && !images.length) || (from && expecting.waitingOn().includes(from)) || !startOverWanted(text, images)) return handleCommand(cmd, reply);
  startingOver = startOverForRoom()
    .catch((e) => emit({ type: "driver", subtype: "warning", message: `the context is full and a new session could not be started, so the agent sums it up instead: ${String(e?.message || e)}` }))
    .finally(() => { startingOver = null; });
  startingOver.then(() => handleCommand(cmd, reply));
}

function pickUpAt(point) {
  if (!point) startAfresh();
  const stale = input;
  openSession(true, point);
  stale.close();
  runConsume();
}

function startAfresh() {
  ownName.forgotten();
  board.forgotten();
  sessionId = "";
  resumeId = "";
  delete options.resume;
  if (options.extraArgs?.["session-id"]) {
    const { "session-id": discarded, ...rest } = options.extraArgs;
    options.extraArgs = rest;
  }
}

async function goHomeWhenTheDoorOpens() {
  if (leaving) return;
  if (await logins.resumeWhenRoomOpens()) return;
  if (!sleeping) await logins.goHome();
}

function forceStop(reply) {
  if (!session || sleeping) return reply({ ok: true, outcome: "idle" });
  const working = gate.busy;
  internet.drop();
  const stale = session;
  const staleInput = input;
  gate.hold();
  heardFromSession();
  dismissQuestions(FORCE_STOPPED);
  openSession(true);
  try { stale.close(); } catch {}
  staleInput.close();
  runConsume();
  emit({ type: "driver", subtype: "force_stopped", reason: FORCE_STOPPED });
  if (working) {
    emit({ type: "result", subtype: "interrupted", is_error: false, num_turns: 0, session_id: sessionId, result: FORCE_STOPPED });
    emit({ type: "driver", subtype: "interrupted", ms: 0, forced: true });
    dispatchSay(gate.turnEnded());
  }
  return reply({ ok: true, outcome: "killed" });
}

function handleCommand(cmd, reply) {
  if (cmd.type === "forceStop") return forceStop(reply);
  if (cmd.type === "warm") return reply({ ok: true, woke: warmUp() });
  if (wakesTheSeat(cmd) && sleeping && !query) {
    loadSdk().then(() => handleCommand(cmd, reply), (e) => reply({ ok: false, error: `the seat could not load the agent sdk to wake up: ${String(e?.message || e)}` }));
    return;
  }
  if (wakesTheSeat(cmd)) ensureAwake();
  if (sleeping) {
    const fromMemory = answerWhileAsleep(cmd, remembered);
    if (fromMemory) return reply(fromMemory);
  }
  if (cmd.type === "presence") {
    const looking = !!cmd.watched;
    if (looking !== watched) {
      watched = looking;
      emit({ type: "driver", subtype: "presence", watched, sleep_after_ms: sleepAfter() });
      armSleep(1000);
    }
    return reply({ ok: true, watched, sleep_after_ms: sleepAfter() });
  }
  if (cmd.type === "rest") {
    const verdict = restVerdict({ ...seatOccupation(), anonymous });
    if (verdict.asleep) return reply({ ok: true, asleep: true, already: true });
    if (!verdict.rest) return reply({ ok: false, why: verdict.why, error: verdict.error });
    retire("asked");
    return reply({ ok: true, asleep: true });
  }
  if (cmd.type === "say") {
    const images = Array.isArray(cmd.images) ? cmd.images.filter((p) => typeof p === "string") : [];
    if ((typeof cmd.text !== "string" || !cmd.text.trim()) && !images.length) return reply({ ok: false, error: "say needs text" });
    const text = String(cmd.text || "").trim() || "(image)";
    const from = typeof cmd.from === "string" && cmd.from.trim() ? cmd.from.trim() : null;
    if (!from) births.refill();
    if (!from) talk.heard(cmd.talk);
    if (!from) phone.heard(cmd.call);
    if (!from && effortCommand(text)) pinEffort("the person typed /effort");
    if (expecting.take(from, { text, images, side: cmd.side })) {
      emit(sayEvent(text, images, cmd.cid, from, true));
      return reply({ ok: true, consumed: true });
    }
    const said = sayEvent(text, images, cmd.cid, from);
    const dropped = answersAQuestion({ from, aside: cmd.aside, text }) ? dismissQuestions(text) : [];
    const goes = !dropped.length || images.length > 0;
    if (!goes) delete said.uuid;
    emit(said);
    if (!goes) messages.heard(text);
    const item = goes ? gate.push({ text: from ? peerSayText(from, text, cmd.side) : text, images, cid: cmd.cid || null, uuid: said.uuid }) : null;
    if (item) dispatchSay(item);
    const freed = goes && !from && !cmd.steer ? gate.release() : null;
    if (freed) dispatchSay(freed);
    const answer = { ok: true, dismissed: dropped.length };
    if (goes) answer.queued = !item;
    if (said.uuid) answer.uuid = said.uuid;
    return reply(answer);
  }
  if (cmd.type === "edit") {
    const images = Array.isArray(cmd.images) ? cmd.images.filter((p) => typeof p === "string") : [];
    const text = String(cmd.text || "").trim() || (images.length ? "(image)" : "");
    if (!text) return reply({ ok: false, error: "an edited message needs text" });
    if (!cmd.target) return reply({ ok: false, error: "edit needs the message it replaces" });
    if (anonymous) return reply({ ok: false, error: EDIT_NO_RECORD });
    pendingEdit = { target: String(cmd.target), text, images, cid: cmd.cid || null };
    if (internet.drop() || !gate.busy) {
      if (!gate.busy) gate.push(pendingEdit);
      editNow(reply).then((went) => { if (!went) dispatchSay(gate.turnEnded()); });
      return;
    }
    dismissQuestions(text);
    session.interrupt().catch((e) => emit({ type: "driver", subtype: "interrupt_failed", error: String(e?.message || e) }));
    return reply({ ok: true, stopping: true });
  }
  if (cmd.type === "expect") {
    const from = String(cmd.from || "").trim();
    if (!from) return reply({ ok: false, error: "expect needs the seat to wait on" });
    expecting.expect(from, cmd.wait_ms);
    return reply({ ok: true, seq });
  }
  if (cmd.type === "collect") {
    const answer = expecting.collect(String(cmd.from || "").trim());
    return reply(answer ? { ok: true, answered: true, ...answer } : { ok: true, answered: false });
  }
  if (cmd.type === "unexpect") {
    expecting.unexpect(String(cmd.from || "").trim());
    return reply({ ok: true });
  }
  if (cmd.type === "resay") return reply(resayCommand(gate, cmd, emit));
  if (cmd.type === "unsay") {
    const item = gate.unsay(cmd.target);
    if (!item) return reply(queueMiss(gate, cmd.target));
    emit({ type: "driver", subtype: "unsaid", cid: item.cid });
    return reply({ ok: true });
  }
  if (cmd.type === "saynow") {
    const item = gate.take(cmd.target);
    if (!item) return reply(gate.alreadyLeft(cmd.target) ? { ok: true, already: true } : queueMiss(gate, cmd.target));
    sayNow(item);
    return reply({ ok: true });
  }
  if (cmd.type === "resume") {
    const item = gate.release();
    if (item) dispatchSay(item);
    return reply({ ok: true, started: !!item, queued: gate.queued });
  }
  if (cmd.type === "answer") {
    const settle = pendingQuestions.get(cmd.id);
    if (!settle) return reply({ ok: false, error: `no pending question ${cmd.id}` });
    pendingQuestions.delete(cmd.id);
    settle({ answers: cmd.answers });
    return reply({ ok: true });
  }
  if (cmd.type === "interrupt") {
    if (staleInterrupt(cmd)) {
      emit({ type: "driver", subtype: "stale_interrupt_dropped", waited_ms: Date.now() - cmd.sent });
      return reply({ ok: false, error: "this interrupt waited too long in the pipe and was dropped — press stop again if the turn still needs it" });
    }
    if (!session) return reply({ ok: false, error: "the seat was asleep — there was no turn to stop" });
    gate.hold();
    if (internet.leave()) return reply({ ok: true });
    const started = Date.now();
    session.interrupt()
      .then(() => emit({ type: "driver", subtype: "interrupted", ms: Date.now() - started }))
      .catch((e) => emit({ type: "driver", subtype: "interrupt_failed", error: String(e?.message || e) }));
    return reply({ ok: true });
  }
  if (cmd.type === "stop_task") {
    const ids = [...new Set((Array.isArray(cmd.task_ids) ? cmd.task_ids : [cmd.task_id]).map((id) => String(id || "")).filter(Boolean))];
    if (!ids.length) return reply({ ok: false, error: "no background task was named to stop" });
    if (sleeping || !session) return reply({ ok: false, error: "the seat was asleep — there was no background work to stop" });
    Promise.allSettled(ids.map((id) => session.stopTask(id))).then((all) => {
      const failed = all.flatMap((one, at) => (one.status === "rejected" ? [`${ids[at]}: ${String(one.reason?.message || one.reason)}`] : []));
      if (failed.length) emit({ type: "driver", subtype: "stop_task_failed", error: failed.join("; ") });
    });
    return reply({ ok: true });
  }
  if (cmd.type === "state") {
    return reply({ ok: true, name, side, agent: "claude", model: currentModel || chosenModel || "", effort: effortLevel, fast: fastMode, session_id: sessionId, seq, questions: [...pendingQuestions.keys()], queued: gate.queued, held: gate.held, queue: gate.items(), working: gate.busy || turnRuns, asleep: sleeping, watched, tasks: backgroundTasks.size, expecting: expecting.waitingOn(), events_write_failed: eventsTrouble.broken, rests: !anonymous, pid: process.pid });
  }
  if (cmd.type === "control") {
    const appOps = () => mcpAppOps({ session: () => session, base, seat: name });
    const ops = {
      ...readers,
      cancelResume: () => ({ cancelled: logins.cancelResume() }),
      planResume: async () => ({ at: await logins.replanResume() }),
      mcpAppTool: () => appOps().mcpAppTool(cmd),
      mcpAppCall: () => appOps().mcpAppCall(cmd),
      mcpAppRead: () => appOps().mcpAppRead(cmd),
      setModel: async () => {
        const models = await claudeModels().catch(() => []);
        const chosen = models.find((m) => m.value === cmd.model || m.resolvedModel === cmd.model);
        /* the catalogue is the whole list of names this seat can run, and until
           this was here anything at all went through it into options.model —
           so the next session opened on a model that does not exist. A word
           lifted out of the middle of a sentence by the composer reached this
           as a model name. An empty catalogue means the CLI could not be asked,
           and refusing on a guess there would block a pick that is probably
           fine. */
        if (cmd.model && !chosen && models.length && cmd.custom !== true) {
          throw new Error(`this chat runs no model called "${cmd.model}" — the picker has the ones it does`);
        }
        let restarted = false;
        try {
          await session.setModel(cmd.model || undefined);
        } catch (e) {
          /* a busy seat answers this slowly, not with a throw — see apply() in
             app.html. A throw means the CLI hard-refused the hot swap outright,
             so retrying the same call would just fail again. Reopening (the
             same path a sleeping seat wakes through) is the only way the pick
             still lands instead of dying here with the seat pinned on the old
             model forever. Skip it while a turn is in flight: that path never
             reopens a session underneath a live generation. */
          if (gate.busy) throw e;
          restarted = true;
        }
        const id = chosen?.resolvedModel || cmd.model || "";
        chosenModel = currentModel = cmd.model || "";
        if (chosenModel) options.model = chosenModel;
        else delete options.model;
        const allowed = chosen?.supportedEffortLevels || [];
        /* haiku has no levels: moving onto it has to drop the level, not keep a
           stale one. Only enforce when the row was actually found. */
        if (effortLevel && chosen && !allowed.includes(effortLevel)) {
          effortLevel = "";
          emit({ type: "driver", subtype: "effort_changed", level: effortLevel });
        }
        if (fastMode && chosen && !chosen.supportsFastMode) await wearFastMode(false).catch(() => {});
        persistSession({ ...(id ? { model_id: id } : {}), model: chosenModel || null, effort: effortLevel });
        if (restarted) openSession(true);
        emit({ type: "driver", subtype: "model_changed", model: id, label: chosen?.displayName || cmd.model || "account default", restarted });
        return { model: id, effort: effortLevel };
      },
      mcpReconnect: async () => {
        await session.reconnectMcpServer(String(cmd.server || ""));
        return session.mcpServerStatus();
      },
      reinit: () => session.reinitialize(),
      mcpReload: async () => {
        if (gate.busy) throw new Error("this chat is mid-turn — its tools are read again when it is reopened after the turn");
        sessionRereadsMcp();
        return session.mcpServerStatus();
      },
      compact: () => {
        const focus = typeof cmd.focus === "string" ? cmd.focus.trim() : "";
        const text = "/compact" + (focus ? ` ${focus}` : "");
        const cid = cmd.cid || null;
        const item = gate.push({ text, images: [], cid });
        emit({ type: "driver", subtype: "compact_asked", focus: focus || null, queued: !item, cid });
        if (item) dispatchSay(item);
        return { queued: !item, cid };
      },
      setAccount: async () => {
        if (gate.busy) throw new Error("this chat is mid-turn — stop it or let it finish, and the login changes after that");
        return { account: moveToAccount(String(cmd.account || "").trim()) };
      },
      setEffort: async () => {
        const level = String(cmd.level || "");
        const models = await claudeModels().catch(() => []);
        const chosen = models.find((m) => m.value === currentModel || m.resolvedModel === currentModel)
          || models.find((m) => m.value === "default");
        const levels = chosen?.supportedEffortLevels || ["low", "medium", "high", "xhigh", "max"];
        if (!levels.includes(level)) throw new Error(`this model takes ${levels.join(", ")}`);
        await session.applyFlagSettings({ effortLevel: level });
        effortLevel = level;
        pinEffort("the person picked the effort");
        persistSession({ effort: effortLevel });
        emit({ type: "driver", subtype: "effort_changed", level: effortLevel });
        return { level: effortLevel };
      },
      setFast: async () => {
        const on = cmd.on === true;
        if (on) {
          const models = await claudeModels().catch(() => []);
          const row = models.find((m) => m.value === currentModel || m.resolvedModel === currentModel)
            || models.find((m) => m.value === "default");
          if (row && !row.supportsFastMode) throw new Error(`${row.displayName || currentModel || "this model"} has no fast mode`);
        }
        return { fast: await wearFastMode(on) };
      },
      spendBirth: () => births.spend(cmd.n),
      setTitle: () => {
        const line = seatTitle(cmd.title);
        if (!line) throw new Error("a title with nothing in it would leave the seat showing its slug");
        persistSession({ title: line });
        emit({ type: "driver", subtype: "title_changed", title: line });
        return { title: line };
      },
    };
    const op = ops[cmd.op];
    if (!op) return reply({ ok: false, error: `unknown control op ${cmd.op}` });
    Promise.resolve().then(op).then(
      (data) => reply({ ok: true, data: readsOnly(cmd) ? remember(cmd.op, data) : data }),
      (err) => reply({ ok: false, error: String(err?.message || err) })
    );
    return;
  }
  return reply({ ok: false, error: `unknown command ${cmd.type}` });
}

const readers = {
  models: () => claudeModels(),
  catalog: async () => {
    const models = normalizeClaudeModels(await claudeModels(), { version: claude.version });
    /* before the first turn the session has not said which model it resolved
       to, and the seat is on the account default — same fallback the pill uses. */
    const row = pickModelRow(models, currentModel);
    const levels = (row?.efforts || []).map((x) => x.value);
    const inherited = effortLevel ? "" : await settingsEffort();
    const routed = !effortPinned() && levels.includes(routedEffort) ? routedEffort : "";
    const effort = routed || effortLevel || (levels.includes(inherited) ? inherited : "");
    if (!effort) withAppliedDefault(row, await appliedEffort());
    return {
      agent: "claude",
      current: { model: currentModel, effort, from: effortLevel ? "session" : effort ? "settings" : "", account: logins.name, fast: fastMode },
      models,
    };
  },
  mcp: () => session.mcpServerStatus(),
  context: () => session.getContextUsage(),
  agents: () => session.supportedAgents(),
  styles: async () => {
    const init = await session.initializationResult();
    return { current: init?.output_style || "", available: init?.available_output_styles || [] };
  },
};

const remembered = new Map();

function remember(op, data) {
  remembered.set(op, data);
  return data;
}

function handleFreshRequest(cmd, reply) {
  if (cmd.type === "say" && !cmd.from && sessionStore.meta.restart_recoveries) persistSession({ restart_recoveries: 0 });
  return handleWithRoom(cmd, reply);
}

function nudgeForBoard(text) {
  const item = gate.push({ text, images: [], cid: null });
  if (item) dispatchSay(item);
}

const server = createSeatServer({ sockFile, shellEnvFile: shellEnvFileFor(base, name), handleCommand: handleFreshRequest, desk: anonymous ? null : (next) => boardDesk({ board, next, nudge: nudgeForBoard }), emit, leave, store: sessionStore, flush: () => sessionStore.flush() });

emit({ type: "driver", subtype: "started", name, cwd, model: chosenModel || null, account: logins.name, base, engine: process.argv[1], resumed: resumeId || null, pid: process.pid, asleep: bornAsleep });

async function replayTranscript(id) {
  const projects = join(homedir(), ".claude", "projects");
  let file = "";
  try {
    for (const dir of await readdir(projects)) {
      const candidate = join(projects, dir, `${id}.jsonl`);
      if (existsSync(candidate)) { file = candidate; break; }
    }
  } catch {}
  if (!file) return;
  let replay;
  try { replay = await transcriptTail(file); } catch { return; }
  if (!replay.tail.length) return;
  emit({ type: "driver", subtype: "replayed", count: replay.tail.length, total: replay.total });
  for (const event of asConversation(replay.tail)) emit(event);
}

if (resumeId && freshEventsFile) await replayTranscript(resumeId);

let leaving = false;
async function leave(reason, code) {
  if (leaving) return;
  leaving = true;
  emit({ type: "driver", subtype: "exit", reason });
  input.close();
  await sessionStore.flush();
  await appendChain;
  server.close();
  await rm(sockFile, { force: true });
  process.exit(code);
}
process.on("SIGTERM", () => leave("sigterm", 0));
process.on("SIGINT", () => leave("sigint", 0));

async function runConsume(mine = generation) {
  try {
    for await (const message of session) {
      if (mine !== generation) return;
      heardFromSession();
      touch();
      if (!hookFate(message).shown) continue;
      if (message.type === "system" && message.subtype === "init") {
        turnRuns = !idleCompactTurn;
        sessionId = message.session_id;
        if (message.model) currentModel = message.model;
        persistSession({ session_id: sessionId, cwd, model: chosenModel || null, model_id: message.model || null });
        dirsTrail.note(message.cwd || cwd);
        restoreEffort();
        agentDefinitions().catch(() => {});
        readers.catalog().then((data) => remember("catalog", data)).catch(() => {});
        session.supportedCommands?.()
          .then((commands) => {
            if (Array.isArray(commands) && commands.length) emit({ type: "system", subtype: "commands_changed", commands });
          })
          .catch(() => {});
      }
      compactRefused = compactRanDry(message) || compactRefused;
      if (message.type === "assistant" && !message.parent_tool_use_id) assistantRefused = assistantRanDry(message);
      if (internet.holds(message)) continue;
      if (gate.busy && endsOnlyATaskNote(message)) continue;
      if (message.type === "result") turnRuns = false;
      if (message.type === "result" && await waitsForTheInternet(message)) continue;
      const late = internet.letGo();
      if (late) emit(late);
      noteTasks(message);
      emit(idleCompactTurn ? idleTagged(message) : message);
      noteMcpApps(message);
      noteIdleCompact(message);
      if (message.type === "result") readers.context().then((data) => { if (mine === generation) keepContextGauge(remember("context", data)); }).catch(() => {});
      if (message.type === "result" && !message.is_error && sessionStore.meta.restart_recoveries) persistSession({ restart_recoveries: 0 });
      if (message.type === "result") countTheCost(message);
      if (message.type === "result") midTurn = false;
      if (message.type === "result" && await theTurnEnded(message)) return;
    }
    if (sleeping || mine !== generation) return;
    await leave("stream ended", 0);
  } catch (e) {
    if (sleeping || mine !== generation) return;
    const trouble = String(e?.message || e);
    if (!startedOver && noConversationToResume(trouble)) return startOver();
    emit({ type: "driver", subtype: "error", error: trouble });
    await leave("crashed", 1);
  }
}

let startedOver = false;

function startOver() {
  startedOver = true;
  const lost = sessionId || resumeId;
  ownName.forgotten();
  board.forgotten();
  resumeId = "";
  sessionId = "";
  delete options.resume;
  options.extraArgs = { ...(options.extraArgs || {}) };
  if (lost) options.extraArgs["session-id"] = lost;
  emit({ type: "driver", subtype: "warning", message: `there is no conversation stored under ${lost} to pick up, so this seat starts one` });
  openSession(true);
  runConsume();
  deliverMission();
  touch();
}

async function continueAfterRestart() {
  const plan = restartPlan({ work: workAtBirth, resumed: !!resumeId, wanted: continueWanted(process.env), shelvedNow: await shelvedIn(base, name), tries: Number(storedSession.restart_recoveries) || 0, resumeAtLimitReset: logins.resumeAt > 0 });
  if (plan.act === "give-up") return void emit({ type: "driver", subtype: "restart_gave_up", tries: plan.tries });
  if (plan.act !== "continue") return;
  persistSession({ restart_recoveries: plan.tries });
  emit({ type: "driver", subtype: "restart_continued", reason: plan.reason, tasks: plan.tasks });
  dispatchSay(gate.goesOn({ text: plan.text, images: [], cid: null }));
}

persistSession({ home: logins.home });
const goingHome = setInterval(() => { goHomeWhenTheDoorOpens().catch(() => {}); }, 60000);
goingHome.unref?.();

if (bornAsleep) persistSession({ asleep: true });
else if (storedSession.asleep) persistSession({ asleep: false });
if (!bornAsleep) touch();
armIdleCompact();
forgetOldShots(freshEventsFile ? 0 : SHOTS_KEPT);
await continueAfterRestart().catch((e) => emit({ type: "driver", subtype: "warning", message: `this chat could not pick its cut turn up after the restart: ${String(e?.message || e)}` }));
setInterval(moveWhileAsleep, NEWER_LOOK_MS * (1 + Math.random())).unref?.();
if (bornAsleep) {
  await appendChain;
  if (sleeping) keepTouchedAt(eventsFile, diaryTouchedAt);
}
if (!bornAsleep) await runConsume();
