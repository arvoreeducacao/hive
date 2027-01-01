import { fill } from "./words.mjs";

const INTENT_FRESH_MS = 10 * 60 * 1000;
const ECHO_SLACK_MS = 2000;
const CUT_MARK = "…";
const PICTURES_AT_THE_END = /(?:(?:^|\s+)(?:\/\S+celular-\d+(?:-\d+)?\.\w+|\[Image #\d+\]))+$/;
const QUIET_NOTES = new Set(["todo", "started", "slept", "woke"]);
const flat = (text) => String(text ?? "").trim().replace(/\s+/g, " ");

export const withoutShots = (text) => String(text ?? "").replace(PICTURES_AT_THE_END, "");

export function sameText(echo, said) {
  const heard = flat(withoutShots(echo));
  const sent = flat(said);
  if (heard === sent) return true;
  return heard.endsWith(CUT_MARK) && heard.length > 200 && sent.startsWith(heard.slice(0, -1));
}

export const blobAttachmentId = (blob) => `blob-${blob}`;
const extensionOf = (mime) => mime.split("/")[1]?.replace("jpeg", "jpg") ?? "png";
const pictureOf = (blob, mime, name) => ({
  type: "image",
  id: blobAttachmentId(blob),
  name: name && name.trim().length > 0 ? name.trim().slice(0, 255) : `picture.${extensionOf(mime)}`,
  mimeType: mime,
  sizeBytes: 0
});

export const picturesOf = (intent) => [
  ...(Array.isArray(intent?.images) ? intent.images : []),
  ...(intent?.image?.id ? [intent.image] : [])
].filter((one) => typeof one?.id === "string");
const messageIdOf = (seatId, intent) => typeof intent.intent?.messageId === "string" ? intent.intent.messageId : `intent-${seatId}-${intent.by.replace(/[^a-z0-9]/gi, "").slice(0, 16)}-${intent.seq}`;
function toolItem(name, target) {
  const detail = target.trim();
  if (name === "Bash") return { type: "command_execution", input: detail || name };
  if ((name === "Edit" || name === "Write" || name === "NotebookEdit") && detail) {
    return { type: "file_change", fileName: detail };
  }
  if (name === "Grep" || name === "Glob") {
    return { type: "file_search", ...(detail ? { pattern: detail } : {}) };
  }
  if (name === "WebSearch") {
    return { type: "web_search", ...(detail ? { patterns: [detail] } : {}) };
  }
  return {
    type: "dynamic_tool",
    toolName: name || "tool",
    input: detail ? { target: detail } : {}
  };
}

export const questionId = (index) => `q${index}`;
const questionsOf = (value, say) => (Array.isArray(value.questions) ? value.questions : []).map((one, index) => ({
  id: questionId(index),
  header: flat(one.header) || say("Question"),
  question: String(one.question ?? "").trim() || say("Question"),
  options: (Array.isArray(one.options) ? one.options : []).filter((option) => flat(option.label).length > 0).map((option) => ({
    label: String(option.label).trim(),
    description: flat(option.description) || String(option.label).trim()
  })),
  multiSelect: one.multiSelect === true,
  allowCustomAnswer: true
}));
function mergeEntries(input, phrase) {
  const events = input.events.toSorted((left, right) => left.seq - right.seq);
  const outcomes = new Map();
  for (const event of events) {
    if (event.value?.type === "intent-done") outcomes.set(event.value.n, event.value);
  }
  const landed = new Map();
  const waiting = [];
  const said = input.intents.filter((one) => one.intent?.type === "say" && !one.locked);
  for (const intent of said) {
    const echo = events.find(
      (event) => event.value?.type === "user" && !event.value.from && !landed.has(event.seq) && (event.at ?? 0) >= (intent.at ?? 0) - ECHO_SLACK_MS && sameText(event.value.text, intent.intent.text)
    );
    if (echo === undefined) waiting.push(intent);
    else landed.set(echo.seq, intent);
  }
  const firstSaid = events.find((event) => event.value?.type === "user");
  const birthEcho = input.birth !== undefined && firstSaid !== undefined && sameText(firstSaid.value.text, input.birth.prompt) ? firstSaid.seq : null;
  const entries = events.map((event) => {
    const intent = landed.get(event.seq) ?? null;
    return {
      ordinal: event.seq * 10,
      at: Date.parse(event.value?.ts) || event.at || 0,
      key: `${input.seatId}-${event.seq}`,
      value: event.value ?? {},
      locked: event.locked === true,
      messageId: event.seq === birthEcho ? input.birth.messageId : intent === null ? `message-${input.seatId}-${event.seq}` : messageIdOf(input.seatId, intent),
      landed: intent,
      refused: "",
      fromPhone: false
    };
  });
  const slots = new Map();
  for (const intent of waiting) {
    const before = events.findLast((event) => (event.at ?? 0) <= (intent.at ?? 0));
    const base = (before?.seq ?? (events[0]?.seq ?? 1) - 1) * 10;
    const slot = Math.min((slots.get(base) ?? 0) + 1, 9);
    slots.set(base, slot);
    const outcome = intent.n === undefined ? undefined : outcomes.get(intent.n);
    const stale = outcome === undefined && input.now - (intent.at ?? 0) > INTENT_FRESH_MS;
    entries.push({
      ordinal: base + slot,
      at: intent.at ?? 0,
      key: messageIdOf(input.seatId, intent),
      value: { type: "user", text: intent.intent.text ?? "" },
      locked: false,
      messageId: messageIdOf(input.seatId, intent),
      landed: intent,
      refused: outcome?.ok === false ? String(outcome.error || phrase("the chat did not answer")) : stale ? phrase("the computer was not listening in time") : "",
      fromPhone: true
    });
  }
  if (input.birth !== undefined && birthEcho === null) {
    entries.push({
      ordinal: 1,
      at: input.birth.at,
      key: input.birth.messageId,
      value: { type: "user", text: input.birth.prompt },
      locked: false,
      messageId: input.birth.messageId,
      landed: null,
      refused: input.birth.error ?? "",
      fromPhone: true
    });
  }
  return entries.toSorted((left, right) => left.ordinal - right.ordinal);
}

export function buildTranscript(input) {
  const phrase = input.phrase || ((said, given) => fill(said, given));
  const entries = mergeEntries(input, phrase);
  const closedQuestions = new Set(
    entries.filter((one) => one.value.type === "question-closed").map((one) => one.value.id)
  );
  const answers = new Map();
  for (const one of input.intents) {
    if (one.intent?.type === "answer") answers.set(one.intent.id, one.intent.answers ?? {});
  }
  const runs = [];
  const messages = [];
  const items = [];
  const requests = [];
  const selection = { agent: "", model: "", effort: "", account: "" };
  let commands = [];
  let active = null;
  let openRequest = null;
  let latestMessage = null;
  let latestUserAt = null;
  let lastError = null;
  let openTool = null;
  const isoOf = (entry) => new Date(entry.at || input.now).toISOString();
  const settleTool = () => {
    if (openTool !== null) openTool.status = "completed";
    openTool = null;
  };
  const openRun = (entry, userMessageId, status) => {
    const at = isoOf(entry);
    const run = {
      id: `run-${userMessageId}`,
      ordinal: entry.ordinal + 1,
      userMessageId,
      requestedAt: at,
      startedAt: status === "starting" ? null : at,
      completedAt: null,
      status
    };
    runs.push(run);
    active = run;
    lastError = null;
    return run;
  };
  const closeRun = (at, status) => {
    settleTool();
    if (active === null) return;
    active.status = status;
    active.startedAt ??= active.requestedAt;
    active.completedAt = at;
    active = null;
  };
  const workingRun = (entry) => {
    if (active === null) return openRun(entry, `turn-${entry.key}`, "running");
    if (active.status === "starting") {
      active.status = "running";
      active.startedAt = isoOf(entry);
    }
    return active;
  };
  const push = (entry, run, body, status = "completed") => {
    const at = isoOf(entry);
    const item = {
      id: `item-${entry.key}`,
      threadId: input.threadId,
      runId: run?.id ?? null,
      nodeId: run === null ? null : `node-${run.id}`,
      providerThreadId: null,
      providerTurnId: null,
      nativeItemRef: null,
      parentItemId: null,
      ordinal: entry.ordinal,
      status,
      title: null,
      startedAt: at,
      completedAt: at,
      updatedAt: at,
      ...body
    };
    items.push(item);
    return item;
  };
  const notice = (entry, message, level) => {
    const text = message.trim();
    if (text) push(entry, active, { type: "system_notice", message: text, level });
  };
  const say = (entry, run, role, id, text, attachments, createdBy) => {
    const at = isoOf(entry);
    messages.push({
      createdBy,
      creationSource: createdBy === "user" ? "mobile" : "provider",
      id,
      threadId: input.threadId,
      runId: run.id,
      nodeId: `node-${run.id}`,
      role,
      text,
      attachments,
      streaming: false,
      createdAt: at,
      updatedAt: at
    });
    latestMessage = { id, role, text: text.slice(0, 400), updatedAt: at };
  };
  for (const entry of entries) {
    const value = entry.value;
    if (entry.locked) {
      notice(entry, phrase("A message sealed with a key this device does not have."), "warning");
      continue;
    }
    if (value.type !== "tool") settleTool();
    switch (value.type) {
      case "system":
        selection.agent = value.agent || selection.agent;
        selection.model = value.model || selection.model;
        selection.effort = value.effort || selection.effort;
        if (Array.isArray(value.slash)) commands = value.slash;
        break;
      case "commands":
        if (Array.isArray(value.names)) commands = value.names;
        break;
      case "user": {
        const steering = active !== null;
        const run = active ?? openRun(entry, entry.messageId, entry.fromPhone ? "starting" : "running");
        if (steering && !entry.fromPhone && run.status === "starting") run.status = "running";
        const fromAgent = typeof value.from === "string" && value.from.length > 0;
        const raw = entry.landed === null ? String(value.text ?? "") : withoutShots(value.text);
        const text = fromAgent ? `**${value.from}:** ${raw}` : raw;
        const attachments = picturesOf(entry.landed?.intent).map(
          (one) => pictureOf(one.id, one.mime ?? "image/jpeg")
        );
        const createdBy = fromAgent ? "agent" : "user";
        say(entry, run, "user", entry.messageId, text, attachments, createdBy);
        push(entry, run, {
          type: "user_message",
          createdBy,
          creationSource: createdBy === "user" ? "mobile" : "provider",
          messageId: entry.messageId,
          inputIntent: steering ? "steer" : "turn_start",
          text,
          attachments
        }).id = `item-${entry.messageId}`;
        if (createdBy === "user") latestUserAt = isoOf(entry);
        if (entry.refused) {
          lastError = phrase("The message did not reach the chat: {why}.", { why: entry.refused });
          push({ ...entry, key: `${entry.key}-refused` }, run, {
            type: "system_notice",
            message: lastError,
            level: "error"
          });
          if (!steering) closeRun(isoOf(entry), "failed");
        }
        break;
      }
      case "assistant":
      case "shot":
      case "page": {
        const run = workingRun(entry);
        const id = `message-${entry.key}`;
        const attachments = value.type === "shot" && typeof value.blob === "string" ? [pictureOf(value.blob, value.mime || "image/png", value.name)] : [];
        const text = value.type === "assistant" ? String(value.text ?? "") : value.type === "page" ? phrase("**Page:** {title}. Open it on the computer.", { title: flat(value.title) || phrase("untitled") }) : "";
        say(entry, run, "assistant", id, text, attachments, "agent");
        push(entry, run, {
          type: "assistant_message",
          messageId: id,
          text,
          ...(attachments.length > 0 ? { attachments } : {}),
          streaming: false
        });
        break;
      }
      case "tool": {
        settleTool();
        const run = workingRun(entry);
        openTool = push(entry, run, toolItem(String(value.name ?? ""), String(value.target ?? "")));
        break;
      }
      case "question": {
        const run = workingRun(entry);
        const pending = !closedQuestions.has(value.id);
        const at = isoOf(entry);
        const requestId = String(value.id);
        const answered = answers.get(value.id);
        requests.push({
          id: requestId,
          nodeId: `node-${run.id}`,
          providerTurnId: null,
          nativeRequestRef: null,
          kind: "user_input",
          status: pending ? "pending" : "resolved",
          responseCapability: { type: "live", providerSessionId: `session-${input.seatId}` },
          createdAt: at,
          resolvedAt: pending ? null : at,
          ...(answered === undefined ? {} : { answers: answered })
        });
        push(
          entry,
          run,
          { type: "user_input_request", requestId, questions: questionsOf(value, phrase) },
          pending ? "waiting" : "completed"
        );
        if (pending) {
          run.status = "waiting";
          openRequest = { id: requestId, createdAt: at };
        }
        break;
      }
      case "result": {
        const failed = typeof value.error === "string" && value.error.length > 0;
        if (failed) {
          notice(entry, phrase("The turn ended with an error: {why}", { why: value.error }), "error");
          lastError = value.error;
        }
        closeRun(isoOf(entry), failed ? "failed" : "completed");
        break;
      }
      case "intent-done":
        if (value.ok === false && !flat(value.echo)) {
          notice(entry, phrase("The chat did not take it: {why}", { why: value.error || phrase("no answer") }), "error");
        }
        break;
      case "buzz":
        notice(entry, phrase("The chat called: {text}", { text: value.text }), "info");
        break;
      case "note": {
        if (value.subtype === "model_changed" && value.model !== undefined) {
          selection.model = value.model;
        }
        if (value.subtype === "effort_changed" && value.level !== undefined) {
          selection.effort = value.level;
        }
        if (value.subtype === "account_changed" && value.account !== undefined) {
          selection.account = value.account;
        }
        if (value.subtype === "interrupted" || value.subtype === "exit") {
          notice(entry, value.subtype === "exit" ? String(value.text ?? "") : phrase("Stopped."), "info");
          closeRun(isoOf(entry), "interrupted");
        } else if (value.subtype === "slept") {
          closeRun(isoOf(entry), "completed");
        } else if (!QUIET_NOTES.has(value.subtype)) {
          const level = value.subtype === "error" ? "error" : value.subtype === "warning" ? "warning" : "info";
          notice(entry, String(value.text ?? ""), level);
        }
        break;
      }
      default:
        break;
    }
  }
  const last = entries.at(-1);
  const lastAt = last === undefined ? new Date(input.now).toISOString() : isoOf(last);
  const settled = active;
  if (settled !== null && (input.closed || !input.online && settled.status !== "starting")) {
    closeRun(lastAt, input.closed ? "completed" : "interrupted");
  }
  const running = active;
  const lastTool = openTool;
  if (running !== null && lastTool !== null) {
    lastTool.status = "running";
    lastTool.completedAt = null;
  }
  return {
    runs,
    messages,
    items,
    requests,
    activeRun: running,
    pendingRequest: running?.status === "waiting" ? openRequest : null,
    latestMessage,
    latestUserAt,
    lastError,
    startedAt: entries[0]?.at || input.now,
    endedAt: last?.at || input.now,
    selection,
    commands
  };
}
