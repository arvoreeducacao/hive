import { continueWanted, cutWork, restartPlan, shelvedIn } from "./restart-continuation.mjs";
import { transferText, transferResult, transferEvent } from "./transfer-context.mjs";
import { spawnProgram } from "./spawnable.mjs";
import { appendFile, mkdir, readFile, rm } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { homedir } from "node:os";
import { eventLine, lastSeq, compactLine, sayEvent, sayGate, queueMiss, resayCommand, seatTitle, staleInterrupt, peerSayText, seatPreamble, answerHold, birthBudget, queueKeeper, FORCE_STOPPED, answersAQuestion } from "./protocol.mjs";
import { stateDir, sideOf, seatSockPath } from "./paths.mjs";
import { accountFailover } from "./failover.mjs";
import { internetWait } from "./internet.mjs";
import { accountDirFromEnv, providerEnv, providerEnvName, providerRanDry } from "./providers.mjs";
import { aBirthCarriesAMission, aFullPaneMustNeverWedgeTheSeat, arg, forgetWhatTheNameHeld, missionShots, tailOfFile, makeSessionStore, makeWarnOnce, makeEventsTrouble, createSeatServer, makeDirsTrail, toolDirs } from "./seat-core.mjs";
import { shellEnvFileFor } from "./shell-env.mjs";
import { createRpcClient } from "./rpc-stdio.mjs";
import { createChildRest } from "./child-rest.mjs";
import { makeNativeQuestions, makeToolQuestions } from "./tool-questions.mjs";
import { autocompactTokens } from "./agents.mjs";
import { DEFAULT_PORT, PEER_SERVER, ensureGateway, hubFor } from "../gateway/mcp-gateway.mjs";
import { gatewayLinkFor, mcpPeerEvent } from "./mcp-routing.mjs";
import { createOAuthGrantStore, discoverOAuthServer, isOAuthCandidate, resolveRemoteHeaders } from "../gateway/remote-oauth.mjs";
import { remoteMcpServers } from "./codex-app-server.mjs";
import { createMemoryWriteTracker } from "./memory-writes.mjs";
import { buildAntigravityMemoryPrompt, combineSystemPrompts } from "./antigravity-memory.mjs";
import {
  BINARY, PROGRESS_PROMPT, SLASH_COMMANDS, GATEWAY_TOKEN_ENV, acpArgs, loginTrouble, initializeParams, mcpServersFor, newSessionParams, loadSessionParams,
  setModelParams, setModelConfigParams, thinkingOption, setEffortParams, currentEffort, promptParams, resumeFellThrough,
  modelsFromSession, currentModel, canCompact, autocompactVerdict, addPromptUsage, newSessionContext, carryOver, flushPending, translate,
  MEDIA_COMPACT_BYTES, mediaCarried, finishTurn, contextUsage, serverRequestReply, stderrTrouble, AGY_MCP_CATALOG, AGY_LOG_DIR, readAgyTrouble, readAgyCatalog, mcpStatusFromAgy,
} from "./antigravity-acp.mjs";

aFullPaneMustNeverWedgeTheSeat();

const AGENT = "antigravity";
const LABEL = "Antigravity";
const name = arg("--name");
if (!name || !/^[a-z0-9][a-z0-9_-]*$/i.test(name)) {
  console.error("usage: node antigravity-driver.mjs --name <seat> [--cwd <dir>] [--model <model>] [--effort <level>] [--prompt-file <path>] [--resume-id <session>]");
  process.exit(2);
}

const base = stateDir();
const side = sideOf(base);
const cwd = arg("--cwd", process.cwd());
const promptFile = arg("--prompt-file");
const bornAsleep = process.argv.includes("--asleep");
const autocompactAt = autocompactTokens(arg("--autocompact"));
let model = arg("--model");
let effort = arg("--effort");

const eventsFile = join(base, "events", `${name}.ndjson`);
const sockFile = seatSockPath(base, name);
const sessionFile = join(base, "sessions", `${name}.json`);

await mkdir(join(base, "events"), { recursive: true });
await mkdir(join(base, "sock"), { recursive: true });
await mkdir(join(base, "sessions"), { recursive: true });
await rm(sockFile, { force: true });

const bornNow = aBirthCarriesAMission({ promptFile, resumeId: arg("--resume-id") });
const nameHadAChatBefore = bornNow && await forgetWhatTheNameHeld({ sessionFile, eventsFile });

let seq = lastSeq(await tailOfFile(eventsFile));
let replayOnOpen = seq === 0;
let appendChain = Promise.resolve();
const eventsTrouble = makeEventsTrouble(eventsFile);
let quiet = false;
function emit(event) {
  if (event.type === "user") event = transferEvent(event, sessionStore);
  if (event.type === "result") transferResult(event, sessionStore);
  if (event.type === "assistant") dirsTrail.note(...toolDirs(event, cwd));
  if (quiet && (event.type === "stream_event" || event.type === "assistant")) return seq;
  seq += 1;
  const line = eventLine(seq, event) + "\n";
  appendChain = appendChain.then(() => appendFile(eventsFile, line)).catch((e) => eventsTrouble.note(e));
  const short = compactLine(event);
  if (short) console.log(short);
  return seq;
}

