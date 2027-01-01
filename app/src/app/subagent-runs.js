import { stepWords } from "./cell-words.js";
import { oneLine, toolArg, toolFace, toolTitle, unwrapHiveCall } from "./tool-face.js";

const AGENT_CALL = /^(agent|task)$/i;
const ASYNC_LAUNCHED = /^Async agent launched successfully/;
const ENDED = /^(completed|failed|cancell?ed|killed|stopped|error|timed_out)$/i;
const FAILED = /^(failed|error|timed_out)$/i;
const STOPPED = /^(cancell?ed|killed|stopped)$/i;
const RUNS_KEPT = 80;
const ENTRIES_KEPT = 600;
const TEXT_KEPT = 20000;
const CHARS_KEPT = 2000000;
const ENTRIES_LET_GO = 100;
const DETAIL_KEPT = 6000;
const DETAIL_ROOM = 24000;
const DETAIL_PIECES = 400;
const DETAIL_DEPTH = 5;

const SCREEN_TOOLS = {
  screens_write_screen: "editing", screens_write_part: "editing", screens_read_screen: "reading",
  screens_read_part: "reading", screens_screenshot: "checking"
};
const SCREEN_VERSION = /"version"\s*:\s*(\d+)/;

const watchers = new Set();

const whenOf = (e, ev) => Date.parse(ev?.ts || "") || e.at || Date.now();

const runsOf = (e) => (e.subRuns ||= new Map());

const subagentRun = (e, id) => e?.subRuns?.get(String(id || "")) || null;

const subagentRuns = (e) => [...(e?.subRuns?.values() || [])];

const isAgentCall = (block) => block?.type === "tool_use" && AGENT_CALL.test(String(block.name || ""));

let shows = null;

const showRunsWith = (show) => { shows = show; };

const showsRun = (name, id) => !!shows?.(name, id);

function onSubagentChange(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

const entrySize = (entry) => (entry.kind === "text" ? entry.text.length : entry.arg.length + entry.title.length + (entry.room || 0));

const runSize = (run) => run.prompt.length + run.result.length + run.entries.reduce((sum, entry) => sum + entrySize(entry), 0);

function shorten(text, most) {
  if (text.length <= most) return text;
  const half = Math.floor(most / 2);
  return `${text.slice(0, half)}\n…\n${text.slice(text.length - half)}`;
}

function copied(value, left, depth) {
  if (typeof value === "string") {
    const text = shorten(value, Math.max(0, Math.min(DETAIL_KEPT, left.chars)));
    left.chars -= text.length;
    return text;
  }
  if (!value || typeof value !== "object") return value;
  const list = Array.isArray(value);
  const kept = [];
  for (const key of depth ? Object.keys(value).slice(0, left.pieces) : []) {
    if (left.pieces <= 0 || left.chars <= 0) break;
    left.pieces -= 1;
    left.chars -= key.length;
    kept.push([key, copied(value[key], left, depth - 1)]);
  }
  return list ? kept.map(([, one]) => one) : Object.fromEntries(kept);
}

function briefly(value) {
  const left = { chars: DETAIL_ROOM, pieces: DETAIL_PIECES };
  const kept = copied(value, left, DETAIL_DEPTH);
  return { kept, room: DETAIL_ROOM - left.chars };
}

function forgetDetails(run) {
  if (run.brief) return 0;
  run.brief = true;
  for (const entry of run.entries) Object.assign(entry, { input: undefined, content: undefined, room: 0 });
  const was = run.size;
  run.size = runSize(run);
  return was - run.size;
}

function keepWithinBudget(e, touched) {
  const runs = runsOf(e);
  touched.size = runSize(touched);
  let total = 0;
  for (const run of runs.values()) total += run.size ?? (run.size = runSize(run));
  const forgetRun = (run) => {
    runs.delete(run.id);
    return run.size;
  };
  for (const forget of [forgetDetails, forgetRun]) {
    for (const run of [...runs.values()]) {
      if (total <= CHARS_KEPT) return;
      if (run.state !== "running" && run !== touched) total -= forget(run);
    }
  }
}

function changed(e, run) {
  keepWithinBudget(e, run);
  run.rev = (run.rev || 0) + 1;
  e.subRunsRev = (e.subRunsRev || 0) + 1;
  for (const fn of watchers) fn(e, run);
}

function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.filter((b) => b?.type === "text").map((b) => b.text).join("\n");
}

function screenOf(name, input) {
  const parts = String(name || "").split("__");
  if (parts[0] !== "mcp" || !/drive/i.test(parts[1] || "")) return null;
  const verb = SCREEN_TOOLS[parts.slice(2).join("__")];
  if (!verb) return null;
  const inp = input && typeof input === "object" ? input : {};
  const id = String(inp.screen || inp.name || "").trim();
  if (!id) return null;
  const label = oneLine(inp.screen && inp.name ? inp.name : id).slice(0, 160);
  return { verb, id: id.slice(0, 160), label };
}

function picturesOf(content) {
  if (!Array.isArray(content)) return [];
  return content.filter((piece) => piece?.type === "image" && typeof piece.path === "string" && piece.path).map((piece) => piece.path);
}

function seeView(run, entry, block) {
  const path = picturesOf(block.content).at(-1);
  if (!path) return;
  const version = Number(SCREEN_VERSION.exec(textOf(block.content))?.[1]) || 0;
  run.view = { path, screen: entry.screen || null, version, tool: entry.label };
}

