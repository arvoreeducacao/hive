import { existsSync } from "node:fs";
import { humanWindow, isHumanTurn, slimEvent, tailWindow, trimForPhone } from "../bridge.mjs";
import { countsAs, linesBackwardAt, parsed, seqOf } from "../events-tail.mjs";
import { DESK_TAIL_TURNS, EARLIER_TURNS, PHONE_TAIL } from "../sessions.mjs";

function enough(want, tally) {
  if (!want) return false;
  if (want.humanTurns) return tally.humans >= want.humanTurns;
  return tally.results >= want.results && tally.earliestResultAt >= want.floor && tally.weight >= want.weight;
}

export function walkWholeFile(file, { from = 0, before = 0, want = null, chunkBytes } = {}) {
  const kept = [];
  const tally = { humans: 0, results: 0, weight: 0, earliestResultAt: -1 };
  const totals = { rows: 0, humans: 0, results: 0 };
  let seq = 0;
  let collecting = true;
  for (const [line] of linesBackwardAt(file, chunkBytes)) {
    if (!line.trim()) continue;
    const at = seqOf(line);
    if (at !== null) seq = Math.max(seq, at);
    if (from > 0 && at !== null && at <= from) break;
    if (before > 0 && at !== null && at >= before) continue;
    if (collecting) {
      const event = parsed(line);
      if (!event) continue;
      if (event.type === "stream_event") continue;
      const human = isHumanTurn(event);
      const result = event.type === "result";
      totals.rows += 1;
      if (human) totals.humans += 1;
      if (result) totals.results += 1;
      if (human) tally.humans += 1;
      if (result) {
        tally.results += 1;
        tally.earliestResultAt = kept.length;
      }
      tally.weight += line.length + 1;
      kept.push({ line, event });
      if (enough(want, tally)) collecting = false;
      continue;
    }
    const seen = countsAs(line);
    if (!seen.row) continue;
    totals.rows += 1;
    if (seen.human) totals.humans += 1;
    if (seen.result) totals.results += 1;
  }
  kept.reverse();
  return { rows: kept, seq, totals, whole: collecting };
}

export function wholeFileHistory(file, from = 0, { window = "all", turns = 0, before = 0, chunkBytes } = {}) {
  if (!existsSync(file)) return { events: [], seq: 0 };
  const want = before > 0 ? { humanTurns: (turns || EARLIER_TURNS) + 1 }
    : !from && window === "tail" ? { results: PHONE_TAIL.turns + 1, floor: PHONE_TAIL.floor, weight: PHONE_TAIL.ceiling }
    : !from && window === "turns" ? { humanTurns: (turns || DESK_TAIL_TURNS) + 1 }
    : null;
  const read = walkWholeFile(file, { from, before, want, chunkBytes });
  const rows = read.rows.map(({ line, event }) => {
    const slim = slimEvent(event);
    return { line, event, slim: window === "tail" ? trimForPhone(slim) : slim };
  });
  const cut = before > 0 ? humanWindow(rows, turns || EARLIER_TURNS)
    : !from && window === "tail" ? tailWindow(rows, PHONE_TAIL)
    : !from && window === "turns" ? humanWindow(rows, turns || DESK_TAIL_TURNS)
    : { start: 0 };
  if (cut.total !== undefined && !read.whole) cut.total = window === "tail" && !before ? read.totals.results : read.totals.humans;
  const more = cut.start > 0 && (cut.total === 0 || cut.shown < cut.total);
  const events = [];
  if (more && !before) {
    events.push({
      type: "driver", subtype: "windowed",
      turns: cut.shown, turnsTotal: cut.total,
      events: rows.length - cut.start, eventsTotal: read.totals.rows
    });
  }
  for (let at = cut.start; at < rows.length; at++) events.push(rows[at].slim ?? rows[at].event);
  return { events, seq: read.seq, earlier: more, first: rows[cut.start]?.event?.seq ?? 0 };
}
