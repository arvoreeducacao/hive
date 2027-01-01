import { readMissedCall } from "./calls.mjs";
import { saidAt } from "./turns.mjs";

const WOKEN = [
  /^\[hive\] You were parked and the hive woke you[^]*so end with what they need to know\.\s*$/,
  /^\[hive\] A pull request this chat watches changed, so the hive woke you[^]*pull_request_update with watch false stops it\.\s*$/
];

export const isWakeUp = (value) => value?.type === "user" && !value.from && (WOKEN.some((note) => note.test(String(value.text || ""))) || !!readMissedCall(value.text));

const BETWEEN = new Set(["fold", "steps", "end"]);
const STAYS_FROM = 320;
const startOfDay = (at) => new Date(at).setHours(0, 0, 0, 0);
const offersCopy = (node) => node.side === "chat" && node.row.value?.type !== "page";

const saidByChat = (node) => (node.kind === "row" && node.row.lane === "events" && !node.row.locked && node.row.value?.type === "assistant" ? node.row.value : null);
const takesBack = (node) => node.kind === "row" && node.row.value?.type === "note" && node.row.value.subtype === "unsaid";

function numberedIn(nodes) {
  const first = new Map();
  const latest = new Map();
  const folded = new Set();
  for (const node of nodes) {
    if (takesBack(node) && node.row.value.told) {
      folded.add(node);
      if (first.has(node.row.value.told)) folded.add(first.get(node.row.value.told));
      continue;
    }
    const id = saidByChat(node)?.told;
    if (!id) continue;
    if (!first.has(id)) { first.set(id, node); continue; }
    folded.add(node);
    latest.set(first.get(id), node);
  }
  return { latest, folded };
}

function asItReads(node, now) {
  if (!now) return node;
  const { row } = node;
  return { ...node, key: `${node.key}-${now.row.seq}`, edited: true, row: { ...now.row, at: row.at, value: { ...now.row.value, ts: row.value.ts } } };
}

export function rewrittenIn(nodes, sideOf) {
  const gone = new Set();
  const edited = new Set();
  let sealed = null;
  let line = null;
  let reached = false;
  let worked = false;
  const forget = () => { sealed = null; line = null; reached = false; worked = false; };
  for (const node of nodes) {
    if (node.kind === "end") { sealed = line || sealed; line = null; reached = false; worked = false; continue; }
    if (node.kind === "steps") { worked = true; continue; }
    if (takesBack(node)) {
      if (node.row.value.told) continue;
      if (line || sealed) gone.add(line || sealed);
      if (line) line = null;
      else sealed = null;
      continue;
    }
    const value = saidByChat(node);
    if (value?.told) { forget(); continue; }
    if (!value) {
      if (node.kind === "row" && ["me", "ask"].includes(sideOf(node))) forget();
      else if (node.closed) forget();
      continue;
    }
    const passing = !!line && worked && !saidByChat(line).pictures?.length && String(saidByChat(line).text || "").length < STAYS_FROM;
    if (line && !passing) { sealed = line; reached = false; }
    const before = value.edits && !reached ? sealed : null;
    for (const one of [passing ? line : null, before]) if (one) { gone.add(one); edited.add(node); }
    if (before) { sealed = null; reached = true; }
    line = node;
    worked = false;
  }
  return { gone, edited };
}

export function talkNodes(nodes, { sideOf, now = Date.now() }) {
  const out = [];
  const { latest, folded } = numberedIn(nodes);
  const { gone, edited } = rewrittenIn(nodes, sideOf);
  for (const node of nodes) {
    if (BETWEEN.has(node.kind) || folded.has(node) || gone.has(node) || takesBack(node)) continue;
    if (node.kind === "live") { out.push({ key: "work-live", kind: "work", from: node.from }); continue; }
    const side = sideOf(node);
    if (side === "work") continue;
    const shown = asItReads(node, latest.get(node));
    out.push({ ...shown, side, key: node.closed ? `${node.key}-closed` : shown.key, ...(edited.has(node) ? { edited: true } : {}) });
    const said = node.closed && node.answer?.value.said;
    if (said) out.push({ key: `${node.key}-answer`, kind: "answer", side: "me", text: said, row: node.answer });
  }
  return withDays(out, now);
}

function withDays(nodes, now) {
  const out = [];
  let day = startOfDay(now);
  let first = true;
  let before = null;
  for (const node of nodes) {
    const at = node.row ? saidAt(node.row) : 0;
    const its = at ? startOfDay(at) : 0;
    if (its && (first ? its !== day : its > day)) {
      out.push({ key: `day-${its}`, kind: "day", at });
      before = null;
    }
    if (its) { day = first ? its : Math.max(day, its); first = false; }
    if (node.kind !== "work") {
      node.near = !!before && before.side === node.side;
      before = node;
    }
    out.push(node);
  }
  const last = out.findLast((one) => one.kind === "row" && offersCopy(one));
  if (last) last.latest = true;
  return out;
}
