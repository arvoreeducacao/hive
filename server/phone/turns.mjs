import { callsIn } from "./calls.mjs";
import { isLimitNote, isSpent, limitOf, tookOver } from "./limits.mjs";
import { isAsleep } from "./models.mjs";
import { sameTrouble } from "./trouble.mjs";

const UNSEEN = new Set(["system", "commands", "question-closed", "intent-done"]);
const ASKING = new Set(["AskUserQuestion"]);
const KIND_OF_TOOL = new Map([
  ["Bash", "run"], ["shell", "run"], ["exec_command", "run"], ["BashOutput", "run"],
  ["Read", "read"], ["NotebookRead", "read"],
  ["Edit", "edit"], ["Write", "edit"], ["MultiEdit", "edit"], ["NotebookEdit", "edit"], ["apply_patch", "edit"],
  ["Grep", "search"], ["Glob", "search"], ["WebSearch", "search"],
  ["Agent", "agent"], ["Task", "agent"]
]);

export const saidAt = (row) => Date.parse(row?.value?.ts || "") || row?.at || 0;

export const kindOfTool = (name) => KIND_OF_TOOL.get(name) || "other";

export const plainTool = (name) => String(name || "").replace(/^mcp__.+?__/, "").replace(/_/g, " ").trim();

export function countSteps(items) {
  const counts = new Map();
  for (const one of items) {
    const kind = kindOfTool(one.name);
    counts.set(kind, (counts.get(kind) || 0) + 1);
  }
  return [...counts].map(([kind, n]) => ({ kind, n })).sort((a, b) => b.n - a.n);
}

const isSaid = (node) => node.kind === "row" && node.row.lane === "events" && node.row.value?.type === "assistant";
const isMine = (row) => (row.lane === "events" ? !row.locked && row.value?.type === "user" : row.intent?.type === "say");

function closeTurn(turn, result) {
  const foldable = turn.nodes.filter((node) => node.kind === "steps" || isSaid(node));
  const last = turn.nodes.filter(isSaid).at(-1);
  if (last) last.ending = { cost: result?.value.cost || 0 };
  const away = foldable.slice(0, last ? foldable.indexOf(last) : foldable.length);
  if (!away.length) return turn.nodes;
  const key = `fold-${away[0].key}`;
  for (const node of away) node.fold = key;
  const ms = Math.max(0, saidAt(result) - turn.from);
  const nodes = [];
  for (const node of turn.nodes) {
    if (node === away[0]) nodes.push({ key, kind: "fold", ms });
    nodes.push(node);
  }
  return nodes;
}

const beginningOf = ({ more, gapBefore }) => (more ? [{ key: "earlier", kind: "earlier" }] : gapBefore ? [{ key: "gap", kind: "gap" }] : []);

const nameOfIntent = (one) => `${one.by}:${one.seq}`;

function askedAgain(rows) {
  return new Set(rows.filter((one) => one.lane === "intents" && one.intent?.again).map((one) => `${one.by}:${one.intent.again}`));
}

function saysRefused(rows) {
  const why = new Map(rows.filter((one) => one.value?.type === "intent-done" && one.value.ok === false).map((one) => [one.value.n, one.value.error || ""]));
  return new Map(rows.filter((one) => one.lane === "intents" && one.intent?.type === "say" && why.has(one.n)).map((one) => [one.n, why.get(one.n)]));
}

const ordersIn = (rows) => new Set(rows.filter((one) => one.lane === "intents" && one.intent?.type === "control").map((one) => one.n));

function dropTheErrorSaid(turn, error) {
  const last = turn.nodes.at(-1);
  if (last && isSaid(last) && sameTrouble(last.row.value.text, error)) turn.nodes.pop();
}

