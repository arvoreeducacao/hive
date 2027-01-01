import { readFileSync } from "node:fs";
import { join } from "node:path";
import { slackWords } from "../slack/slack-note.mjs";

export const BOARD_STATES = ["queued", "doing", "waiting", "done", "refused", "none"];

const OPEN = new Set(["queued", "doing", "waiting", "refused"]);
const WORDS_MAX = 2000;
const WORDS_KEPT = 300;
const TITLE_MAX = 80;
const LINE_MAX = 280;
const CLOSED_KEPT = 40;
const LOG_KEPT = 12;
const LISTED = 14;
const ASKED_AGAIN = 2;
const IDLE_TICKS = 2;
export const WATCH_EVERY_MS = 15000;
export const UNDO_MS = 8000;

const HOW = "The Hive keeps what the person asks here on a board they see beside the chat. It lives outside your memory, so nothing on it is lost when the conversation is summarized.";
const DO = "Before you end this turn, call the board tool: give each request in the message a short title in their language, say how it stands and which chat has it. A message that asks for nothing takes the state none.";

const ARRIVES = "The whole message enters this turn now: answer it once.";

const oneLine = (text, max) => {
  const line = String(text ?? "").replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

const quoted = (text, max = 90) => `"${oneLine(text, max)}"`;

const NOT_A_REQUEST = /^\s*(?:\/[a-z][\w:-]*(?:\s|$)|!|\[hive\]|\(the hive, for |<task-notification>)/i;

const emptyBoard = () => ({ on: false, rev: 0, next: 1, owed: false, items: [] });

function kept(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.items)) return emptyBoard();
  const items = raw.items.filter((one) => one && Number.isInteger(one.id) && typeof one.state === "string");
  const next = Math.max(Number(raw.next) || 1, ...items.map((one) => one.id + 1));
  return { on: raw.on === true, rev: Number(raw.rev) || 0, next, owed: raw.owed === true, items };
}

export function openedByAnotherChat(home, name) {
  try { return !!JSON.parse(readFileSync(join(home, "errands.json"), "utf8"))?.[String(name).toLowerCase()]?.by; }
  catch { return false; }
}