if (nameHadAChatBefore) {
  emit({ type: "driver", subtype: "warning", message: `a chat named ${name} lived here before and was closed; this one starts empty — the old conversation is still in the history, to revive` });
}

let sessionId = "";
let loadedMeta = {};
try {
  loadedMeta = JSON.parse(await readFile(sessionFile, "utf8"));
  sessionId = loadedMeta.session_id || "";
} catch {}
if (!sessionId) sessionId = arg("--resume-id");
if (!model && loadedMeta.model) model = loadedMeta.model;
if (!effort && loadedMeta.effort) effort = loadedMeta.effort;

const sessionTrouble = makeWarnOnce((message) => emit({ type: "driver", subtype: "warning", message }));
const sessionStore = makeSessionStore(sessionFile, loadedMeta, (e) => sessionTrouble(`the session file stopped taking writes — a restart would lose this conversation: ${String(e?.message || e)}`));
const persistSession = sessionStore.persist;
const births = birthBudget(sessionStore);
const dirsTrail = makeDirsTrail(loadedMeta.dirs, persistSession);

persistSession({ agent: AGENT, cwd, model: model || null, model_id: model || null, effort, ...(sessionId ? { session_id: sessionId } : {}) });
dirsTrail.note(cwd);
const resumedAtBirth = !!sessionId;
const workAtBirth = cutWork(await tailOfFile(eventsFile));

let childEnv = { ...process.env };
let lastSaid = null;
const logins = accountFailover({
  base,
  provider: AGENT,
  bornIn: accountDirFromEnv(AGENT, process.env),
  home: loadedMeta.home || "",
  emit: (event) => emit(event),
  persist: (patch) => persistSession(patch),
  apply: ({ dir }) => childTakesLogin(dir),
  redo: () => { if (lastSaid) dispatchSay(lastSaid); return !!lastSaid; },
  keep: () => (lastSaid ? { text: lastSaid.text, images: lastSaid.images || [] } : null),
  busy: () => gate.busy || gate.queued || !!turning,
});
const plannedResume = sessionStore.meta.resume_after_limit;
if (plannedResume?.said?.text && logins.restoreResume(plannedResume)) lastSaid = { text: plannedResume.said.text, images: plannedResume.said.images || [], providerContext: true };
persistSession({ home: logins.home });

function childTakesLogin(dir) {
  const inherited = { ...process.env };
  delete inherited[providerEnvName(AGENT)];
  childEnv = { ...inherited, ...providerEnv(AGENT, dir) };
  client?.close();
  client = null;
}

function initEvent(extra = {}) {
  return { type: "system", subtype: "init", session_id: sessionId, model: model || "", effort, working: gate.busy, slash_commands: SLASH_COMMANDS, terminal_slash_commands: [], agent: AGENT, ...extra };
}

const gate = sayGate({ kept: loadedMeta.queue, keptHeld: loadedMeta.queue_held === true, onChange: queueKeeper(persistSession, (event) => emit(event)) });
const internet = internetWait({
  emit: (event) => emit(event),
  resume: (text) => dispatchSay({ text, images: [], cid: null }),
});
const toolQuestions = makeToolQuestions({ emit });
const nativeQuestions = makeNativeQuestions({
  emit,
  deliver: (text) => {
    const item = gate.push({ text, images: [], cid: null });
    if (item) dispatchSay(item);
  },
});
const questionIds = () => [...toolQuestions.ids(), ...nativeQuestions.ids()];
const expecting = answerHold({
  deliver: ({ from, text, images, side }) => {
    const item = gate.push({ text: peerSayText(from, text, side), images, cid: null });
    if (item) dispatchSay(item);
  },
});
let client = null;
let opening = null;
const rest = createChildRest({
  bornAsleep,
  anonymous: process.argv.includes("--anon"),
  occupation: () => ({ leaving, sessionId, busy: gate.busy || !!turning || !!opening, queued: gate.queued, questions: toolQuestions.size + nativeQuestions.size, tasks: 0 }),
  putDown: () => {
    const rpc = client;
    client = null;
    rpc?.close();
  },
  emit,
  persist: (patch) => persistSession(patch),
});
let openEpoch = 0;
let ctx = newSessionContext();
let turning = null;
let turnLive = false;
let steerable = false;
let catalog = [];
let configOptions = [];
let awaited = null;
let silenceTimer = null;
let leaving = false;
let preambleSaid = !!loadedMeta.preamble_said;

const SILENCE_IS_A_WEDGE_MS = 180000;
const PROMPT_TIMEOUT_MS = 6 * 60 * 60 * 1000;
const OPEN_TIMEOUT_MS = 120000;
const LET_GO_OF_THE_TURN_MS = 20000;
const QUIET_PROMPT_TIMEOUT_MS = 300000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function noteTrouble(message) {
  emit({ type: "driver", subtype: "warning", message: String(message || "").slice(0, 400) });
}

