import { phrase, st } from "./core.js";
import { lucide } from "./lucide.js";
import { ptAgo } from "./pod.js";
import { providerName, readyAgents } from "./providers.js";
import { chatChoices, conversationSay, hookLine, inSay, ROUTINE_AGENTS, routineShown, sameChat, scheduleSay, todayDate, TRIGGERS, WEEKDAYS, weekdaySay } from "./routines.js";
import { sentence } from "./sentence.js";

const REFUSALS = [
  [/^give the routine a name/, "Give the routine a name. The chat takes the same one."],
  [/^write what the chat/, "Write what the chat should do."],
  [/^the time reads/, "Write the time like 09:00."],
  [/^a cron line/, "A cron line has five parts: minute, hour, day, month and weekday."],
  [/^pick the day/, "Pick the day it runs."],
  [/^that time has passed/, "That time has passed. Pick one in the future."],
  [/^that routine is gone/, "This routine was removed."],
  [/did not take the message/, "The chat did not take the message."],
  [/fresh session/, "The chat could not start clean."],
  [/^a remote routine/, "On the server, a routine opens a new chat every time."]
];

const refusalSay = (raw) => { const known = REFUSALS.find(([shape]) => shape.test(String(raw || ""))); return known ? phrase(known[1]) : sentence(String(raw || "")); };

const insideSay = (text) => (/^[^\p{Lu}]*\p{Lu}\p{Lu}/u.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1)).replace(/\.$/, "");

const seatTitle = (name) => (st.data?.sessions || []).find((one) => one.name === name)?.title || name;

function lastRound(routine) {
  const run = (routine.runs || [])[0];
  if (!run) return { say: phrase("Never ran"), seat: "", seatSay: "", worry: false };
  const say = {
    ran: () => (run.kept ? phrase("Sent to the chat") : phrase("Opened a chat")),
    skipped: () => (run.why && !/^exit /.test(run.why) ? phrase("Skipped: {why}", { why: run.why }) : phrase("Skipped by the check")),
    missed: () => phrase("Missed: the Hive was closed"),
    failed: () => (run.why ? phrase("Failed: {why}", { why: insideSay(refusalSay(run.why)) }) : phrase("Failed"))
  }[run.outcome] || (() => phrase("Failed"));
  const closed = run.closed && run.outcome === "ran" ? phrase("with the Hive closed") : "";
  return { say: [say(), closed, ptAgo(run.at)].filter(Boolean).join(" · "), seat: run.outcome === "ran" ? run.seat || "" : "", seatSay: run.seat ? seatTitle(run.seat) : "", worry: run.outcome === "failed" || run.outcome === "missed" };
}

function sideRow(routine) {
  const worry = routine.enabled && (routine.runs || [])[0]?.outcome === "failed";
  const when = sentence(scheduleSay(routine));
  const said = !routine.enabled ? `${phrase("Turned off")} · ${when}` : worry ? `${phrase("Failed")} · ${when}` : when;
  return { key: routine.id, name: routine.name, said, off: !routine.enabled, worry, here: !(st.routineEdit && !st.routineEdit.id) && routine.id === st.routinePick };
}

function routinePage(routine, now) {
  const next = routine.enabled && routine.nextAt ? phrase("Next {when}", { when: inSay(routine.nextAt - now) }) : "";
  const keeps = sameChat(routine) && routine.seat;
  const last = lastRound(routine);
  return {
    kind: "routine", id: routine.id, title: routine.name, on: !!routine.enabled,
    facts: [sentence(scheduleSay(routine)), routine.enabled ? next : phrase("Turned off")].filter(Boolean).join(" · "),
    switchSay: routine.enabled ? phrase("Turn off") : phrase("Turn on"),
    mission: routine.prompt || "",
    rows: [
      { key: "last", say: phrase("Last round"), value: last.say, seat: last.seat, seatSay: last.seatSay, worry: last.worry },
      { key: "chat", say: phrase("Conversation"), value: sentence(conversationSay(routine)), seat: keeps ? routine.seat : "", seatSay: keeps ? seatTitle(routine.seat) : "" },
      { key: "where", say: phrase("Where it runs"), value: routine.where === "cloud" ? [phrase("Server"), routine.repo].filter(Boolean).join(" · ") : phrase("This computer") },
      { key: "agent", say: phrase("Agent"), value: providerName(routine.agent || "claude") },
      ...(routine.precheck ? [{ key: "check", say: phrase("Runs first"), code: routine.precheck, value: phrase("If this line fails, the round is skipped.") }] : []),
      ...(hookLine(routine) ? [{ key: "hook", say: phrase("Address to call"), code: hookLine(routine), value: phrase("The mission can quote what arrives: {{body.field}}, {{query.field}} and {{headers.name}}."), copy: phrase("Copy") }] : [])
    ]
  };
}

