import { oneLine } from "./tool-face.js";

const STEP_STATES = new Set(["completed", "in_progress", "pending"]);

function keepAgentTasks(e, block, seq) {
  const todos = block?.input?.todos;
  if (!e || !Array.isArray(todos)) return false;
  const at = Number(seq) || 0;
  if (e.agentTasks && at && at < e.agentTasks.seq) return false;
  e.agentTasks = { seq: at, todos };
  document.dispatchEvent(new CustomEvent("hive:agent-tasks", { detail: e.name }));
  return true;
}

function forgetAgentTasks(e) {
  if (e) e.agentTasks = null;
}

function stepOf(todo, at) {
  const state = STEP_STATES.has(todo?.status) ? todo.status : "pending";
  return { key: String(at), state, text: oneLine(todo?.content || todo?.activeForm || ""), doing: oneLine(todo?.activeForm || todo?.content || "") };
}

function agentTasksOf(e) {
  const steps = (e?.agentTasks?.todos || []).map(stepOf).filter((step) => step.text);
  if (!steps.length) return null;
  const done = steps.filter((step) => step.state === "completed").length;
  const running = steps.find((step) => step.state === "in_progress");
  const next = steps.find((step) => step.state === "pending");
  const current = running ? running.doing : next ? next.text : "";
  return { done, total: steps.length, current, steps };
}

export { agentTasksOf, forgetAgentTasks, keepAgentTasks };