function heardFromServer() {
  if (silenceTimer) clearTimeout(silenceTimer);
  silenceTimer = null;
  awaited = null;
}

function watchForSilence(item) {
  awaited = item;
  if (silenceTimer) clearTimeout(silenceTimer);
  silenceTimer = setTimeout(() => { theServerWentMute().catch((e) => noteTrouble(`the seat could not close the mute turn: ${String(e?.message || e)}`)); }, SILENCE_IS_A_WEDGE_MS);
  silenceTimer.unref?.();
}

async function theServerWentMute() {
  silenceTimer = null;
  if (!awaited || leaving) return;
  awaited = null;
  const gone = "agy stopped answering";
  noteTrouble("agy took the message and answered nothing for three minutes — closing this turn so the seat stops reading as busy; say it again to try once more");
  const wedged = turning;
  if (!wedged) return turnFailed(finishTurn(ctx, "", sessionId, gone));
  try { client?.notify("session/cancel", { sessionId }); } catch {}
  await Promise.race([wedged.catch(() => {}), sleep(LET_GO_OF_THE_TURN_MS)]);
  if (leaving || turning !== wedged) return;
  if (!client?.alive) return turnFailed(finishTurn(ctx, "", sessionId, gone));
  noteTrouble("agy did not let the turn go when asked — closing the connection, so the next message opens it again on the same conversation");
  client.close();
}

let interruptAskedAt = 0;

function endTurn(events) {
  if (!turnLive) return;
  turnLive = false;
  internet.drop();
  rest.touch();
  steerable = false;
  turning = null;
  for (const e of events || []) emit(e);
  ctx = carryOver(ctx);
  if (interruptAskedAt) {
    emit({ type: "driver", subtype: "interrupted", ms: Date.now() - interruptAskedAt });
    interruptAskedAt = 0;
  }
  const ended = (events || []).find((e) => e.type === "result");
  const spent = ended?.is_error ? providerRanDry(AGENT, ended.result) : null;
  logins.turnEnded(spent).then((moved) => { if (!moved) dispatchSay(gate.turnEnded()); });
}

function turnFailed(events) {
  if (!turnLive) return;
  const ended = events.find((e) => e.type === "result");
  if (interruptAskedAt || providerRanDry(AGENT, ended?.result) || !internet.weighs(events, endTurn)) return endTurn(events);
  steerable = false;
  turning = null;
}

let gateway = await ensureGateway({ hub: hubFor(cwd) }).catch((e) => ({ ok: false, reason: String(e?.message || e) }));
emit({ type: "driver", subtype: "mcp_gateway", ok: !!gateway.ok, started: !!gateway.started, replaced: gateway.replaced || null, port: gateway.port || null, reason: gateway.reason || null });
let gatewayLink = gatewayLinkFor(gateway, cwd);

const oauthStore = createOAuthGrantStore(base);
let mcpServers = [];
let knownMcpNames = [];
let oauthMeta = {};

function hubRemoteServers(hub) {
  try { return remoteMcpServers(readFileSync(join(hub, ".mcp.json"), "utf8"), gateway.port || DEFAULT_PORT); } catch { return []; }
}

const oauthEvidence = new Map();

function probeOAuthEvidence(one) {
  const known = oauthEvidence.get(one.name);
  if (known && known.url === one.url && (known.ok !== false || known.probing)) return;
  const entry = known && known.url === one.url ? known : { url: one.url, ok: undefined };
  entry.probing = true;
  oauthEvidence.set(one.name, entry);
  discoverOAuthServer(one.url, { headers: resolveRemoteHeaders(one.headers, childEnv), timeoutMs: 5000 })
    .then(() => { entry.ok = true; }, () => { entry.ok = false; })
    .finally(() => { entry.probing = false; });
}

function evidenceFor(name, url) {
  const known = oauthEvidence.get(name);
  return known && known.url === url ? known.ok : undefined;
}

function buildMcpState() {
  const remoteLink = hubRemoteServers(hubFor(cwd));
  const nextMeta = {};
  const mappedRemote = remoteLink.map((one) => {
    const oauthCandidate = isOAuthCandidate(one, childEnv);
    if (oauthCandidate) probeOAuthEvidence(one);
    const proxied = Boolean(oauthCandidate && gateway?.ok && gateway.remoteOauth && oauthStore.hasUsableGrant(one.name, one.url));
    const grantNeedsAuth = Boolean(oauthCandidate && oauthStore.grantNeedsAuth(one.name, one.url));
    const authError = grantNeedsAuth ? (oauthStore.read(one.name)?.auth_error || "") : "";
    nextMeta[one.name] = { oauthCandidate, proxied, grantNeedsAuth, authError, url: one.url, oauthEvidence: oauthCandidate ? evidenceFor(one.name, one.url) : undefined };
    if (!proxied) return one;
    return {
      name: one.name,
      url: `http://127.0.0.1:${gateway.port}/mcp/remote/${encodeURIComponent(one.name)}`,
      headers: gateway.token ? { Authorization: `Bearer ${gateway.token}` } : {},
    };
  });
  oauthMeta = nextMeta;
  const serverEnv = gateway?.token ? { ...childEnv, [GATEWAY_TOKEN_ENV]: gateway.token } : childEnv;
  mcpServers = mcpServersFor({ seat: name, side, base, gateway: gatewayLink, remote: mappedRemote, env: serverEnv });
  knownMcpNames = mcpServers.map((s) => s.name);
}