const optionOf = (key, say, picked) => ({ key, say, on: key === picked });

function formPage(edit) {
  const draft = edit.draft;
  const cloud = draft.where === "cloud";
  const same = sameChat(draft) && !cloud;
  const timed = ["once", "daily", "weekdays", "weekly"].includes(draft.trigger);
  return {
    kind: "form", id: edit.id, title: edit.id ? phrase("Edit routine") : phrase("New routine"), error: refusalSay(edit.error), saving: !!edit.saving,
    name: draft.name, prompt: draft.prompt, precheck: draft.precheck, repo: draft.repo,
    triggers: TRIGGERS.map((one) => optionOf(one, sentence(phrase(one === "once" ? "one time" : one)), draft.trigger)),
    weekday: draft.trigger === "weekly" ? WEEKDAYS.map((_, at) => optionOf(String(at), sentence(weekdaySay(at)), String(draft.weekday ?? 1))) : null,
    date: draft.trigger === "once" ? { value: draft.date || todayDate(), min: todayDate() } : null,
    time: timed ? draft.time : null,
    cron: draft.trigger === "cron" ? draft.cron : null,
    hook: draft.trigger === "webhook" && !hookLine({ ...draft, id: edit.id }) ? phrase("The address to call shows up after you save.") : "",
    places: st.data?.hasServer || cloud ? [optionOf("local", phrase("This computer"), cloud ? "cloud" : "local"), optionOf("cloud", phrase("Server"), cloud ? "cloud" : "local")] : null,
    cloud,
    chats: cloud ? null : [optionOf("new", phrase("A new chat every time"), same ? "same" : "new"), optionOf("same", phrase("Always the same chat"), same ? "same" : "new")],
    seats: same ? chatChoices(draft).map((one) => optionOf(one.name, sentence(one.title), draft.seat || "")) : null,
    contexts: same ? [optionOf("continue", phrase("Remember the earlier rounds"), draft.chat), optionOf("fresh", phrase("Start clean"), draft.chat)] : null,
    agents: ROUTINE_AGENTS.filter((one) => readyAgents(draft.agent).includes(one)).map((one) => optionOf(one, providerName(one), draft.agent))
  };
}

const PAGE_SAYS = {
  name: "Name", mission: "The mission", missionHint: "What to solve, and how to know it is done", when: "When", day: "Day", date: "Date", time: "Time", cron: "Cron line",
  chat: "Conversation", which: "Which chat", context: "What the chat remembers", where: "Where it runs", repo: "Repository", agent: "Agent",
  check: "Runs first", checkHint: "A command. If it fails, the round is skipped.", save: "Save", cancel: "Cancel", run: "Run now", edit: "Edit", remove: "Remove",
  search: "Search a routine", create: "New routine", copied: "Copied", close: "Close"
};

function routinesPageModel() {
  const list = st.routines || [];
  const now = st.routinesNow || Date.now();
  const shown = routineShown();
  if (!shown.some((one) => one.id === st.routinePick)) st.routinePick = shown[0]?.id || "";
  const picked = shown.find((one) => one.id === st.routinePick);
  const edit = st.routineEdit;
  const lost = !st.routines && st.routineTrouble ? { title: phrase("The routines did not load"), said: "", again: phrase("Try again") } : null;
  const service = st.routineService?.supported ? { on: !!st.routineService.on, title: phrase("Run with the Hive closed"), said: phrase("Starts with the computer, so a routine is not missed.") } : null;
  return {
    cell: true, title: phrase("Routines"), says: Object.fromEntries(Object.entries(PAGE_SAYS).map(([key, say]) => [key, phrase(say)])),
    icons: { x: lucide("x") },
    waiting: !st.routines && !lost ? phrase("Loading the routines") : "",
    lost, query: st.routineQuery, some: list.length > 0, creating: !!edit && !edit.id,
    told: st.routines && st.routineTrouble ? sentence(st.routineTrouble) : "",
    rows: shown.map(sideRow), nothing: list.length && !shown.length ? phrase("No routine by that name.") : "",
    empty: st.routines && !list.length ? { title: phrase("No routine yet"), said: phrase("A routine opens a chat by itself at the time you pick, always with the same mission."), go: phrase("New routine") } : null,
    page: edit ? formPage(edit) : picked ? routinePage(picked, now) : null,
    service, closedNote: !service && list.length ? phrase("A routine runs only while the Hive is open on this computer.") : ""
  };
}

export { refusalSay, routinesPageModel };
