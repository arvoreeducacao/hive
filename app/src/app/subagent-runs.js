import { oneLine, toolArg, toolFace, toolTitle } from "./tool-face.js";

const AGENT_CALL = /^(agent|task)$/i;
const ASYNC_LAUNCHED = /^Async agent launched successfully/;
const ENDED = /^(completed|failed|cancell?ed|killed|stopped|error|timed_out)$/i;
const FAILED = /^(failed|error|timed_out)$/i;
const STOPPED = /^(cancell?ed|killed|stopped)$/i;
const RUNS_KEPT = 80;
const ENTRIES_KEPT = 600;
const TEXT_KEPT = 20000;
const CHARS_KEPT = 2000000;

const SCREEN_TOOLS = {
  write_screen: "editing", write_part: "editing", read_screen: "reading",
  inspect_screen: "reading", screenshot: "checking", read_part: "reading"
};
const SCREEN_VERSION = /"version"\s*:\s*(\d+)/;

const watchers = new Set();

const whenOf = (e, ev) => Date.parse(ev?.ts || "") || e.at || Date.now();

const seqOf = (ev) => Number(ev?.seq) || 0;

const runsOf = (e) => (e.subRuns ||= new Map());

const subagentRun = (e, id) => e?.subRuns?.get(String(id || "")) || null;

const subagentRuns = (e) => [...(e?.subRuns?.values() || [])];

const isAgentCall = (block) => block?.type === "tool_use" && AGENT_CALL.test(String(block.name || ""));

function onSubagentChange(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

const entrySize = (entry) => (entry.kind === "text" ? entry.text.length : entry.arg.length + entry.title.length);

const runSize = (run) => run.prompt.length + run.result.length + run.entries.reduce((sum, entry) => sum + entrySize(entry), 0);

function keepWithinBudget(e, touched) {
  const runs = runsOf(e);
  touched.size = runSize(touched);
  let total = 0;
  for (const run of runs.values()) total += run.size ?? (run.size = runSize(run));
  for (const [id, run] of runs) {
    if (total <= CHARS_KEPT) return;
    if (run.state === "running" || run === touched) continue;
    total -= run.size;
    runs.delete(id);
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
  if (parts[0] !== "mcp" || !/screenbook/i.test(parts[1] || "")) return null;
  const verb = SCREEN_TOOLS[parts.slice(2).join("__")];
  if (!verb) return null;
  const inp = input && typeof input === "object" ? input : {};
  const id = String(inp.screen || inp.name || "").trim();
  if (!id) return null;
  const label = oneLine(inp.screen && inp.name ? inp.name : id).slice(0, 160);
  return { verb, product: oneLine(inp.product || "").slice(0, 60), id: id.slice(0, 160), label };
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
  run.endSeq = seqOf(ev);
  for (const entry of run.entries) if (entry.kind === "tool" && entry.state === "running") entry.state = state === "done" ? "done" : "cut";
  changed(e, run);
}

function pushEntry(run, entry) {
  run.entries.push(entry);
  if (run.entries.length > ENTRIES_KEPT) run.entries.splice(0, run.entries.length - ENTRIES_KEPT);
}

function noteChildAssistant(e, run, ev) {
  if (!run.model && ev.message?.model) run.model = String(ev.message.model);
  let moved = false;
  for (const block of ev.message?.content || []) {
    if (block.type === "text" && block.text.trim()) {
      pushEntry(run, { kind: "text", text: block.text.slice(0, TEXT_KEPT) });
      moved = true;
    } else if (block.type === "tool_use") {
      const face = toolFace(block.name);
      pushEntry(run, {
        kind: "tool", id: String(block.id), name: String(block.name || ""), glyph: face.glyph, face: face.kind,
        label: face.server ? `${face.server} ${face.label}` : face.label,
        arg: toolArg(block.name, block.input).slice(0, 300), title: toolTitle(block.name, block.input), state: "running",
        screen: screenOf(block.name, block.input)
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

const shownNow = (e, run) => run.state === "running" || (run.endSeq || 0) >= (e.subSaidSeq || 0);

const currentSubagents = (e) => subagentRuns(e).filter((run) => shownNow(e, run)).sort((a, b) => a.t0 - b.t0);

function noteSay(e, ev) {
  const seq = seqOf(ev);
  if (seq <= (e.subSaidSeq || 0)) return;
  const before = currentSubagents(e);
  e.subSaidSeq = seq;
  for (const run of before) if (!shownNow(e, run)) changed(e, run);
}

function noteSubagentEvent(e, ev) {
  if (!e || !ev) return;
  if (ev.type === "system") return noteTask(e, ev);
  if (ev.type === "user" && ev.subtype === "say" && !ev.parent_tool_use_id) return noteSay(e, ev);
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
  e.subSaidSeq = 0;
  e.subRunsRev = (e.subRunsRev || 0) + 1;
  for (const run of gone) changed(e, run);
}

const runLabel = (run) => run.title || run.type;

const lastWords = (run) => run.entries.findLast((one) => one.kind === "text")?.text || "";

export { currentSubagents, forgetSubagentRuns, isAgentCall, lastWords, noteSubagentEvent, onSubagentChange, runLabel, stopRunsOfAnEndedProcess, subagentRun, subagentRuns };