buildMcpState();
emit(mcpPeerEvent(mcpServers.find((s) => s.name === PEER_SERVER), gateway));
const memoryWrites = createMemoryWriteTracker({ cwd, home: childEnv.HOME || homedir() });

function sessionSystemPrompt() {
  const home = childEnv.HOME || homedir();
  return combineSystemPrompts(PROGRESS_PROMPT, buildAntigravityMemoryPrompt(cwd, { home }));
}

function onNotification(method, params, msg) {
  heardFromServer();
  const beforeOptions = ctx.configOptions;
  for (const raw of translate(msg, ctx, { servers: knownMcpNames })) {
    const e = ctx.replaying ? raw : memoryWrites.observe(raw);
    emit(ctx.replaying ? { ...e, replayed: true } : e);
  }
  if (ctx.asked) {
    const asked = ctx.asked;
    ctx.asked = null;
    nativeQuestions.dismiss();
    nativeQuestions.open(asked);
  }
  if (ctx.configOptions !== beforeOptions && ctx.configOptions?.length) takeConfig({ configOptions: ctx.configOptions });
}

async function onRequest(method, params) {
  heardFromServer();
  const reply = serverRequestReply(method, params);
  if (reply) return reply;
  throw new Error(`the seat does not answer ${method}`);
}

function onExit(code, signal, said) {
  const wasOpen = !!client;
  client = null;
  opening = null;
  toolQuestions.dismiss(`the agent went away (${said}) before this was answered`);
  nativeQuestions.dismiss();
  if (leaving || !wasOpen) return;
  noteTrouble(`agy acp went away (${said}) — the next message reopens the conversation`);
  if (gate.busy) turnFailed(finishTurn(ctx, "", sessionId, said));
}

let acpOpenedAt = 0;
let acpPid = 0;

function mcpStatus() {
  const home = childEnv.HOME || homedir();
  const catalog = readAgyCatalog(join(home, AGY_MCP_CATALOG));
  const trouble = readAgyTrouble(join(home, AGY_LOG_DIR), acpPid);
  const freshMeta = {};
  for (const [serverName, meta] of Object.entries(oauthMeta)) {
    const grantNeedsAuth = Boolean(meta.oauthCandidate && oauthStore.grantNeedsAuth(serverName, meta.url));
    const authError = grantNeedsAuth ? (oauthStore.read(serverName)?.auth_error || "") : "";
    freshMeta[serverName] = { ...meta, grantNeedsAuth, authError, oauthEvidence: meta.oauthCandidate ? evidenceFor(serverName, meta.url) : undefined };
  }
  return mcpStatusFromAgy({ servers: mcpServers, catalog, trouble, openedAt: acpOpenedAt, oauthMeta: freshMeta });
}

function onStderr(line) {
  const trouble = stderrTrouble(line);
  if (trouble) noteTrouble(trouble);
}

function takeConfig(result) {
  if (Array.isArray(result?.configOptions)) {
    configOptions = result.configOptions;
    ctx.configOptions = configOptions;
  }
  const current = currentModel(result);
  const rows = modelsFromSession(result);
  if (rows.length) {
    catalog = rows.map((row) => {
      const known = catalog.find((old) => old.value === row.value);
      if (!known) return row;
      if (row.value === current) {
        return {
          ...row,
          defaultEffort: known.defaultEffort && row.efforts.some((level) => level.value === known.defaultEffort) ? known.defaultEffort : row.defaultEffort,
        };
      }
      return {
        ...row,
        efforts: row.efforts.length ? row.efforts : known.efforts,
        defaultEffort: row.defaultEffort || known.defaultEffort,
      };
    });
  }
  if (current) model = current;
  effort = currentEffort(configOptions);
  persistSession({ model: model || null, model_id: model || null, effort });
  return current;
}

async function changeModel(rpc, wanted) {
  const configParams = setModelConfigParams(sessionId, wanted, configOptions);
  if (configParams) {
    const result = await rpc.request("session/set_config_option", configParams);
    takeConfig(result);
    if (!currentModel(result)) {
      model = wanted;
      persistSession({ model: model || null, model_id: model || null, effort });
    }
    return { model, effort, models: catalog };
  }
  await rpc.request("session/set_model", setModelParams(sessionId, wanted));
  model = wanted;
  effort = currentEffort(configOptions);
  persistSession({ model: model || null, model_id: model || null, effort });
  return { model, effort, models: catalog };
}

async function changeEffort(rpc, level) {
  const result = await rpc.request("session/set_config_option", setEffortParams(sessionId, level, configOptions));
  takeConfig(result);
  if (!effort) {
    effort = level;
    persistSession({ effort });
  }
  return { effort, models: catalog };
}

