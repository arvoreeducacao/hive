import { revised, withoutQuiet } from "./quiet.mjs";
import { fromTheHive } from "./talk.mjs";

const SAY_CALL = "mcp__hive__say";
const NOT_WORK = /^(?:mcp__hive__(?:say|board|rename|buzz|link_pr|unlink_pr|park)|TodoWrite|Task(?:Create|Update|List|Get)|ToolSearch|AskUserQuestion)$/;
const COMMAND = /^\s*\/(?:clear|compact|config|context|cost|effort|fast|help|login|logout|mcp|model|status|usage)(?:\s|$)/i;
const NUMBERED = /^\s*Message (\d+)\b/;
const SENT_KEPT = 60;
const WORDS_KEPT = 200;
const LONG_NOTE = 280;

export const NOTHING_SENT = "[hive] They wrote to you and you have sent them nothing since: what you write outside the say tool stays in your notes. Send your answer with say, then end the turn.";
export const NOTE_STAYED = "[hive] What you just wrote stayed in your notes: the person does not see it. If they need it, send it with say, in their words. If not, end the turn.";
const STILL_TRUE = "[hive] You kept working after your last message to them";
const OURS = /Stop hook feedback[\s\S]*\[hive\] (?:They wrote to you and you have sent|What you just wrote stayed|You kept working after)/;

const stillTrue = (id, said) => `${STILL_TRUE}, number ${id}: "${oneLine(said)}". If it still says where this stands, end the turn. If not, edit it, or send the answer.`;

const oneLine = (text) => {
  const line = String(text ?? "").replace(/\s+/g, " ").trim();
  return line.length > WORDS_KEPT ? `${line.slice(0, WORDS_KEPT - 1)}…` : line;
};

const wordsOf = (text) => revised(withoutQuiet(text)).text.trim();

const blocksOf = (entry) => (Array.isArray(entry?.message?.content) ? entry.message.content : []);

const textIn = (entry) => (typeof entry?.message?.content === "string" ? entry.message.content : blocksOf(entry).filter((block) => block?.type === "text").map((block) => block.text).join("\n"));

const isSay = (block) => block?.type === "tool_use" && block.name === SAY_CALL;

const isSynthetic = (event) => event.message?.model === "<synthetic>" || !!event.error;

export const isPassingTrouble = (event) => isSynthetic(event) && event.message?.stop_reason === "tool_use";

const messageOf = (told, text) => ({
  type: "assistant",
  told,
  ...(told.gone ? { unsays: true } : {}),
  parent_tool_use_id: null,
  message: { role: "assistant", content: text ? [{ type: "text", text }] : [] },
});

function notesIn(event) {
  const kept = [];
  let note = "";
  for (const block of blocksOf(event)) {
    if (isSay(block)) continue;
    if (block?.type !== "text") { kept.push(block); continue; }
    const text = wordsOf(block.text);
    if (!text) continue;
    note = text;
    kept.push({ type: "aside", text });
  }
  return { event: { ...event, message: { ...event.message, content: kept } }, note };
}

function keptBook(raw) {
  const sent = (Array.isArray(raw?.sent) ? raw.sent : []).filter((one) => Number.isInteger(one?.id));
  return { next: Math.max(Number(raw?.next) || 1, ...sent.map((one) => one.id + 1)), answered: Number(raw?.answered) || 0, sent };
}

