import { execFile } from "node:child_process";
import { appendFileSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isPassingTrouble } from "../engine/messages.mjs";
import { accountRanDry, assistantRanDry, imageSize } from "../engine/protocol.mjs";
import { wallOf } from "../phone/board.mjs";
import { labelsOnly } from "../phone/files.mjs";
import { isLimitNote, isSpent, nextLimit } from "../phone/limits.mjs";
import { localPath } from "../phone/markdown.mjs";
import { missedCallText } from "../phone/calls.mjs";
import { ARCHIVED } from "../phone/rooms.mjs";
import { sayWithShots } from "../shot.mjs";
import { LOST_ATTACHMENT, attachmentIdFor, withAttachments } from "./attachments.mjs";
import { LIVE_MS, createLive } from "./live.mjs";
import { onlyTalk } from "./only-talk.mjs";
import { NAMELESS_FROM, createNames } from "./names.mjs";
import { createOffering } from "./offering.mjs";
import { createReseal } from "./reseal.mjs";
import { limitSaid } from "./doing-said.mjs";
import { UNHEARD, hear, heardOfTail, toldOf } from "./status.mjs";
import { pagePathOf, readRenderAnswer } from "../peer/html-pages.mjs";

export const POLL_MS = 1000;
export const FLEET_MS = 5000;
export const NEWBORN_LOOK_MS = 100;
export const NEWBORN_KEPT_MS = 30 * 1000;
export const FIRST_BYTES = 2 * 1024 * 1024;
export const FIRST_TURNS = 8;
export const FIRST_EVENTS = 400;
export const TEXT_CEILING = 6000;
export const SHOT_CEILING = 4 * 1024 * 1024;
export const SHOT_EDGE = 1600;
export const SHIPPED_KEPT = 60;
export const SHOT_RESTS_MS = [1000, 4000];
export const PICTURES_NAMED = 4;
export const PAGE_CEILING = 4 * 1024 * 1024;
export const PAGE_TOOL = /^(mcp__)?hive(__|:)html_render$/i;
const HIVE_CALL_TOOL = /^(?:mcp__)?hive(?:__|:)call_tool$/i;
const HIVE_TOOL_NAME = /^[a-z][a-z0-9_]{0,63}$/;

function unwrapHiveCall(block) {
  if (!block || typeof block !== "object" || !HIVE_CALL_TOOL.test(String(block.name || ""))) return block;
  const inp = block.input && typeof block.input === "object" && !Array.isArray(block.input) ? block.input : null;
  const inner = typeof inp?.name === "string" ? inp.name.trim() : "";
  if (!HIVE_TOOL_NAME.test(inner)) return block;
  const args = inp.arguments && typeof inp.arguments === "object" && !Array.isArray(inp.arguments) ? inp.arguments : {};
  return { ...block, name: `mcp__hive__${inner}`, input: args };
}
export const PARENT_AGAIN_MS = 10 * 60 * 1000;
export const STATUS_AGAIN_MS = 30 * 1000;
export const LINE_AGAIN_MS = 60 * 1000;
export const RESEAL_AGAIN_MS = 60 * 1000;
export const INTENT_FRESH_MS = 10 * 60 * 1000;
export const ORDER_FRESH_MS = 60 * 1000;
export const SERVICE_BIRTH_FRESH_MS = 24 * 60 * 60 * 1000;
export const MISSION_CEILING = 20000;
export const MISSION_PICTURES = 6;
export const MISSION_ATTACHMENTS = 10;
export const FILE_PIECES = 17;
export const SHOT_TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif" };
const ASIDE_CEILING = 1200;
export const NOTE_SUBTYPES = new Set(["todo", "interrupted", "exit", "error", "warning", "started", "slept", "woke", "model_changed", "effort_changed", "account_changed", "windowed", "rewound"]);
const PICTURE_NAMED = /(?:^|[\s`("'])(\/[^\s`"'()<>]+\.(?:png|jpe?g|webp|gif))(?=$|[\s`)"',;:!?]|\.(?:\s|$))/gim;
const SHOWN_HERE = /!\[[^\]\n]*\]\((?:<([^>\n]+)>|([^)\s]+))\)/g;
const PICTURE_AT = /^\/.+\.(?:png|jpe?g|webp|gif)$/i;

export function picturesNamed(text) {
  const shown = [];
  const rest = String(text || "").replace(SHOWN_HERE, (whole, angled, bare) => {
    const path = localPath(angled ?? bare);
    if (PICTURE_AT.test(path)) shown.push(path);
    return " ";
  });
  return [...new Set([...shown, ...[...rest.matchAll(PICTURE_NAMED)].map((one) => one[1])])].slice(0, PICTURES_NAMED);
}

export function shrinkPicture(path) {
  if (process.platform !== "darwin") return Promise.resolve(null);
  const dir = mkdtempSync(join(tmpdir(), "hive-shot-"));
  const out = join(dir, "small.jpg");
  return new Promise((done) => {
    execFile("/usr/bin/sips", ["-Z", String(SHOT_EDGE), "-s", "format", "jpeg", "-s", "formatOptions", "82", path, "--out", out], { timeout: 20000 }, (wrong) => {
      let bytes = null;
      try { if (!wrong) bytes = readFileSync(out); } catch {}
      rmSync(dir, { recursive: true, force: true });
      done(bytes);
    });
  });
}

export const REPLY_CEILING = 120 * 1024;
export const NOTICE_CEILING = 140;
const BOARD_ACTS = new Set(["drop", "back", "move"]);
const BOARD_WORDS = 600;
export const CONTROL_OPS = new Set(["catalog", "setModel", "setEffort", "setAccount", "models", "cancelResume", "planResume"]);

const cut = (text, ceiling = TEXT_CEILING) => {
  const one = String(text ?? "");
  return one.length > ceiling ? `${one.slice(0, ceiling - 1)}…` : one;
};

const tail = (path, pieces = 2) => String(path ?? "").split(/[\\/]/).filter(Boolean).slice(-pieces).join("/");

const oneLine = (text) => cut(String(text ?? "").replace(/\s+/g, " ").trim(), NOTICE_CEILING);