export function threadNodes(rows, { gapBefore = false, more = false, working = false, ends = false, now = Date.now() } = {}) {
  const answered = new Map(rows.filter((one) => one.value?.type === "question-closed").map((one) => [one.value.id, one]));
  const answeredHere = new Set(rows.filter((one) => one.intent?.type === "answer").map((one) => one.intent.id));
  const replaced = askedAgain(rows);
  const refused = saysRefused(rows);
  const orders = ordersIn(rows);
  const calls = callsIn(rows);
  const nodes = beginningOf({ more, gapBefore });
  let turn = { from: 0, nodes: [] };
  let steps = null;
  for (const row of rows) {
    const type = row.lane === "events" && !row.locked ? row.value?.type : "";
    if (row.lane === "intents" && (row.landed || ["control", "call"].includes(row.intent?.type) || calls.has(row.intent?.call) || replaced.has(nameOfIntent(row)))) continue;
    if (type === "tool" && ASKING.has(row.value.name)) continue;
    if (type === "assistant" && isSpent(row.value)) continue;
    if (isLimitNote(row.value) || tookOver(row.value)) continue;
    if (type === "tool") {
      if (!turn.from) turn.from = saidAt(row);
      if (!steps) { steps = { key: `steps-${row.seq}`, kind: "steps", items: [] }; turn.nodes.push(steps); }
      steps.items.push(row.value);
      continue;
    }
    if (type === "shot" && row.value.gone) {
      if (!turn.lost) turn.nodes.push((turn.lost = { key: `lost-${row.seq}`, kind: "lost", n: 0, why: row.value.gone }));
      turn.lost.n += 1;
      continue;
    }
    if (type === "result") {
      steps = null;
      const broke = !!row.value.error && !isSpent(row.value);
      if (broke) dropTheErrorSaid(turn, row.value.error);
      nodes.push(...closeTurn(turn, row));
      if (ends) nodes.push({ key: `end-${row.seq}`, kind: "end" });
      if (broke) nodes.push({ key: `e-${row.seq}`, kind: "failed", error: row.value.error });
      turn = { from: 0, nodes: [] };
      continue;
    }
    if (type === "intent-done" && row.value.ok === false) {
      if (refused.has(row.value.n) || orders.has(row.value.n) || isAsleep(row.value.error)) continue;
      steps = null;
      turn.nodes.push({ key: `e-${row.seq}`, kind: "refused", error: row.value.error });
      continue;
    }
    if (UNSEEN.has(type)) continue;
    if (calls.has(row.inCall)) {
      steps = null;
      if (!turn.asked) Object.assign(turn, { from: saidAt(row), asked: true });
      continue;
    }
    steps = null;
    if (!turn.from || (isMine(row) && !turn.asked)) turn.from = saidAt(row);
    if (isMine(row)) turn.asked = true;
    turn.nodes.push({ key: row.lane === "intents" ? `i-${row.by}-${row.seq}` : `e-${row.seq}`, kind: "row", row, closed: answered.has(row.value?.id), answer: answeredHere.has(row.value?.id) ? null : answered.get(row.value?.id) || null, ...(row.lane === "intents" && refused.has(row.n) ? { refused: refused.get(row.n) } : {}), ...(type === "call" ? { call: calls.get(row.value.id) } : {}) });
  }
  nodes.push(...turn.nodes);
  if (working) {
    if (steps) steps.live = true;
    nodes.push({ key: "live", kind: "live", from: turn.from });
  }
  const limit = working ? null : limitOf(rows.filter((one) => one.lane === "events"), { at: saidAt, now });
  if (limit) nodes.push({ key: "limit", kind: "limit", limit });
  const end = nodes.at(-1);
  if (end?.kind === "failed") end.last = true;
  return nodes;
}

export function answersOf(questions, picked) {
  const answers = {};
  for (const [at, q] of questions.entries()) {
    const chosen = [...(picked[at] || [])];
    if (!chosen.length) return null;
    answers[q.question] = q.multiSelect ? chosen : chosen[0];
  }
  return answers;
}