export function makeMessages({ stored = null, keep = () => {}, emit = () => {}, now = Date.now, on = () => false, toAChat = false } = {}) {
  const book = keptBook(stored);
  const opening = () => ({ theirs: false, owes: false, told: null, worked: false, note: "", held: "", nudged: false, spoke: false, synthetic: false });
  let turn = opening();
  let latest = { id: 0, text: "" };
  const textAt = new Set();

  const standing = () => book.sent.filter((one) => !one.gone);
  const byId = (id) => standing().find((one) => one.id === Number(id)) || null;

  function save() {
    book.sent = book.sent.slice(-SENT_KEPT);
    keep({ next: book.next, answered: book.answered, sent: book.sent });
  }

  function unknown(id) {
    const last = standing().slice(-4).map((one) => `${one.id} "${oneLine(one.text)}"`);
    return `there is no message ${id} to change. ${last.length ? `Your last ones: ${last.join("; ")}` : "You have sent none yet"}`;
  }

  function settled(one, text) {
    latest = { id: one.id, text };
    Object.assign(turn, { owes: false, told: { id: one.id, text }, worked: false });
  }

  function send(text) {
    const one = { id: book.next, at: now(), text: oneLine(text) };
    book.next += 1;
    book.sent.push(one);
    save();
    emit(messageOf({ id: one.id }, text));
    settled(one, text);
    const waiting = standing().filter((held) => held.id > book.answered);
    const stacked = waiting.length > 1 ? ` They have not written since message ${waiting[0].id}, so ${waiting.length} messages wait for them. What belongs in one of those goes there, with edit.` : "";
    return `Message ${one.id} is with them.${stacked}`;
  }

  function reword(one, text) {
    Object.assign(one, { at: now(), text: oneLine(text) });
    save();
    emit(messageOf({ id: one.id, edits: true }, text));
    settled(one, text);
    return `Message ${one.id} now says that.${one.id <= book.answered ? " They wrote after it and may not look at it again: what they have to see goes in a new message." : ""}`;
  }

  function takeBack(one) {
    one.gone = true;
    save();
    emit(messageOf({ id: one.id, gone: true }, ""));
    if (turn.told?.id === one.id) Object.assign(turn, { told: null, owes: turn.theirs });
    return `Message ${one.id} is gone.`;
  }

  function tell({ text = "", edit = 0, delete: gone = 0 } = {}) {
    if (!on()) return { ok: false, error: "the person reads everything you write in this chat: write it as text, without this tool" };
    const words = wordsOf(text);
    const target = edit || gone ? byId(edit || gone) : null;
    if ((edit || gone) && !target) return { ok: false, error: unknown(edit || gone) };
    if (gone && !words) return { ok: true, text: takeBack(target) };
    if (!words) return { ok: false, error: "a message needs text" };
    if (target) return { ok: true, text: reword(target, words) };
    const last = standing().at(-1);
    if (last && last.id > book.answered && last.id === latest.id && words === latest.text) return { ok: false, error: `message ${last.id} already says that` };
    return { ok: true, text: send(words) };
  }

  function heard(text) {
    const said = String(text ?? "");
    if (!said.trim() || fromTheHive(said) || COMMAND.test(said)) return;
    Object.assign(turn, { theirs: true, owes: true, nudged: false });
    const last = book.next - 1;
    if (book.answered === last) return;
    book.answered = last;
    save();
  }

  function ofStream(event) {
    const { type, index, content_block: block } = event.event || {};
    if (type === "message_start") textAt.clear();
    if (type === "content_block_start" && block?.type === "text") textAt.add(index);
    return /^content_block_/.test(type || "") && textAt.has(index) ? null : event;
  }

  function ofModel(event) {
    turn.spoke = true;
    for (const block of blocksOf(event)) {
      if (block?.type === "tool_use") turn.worked = isSay(block) ? false : turn.worked || !NOT_WORK.test(block.name);
    }
    const read = notesIn(event);
    if (read.note) turn.note = read.note;
    return read.event;
  }

  function ofResult(event) {
    const { spoke, synthetic, owes, held, note } = turn;
    if (!spoke || synthetic || event.is_error || event.idle_compact || event.subtype !== "success") {
      turn = opening();
      return event;
    }
    const left = held || note;
    if (left && (owes || (toAChat && !turn.told))) send(left);
    const { told } = turn;
    turn = opening();
    return told ? { ...event, result: told.text } : { ...event, result: "", quiet: true };
  }

  function rewrite(event) {
    if (!event || !on() || event.told || event.replayed || event.parent_tool_use_id) return event;
    if (event.type === "stream_event") return ofStream(event);
    if (event.type === "result") return ofResult(event);
    if (event.type === "user") return event.subtype !== "say" && OURS.test(textIn(event)) ? null : event;
    if (event.type !== "assistant") return event;
    if (isPassingTrouble(event)) return notesIn(event).event;
    if (!isSynthetic(event)) return ofModel(event);
    turn.synthetic = true;
    return event;
  }

  function stopping({ last_assistant_message: last = "" } = {}) {
    if (!on() || turn.nudged) return "";
    const note = wordsOf(last) || turn.note;
    const why = turn.owes ? NOTHING_SENT
      : turn.theirs && turn.told && turn.worked ? stillTrue(turn.told.id, turn.told.text)
        : !turn.theirs && !turn.told && !toAChat && note.length >= LONG_NOTE ? NOTE_STAYED : "";
    if (!why) return "";
    turn.nudged = true;
    if (turn.owes) turn.held = note;
    return why;
  }

  return {
    tell, heard, rewrite, stopping,
    asked() { Object.assign(turn, { owes: false, worked: false }); },
  };
}

