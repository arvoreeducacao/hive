import { deriveTimelineRows } from "./timeline-rows.js";

const isSent = (b) => b.kind === "said" && b.told !== undefined;

const isNote = (b) => b.kind === "said";

const atOf = (b) => Number(b.at) || 0;

function placeOf(turn, at) {
  const after = turn.findIndex((b) => atOf(b) > at);
  return after < 0 ? turn.length : after;
}

function earlierNotes(b) {
  return (b.was || []).filter((one) => atOf(one)).map((one) => ({ key: one.key, kind: "said", parts: one.parts, at: one.at, streaming: false }));
}

function notesWhereTheyWereSaid(blocks) {
  const laid = [];
  let turn = [];
  for (const b of blocks) {
    if (b.kind === "bubble") {
      laid.push(...turn);
      turn = [];
    }
    if (isNote(b) && !isSent(b)) for (const note of earlierNotes(b)) turn.splice(placeOf(turn, atOf(note)), 0, note);
    turn.push(b);
  }
  return [...laid, ...turn];
}

const grouped = (b) => (b.kind === "tool" && b.keep && !b.subagent ? { ...b, keep: false } : b);

function stepOf(row) {
  return { kind: "step", key: `s:${row.key}`, parts: row.block.parts || [], at: row.block.at, streaming: !!row.block.streaming, ...(row.block.aside || isSent(row.block) ? { stays: true } : {}) };
}

const isNoteRow = (row) => row.kind === "block" && isNote(row.block);

function lastOfARun(rows) {
  return rows.filter((row, at) => !(row.kind === "step" && !row.stays && rows[at + 1]?.kind === "step"));
}

function workSteps(blocks, look, whole) {
  const theirs = whole ? blocks : blocks.filter((b) => !isSent(b));
  const rows = deriveTimelineRows(notesWhereTheyWereSaid(theirs).map(grouped), { ...look, tools: "all", plain: true, steps: true });
  const shown = rows.filter((row) => row.kind !== "turn-fold" && row.kind !== "working" && (whole || !(isNoteRow(row) && row.meta && !row.block.aside)));
  return lastOfARun(shown.map((row) => (isNoteRow(row) ? stepOf(row) : row)));
}

export { workSteps };