export function makeBoard({ stored = null, on = false, keep = () => {}, emit = () => {}, now = Date.now, waits = () => false, enter = () => false } = {}) {
  let board = kept(stored);
  if (on) board.on = true;
  let explained = false;
  const told = new Set();
  const arriving = new Set();

  const byId = (id) => board.items.find((one) => one.id === Number(id)) || null;

  function log(item, what, note = "") {
    item.log = [...(item.log || []), { at: now(), what, ...(note ? { note: oneLine(note, LINE_MAX) } : {}) }].slice(-LOG_KEPT);
  }

  function prune() {
    const closed = board.items.filter((one) => !OPEN.has(one.state));
    if (closed.length <= CLOSED_KEPT) return;
    const gone = new Set(closed.sort((a, b) => (a.closedAt || 0) - (b.closedAt || 0)).slice(0, closed.length - CLOSED_KEPT).map((one) => one.id));
    board.items = board.items.filter((one) => !gone.has(one.id));
  }

  function changed() {
    prune();
    board.rev += 1;
    keep(board);
    emit({ type: "driver", subtype: "board", rev: board.rev });
  }

  const isAlone = (item) => item.state === "queued" && !item.note && (item.nudges || 0) >= ASKED_AGAIN;

  function close(item) {
    item.closedAt = now();
    item.words = oneLine(item.words, WORDS_KEPT);
  }

  function view() {
    return { on: board.on, rev: board.rev, items: board.items.map((one) => (isAlone(one) ? { ...one, alone: true } : { ...one })) };
  }

  const isNew = (item, max) => `#${item.id} new: ${quoted(item.words, max)}${arriving.has(item.id) ? `. ${ARRIVES}` : ""}`;

  function said(item) {
    const where = item.chat ? ` (chat ${item.chat})` : "";
    if (item.raw) return isNew(item, 160);
    if (item.state === "waiting") return `#${item.id} waiting for the person${where}: ${item.title}. ${item.note}`;
    if (item.state === "refused") return `#${item.id} you will not do it, and they have not agreed yet: ${item.title}. ${item.note}`;
    return `#${item.id} ${item.state}${where}: ${item.title}${item.note ? `. ${item.note}` : ""}`;
  }

  const openItems = () => board.items.filter((one) => OPEN.has(one.state));

  const nameOf = (item) => item.cid || item.uuid;
  const inTheQueue = (item) => item.raw && waits(nameOf(item));

  function shownToTheModel() {
    arriving.clear();
    const shown = openItems().filter((one) => {
      if (!inTheQueue(one)) return true;
      if (!enter(nameOf(one))) return false;
      arriving.add(one.id);
      return true;
    });
    for (const one of shown) told.add(one.id);
    return shown;
  }

  function listed(items, line = said) {
    const rows = items.slice(0, LISTED).map(line);
    if (items.length > LISTED) rows.push(`and ${items.length - LISTED} more: call the board tool with no items to read them all`);
    return rows.join("\n");
  }

  function text(open = openItems()) {
    const done = board.items.filter((one) => one.state === "done").length;
    const head = open.length ? open.map(said).join("\n") : "nothing open.";
    return `${head}${done ? `\n${done} done.` : ""}`;
  }

  function whole() {
    const open = shownToTheModel();
    const closed = board.items.filter((one) => one.state === "done").slice(-6);
    const inFull = (item) => (item.raw ? isNew(item, 600) : `${said(item)}\n   they wrote: ${quoted(item.words, 400)}`);
    return [
      `[hive] The board of what the person asked in this chat. Trust it over your memory of the conversation. ${HOW}`,
      open.length ? listed(open, inFull) : "Nothing is open.",
      closed.length ? `Done last: ${closed.map((one) => `#${one.id} ${one.title}`).join("; ")}.` : "",
      open.some((one) => one.raw) ? DO : "",
    ].filter(Boolean).join("\n");
  }

  function fresh() {
    return board.items.filter((one) => one.raw && !told.has(one.id) && !inTheQueue(one));
  }

  function heard({ text: words, cid = "", uuid = "", about = 0 }) {
    const line = slackWords(words).trim();
    if (!board.on || !line || NOT_A_REQUEST.test(line)) return null;
    const target = about ? byId(about) : null;
    if (target) {
      Object.assign(target, { state: "doing", raw: false, title: target.title || oneLine(target.words, TITLE_MAX), note: "", options: [], closedAt: 0, nudges: 0 });
      log(target, "answered", line);
      changed();
      return target;
    }
    const item = { id: board.next, title: "", words: line.slice(0, WORDS_MAX), at: now(), cid: cid || "", uuid: uuid || "", state: "queued", raw: true, note: "", proof: "", options: [], chat: "", closedAt: 0, log: [] };
    board.next += 1;
    board.items.push(item);
    log(item, "came");
    changed();
    return item;
  }

  function forget(match) {
    const before = board.items.length;
    board.items = board.items.filter((one) => !match(one));
    if (board.items.length !== before) changed();
  }

  const unheard = (cid) => { if (cid) forget((one) => one.raw && one.cid === cid); };

  function rewritten(target) {
    if (target) forget((one) => (one.uuid === target || one.cid === target) && one.state !== "done");
  }

  function identify(cid, uuid, item = null) {
    if (!uuid) return;
    for (const one of board.items) if (one === item || (cid && one.cid === cid)) one.uuid = uuid;
    keep(board);
  }

  function problemWith(asked, item) {
    const state = asked.state || item?.state || "queued";
    if (!BOARD_STATES.includes(state)) return `the state is one of ${BOARD_STATES.join(", ")}`;
    if (state === "none") return "";
    if (!oneLine(asked.title, TITLE_MAX) && !item?.title) return "a request needs a title";
    if (state === "done" && !oneLine(asked.proof, LINE_MAX) && !item?.proof) return "done needs a proof: the link, the screenshot or the check that shows it works";
    if (state === "waiting" && !oneLine(asked.note, LINE_MAX) && !(item?.state === "waiting" && item.note)) return "waiting needs a note with the question they have to answer";
    if (state === "refused" && !oneLine(asked.note, LINE_MAX) && !(item?.state === "refused" && item.note)) return "refused needs a note with the reason";
    return "";
  }

  function settle(item, asked) {
    const state = asked.state || item.state;
    const moved = state !== item.state || item.raw;
    if (asked.title !== undefined && oneLine(asked.title, TITLE_MAX)) item.title = oneLine(asked.title, TITLE_MAX);
    if (asked.note !== undefined || moved) item.note = oneLine(asked.note, LINE_MAX);
    if (asked.proof !== undefined) item.proof = oneLine(asked.proof, LINE_MAX);
    if (asked.chat !== undefined) item.chat = oneLine(asked.chat, TITLE_MAX);
    item.options = state === "waiting" && Array.isArray(asked.options) ? asked.options.map((one) => oneLine(one, 40)).filter(Boolean).slice(0, 3) : [];
    item.raw = false;
    item.state = state;
    if (OPEN.has(state)) item.closedAt = 0;
    else close(item);
    if (state !== "queued") item.nudges = 0;
    if (moved) log(item, state, state === "done" ? item.proof : item.note);
  }

  function fromModel(asks) {
    if (!board.on) return { error: "this chat keeps no board" };
    const wrong = [];
    const split = new Set();
    let touched = false;
    for (const asked of Array.isArray(asks) ? asks : []) {
      const item = asked?.id ? byId(asked.id) : null;
      if (asked?.id && !item) { wrong.push(`there is no request #${asked.id}`); continue; }
      const source = item ? null : byId(asked?.from) || board.items.at(-1);
      const problem = problemWith(asked || {}, item);
      if (problem) { wrong.push(`${item ? `#${item.id}` : quoted(asked?.title || "a new request", 40)}: ${problem}`); continue; }
      touched = true;
      if (item && asked.state === "none") { board.items = board.items.filter((one) => one !== item); continue; }
      if (item) { settle(item, asked); continue; }
      if (asked.state === "none") continue;
      const made = { id: board.next, title: "", words: source?.words || "", at: source?.at || now(), cid: source?.cid || "", uuid: source?.uuid || "", state: "queued", raw: true, note: "", proof: "", options: [], chat: "", closedAt: 0, log: source?.log?.slice(0, 1) || [] };
      board.next += 1;
      board.items.push(made);
      if (source?.raw) split.add(source.id);
      settle(made, asked);
    }
    if (split.size) board.items = board.items.filter((one) => !(one.raw && split.has(one.id)));
    if (touched) changed();
    return { text: [wrong.length ? `Not written: ${wrong.join("; ")}.` : "", text(shownToTheModel())].filter(Boolean).join("\n") };
  }

  function fromPerson({ act, id, chat = "" }) {
    const item = byId(id);
    if (!item) return { error: "that request is not on the board any more" };
    if (!item.title) Object.assign(item, { title: oneLine(item.words, TITLE_MAX), raw: false });
    if (act === "drop") { item.state = "dropped"; close(item); }
    else if (act === "back") Object.assign(item, { state: "queued", note: "", closedAt: 0 });
    else if (act === "move") item.chat = oneLine(chat, TITLE_MAX);
    else return { error: "the board does not know that" };
    log(item, act, act === "move" ? chat : "");
    item.nudges = 0;
    changed();
    return { item };
  }

  return {
    view, text, whole, heard, unheard, rewritten, identify, fromModel, fromPerson,
    get on() { return board.on; },
    turnOn() {
      if (board.on) return;
      board.on = true;
      changed();
    },
    forgotten() {
      explained = false;
      told.clear();
      if (!board.on || board.owed || !board.items.length) return;
      board.owed = true;
      keep(board);
    },
    note() {
      if (!board.on) return "";
      const news = fresh();
      if (board.owed) {
        board.owed = false;
        keep(board);
        explained = true;
        return whole();
      }
      if (!news.length) return "";
      for (const one of news) told.add(one.id);
      const others = openItems().filter((one) => !news.includes(one) && !inTheQueue(one));
      const ids = news.map((one) => `#${one.id}`).join(", ");
      const lead = explained ? `[hive] On the board as ${ids}.` : `[hive] This message is on the board as ${ids}. ${HOW} ${DO}`;
      explained = true;
      return others.length ? `${lead} Also open:\n${listed(others)}` : lead;
    },
    owes() { return board.owed ? this.note() : ""; },
    alone({ busyElsewhere = false } = {}) {
      return board.items.filter((one) => {
        const times = one.nudges || 0;
        if (one.state === "queued" && !one.note) return times < ASKED_AGAIN;
        return one.state === "doing" && !one.chat && !busyElsewhere && times < 1;
      });
    },
    nudge(items) {
      for (const one of items) one.nudges = (one.nudges || 0) + 1;
      if (items.some(isAlone)) changed();
      else keep(board);
      return `[hive] The turn ended and the board still shows this open, with nobody on it:\n${listed(items)}\nDo it now, hand it to a chat, or say on the board what it waits for. What is already finished takes done, with the proof.`;
    },
  };
}

export function boardDesk({ board, next, nudge = () => {}, everyMs = WATCH_EVERY_MS, undoMs = UNDO_MS }) {
  const moving = new Map();
  let timer = null;
  let idle = 0;

  const watch = () => {
    if (timer || !board.on) return;
    timer = setTimeout(look, everyMs);
    timer.unref?.();
  };

  function look() {
    timer = null;
    if (!board.alone().length) { idle = 0; return; }
    next({ type: "state" }, (state) => {
      if (!state?.ok || state.asleep) return;
      const busy = state.working || state.queued || state.held || state.questions?.length || state.expecting?.length;
      idle = busy ? 0 : idle + 1;
      const items = board.alone({ busyElsewhere: state.tasks > 0 });
      if (idle >= IDLE_TICKS && items.length) {
        idle = 0;
        nudge(board.nudge(items));
      }
      watch();
    });
  }

  function say(cmd, reply) {
    if (cmd.talk === "conversation") board.turnOn();
    const item = board.heard({ text: cmd.text, cid: cmd.cid, about: cmd.about });
    watch();
    return next(cmd, (said) => {
      if (item && !cmd.about && (!said?.ok || said.dismissed > 0 || said.consumed)) board.unheard(cmd.cid);
      else if (item && said?.uuid) board.identify(cmd.cid, said.uuid, item.id === cmd.about ? null : item);
      reply(said);
    });
  }

  function moved(item, was) {
    const held = moving.get(item.id);
    clearTimeout(held?.timer);
    moving.delete(item.id);
    const from = held ? held.from : was;
    if (item.chat === from) return;
    const timer = setTimeout(() => {
      moving.delete(item.id);
      nudge(`[hive] The person moved #${item.id} (${item.title}) ${item.chat ? `to the chat ${item.chat}. Send it there with the message tool, with what that chat needs to know` : "back to this chat. Do it here"}.`);
    }, undoMs);
    timer.unref?.();
    moving.set(item.id, { from, timer });
  }

  function touch(cmd, reply) {
    const was = board.view().items.find((one) => one.id === cmd.id)?.chat || "";
    const done = Array.isArray(cmd.items) ? board.fromModel(cmd.items) : cmd.act ? board.fromPerson(cmd) : { text: board.text() };
    watch();
    if (done.error) return reply({ ok: false, error: done.error });
    if (cmd.act === "move") moved(done.item, was);
    return reply({ ok: true, text: done.text || "", board: board.view() });
  }

  return (cmd, reply) => {
    if (cmd.type === "board") return touch(cmd, reply);
    if (cmd.type === "say" && !cmd.from) return say(cmd, reply);
    if (cmd.type === "state") return next(cmd, (state) => reply(state?.ok ? { ...state, board: board.view() } : state));
    if (cmd.type === "unsay") return next(cmd, (gone) => { if (gone?.ok) board.unheard(cmd.target); reply(gone); });
    if (cmd.type === "edit") {
      return next(cmd, (went) => {
        if (went?.ok) {
          board.rewritten(cmd.target);
          board.heard({ text: cmd.text, cid: cmd.cid, uuid: went.uuid });
        }
        reply(went);
      });
    }
    return next(cmd, reply);
  };
}
