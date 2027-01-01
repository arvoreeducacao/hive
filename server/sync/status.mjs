import { closeSync, openSync, readSync, statSync } from "node:fs";
import { EMPTY, afterEvent, doingOf } from "./doing.mjs";
import { doingSaid, limitSaid, plainSaid, sayIn } from "./doing-said.mjs";
import { isLimitNote, nextLimit, tookOver } from "../phone/limits.mjs";

export const TAIL_BYTES = 512 * 1024;
const QUESTION_CEILING = 300;
const LABEL_CEILING = 120;
const FINISH_CEILING = 2500;
const LAST_STEP_STAYS = 0;
const WORKS = new Set(["user", "assistant", "tool", "shot", "page"]);
const STOPS = new Set(["exit", "slept", "interrupted"]);

const cut = (text, ceiling) => {
  const one = String(text ?? "").replace(/\s+/g, " ").trim();
  return one.length > ceiling ? `${one.slice(0, ceiling - 1)}…` : one;
};

function questionOf(one) {
  const asked = Array.isArray(one.questions) ? one.questions : [];
  const first = asked[0] || {};
  const labels = (first.options || []).map((option) => String(option.label || "")).filter(Boolean);
  const text = String(first.question || first.header || "");
  const whole = text.length <= QUESTION_CEILING && labels.every((label) => label.length < LABEL_CEILING || (label.length === LABEL_CEILING && !label.endsWith("…")));
  return { id: one.id, text: whole ? text : cut(text, QUESTION_CEILING), options: labels.map((label) => cut(label, LABEL_CEILING)), answerable: asked.length === 1 && !first.multiSelect && whole };
}

export function nextStatus(before, one) {
  const at = Date.parse(one.ts) || before?.at || 0;
  if (one.type === "question") return { s: "needs", at, q: questionOf(one) };
  if (one.type === "question-closed") return before?.s === "needs" && before.q.id === one.id ? { s: "working", at } : before;
  if (one.type === "result") return { s: "done", at };
  if (tookOver(one)) return before?.s === "done" ? { s: "working", at } : before;
  if (isLimitNote(one)) return one.state === "out" ? { s: "done", at } : one.state === "back" ? { s: "working", at } : before;
  if (one.type === "note" && STOPS.has(one.subtype)) return before?.s === "done" ? before : { s: "asleep", at };
  if (!WORKS.has(one.type) || before?.s === "needs") return before;
  if (one.type === "user") return { s: "working", at };
  return before?.s === "working" ? before : { s: "working", at };
}

export const UNHEARD = Object.freeze({ status: null, doing: EMPTY, finish: null, limit: null });

export function hear(held, event, ones) {
  const heard = { ...held, status: ones.reduce(nextStatus, held.status), doing: afterEvent(held.doing, event), limit: ones.reduce((limit, one) => nextLimit(limit, one, Date.parse(one.ts) || 0), held.limit) };
  if (event.type !== "result") return heard;
  if (event.quiet || event.idle_compact) return { ...heard, status: { s: "done", at: held.finish?.at ?? heard.status.at } };
  return { ...heard, finish: { at: heard.status.at, line: heard.limit ? "" : plainSaid(String(event.result || "").slice(0, FINISH_CEILING)) } };
}

export function toldOf(heard, { language = "en", seenAt = 0, wall = null } = {}) {
  const told = stateOf(heard, { language, seenAt });
  return told && wall && told.s !== "asleep" ? { ...told, wall } : told;
}

function stateOf({ status, doing, finish, limit }, { language, seenAt }) {
  if (status?.s === "working") {
    const { plan, ...now } = doingOf(doing, LAST_STEP_STAYS);
    const line = doingSaid(now, sayIn(language));
    return { ...status, ...(line ? { line } : {}), ...(plan && plan.total > 1 && plan.done < plan.total ? { plan: { at: plan.done, of: plan.total } } : {}) };
  }
  if (status?.s !== "done") return status;
  const line = limit ? limitSaid(limit, language) : finish?.line;
  return { ...status, ...(line ? { line } : {}), ...(!finish || seenAt >= status.at ? { seen: true } : {}) };
}

export function heardOfTail(file, slim, bytes = TAIL_BYTES) {
  let fd;
  try {
    const size = statSync(file).size;
    const from = Math.max(0, size - bytes);
    const buffer = Buffer.alloc(size - from);
    fd = openSync(file, "r");
    readSync(fd, buffer, 0, buffer.length, from);
    let heard = UNHEARD;
    for (const line of buffer.toString("utf8").split("\n")) {
      if (!line.startsWith("{")) continue;
      try {
        const event = JSON.parse(line);
        heard = hear(heard, event, slim(event));
      } catch {}
    }
    return heard;
  } catch {
    return UNHEARD;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}