export function targetOf(name, input = {}) {
  if (name === "Bash") return cut(String(input.description || input.command || "").replace(/\s+/g, " "), 120);
  if (["Read", "Write", "Edit", "NotebookEdit"].includes(name)) return tail(input.file_path || input.notebook_path);
  if (name === "Grep" || name === "Glob") return cut(input.pattern, 80);
  if (name === "Agent" || name === "Task") return cut(input.description, 80);
  if (name === "Skill") return cut(input.skill, 40);
  return cut(input.path || input.file_path || input.query || input.url || input.prompt || "", 80);
}

const resultTextOf = (content) => (typeof content === "string"
  ? content
  : (Array.isArray(content) ? content : []).map((part) => (part?.type === "text" ? part.text : "")).join("\n"));

const blocksOf = (event) => {
  const content = event?.message?.content;
  if (typeof content === "string") return [{ type: "text", text: content }];
  return Array.isArray(content) ? content : [];
};

const KIN_CARRIERS = new Set(["system", "user", "assistant", "question", "result"]);

const LIMIT_STATES = new Map([["every_account_spent", "out"], ["resume_planned", "planned"], ["resume_cancelled", "cancelled"], ["resumed_after_limit", "back"]]);
const CHANGED_BY_THE_HIVE = new Set(["spent", "budget", "login", "came-back"]);

const noRoomLeft = (one) => isLimitNote(one) && one.state === "out";

const momentOf = (value) => Number(value) || Date.parse(value || "") || 0;

const spentIn = (ranDry, event) => (ranDry(event, momentOf(event.ts) || Date.now())?.why === "spent" ? { spent: true } : {});

function limitNoteOf(head, event) {
  if (event.why === "login") return [];
  return [{ ...head, type: "note", subtype: "limit", text: "limit", state: LIMIT_STATES.get(event.subtype), until: momentOf(event.at || event.until) }];
}

export const withKin = (one, by) => (by && KIN_CARRIERS.has(one.type) ? { ...one, by } : one);

export function slim(event, pageCalls = new Set()) {
  if (!event || typeof event !== "object" || event.hive_ping || event.type === "stream_event") return [];
  const head = { hiveSeq: Number(event.seq) || 0, ts: event.ts || "" };
  if (event.type === "system" && event.subtype === "init") {
    const gone = new Set(Array.isArray(event.terminal_slash_commands) ? event.terminal_slash_commands : []);
    const slash = (Array.isArray(event.slash_commands) ? event.slash_commands : []).map((one) => (typeof one === "string" ? one : one?.name)).filter((one) => typeof one === "string" && one && !gone.has(one)).slice(0, 80);
    return [{ ...head, type: "system", model: cut(event.model, 60), ...(event.agent ? { agent: cut(event.agent, 24) } : {}), ...(event.effort ? { effort: cut(event.effort, 24) } : {}), ...(slash.length ? { slash } : {}) }];
  }
  if (event.type === "result") return [{ ...head, type: "result", cost: Number(event.total_cost_usd) || 0, turns: Number(event.num_turns) || 0, error: event.is_error ? cut(event.result, 300) : "", ...(event.quiet ? { quiet: true } : {}), ...spentIn(accountRanDry, event) }];
  if (event.type === "driver") {
    if (event.subtype === "question") {
      return [{ ...head, type: "question", id: event.id, questions: (event.questions || []).slice(0, 4).map((q) => ({ question: cut(q.question, 800), header: cut(q.header, 24), multiSelect: !!q.multiSelect, options: (q.options || []).slice(0, 6).map((o) => ({ label: cut(o.label, 120), description: cut(o.description, 300) })) })) }];
    }
    if (["question_answered", "question_dismissed", "question_failed"].includes(event.subtype)) {
      const said = Object.values(event.answers || {}).flat().filter((one) => typeof one === "string" && one).join(", ");
      return [{ ...head, type: "question-closed", id: event.id, ...(said ? { said: cut(said, 400) } : {}) }];
    }
    if (event.subtype === "title_changed") return [{ ...head, type: "title", title: cut(event.title, 160) }];
    if (event.subtype === "commands_changed" && Array.isArray(event.commands)) {
      return [{ ...head, type: "commands", names: event.commands.map((one) => (typeof one === "string" ? one : one?.name)).filter((one) => typeof one === "string" && one).slice(0, 80) }];
    }
    if (LIMIT_STATES.has(event.subtype)) return limitNoteOf(head, event);
    if (NOTE_SUBTYPES.has(event.subtype)) {
      const text = event.message || event.error || event.reason || (event.subtype === "todo" ? event.text || "" : event.subtype === "model_changed" ? `modelo: ${event.label || event.model || ""}` : event.subtype === "effort_changed" ? `esforço: ${event.level || ""}` : event.subtype === "account_changed" ? `conta: ${event.account || ""}` : event.subtype);
      const extra = event.subtype === "model_changed" ? { model: cut(event.model, 60) } : event.subtype === "effort_changed" ? { level: cut(event.level, 24) } : event.subtype === "account_changed" ? { account: cut(event.account, 80), ...(CHANGED_BY_THE_HIVE.has(event.why) ? { passed: true } : {}) } : {};
      return [{ ...head, type: "note", subtype: event.subtype, text: cut(text, 300), ...extra }];
    }
    return [];
  }
  if (event.type === "assistant") {
    if (event.parent_tool_use_id) return [];
    const told = event.told?.id ? { told: event.told.id } : {};
    const edits = event.edits || event.told?.edits ? { edits: true } : {};
    const spent = spentIn(assistantRanDry, event);
    const out = event.unsays ? [{ ...head, type: "note", subtype: "unsaid", text: "message taken back", ...told }] : [];
    const passing = isPassingTrouble(event);
    for (const block of blocksOf(event)) {
      if (block.type === "text" && !passing && block.text?.trim()) out.push({ ...head, type: "assistant", text: cut(block.text), ...told, ...edits, ...spent });
      if ((block.type === "aside" || (passing && block.type === "text")) && block.text?.trim()) out.push({ ...head, type: "note", subtype: "aside", text: cut(block.text, ASIDE_CEILING) });
      if (block.type === "tool_use") {
        const shown = unwrapHiveCall(block);
        out.push({ ...head, type: "tool", name: shown.name, target: targetOf(shown.name, shown.input || {}) });
        if (shown.id && PAGE_TOOL.test(String(shown.name || ""))) pageCalls.add(shown.id);
      }
    }
    return out;
  }
  if (event.type === "user") {
    if (event.parent_tool_use_id) return [];
    const out = [];
    for (const block of blocksOf(event)) {
      if (block.type === "image" && typeof block.path === "string") out.push({ ...head, type: "shot", path: block.path });
      if (block.type === "tool_result" && pageCalls.delete(block.tool_use_id) && !block.is_error) {
        const page = readRenderAnswer(resultTextOf(block.content));
        if (page) out.push({ ...head, type: "page", id: page.id, title: page.title, height: page.height });
      }
      if (block.type !== "tool_result" || !Array.isArray(block.content)) continue;
      for (const piece of block.content) {
        if (piece?.type === "image" && typeof piece.path === "string") out.push({ ...head, type: "shot", path: piece.path });
      }
    }
    const texts = blocksOf(event).filter((b) => b.type === "text" && b.text?.trim()).map((b) => b.text);
    const images = (Array.isArray(event.images) ? event.images : []).filter((one) => typeof one === "string").slice(0, MISSION_PICTURES);
    if ((texts.length || images.length) && event.subtype === "say") out.push({ ...head, type: "user", text: cut(texts.join("\n")), from: event.from ? cut(event.from, 40) : "", cid: event.cid ?? null, ...(images.length ? { images } : {}) });
    return out;
  }
  return [];
}