async function openAcp() {
  if (client?.alive) return client;
  if (opening) return opening;
  buildMcpState();
  opening = (async () => {
    const epoch = openEpoch;
    const wantedModel = model;
    const wantedEffort = effort;
    acpOpenedAt = Date.now();
    const child = spawnProgram(BINARY, acpArgs(), { cwd, env: childEnv, stdio: ["pipe", "pipe", "pipe"] });
    acpPid = child.pid || 0;
    const rpc = createRpcClient({ child, onNotification, onRequest, onExit, onStderr });
    try {
      await rpc.request("initialize", initializeParams());
      let opened;
      const systemPromptAppend = sessionSystemPrompt();
      if (sessionId) {
        ctx.muted = !replayOnOpen;
        ctx.replaying = replayOnOpen;
        try {
          opened = await rpc.request("session/load", loadSessionParams(sessionId, { cwd, mcpServers, systemPromptAppend }), { timeoutMs: OPEN_TIMEOUT_MS });
          opened = { ...opened, sessionId };
          if (replayOnOpen) emit({ type: "driver", subtype: "replayed", session_id: sessionId });
        } catch (e) {
          if (!resumeFellThrough(e?.message)) throw e;
          noteTrouble(`there is no conversation stored under ${sessionId} to pick up, so this seat starts one`);
          opened = await rpc.request("session/new", newSessionParams({ cwd, mcpServers, systemPromptAppend }), { timeoutMs: OPEN_TIMEOUT_MS });
        } finally {
          ctx.muted = false;
          ctx.replaying = false;
        }
      } else {
        opened = await rpc.request("session/new", newSessionParams({ cwd, mcpServers, systemPromptAppend }), { timeoutMs: OPEN_TIMEOUT_MS });
      }
      replayOnOpen = false;
      const id = opened?.sessionId || "";
      if (id && id !== sessionId) {
        sessionId = id;
        await persistSession({ session_id: sessionId });
      }
      if (!sessionId) throw new Error("agy opened no session");
      const current = takeConfig(opened);
      if (wantedModel && current !== wantedModel) {
        await changeModel(rpc, wantedModel).catch((e) => noteTrouble(`agy did not take the model ${wantedModel}: ${String(e?.message || e)}`));
      }
      if (wantedEffort && wantedEffort !== effort && thinkingOption(configOptions)?.options?.some((row) => row.value === wantedEffort)) {
        await changeEffort(rpc, wantedEffort).catch((e) => noteTrouble(`agy did not take effort ${wantedEffort}: ${String(e?.message || e)}`));
      }
      if (epoch !== openEpoch) throw new Error("the chat was force-stopped while it opened");
      client = rpc;
      emit(initEvent());
      return rpc;
    } catch (e) {
      ctx.muted = false;
      ctx.replaying = false;
      rpc.close();
      throw new Error(loginTrouble(e?.message || e));
    } finally {
      if (epoch === openEpoch) opening = null;
    }
  })();
  return opening;
}

const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp" };

function loadImage(path) {
  try {
    const mimeType = MIME[extname(path).toLowerCase()];
    if (!mimeType) return null;
    return { data: readFileSync(path).toString("base64"), mimeType };
  } catch { return null; }
}

function withPreamble(text) {
  if (preambleSaid) return text;
  preambleSaid = true;
  persistSession({ preamble_said: true });
  return `${seatPreamble(name, side)}\n\n${text}`;
}

function sendPrompt(item) {
  const send = (rpc) => rpc.request("session/prompt", promptParams(sessionId, withPreamble(item.text), item.images, loadImage), { timeoutMs: PROMPT_TIMEOUT_MS });
  const prompt = client?.alive && sessionId ? send(client) : openAcp().then(send);
  const mine = prompt
    .then(async (done) => {
      if (turnLive) addPromptUsage(ctx, done?.usage);
      if (turning !== mine || leaving) return;
      steerable = false;
      heardFromServer();
      for (const e of finishTurn(ctx, done?.stopReason || "end_turn", sessionId)) emit(e);
      if (sessionStore.meta.restart_recoveries) persistSession({ restart_recoveries: 0 });
      ctx = carryOver(ctx);
      await compactWhenPastTheCeiling().catch((e) => noteTrouble(`agy did not compact on its own: ${String(e?.message || e)}`));
      if (done?.stopReason !== "cancelled") await compactWhenImagesWeigh().catch((e) => noteTrouble(`agy did not compact the images away: ${String(e?.message || e)}`));
      if (turning !== mine) return;
      endTurn([]);
    })
    .catch((e) => {
      if (turning !== mine || leaving) return;
      steerable = false;
      heardFromServer();
      const said = String(e?.message || e);
      turnFailed([{ type: "driver", subtype: "error", error: `agy: ${said}` }, ...finishTurn(ctx, "", sessionId, said)]);
    });
  turning = mine;
  return mine;
}

