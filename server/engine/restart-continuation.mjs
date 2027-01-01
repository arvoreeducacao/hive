import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const CONTINUE_ENV = "HIVE_CONTINUE_AFTER_RESTART";
export const RESTART_RECOVERIES_MAX = 3;

const TURN_OPENERS = new Set(["dispatched", "said_now", "resaid"]);
const TURN_CLOSERS = new Set(["interrupted", "force_stopped"]);
const QUESTION_SETTLED = new Set(["question_answered", "question_dismissed", "question_failed"]);

export const continueWanted = (env = process.env) => env?.[CONTINUE_ENV] !== "0";

export function cutWork(tail) {
  let open = false;
  let asking = false;
  let tasks = [];
  for (const line of String(tail || "").split("\n")) {
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (!event || typeof event !== "object") continue;
    if (event.type === "user" && event.subtype === "say" && !event.consumed) open = true;
    else if (event.type === "result") { open = false; asking = false; }
    else if (event.type === "assistant" || (event.type === "user" && event.subtype !== "say")) open = true;
    else if (event.type === "driver" && TURN_OPENERS.has(event.subtype)) open = true;
    else if (event.type === "driver" && TURN_CLOSERS.has(event.subtype)) open = false;
    else if (event.type === "driver" && event.subtype === "question") asking = true;
    else if (event.type === "driver" && QUESTION_SETTLED.has(event.subtype)) asking = false;
    if (event.subtype === "background_tasks_changed") {
      tasks = (Array.isArray(event.tasks) ? event.tasks : []).filter((task) => task && !task.ambient && task.task_id).map((task) => String(task.description || task.task_type || "background task"));
    }
  }
  return { cut: open && !asking, waiting: !open ? tasks : [], asking };
}

export function shelved(marks, name, now = Date.now()) {
  const mark = marks?.[name];
  if (!mark) return false;
  return !!mark.settledAt || Number(mark.snoozeUntil) > now;
}

export async function shelvedIn(base, name) {
  try { return shelved(JSON.parse(await readFile(join(base, "inbox-marks.json"), "utf8"))?.marks, name); } catch { return false; }
}

export const endsOnlyATaskNote = (message) => message?.type === "result" && message.origin?.kind === "task-notification" && message.num_turns === 0;

export function restartText(work) {
  if (work.cut) return "The Hive restarted while this chat was working, and the turn was cut off. Continue where you left off: check what is already done before repeating any step.";
  return `The Hive restarted while this chat was waiting on background work, and that work stopped: ${work.waiting.join("; ")}. Check what it finished and carry on.`;
}

export function restartPlan({ work, resumed, wanted, shelvedNow, tries, resumeAtLimitReset = false }) {
  if (!resumed || !wanted || shelvedNow || resumeAtLimitReset) return { act: "none" };
  if (!work.cut && !work.waiting.length) return { act: "none" };
  if (tries >= RESTART_RECOVERIES_MAX) return { act: "give-up", tries };
  return { act: "continue", reason: work.cut ? "cut" : "waiting", tasks: work.waiting, text: restartText(work), tries: tries + 1 };
}