export const isHumanTurn = (event) => event?.type === "user" && event.subtype === "say";

export function firstWindowOf(file, { bytes = FIRST_BYTES, turns = FIRST_TURNS, events = FIRST_EVENTS } = {}) {
  const size = statSync(file).size;
  const from = Math.max(0, size - bytes);
  const fd = openSync(file, "r");
  const buffer = Buffer.alloc(size - from);
  readSync(fd, buffer, 0, buffer.length, from);
  closeSync(fd);
  const lines = buffer.toString("utf8").split("\n");
  const partialTail = lines.pop() || "";
  const rows = [];
  let at = from;
  for (const line of lines) {
    const next = at + Buffer.byteLength(line) + 1;
    if (line.startsWith("{")) {
      let event = null;
      try { event = JSON.parse(line); } catch {}
      if (event && event.type !== "stream_event") rows.push({ at, human: isHumanTurn(event) });
    }
    at = next;
  }
  const starts = rows.filter((row) => row.human).map((row) => row.at);
  let offset = from > 0 && starts.length >= turns ? starts[starts.length - turns] : from > 0 ? (rows[0]?.at ?? size - partialTail.length) : 0;
  if (starts.length >= turns) offset = starts[starts.length - turns];
  const kept = rows.filter((row) => row.at >= offset);
  if (kept.length > events) offset = kept[kept.length - events].at;
  return { offset, size, events: rows.filter((row) => row.at >= offset).length, turns: rows.filter((row) => row.at >= offset && row.human).length };
}