const isAsked = (entry) => entry.type === "user" && !!textIn(entry) && !blocksOf(entry).some((block) => block?.type === "tool_result");

const resultWords = (block) => (typeof block.content === "string" ? block.content : (Array.isArray(block.content) ? block.content : []).map((piece) => piece?.text || "").join("\n"));

function sayAnswers(entries) {
  const answers = new Map();
  for (const entry of entries) {
    for (const block of blocksOf(entry)) if (block?.type === "tool_result") answers.set(block.tool_use_id, block.is_error ? 0 : Number(NUMBERED.exec(resultWords(block))?.[1]) || 0);
  }
  return answers;
}

const whenOf = (entry) => (entry.timestamp ? { timestamp: entry.timestamp } : {});

function replayedTurn(entries, answers) {
  const theirs = entries.length > 0 && isAsked(entries[0]) && !fromTheHive(textIn(entries[0]));
  const out = [];
  let told = false;
  let lastNote = null;
  for (const entry of entries) {
    const passing = isPassingTrouble(entry);
    if (entry.type !== "assistant" || (isSynthetic(entry) && !passing)) { out.push(entry); continue; }
    const read = notesIn(entry);
    if (blocksOf(read.event).length) out.push(read.event);
    if (read.note && !passing) lastNote = { at: out.length - 1, text: read.note, when: whenOf(entry) };
    for (const block of blocksOf(entry).filter(isSay)) {
      const id = answers.get(block.id);
      const { text = "", edit = 0, delete: gone = 0 } = block.input || {};
      if (!id) continue;
      told = true;
      const words = wordsOf(text);
      out.push({ ...messageOf({ id, ...(edit ? { edits: true } : gone && !words ? { gone: true } : {}) }, words), ...whenOf(entry), replayed: true });
    }
  }
  if (theirs && !told && lastNote) out.splice(lastNote.at + 1, 0, { ...messageOf({ id: 0 }, lastNote.text), ...lastNote.when, replayed: true });
  return out;
}

export function asTheyStand(events) {
  const at = new Map();
  const out = [];
  for (const event of events) {
    const { id = 0, edits = false, gone = false } = event.told || {};
    const before = id ? at.get(id) : undefined;
    if (before !== undefined && (edits || gone)) out[before] = gone ? null : { ...out[before], message: event.message };
    else if (!gone) { if (id) at.set(id, out.length); out.push(event); }
  }
  return out.filter(Boolean);
}

export function asConversation(entries) {
  const first = entries.findIndex((entry) => entry.type === "assistant" && blocksOf(entry).some(isSay));
  if (first < 0) return entries;
  const answers = sayAnswers(entries);
  const opened = blocksOf(entries[first]).find((block) => isSay(block) && !block.input?.edit && !block.input?.delete);
  const alreadyTalking = (answers.get(opened?.id) || 0) > 1;
  const from = alreadyTalking ? 0 : Math.max(0, entries.slice(0, first).findLastIndex(isAsked));
  const out = entries.slice(0, from);
  let open = [];
  for (const entry of entries.slice(from)) {
    if (isAsked(entry) && open.length) { out.push(...replayedTurn(open, answers)); open = []; }
    open.push(entry);
  }
  return [...out, ...replayedTurn(open, answers)];
}