function dispatchSay(item) {
  if (!item) return;
  internet.drop();
  rest.wake();
  rest.touch();
  if (!item.providerContext) item = { ...item, text: transferText(item.text, sessionStore), providerContext: true };
  lastSaid = item;
  if (item.cid) {
    gate.left(item.cid);
    emit({ type: "driver", subtype: "dispatched", cid: item.cid });
  }
  ctx = carryOver(ctx);
  memoryWrites.startTurn();
  watchForSilence(item);
  turnLive = true;
  steerable = true;
  emit({ type: "driver", subtype: "turn_started" });
  sendPrompt(item);
}

function steerSay(item) {
  if (!item) return;
  if (!item.providerContext) item = { ...item, text: transferText(item.text, sessionStore), providerContext: true };
  lastSaid = item;
  for (const e of flushPending(ctx)) emit(e);
  if (item.cid) {
    gate.left(item.cid);
    emit({ type: "driver", subtype: "dispatched", cid: item.cid });
  }
  emit({ type: "driver", subtype: "said_now", cid: item.cid });
  watchForSilence(item);
  sendPrompt(item);
}

async function quietPrompt(text) {
  const rpc = await openAcp();
  quiet = true;
  const held = ctx;
  ctx = carryOver(ctx);
  try {
    await rpc.request("session/prompt", promptParams(sessionId, text, []), { timeoutMs: QUIET_PROMPT_TIMEOUT_MS });
    held.lastUsage = ctx.lastUsage || held.lastUsage;
    held.contextWindow = ctx.contextWindow || held.contextWindow;
    held.commands = ctx.commands.length ? ctx.commands : held.commands;
    held.configOptions = ctx.configOptions?.length ? ctx.configOptions : held.configOptions;
  } finally {
    ctx = held;
    quiet = false;
  }
}

let autocompactFloor = 0;
let compactedFrom = 0;

async function compactWhenPastTheCeiling() {
  if (!autocompactAt || autocompactFloor || leaving || !client?.alive || !canCompact(ctx)) return;
  const used = ctx.lastUsage?.total || 0;
  const verdict = autocompactVerdict({ used, ceiling: autocompactAt, compactedFrom });
  if (verdict === "settled") compactedFrom = 0;
  if (verdict === "stuck") {
    autocompactFloor = used;
    noteTrouble(`autocompact at ${autocompactAt} tokens cannot be met here: agy compacted ${compactedFrom} tokens and the next turn still carried ${used} — raise the ceiling in the hive config, or trim the MCP list; automatic compaction is off for this seat until it reopens`);
    compactedFrom = 0;
    return;
  }
  if (verdict !== "compact") return;
  emit({ type: "driver", subtype: "compact_asked", focus: null, queued: false, auto: true, tokens: used, ceiling: autocompactAt });
  await quietPrompt("/compact");
  ctx.lastUsage = null;
  compactedFrom = used;
  emit({ type: "system", subtype: "compact_boundary", compact_metadata: { trigger: "auto", pre_tokens: used, post_tokens: null } });
}

let mediaFloor = 0;

async function compactWhenImagesWeigh() {
  if (leaving || !client?.alive || !canCompact(ctx)) return;
  const home = childEnv.HOME || homedir();
  const carried = await mediaCarried(home, sessionId);
  mediaFloor = Math.min(mediaFloor, carried);
  if (carried - mediaFloor < MEDIA_COMPACT_BYTES) return;
  const used = ctx.lastUsage?.total || 0;
  emit({ type: "driver", subtype: "compact_asked", focus: null, queued: false, auto: true, tokens: used, media_bytes: carried });
  try {
    await quietPrompt("/compact");
  } finally {
    mediaFloor = await mediaCarried(home, sessionId);
  }
  ctx.lastUsage = null;
  emit({ type: "system", subtype: "compact_boundary", compact_metadata: { trigger: "images", media_bytes: carried, pre_tokens: used || null, post_tokens: null } });
}

async function interruptTurn() {
  if (!client?.alive || !turning) return false;
  client.notify("session/cancel", { sessionId });
  return true;
}

function forceStop(reply) {
  toolQuestions.dismiss(FORCE_STOPPED);
  nativeQuestions.dismiss();
  const rpc = client;
  client = null;
  opening = null;
  openEpoch += 1;
  gate.hold();
  if (turnLive) {
    if (!interruptAskedAt) interruptAskedAt = Date.now();
    endTurn(finishTurn(ctx, "cancelled", sessionId));
  }
  rpc?.close();
  emit({ type: "driver", subtype: "force_stopped", reason: FORCE_STOPPED });
  return reply({ ok: true, outcome: rpc ? "killed" : "idle" });
}