export function createRunner({ device, base, seats, parents = async () => [], say, spawn = null, answer = null, offerOf = null, draftOf = () => null, keepDraft = () => {}, profile = () => null, names = createNames(), language = () => "en", seenAt = () => 0, places = async () => null, log = () => {}, pollMs = POLL_MS, fleetMs = FLEET_MS, firstWindow = {}, shrink = shrinkPicture, shotRests = SHOT_RESTS_MS, lineRestMs = LINE_AGAIN_MS, liveMs = LIVE_MS, live = createLive({ device, log }), resealRestMs = undefined, newbornLookMs = NEWBORN_LOOK_MS, rest = (ms) => new Promise((done) => { setTimeout(done, ms); }), now = () => Date.now() } = {}) {
  const followed = new Map();
  const birthsTaken = new Set();
  const opening = new Map();
  const newborns = new Map();
  const watching = new Set();
  const justBorn = (name) => (newborns.get(name) || 0) > Date.now();
  const asksTaken = new Set();
  let timers = [];
  let running = false;
  let startedAt = 0;
  let unlisten = null;
  let profileSent = "";
  let missing = new Set();
  const parentRests = new Map();
  const placeRests = new Map();
  const placesTold = new Map();
  let placing = Promise.resolve();
  const intentFloor = new Map();
  const offering = offerOf && createOffering({ device, offerOf, log, now });
  const reseal = createReseal({ device, log, restMs: resealRestMs, going: () => running });
  let sealing = null;
  let resealRest = 0;

  function sealAgain() {
    if (sealing || now() < resealRest || !reseal.waiting().length) return sealing;
    resealRest = now() + RESEAL_AGAIN_MS;
    sealing = reseal.run().catch((wrong) => log(`sync: the chats did not change key: ${wrong.message}`)).finally(() => { sealing = null; });
    return sealing;
  }

  const { idOf, nameOf } = names;

  const eventsFile = (name) => join(base, "events", `${name}.ndjson`);

  async function bytesOfShot(path, mime) {
    if (statSync(path).size <= SHOT_CEILING) return { bytes: readFileSync(path), mime };
    const bytes = await shrink(path);
    return bytes && bytes.length <= SHOT_CEILING ? { bytes, mime: "image/jpeg" } : null;
  }

  async function shipShot(held, path) {
    const known = SHOT_TYPES[path.slice(path.lastIndexOf(".")).toLowerCase()];
    try {
      if (!existsSync(path)) return { gone: "missing" };
      const mark = `${path}|${statSync(path).mtimeMs}`;
      if (held.shipped.has(mark)) return held.shipped.get(mark);
      const found = known ? await bytesOfShot(path, known) : null;
      if (!found) return { gone: "big" };
      for (let at = 0; ; at += 1) {
        try {
          const one = { id: await device.putBlob(held.id, new Uint8Array(found.bytes)), mime: found.mime, ...(imageSize(found.bytes) || {}) };
          held.shipped.set(mark, one);
          while (held.shipped.size > SHIPPED_KEPT) held.shipped.delete(held.shipped.keys().next().value);
          return one;
        } catch (wrong) {
          log(`sync: ${held.name} could not send a picture up: ${wrong.message}`);
          if (wrong.status) return { gone: "big" };
          if (at >= shotRests.length) return { gone: "late" };
          await new Promise((done) => setTimeout(done, shotRests[at]));
        }
      }
    } catch { return { gone: "missing" }; }
  }

  async function shipPage(seat, id) {
    try {
      const file = pagePathOf(base, seat, id);
      if (!existsSync(file)) return { gone: "missing" };
      if (statSync(file).size > PAGE_CEILING) return { gone: "big" };
      return { blob: await device.putBlob(idOf(seat), new Uint8Array(readFileSync(file))) };
    } catch { return { gone: "missing" }; }
  }

  async function tellParent(id, name, opener = "") {
    const said = device.held(id).parent;
    const by = idOf(opener);
    if (said === by || (!by && said === null) || now() < (parentRests.get(name) || 0)) return;
    try { await device.setParent(id, by); parentRests.delete(name); } catch (wrong) {
      parentRests.set(name, now() + PARENT_AGAIN_MS);
      log(`sync: ${name} did not take who opened it: ${wrong.message}`);
    }
  }

  async function tellName(held) {
    if (held.id === held.name || device.held(held.id).name === held.name || now() < held.nameRest) return;
    try { await device.setName(held.id, held.name); } catch (wrong) {
      held.nameRest = now() + PARENT_AGAIN_MS;
      log(`sync: ${held.name} did not take its name: ${wrong.message}`);
    }
  }

  async function tellPlace(seat, place) {
    const mark = `${seat.bornAt}|${place}`;
    if (placesTold.get(seat.id) === mark || now() < (placeRests.get(seat.id) || 0)) return;
    try {
      if (device.held(seat.id).place !== place) await device.setPlace(seat.id, place);
      placesTold.set(seat.id, mark);
      placeRests.delete(seat.id);
    } catch (wrong) {
      placeRests.set(seat.id, now() + PARENT_AGAIN_MS);
      log(`sync: ${nameOf(seat.id)} did not take its place on the screen: ${wrong.message}`);
    }
  }

  async function placeAll() {
    const { on = [], off = [], archived = [] } = (await places()) || {};
    const wanted = new Map();
    for (const [name, place] of [...on.map((one, at) => [one, String(at)]), ...off.map((one) => [one, ""]), ...archived.map((one) => [one, ARCHIVED])]) {
      if (!wanted.has(idOf(name))) wanted.set(idOf(name), place);
    }
    const wasArchived = (id) => device.replica.get(id)?.place === ARCHIVED;
    for (const id of device.replica.keys()) if (wasArchived(id) && !wanted.has(id)) wanted.set(id, "");
    for (const [id, place] of wanted) {
      const seat = device.seats.get(id);
      if (!seat || seat.person !== device.person) continue;
      if (!seat.closedAt || place === ARCHIVED || wasArchived(id)) await tellPlace(seat, place);
    }
  }

  function tellPlaces() {
    placing = placing.then(placeAll).catch((wrong) => log(`sync: the places on the screen did not go up: ${wrong.message}`));
    return placing;
  }

  function seenBefore(id) {
    try {
      const told = JSON.parse(device.held(id).status);
      return told.seen ? told.at : 0;
    } catch { return 0; }
  }

  function saw(name, at) {
    const held = followed.get(name);
    if (!held || !Number.isFinite(at)) return false;
    held.seenAt = Math.max(held.seenAt, Math.min(at, now()));
    return true;
  }

  function wallFor(held) {
    try {
      const file = join(base, "sessions", `${held.name}.json`);
      const mark = statSync(file).mtimeMs;
      if (mark !== held.wallMark) {
        held.wall = wallOf(JSON.parse(readFileSync(file, "utf8")).board);
        held.wallMark = mark;
      }
    } catch {}
    return held.wall;
  }

  async function tellStatus(held) {
    const told = toldOf(held.heard, { language: language(), seenAt: Math.max(held.seenAt, seenAt(held.name)), wall: wallFor(held) });
    const said = told && JSON.stringify(told);
    if (!said || said === device.held(held.id).status || now() < held.statusRest) return;
    const turn = JSON.stringify([told.s, told.at, told.q, told.seen]);
    if (turn === held.turnTold && now() < held.lineRest) return;
    try {
      await device.setStatus(held.id, said);
      if (held.turnTold && held.turnTold !== turn) live.look();
      held.turnTold = turn;
      held.lineRest = held.heard.doing.line ? now() + lineRestMs : 0;
    } catch (wrong) {
      held.statusRest = now() + (wrong.status === 404 ? PARENT_AGAIN_MS : STATUS_AGAIN_MS);
      log(`sync: ${held.name} did not take what it is doing: ${wrong.message}`);
    }
  }

  async function idFor(name) {
    if (names.hides(name) || followed.has(name) || device.seals < NAMELESS_FROM || !existsSync(eventsFile(name))) return idOf(name);
    const there = device.seats.get(name);
    const goesOn = there && !there.closedAt && there.runner === device.fingerprint && device.keyFor(name, there.keyId);
    if (!goesOn) await names.hide(name);
    return idOf(name);
  }

  async function openIfNew(seat) {
    const busy = opening.get(seat.name);
    if (busy) return busy;
    const job = follow(seat).finally(() => opening.delete(seat.name));
    opening.set(seat.name, job);
    return job;
  }

  async function follow(seat) {
    const known = followed.get(seat.name);
    if (known) {
      known.by = seat.by || "";
      if (seat.title && seat.title !== known.title) {
        known.title = seat.title;
        await device.retitle(known.id, seat.title).catch((wrong) => log(`sync: ${seat.name} did not take its title: ${wrong.message}`));
      }
      return known;
    }
    const file = eventsFile(seat.name);
    if (!existsSync(file)) return null;
    const id = await idFor(seat.name);
    device.here.add(id);
    const held = { id, name: seat.name, file, offset: 0, rest: "", queue: Promise.resolve(), title: seat.title || seat.name, by: seat.by || "", lastSeq: 0, catchingUp: true, said: "", asked: "", pageCalls: new Set(), worked: false, shipped: new Map(), heard: heardOfTail(file, slim), statusRest: 0, nameRest: 0, turnTold: "", lineRest: 0, wall: null, wallMark: 0, seenAt: seenBefore(id) };
    const size = statSync(file).size;
    const onBroker = device.seats.get(id);
    if (!onBroker || onBroker.closedAt || !device.keyFor(id, onBroker.keyId)) {
      await device.openSeat({ id, title: held.title, fresh: !!onBroker });
      const window = firstWindowOf(file, firstWindow);
      held.offset = window.offset;
      log(`sync: ${seat.name} opened on the hive, mirrored from byte ${held.offset} of ${size} (${window.turns} turns, ${window.events} events)`);
    } else {
      const kept = await device.store.get(`offset-${id}`);
      held.offset = Math.min(Number.isFinite(kept) ? kept : size, size);
      if (seat.title && seat.title !== device.held(id).title) await device.retitle(id, seat.title).catch(() => {});
    }
    followed.set(seat.name, held);
    await settleDraft(id).catch((wrong) => log(`sync: ${seat.name} did not settle what was typed: ${wrong.message}`));
    return held;
  }

  async function closeGone(open) {
    const ids = new Set([...open, ...[...newborns.keys()].filter(justBorn)].map(idOf));
    for (const [name, held] of [...followed]) {
      if (open.has(name) || justBorn(name)) continue;
      await held.queue.catch(() => {});
      followed.delete(name);
      await device.closeSeat(held.id).catch((wrong) => log(`sync: ${name} did not close on the hive: ${wrong.message}`));
      device.here.delete(held.id);
      log(`sync: ${name} closed on the hive`);
    }
    const strays = [...device.seats].filter(([id, seat]) => !ids.has(id) && !seat.closedAt && seat.runner === device.fingerprint).map(([id]) => id);
    for (const id of strays.filter((one) => missing.has(one))) {
      await device.closeSeat(id).catch((wrong) => log(`sync: ${nameOf(id)} did not close on the hive: ${wrong.message}`));
      log(`sync: ${nameOf(id)} ended while nobody was following it, so it closes on the hive now`);
    }
    missing = new Set(strays);
    for (const id of Object.keys(device.marks)) if (!ids.has(id) && device.seats.get(id)?.runner !== device.fingerprint) await device.disown(id);
    await names.keepOnly((name, id) => open.has(name) || justBorn(name) || device.seats.has(id));
  }

  function wakeOfPass(held, ones, catchingUp) {
    let asked = false;
    let ended = false;
    let limit = null;
    for (const one of ones) {
      limit = nextLimit(limit, one);
      if (one.type === "title") held.title = one.title;
      if (one.type === "user") held.said = "";
      if (one.type === "assistant" && !isSpent(one)) held.said = oneLine(labelsOnly(one.text));
      if (one.type === "question") {
        held.asking = true;
        held.asked = oneLine(one.questions?.[0]?.question || one.questions?.[0]?.header);
        asked = true;
        ended = false;
      }
      if (one.type === "question-closed") {
        held.asking = false;
        asked = false;
      }
      if (one.type === "result" && !one.quiet) ended = !isSpent(one);
    }
    const stuck = !!limit && ones.some(noRoomLeft);
    if (stuck) held.said = oneLine(limitSaid(limit, language()));
    if (catchingUp) return "";
    if (held.asking) return asked ? "needs" : "";
    return (ended || stuck) && !followed.has(held.by) ? "done" : "";
  }

  function carrierOf(ones, wake) {
    const carries = wake === "needs" ? (one) => one.type === "question" : (one) => one.type === "result" || noRoomLeft(one);
    return ones.findLast(carries) || null;
  }

  const noticeOf = (held, wake) => ({ title: oneLine(held.title || held.name), text: wake === "needs" ? held.asked || "" : held.said || "" });

  const withIds = (one) => ({ ...one, ...(one.by ? { by: idOf(one.by) } : {}), ...(one.from ? { from: idOf(one.from) } : {}) });

  async function shipEvent(held, bare, sending = null) {
    const one = withIds(withKin(bare, held.by));
    if (one.type === "title") {
      held.title = one.title;
      return device.retitle(held.id, one.title);
    }
    if (one.type === "shot") {
      const { id: blob, ...shipped } = await shipShot(held, one.path);
      return device.write(held.id, { ...one, path: undefined, ...(blob ? { blob } : {}), ...shipped, name: tail(one.path, 1) });
    }
    if (one.type === "user" && one.images) {
      const { images, ...said } = one;
      const pictures = await Promise.all(images.map((path) => shipShot(held, path)));
      return device.write(held.id, { ...said, ...(pictures.length ? { pictures } : {}) }, sending || {});
    }
    if (one.type === "assistant") {
      const pictures = [];
      for (const path of picturesNamed(one.text)) {
        const shipped = await shipShot(held, path);
        if (shipped.id) pictures.push({ ...shipped, path });
      }
      return device.write(held.id, { ...one, ...(pictures.length ? { pictures } : {}) }, sending || {});
    }
    if (one.type === "page") {
      const shipped = await shipPage(held.name, one.id);
      return device.write(held.id, { hiveSeq: one.hiveSeq, ts: one.ts, type: "page", title: one.title, height: one.height, ...shipped });
    }
    return device.write(held.id, one, sending || {});
  }

  function toShip(held, ones) {
    if (profile()?.look !== "cell") return ones;
    const { kept, worked } = onlyTalk(ones, held.worked);
    held.worked = worked;
    return kept;
  }

  async function drain(held) {
    let size;
    try { size = statSync(held.file).size; } catch { return; }
    if (size < held.offset) {
      held.offset = 0;
      held.rest = "";
      held.lastSeq = 0;
      held.heard = UNHEARD;
      held.pageCalls.clear();
      held.catchingUp = true;
      await device.openSeat({ id: held.id, title: held.title, fresh: true });
      intentFloor.set(held.id, 0);
      await device.store.set(`intents-done-${held.id}`, 0);
      log(`sync: ${held.name} started over, so its chat on the hive starts over too`);
    }
    const catchingUp = !!held.catchingUp;
    held.catchingUp = false;
    if (size === held.offset) return;
    const fd = openSync(held.file, "r");
    const buffer = Buffer.alloc(size - held.offset);
    readSync(fd, buffer, 0, buffer.length, held.offset);
    closeSync(fd);
    const partial = held.offset > 0 && held.rest === "" && !buffer.subarray(0, 1).equals(Buffer.from("{"));
    held.offset = size;
    const text = held.rest + buffer.toString("utf8");
    const lines = text.split("\n");
    held.rest = lines.pop() || "";
    let skipHead = partial;
    const ones = [];
    for (const line of lines) {
      if (skipHead) { skipHead = false; continue; }
      if (!line.trim()) continue;
      let event = null;
      try { event = JSON.parse(line); } catch { continue; }
      if (Number.isFinite(event.seq) && event.seq <= held.lastSeq) continue;
      if (Number.isFinite(event.seq)) held.lastSeq = event.seq;
      const thin = slim(event, held.pageCalls);
      held.heard = hear(held.heard, event, thin);
      ones.push(...thin);
    }
    const wake = wakeOfPass(held, ones, catchingUp);
    const carrier = wake ? carrierOf(ones, wake) : null;
    const notice = carrier ? noticeOf(held, wake) : null;
    if (wake === "needs") await tellStatus(held);
    for (const one of toShip(held, ones)) {
      const sending = one === carrier ? { wake, notice } : null;
      held.queue = held.queue.then(() => shipEvent(held, one, sending)).catch((wrong) => log(`sync: ${held.name} did not take an event: ${wrong.message}`));
    }
    await held.queue;
    await device.store.set(`offset-${held.id}`, held.offset);
  }

  async function settleDraft(id) {
    const name = nameOf(id);
    const mine = draftOf(name);
    const kept = device.held(id);
    const there = Number(kept.draftAt || 0);
    const here = Number(mine?.at || 0);
    if (there > here) return void keepDraft(name, kept.draft || "", there);
    if (here > there && mine?.text) await device.putDraft(id, mine.text, here);
  }

  function takeDraft(note) {
    if (note.mine) return;
    keepDraft(nameOf(note.seat), note.text, note.at);
  }

  async function keepFile(seat, name, file) {
    const pieces = (Array.isArray(file?.pieces) ? file.pieces : []).map(String);
    if (!pieces.length || pieces.length > FILE_PIECES) throw new Error("it came without its pieces");
    const dir = join(base, "shots", name);
    mkdirSync(dir, { recursive: true });
    const path = join(dir, attachmentIdFor(cut(file.name, 200)));
    try {
      for (const piece of pieces) {
        const bytes = await device.getBlob(seat, piece);
        if (!bytes) throw new Error("it is sealed with a key this machine does not have");
        appendFileSync(path, bytes);
      }
    } catch (wrong) {
      rmSync(path, { force: true });
      throw wrong;
    }
    return { path, pieces };
  }

  async function keepFiles(seat, name, asked) {
    const files = [];
    for (const file of (Array.isArray(asked) ? asked : []).slice(0, MISSION_ATTACHMENTS)) {
      try { files.push(await keepFile(seat, name, file)); }
      catch (wrong) {
        log(`sync: ${name} could not keep a file from the phone: ${wrong.message}`);
        for (const one of files) rmSync(one.path, { force: true });
        return null;
      }
    }
    return files;
  }

  async function dropPieces(seat, name, files) {
    for (const piece of files.flatMap((one) => one.pieces)) {
      await device.dropBlob(seat, piece).catch((wrong) => log(`sync: a file of ${name} stayed on the server: ${wrong.message}`));
    }
  }

  async function takeIntent(note) {
    if (note.kind !== "intent" || note.locked || note.entry.by === device.fingerprint) return;
    const name = nameOf(note.seat);
    if (!followed.has(name)) return;
    const floor = intentFloor.get(note.seat) || 0;
    if (note.entry.n <= floor) return;
    intentFloor.set(note.seat, note.entry.n);
    await device.store.set(`intents-done-${note.seat}`, note.entry.n);
    if (Number(note.entry.at) && now() - Number(note.entry.at) > INTENT_FRESH_MS) return;
    const intent = note.value || {};
    const kept = [];
    const pictures = [...(Array.isArray(intent.images) ? intent.images : []), ...(intent.image?.id ? [intent.image] : [])].filter((one) => one?.id).slice(0, 6);
    for (const [at, picture] of pictures.entries()) {
      try {
        const bytes = await device.getBlob(note.seat, picture.id);
        const ext = picture.mime === "image/png" ? "png" : picture.mime === "image/webp" ? "webp" : "jpg";
        const dir = join(base, "shots", name);
        mkdirSync(dir, { recursive: true });
        const file = join(dir, `celular-${now()}${at ? `-${at}` : ""}.${ext}`);
        writeFileSync(file, bytes);
        kept.push(file);
      } catch (wrong) {
        log(`sync: ${name} could not keep a picture from the phone: ${wrong.message}`);
      }
    }
    if (intent.type === "call") {
      if (intent.ended !== "answered" && !intent.set) await say(name, { type: "say", text: missedCallText(cut(intent.line, 400)) });
      log(`sync: the call of ${name} ended: ${cut(intent.ended, 20)}`);
      return;
    }
    const files = await keepFiles(note.seat, name, intent.files);
    const cmd = intent.type === "answer" ? { type: "answer", id: intent.id, answers: intent.answers || {} }
      : intent.type === "interrupt" ? { type: "interrupt" }
      : intent.type === "control" ? controlOf(intent)
      : { ...sayWithShots(withAttachments(intent.text, (files || []).map((one) => one.path)), kept), ...(Number.isInteger(intent.about) && intent.about > 0 ? { about: intent.about } : {}), ...(intent.call ? { call: cut(intent.call, 40) } : {}) };
    let reply;
    if (!cmd) reply = { ok: false, error: "that is not a control a chat takes" };
    else if (!files) reply = { ok: false, error: LOST_ATTACHMENT };
    else { try { reply = await say(name, cmd); } catch (wrong) { reply = { ok: false, error: String(wrong?.message || wrong) }; } }
    const done = { type: "intent-done", n: note.entry.n, ok: !!reply?.ok, error: reply?.ok ? "" : cut(reply?.error || "the chat did not answer", 200), echo: cut(intent.text || intent.op || intent.type || "", 200) };
    if (cmd?.type === "control" && reply?.ok) done.reply = replyOf(reply);
    if (files?.length) done.files = files.length;
    await device.write(note.seat, done).catch(() => {});
    if (reply?.ok && files?.length) dropPieces(note.seat, name, files);
    log(`sync: ${name} took ${cmd?.type || "nothing"} from ${String(note.entry.by).slice(7, 17)}: ${reply?.ok ? "ok" : reply?.error}`);
  }

  const writtenSince = (file, since) => existsSync(file) && statSync(file).mtimeMs >= since;

  async function showNewborn(name, title) {
    const since = Date.now() - NEWBORN_LOOK_MS;
    newborns.set(name, Date.now() + NEWBORN_KEPT_MS);
    watching.add(name);
    if (device.seals >= NAMELESS_FROM) await names.hide(name);
    while (running && watching.has(name)) {
      const held = writtenSince(eventsFile(name), since) && await openIfNew({ name, title: title || name });
      if (held) {
        await drain(held);
        return true;
      }
      await rest(newbornLookMs);
    }
    return false;
  }

  async function takeBirth(note) {
    if (note.kind !== "birth" || birthsTaken.has(note.id)) return;
    birthsTaken.add(note.id);
    const birth = { id: note.id, from: note.from };
    const answer = (said) => device.answerBirth(birth, said).catch((wrong) => log(`sync: could not answer the ask for a new chat: ${wrong.message}`));
    if (!spawn) return answer({ error: "this device does not open chats" });
    const freshFor = note.fromKind === "service" ? SERVICE_BIRTH_FRESH_MS : INTENT_FRESH_MS;
    if (Number(note.at) && now() - Number(note.at) > freshFor) return answer({ error: "that ask waited too long; ask again" });
    const asked = note.mission || {};
    const mission = { prompt: cut(asked.prompt, MISSION_CEILING), where: asked.where === "cloud" ? "cloud" : "local", name: cut(asked.name, 80), model: cut(asked.model, 120), account: cut(asked.account, 80), repo: cut(asked.repo, 160), branch: cut(asked.branch, 120), agent: cut(asked.agent, 24), title: cut(asked.title, 60), errand: cut(asked.errand, 60) };
    const pictures = (Array.isArray(asked.pictures) ? asked.pictures : []).slice(0, MISSION_PICTURES).map((one) => cut(one, 80));
    if (pictures.length) mission.pictures = pictures;
    const attachments = (Array.isArray(asked.attachments) ? asked.attachments : []).slice(0, MISSION_ATTACHMENTS).map((one) => cut(one, 120));
    if (attachments.length) mission.attachments = attachments;
    if (!mission.prompt.trim() && !mission.name.trim() && !pictures.length && !attachments.length) return answer({ error: "write what the chat should do" });
    const early = { name: "", told: null };
    const said = (id, name, where) => answer({ id, name, chat: idOf(name), where });
    const named = ({ name, title = "" }) => {
      if (early.told) return;
      early.name = name;
      early.told = showNewborn(name, title)
        .then(async (there) => { if (there) await said("", name, "local"); return there; })
        .catch((wrong) => { log(`sync: ${name} did not reach the phone as it was born: ${wrong.message}`); return false; });
    };
    let made;
    try { made = await spawn(mission, { named }); } catch (wrong) { made = { error: String(wrong?.message || wrong) }; }
    watching.delete(early.name);
    log(`sync: a new chat asked from ${String(note.from).slice(7, 17)}: ${made?.error || made?.name || "opened"}`);
    if (made?.error) {
      newborns.delete(early.name);
      await early.told;
      return answer({ error: cut(made.error, 200) });
    }
    const where = made?.where || mission.where;
    const name = made?.name || "";
    if (!(await early.told)) {
      if (name && where === "local" && device.seals >= NAMELESS_FROM) await names.hide(name);
      await said(made?.id || "", name, where);
    }
    refreshFleet().catch(() => {});
  }

  function controlOf(intent) {
    const op = String(intent.op || "");
    if (!CONTROL_OPS.has(op)) return null;
    const cmd = { type: "control", op };
    if (op === "setModel") cmd.model = cut(intent.model, 120);
    if (op === "setEffort") cmd.level = cut(intent.level, 24);
    if (op === "setAccount") cmd.account = cut(intent.account, 80);
    if (op === "catalog" && intent.refresh) cmd.refresh = true;
    return cmd;
  }

  function replyOf(reply) {
    const { ok, error, data, ...flat } = reply || {};
    const rest = Array.isArray(data) ? { ...flat, data } : { ...flat, ...data };
    if (Array.isArray(rest.models)) {
      rest.models = rest.models.filter((one) => !one.needsVersion).slice(0, 80).map((one) => ({ value: cut(one.value, 120), label: cut(one.label, 80), group: cut(one.group || "", 40), resolved: cut(one.resolved || "", 120), efforts: (Array.isArray(one.efforts) ? one.efforts : []).map((e) => cut(typeof e === "string" ? e : e?.value, 24)).filter(Boolean), defaultEffort: cut(one.defaultEffort || "", 24), isDefault: !!one.isDefault }));
    }
    let text = JSON.stringify(rest);
    if (text.length > REPLY_CEILING && Array.isArray(rest.models)) { rest.models = rest.models.slice(0, 30); text = JSON.stringify(rest); }
    return text.length > REPLY_CEILING ? { error: "the reply was too big to carry" } : rest;
  }

  const withChatIds = (item) => ({
    ...item,
    ...(item.chat ? { chat: idOf(item.chat) } : {}),
    ...(Array.isArray(item.log) ? { log: item.log.map((one) => (one.what === "move" && one.note ? { ...one, note: idOf(one.note) } : one)) } : {})
  });

  async function boardFor({ at, payload = {} }) {
    const seat = nameOf(String(payload.seat || ""));
    if (!followed.has(seat)) return { error: "that chat is not on this computer" };
    if (Number(at) && now() - Number(at) > INTENT_FRESH_MS) return { error: "that ask waited too long; ask again" };
    const act = String(payload.act || "");
    if (act && !BOARD_ACTS.has(act)) return { error: "that is not something the board takes" };
    let said;
    try { said = await say(seat, act ? { type: "board", act, id: Number(payload.id) || 0, chat: cut(nameOf(payload.chat), 80) } : { type: "board" }); } catch (wrong) { said = { error: String(wrong?.message || wrong) }; }
    if (!said?.ok || !said.board) return { error: cut(said?.error || "the chat did not answer", 200) };
    return { board: { on: !!said.board.on, rev: Number(said.board.rev) || 0, items: (said.board.items || []).filter((one) => one.state !== "dropped").map(({ words, uuid, nudges, raw, ...one }) => ({ ...withChatIds(one), words: cut(words, BOARD_WORDS) })) } };
  }

  async function takeAsk(note) {
    if (note.kind !== "ask" || asksTaken.has(note.id)) return;
    asksTaken.add(note.id);
    const ask = { id: note.id, from: note.from };
    const reply = (said) => device.answerAsk(ask, said).catch((wrong) => log(`sync: could not answer a ${note.ask} ask: ${wrong.message}`));
    if (note.ask === "door") return reply({ ok: true });
    if (note.ask === "board") return reply(await boardFor(note));
    if (note.ask === "seen") return reply({ ok: saw(nameOf(String(note.payload?.seat || "")), Number(note.payload?.at)) });
    if (!answer) return reply({ error: "this device does not answer that" });
    const freshFor = note.ask === "place" ? ORDER_FRESH_MS : INTENT_FRESH_MS;
    if (Number(note.at) && now() - Number(note.at) > freshFor) return reply({ error: "that ask waited too long; ask again" });
    let said;
    try { said = await answer(String(note.ask || ""), { ...note.payload, ...(note.payload?.seat ? { seat: nameOf(note.payload.seat) } : {}) }); } catch (wrong) { said = { error: String(wrong?.message || wrong) }; }
    if (note.ask === "providers") offering?.learn(said);
    await reply(said && typeof said === "object" ? said : { error: "nothing to answer" });
  }

  async function refreshFleet() {
    await device.refreshPeople();
    await device.welcomeMates().catch((wrong) => log(`sync: could not hand the keys to a new device: ${wrong.message}`));
    const listed = await seats();
    const open = new Set(listed.map((one) => one?.name).filter(Boolean));
    for (const name of open) await idFor(name);
    for (const seat of listed) {
      if (!seat?.name) continue;
      const held = await openIfNew(seat).catch((wrong) => log(`sync: could not open ${seat.name} on the hive: ${wrong.message}`));
      if (!held) continue;
      await tellName(held);
      await tellParent(held.id, seat.name, held.by);
    }
    for (const one of await parents()) if (device.seats.get(one?.name)?.closedAt === 0) await tellParent(one.name, one.name, one.by || "");
    await tellPlaces();
    if (!running) return;
    await closeGone(open);
    const wanted = JSON.stringify(profile() || null);
    if (wanted !== "null" && wanted !== profileSent) {
      await device.setProfile(JSON.parse(wanted)).then(() => { profileSent = wanted; }).catch(() => {});
    }
    offering?.look();
    sealAgain();
  }

  async function tick() {
    for (const held of [...followed.values()]) await drain(held).then(() => tellStatus(held)).catch((wrong) => log(`sync: ${held.name}: ${wrong.message}`));
  }

  return {
    get following() { return [...followed.keys()]; },
    get running() { return running; },
    get sealing() { return sealing; },
    get toSeal() { return reseal.waiting().length; },
    sealNow() { resealRest = 0; return sealAgain(); },
    refreshFleet,
    tellPlaces,
    tick,

    async start() {
      if (running) return;
      running = true;
      startedAt = now();
      await names.load();
      await device.sync();
      const deliver = (note) => {
        if (note.kind === "draft") return void takeDraft(note);
        if (note.kind === "roster" && note.revoked) { resealRest = 0; return void sealAgain(); }
        return (note.kind === "birth" ? takeBirth(note) : note.kind === "ask" ? takeAsk(note) : takeIntent(note)).catch((wrong) => log(`sync: ${note.kind} on ${note.seat || note.id} failed: ${wrong.message}`));
      };
      for (const [id, kept] of device.replica) {
        const done = await device.store.get(`intents-done-${id}`);
        intentFloor.set(id, Number.isFinite(done) ? done : kept.lastIntent || 0);
      }
      unlisten = device.listen(deliver);
      await refreshFleet();
      for (const id of device.seats.keys()) await settleDraft(id).catch(() => {});
      for (const [id, kept] of device.replica) {
        for (const one of kept.intents.filter((entry) => entry.n > (intentFloor.get(id) || 0))) {
          await deliver({ kind: "intent", seat: id, entry: one, value: one.intent, locked: !!one.locked });
        }
      }
      await tick();
      timers = [
        setInterval(() => { if (running) refreshFleet().catch((wrong) => log(`sync: fleet: ${wrong.message}`)); }, fleetMs),
        setInterval(() => { if (running) tick().catch(() => {}); }, pollMs),
        setInterval(() => { if (running) live.look(); }, liveMs)
      ];
      for (const timer of timers) timer.unref?.();
      log(`sync: following ${followed.size} chat(s) for the phone since ${new Date(startedAt).toISOString()}`);
    },

    stop() {
      running = false;
      for (const timer of timers) clearInterval(timer);
      timers = [];
      try { unlisten?.(); } catch {}
      unlisten = null;
      device.stream?.stop();
    }
  };
}
