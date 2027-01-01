import { svConvLine, svConvSaid, svConvSay, svConvSeed, svConvTool, svConvToolLanded } from "./conversation-model.js";
import { phrase } from "./core.js";
import { lastWords } from "./subagent-runs.js";
import { deriveTimelineRows } from "./timeline-rows.js";

const talks = new WeakMap();

const NONE = new Set();

const EVERY = { has: () => true, size: 0 };

function talkOf(e, run) {
  const held = talks.get(run);
  if (held && held.brief === !!run.brief) return held;
  const talk = { name: e.name, where: e.where, tag: `sub-${run.id}`, at: run.t0, conv: svConvSeed(), tools: new Map(), heard: new Map(), ended: false, brief: !!run.brief, keepsEveryLine: true };
  if (run.prompt) svConvLine(talk, "sv-user", run.prompt);
  talks.set(run, talk);
  return talk;
}

function begins(talk, entry) {
  talk.at = entry.at || talk.at;
  if (entry.kind === "text") {
    return { state: "said", block: svConvSaid(talk, entry.text) };
  }
  const card = svConvTool(talk, { id: entry.id, name: entry.name, input: entry.input || {} }, false);
  if (!entry.input) Object.assign(card, { arg: entry.arg, title: entry.title });
  Object.assign(card, { keep: false, subagent: null });
  return { state: "running", block: card };
}

function letsGo(talk, run) {
  const gone = new Set();
  for (const [entry, { block }] of talk.heard) {
    if (entry === run.entries[0]) break;
    talk.heard.delete(entry);
    talk.tools.delete(entry.id);
    gone.add(block);
  }
  if (gone.size) talk.conv.blocks = talk.conv.blocks.filter((block) => !gone.has(block));
}

function lands(talk, entry) {
  const card = talk.tools.get(entry.id);
  talk.at = entry.done || talk.at;
  if (entry.state === "cut") card.running = false;
  else svConvToolLanded(talk, { tool_use_id: entry.id, content: entry.content || "", is_error: entry.state === "bad" }, false);
  Object.assign(card, { keep: false, whole: true });
}

function ends(talk, run) {
  talk.ended = true;
  talk.at = run.t1 || talk.at;
  const answer = run.result.trim();
  if (answer && answer !== lastWords(run).trim()) svConvSaid(talk, run.result);
}

function catchUp(talk, run) {
  letsGo(talk, run);
  for (const entry of run.entries) {
    let line = talk.heard.get(entry);
    if (!line) {
      line = begins(talk, entry);
      talk.heard.set(entry, line);
    }
    if (entry.kind === "tool" && line.state !== entry.state) {
      lands(talk, entry);
      line.state = entry.state;
    }
  }
  if (run.state !== "running" && !talk.ended) ends(talk, run);
}

function stepsSay(run) {
  const n = run.steps;
  return n === 1 ? phrase("1 step") : phrase("{n} steps", { n });
}

function subagentRows(e, run, { steps = false, expanded = NONE, users = NONE } = {}) {
  const talk = talkOf(e, run);
  catchUp(talk, run);
  const live = run.state === "running";
  const look = {
    say: phrase, keepsSaid: false, busy: live, waiting: false, since: run.t0, thinking: "", tools: "all", plain: true,
    steers: NONE, unreadSteers: NONE, autoSteers: new Map(), turnFiles: null, status: [],
    unfolded: steps ? EVERY : NONE, expanded, users
  };
  return deriveTimelineRows(talk.conv.blocks.map(svConvSay), look)
    .filter((row) => row.kind !== "working" && !row.hidden)
    .map((row) => (row.kind === "turn-fold" ? { ...row, label: `${row.label} · ${stepsSay(run)}` } : row));
}

export { subagentRows };