function startRun(e, block, ev) {
  const runs = runsOf(e);
  const id = String(block.id);
  if (runs.has(id)) return runs.get(id);
  const input = block.input && typeof block.input === "object" ? block.input : {};
  const run = {
    id,
    type: String(input.subagent_type || "general-purpose"),
    title: oneLine(input.description || "").slice(0, 200),
    prompt: String(input.prompt || "").slice(0, TEXT_KEPT),
    model: String(input.model || ""),
    t0: whenOf(e, ev),
    t1: 0,
    state: "running",
    background: input.run_in_background === true,
    task: "",
    entries: [],
    steps: 0,
    result: "",
    view: null,
    rev: 0
  };
  runs.set(id, run);
  while (runs.size > RUNS_KEPT) runs.delete(runs.keys().next().value);
  changed(e, run);
  return run;
}

function endRun(e, run, state, ev) {
  if (run.state !== "running") return;
  run.state = state;
  run.t1 = whenOf(e, ev);
  for (const entry of run.entries) if (entry.kind === "tool" && entry.state === "running") entry.state = state === "done" ? "done" : "cut";
  changed(e, run);
}

function pushEntry(run, entry) {
  run.entries.push(entry);
  if (entry.kind === "tool") run.steps += 1;
  if (run.entries.length > ENTRIES_KEPT) run.entries.splice(0, ENTRIES_LET_GO);
}

function noteChildAssistant(e, run, ev) {
  if (!run.model && ev.message?.model) run.model = String(ev.message.model);
  let moved = false;
  for (const block of ev.message?.content || []) {
    if (block.type === "text" && block.text.trim()) {
      pushEntry(run, { kind: "text", text: block.text.slice(0, TEXT_KEPT), at: whenOf(e, ev) });
      moved = true;
    } else if (block.type === "tool_use") {
      const shown = unwrapHiveCall(block);
      const face = toolFace(shown.name);
      const { kept: input, room } = briefly(shown.input && typeof shown.input === "object" ? shown.input : {});
      pushEntry(run, {
        kind: "tool", id: String(shown.id), name: String(shown.name || ""), glyph: face.glyph, face: face.kind,
        label: stepWords(shown.name, face),
        arg: toolArg(shown.name, shown.input).slice(0, 300), title: toolTitle(shown.name, shown.input), state: "running",
        at: whenOf(e, ev), done: 0, input, content: undefined, room,
        screen: screenOf(shown.name, shown.input)
      });
      moved = true;
    }
  }
  if (moved) changed(e, run);
}

function noteChildUser(e, run, ev) {
  let moved = false;
  for (const block of Array.isArray(ev.message?.content) ? ev.message.content : []) {
    if (block.type !== "tool_result") continue;
    const entry = run.entries.findLast((one) => one.kind === "tool" && one.id === String(block.tool_use_id));
    if (!entry) continue;
    entry.state = block.is_error ? "bad" : "done";
    entry.done = whenOf(e, ev);
    const { kept, room } = briefly(block.content);
    entry.content = kept;
    entry.room += room;
    if (!block.is_error) seeView(run, entry, block);
    moved = true;
  }
  if (moved) changed(e, run);
}

function noteRootCalls(e, ev) {
  for (const block of ev.message?.content || []) if (isAgentCall(block)) startRun(e, block, ev);
}

function noteRootResults(e, ev) {
  for (const block of Array.isArray(ev.message?.content) ? ev.message.content : []) {
    if (block.type !== "tool_result") continue;
    const run = subagentRun(e, block.tool_use_id);
    if (!run) continue;
    const text = textOf(block.content).trim();
    if (!block.is_error && ASYNC_LAUNCHED.test(text)) {
      run.background = true;
      changed(e, run);
      continue;
    }
    if (text) run.result = text.slice(0, TEXT_KEPT);
    endRun(e, run, block.is_error ? "failed" : "done", ev);
  }
}

function noteTask(e, ev) {
  if (ev.subtype === "task_started") {
    const run = subagentRun(e, ev.tool_use_id);
    if (run && ev.task_id && run.task !== String(ev.task_id)) {
      run.task = String(ev.task_id);
      changed(e, run);
    }
    return;
  }
  const status = ev.subtype === "task_notification" ? String(ev.status || "completed") : ev.subtype === "task_updated" ? String(ev.patch?.status || "") : "";
  if (!ENDED.test(status)) return;
  const run = subagentRun(e, ev.tool_use_id) || subagentRuns(e).find((one) => one.task && one.task === String(ev.task_id || ""));
  if (!run) return;
  endRun(e, run, FAILED.test(status) ? "failed" : STOPPED.test(status) ? "stopped" : "done", ev);
}

function noteSubagentEvent(e, ev) {
  if (!e || !ev) return;
  if (ev.type === "system") return noteTask(e, ev);
  const parent = ev.parent_tool_use_id ? String(ev.parent_tool_use_id) : "";
  if (parent) {
    const run = subagentRun(e, parent);
    if (!run) return;
    if (ev.type === "assistant") noteChildAssistant(e, run, ev);
    else if (ev.type === "user") noteChildUser(e, run, ev);
    return;
  }
  if (ev.type === "assistant") noteRootCalls(e, ev);
  else if (ev.type === "user") noteRootResults(e, ev);
}

function stopRunsOfAnEndedProcess(e, ev) {
  for (const run of subagentRuns(e)) if (run.state === "running") endRun(e, run, "stopped", ev);
}

function forgetSubagentRuns(e) {
  const gone = subagentRuns(e);
  e.subRuns = new Map();
  e.subRunsRev = (e.subRunsRev || 0) + 1;
  for (const run of gone) changed(e, run);
}

const runLabel = (run) => run.title || run.type;

const lastWords = (run) => run.entries.findLast((one) => one.kind === "text")?.text || "";

export { forgetSubagentRuns, isAgentCall, lastWords, noteSubagentEvent, onSubagentChange, runLabel, showRunsWith, showsRun, stopRunsOfAnEndedProcess, subagentRun, subagentRuns };