function handleCommand(cmd, reply) {
  if (cmd.type === "forceStop") return forceStop(reply);
  if (rest.command(cmd, reply, { warm: () => { openAcp().catch(() => {}); } })) return;
  if (cmd.type === "say") {
    const images = Array.isArray(cmd.images) ? cmd.images.filter((p) => typeof p === "string") : [];
    if ((typeof cmd.text !== "string" || !cmd.text.trim()) && !images.length) return reply({ ok: false, error: "say needs text" });
    const text = String(cmd.text || "").trim() || "(image)";
    const from = typeof cmd.from === "string" && cmd.from.trim() ? cmd.from.trim() : null;
    if (!from) births.refill();
    if (!from && sessionStore.meta.restart_recoveries) persistSession({ restart_recoveries: 0 });
    if (expecting.take(from, { text, images, side: cmd.side })) {
      emit(sayEvent(text, images, cmd.cid, from, true));
      return reply({ ok: true, consumed: true });
    }
    emit(sayEvent(text, images, cmd.cid, from));
    const dropped = answersAQuestion({ from, aside: cmd.aside, text }) ? toolQuestions.dismiss(text) : [];
    const unasked = answersAQuestion({ from, aside: cmd.aside, text }) ? nativeQuestions.dismiss() : [];
    const goes = !dropped.length || images.length > 0;
    const item = goes ? gate.push({ text: from ? peerSayText(from, text, cmd.side) : text, images, cid: cmd.cid || null }) : null;
    if (item) dispatchSay(item);
    const freed = goes && !from && !cmd.steer ? gate.release() : null;
    if (freed) dispatchSay(freed);
    const answer = { ok: true, dismissed: dropped.length + unasked.length };
    if (goes) answer.queued = !item;
    return reply(answer);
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
    if (!turning) {
      dispatchSay(item);
      emit({ type: "driver", subtype: "said_now", cid: item.cid });
      return reply({ ok: true });
    }
    if (steerable) {
      steerSay(item);
      return reply({ ok: true });
    }
    gate.push(item);
    return reply({ ok: false, silent: true, error: `${LABEL} is finishing the turn — it stays first in line` });
  }
  if (cmd.type === "resume") {
    const item = gate.release();
    if (item) dispatchSay(item);
    return reply({ ok: true, started: !!item, queued: gate.queued });
  }
  if (cmd.type === "ask") return toolQuestions.ask(cmd, reply);
  if (cmd.type === "answer") return nativeQuestions.has(cmd.id) ? nativeQuestions.answer(cmd, reply) : toolQuestions.answer(cmd, reply);
  if (cmd.type === "interrupt") {
    if (staleInterrupt(cmd)) {
      emit({ type: "driver", subtype: "stale_interrupt_dropped", waited_ms: Date.now() - cmd.sent });
      return reply({ ok: false, error: "this interrupt waited too long in the pipe and was dropped — press stop again if the turn still needs it" });
    }
    if (!gate.busy && !turning) return reply({ ok: false, error: "the seat was idle — there was no turn to stop" });
    gate.hold();
    interruptAskedAt = Date.now();
    toolQuestions.dismiss("the person stopped the turn before answering");
    nativeQuestions.dismiss();
    interruptTurn()
      .then((sent) => {
        if (sent) return;
        interruptAskedAt = 0;
        if (gate.busy) endTurn(finishTurn(ctx, "cancelled", sessionId));
        emit({ type: "driver", subtype: "interrupted", ms: 0 });
      })
      .catch((e) => {
        interruptAskedAt = 0;
        emit({ type: "driver", subtype: "interrupt_failed", error: String(e?.message || e) });
      });
    return reply({ ok: true });
  }
  if (cmd.type === "state") {
    return reply({ ok: true, pid: process.pid, name, side, agent: AGENT, model, effort, session_id: sessionId, seq, questions: questionIds(), queued: gate.queued, held: gate.held, queue: gate.items(), working: gate.busy, expecting: expecting.waitingOn(), events_write_failed: eventsTrouble.broken, ...rest.state() });
  }
  if (cmd.type === "control") {
    const ops = {
      models: async () => { await openAcp(); return catalog.map((m) => ({ value: m.value, displayName: m.label, description: m.description })); },
      catalog: async () => { await openAcp(); return { agent: AGENT, models: catalog, current: { model, effort, account: logins.name } }; },
      cancelResume: () => ({ cancelled: logins.cancelResume() }),
      planResume: async () => ({ at: await logins.replanResume() }),
      setAccount: async () => {
        if (gate.busy) throw new Error("this chat is mid-turn — stop it or let it finish, and the login changes after that");
        return { account: logins.moveTo(String(cmd.account || "").trim()) };
      },
      context: async () => {
        await openAcp();
        return contextUsage(ctx, model);
      },
      mcp: async () => {
        await openAcp();
        return mcpStatus();
      },
      reinit: async () => {
        client?.close();
        client = null;
        return { fresh: "agy acp was closed — the next message opens it again on the same conversation" };
      },
      mcpReconnect: async () => {
        let rechecked = false;
        if (!gateway?.ok || !gateway.remoteOauth) {
          gateway = await ensureGateway({ hub: hubFor(cwd) }).catch((e) => ({ ok: false, reason: String(e?.message || e) }));
          gatewayLink = gatewayLinkFor(gateway, cwd);
          rechecked = true;
        }
        const prevVia = mcpServers.find((s) => s.name === PEER_SERVER)?.type === "http" ? "gateway" : "stdio";
        buildMcpState();
        const peerServer = mcpServers.find((s) => s.name === PEER_SERVER);
        const nextVia = peerServer?.type === "http" ? "gateway" : "stdio";
        if (rechecked && nextVia !== prevVia) emit(mcpPeerEvent(peerServer, gateway));
        client?.close();
        client = null;
        await openAcp();
        const target = String(cmd.server || "").trim();
        if (target) {
          const deadline = Date.now() + 8000;
          while (Date.now() < deadline) {
            const list = mcpStatus();
            const row = list.find((s) => s.name === target);
            if (!row || row.status !== "pending") return list;
            await sleep(300);
          }
        }
        return mcpStatus();
      },
      compact: async () => {
        if (gate.busy || turning) throw new Error("wait for the turn to end, then ask again");
        if (!canCompact(ctx)) throw new Error(`${LABEL} did not offer /compact for this session`);
        emit({ type: "driver", subtype: "compact_asked", focus: cmd.focus || null, queued: false });
        const pre = ctx.lastUsage?.total || null;
        await quietPrompt(cmd.focus ? `/compact ${cmd.focus}` : "/compact");
        ctx.lastUsage = null;
        if (autocompactAt && pre >= autocompactAt) compactedFrom = pre;
        emit({ type: "system", subtype: "compact_boundary", compact_metadata: { trigger: "manual", pre_tokens: pre, post_tokens: null } });
        return { compacting: false, done: true };
      },
      setModel: async () => {
        const wanted = String(cmd.model || "");
        const rpc = await openAcp();
        const result = await changeModel(rpc, wanted);
        emit({ type: "driver", subtype: "model_changed", model, label: catalog.find((m) => m.value === model)?.label || model || `${LABEL} default` });
        return result;
      },
      setEffort: async () => {
        if (gate.busy || turning) throw new Error("wait for the turn to end, then ask again");
        const rpc = await openAcp();
        const option = thinkingOption(configOptions);
        if (!option) throw new Error(`${LABEL} has no reasoning effort apart from the model`);
        const result = await changeEffort(rpc, String(cmd.level || ""));
        emit({ type: "driver", subtype: "effort_changed", level: effort });
        return result;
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
    if (!op) return reply({ ok: false, error: `${LABEL} seats do not support /${cmd.op}` });
    Promise.resolve().then(op).then(
      (data) => reply({ ok: true, data: rest.remember(cmd.op, data) }),
      (err) => reply({ ok: false, error: String(err?.message || err) })
    );
    return;
  }
  return reply({ ok: false, error: `unknown command ${cmd.type}` });
}

const server = createSeatServer({ sockFile, shellEnvFile: shellEnvFileFor(base, name), handleCommand, emit, leave, store: sessionStore, flush: () => sessionStore.flush() });

emit({ type: "driver", subtype: "started", name, agent: AGENT, cwd, model: model || null, account: logins.name, base, resumed: sessionId || null, pid: process.pid, asleep: bornAsleep });
emit(initEvent({ replayed: true }));

rest.start();
persistSession({ asleep: bornAsleep });
if (!bornAsleep) openAcp().catch((e) => emit({ type: "driver", subtype: "error", error: `agy: ${String(e?.message || e)}` }));
const goingHome = setInterval(() => { logins.lookForRoom().catch(() => {}); }, 60000);
goingHome.unref?.();

if (!arg("--resume-id") && !sessionStore.meta.turns_started && promptFile && existsSync(promptFile)) {
  const mission = (await readFile(promptFile, "utf8")).trim();
  const images = missionShots(promptFile);
  if (mission || images.length) {
    persistSession({ turns_started: true });
    emit(sayEvent(mission, images));
    dispatchSay(gate.push({ text: mission, images }));
  }
}

async function continueAfterRestart() {
  const plan = restartPlan({ work: workAtBirth, resumed: resumedAtBirth, wanted: continueWanted(process.env), shelvedNow: await shelvedIn(base, name), tries: Number(loadedMeta.restart_recoveries) || 0, resumeAtLimitReset: logins.resumeAt > 0 });
  if (plan.act === "give-up") return void emit({ type: "driver", subtype: "restart_gave_up", tries: plan.tries });
  if (plan.act !== "continue") return;
  persistSession({ restart_recoveries: plan.tries });
  emit({ type: "driver", subtype: "restart_continued", reason: plan.reason, tasks: plan.tasks });
  dispatchSay(gate.goesOn({ text: plan.text, images: [], cid: null }));
}

await continueAfterRestart().catch((e) => noteTrouble(`this chat could not pick its cut turn up after the restart: ${String(e?.message || e)}`));

async function leave(reason, code) {
  if (leaving) return;
  leaving = true;
  rest.stop();
  emit({ type: "driver", subtype: "exit", reason });
  try { await interruptTurn(); } catch {}
  client?.close();
  await sessionStore.flush();
  await appendChain;
  server.close();
  await rm(sockFile, { force: true });
  process.exit(code);
}
process.on("SIGTERM", () => leave("sigterm", 0));
process.on("SIGINT", () => leave("sigint", 0));
