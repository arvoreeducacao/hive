const TEXT_MAX = 160;
const THINKS_AFTER_MS = 8000;

export const EMPTY = Object.freeze({ line: null, plan: null, tool: "", over: 0, ended: false });

const ENDS = new Set(["started", "exit", "terminated", "rewound"]);
const SPEAKS = new Set(["assistant", "user", "stream_event"]);
const QUIET = new Set(["askuserquestion", "toolsearch", "bashoutput", "taskoutput", "killshell", "killbash"]);
const HUB_CALL = /^mcp__[\w-]+__mcp_call$/;
const HIVE_CALL = "mcp__hive__call_tool";
const HIVE_TALK = /^mcp__hive__(message|ask|peek|peers|read_chat|spawn|close)$/;

const short = (text) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, TEXT_MAX);

const fileOf = (input) => short(input.file_path || input.notebook_path || input.path).split("/").pop();

function hostOf(url) {
  try { return new URL(String(url)).hostname.replace(/^www\./, ""); } catch { return ""; }
}

function planOf(todos) {
  const done = todos.filter((one) => one?.status === "completed").length;
  const now = todos.find((one) => one?.status === "in_progress");
  return { plan: todos.length ? { done, total: todos.length } : null, now: short(now?.activeForm || now?.content) };
}

function unwrapped(name, input) {
  if (name !== HIVE_CALL) return { name, input };
  const inner = typeof input.name === "string" ? input.name : "";
  return { name: `mcp__hive__${inner}`, input: input.arguments && typeof input.arguments === "object" ? input.arguments : {} };
}

function lineOfTool(raw, given) {
  const { name, input } = unwrapped(String(raw || ""), given && typeof given === "object" ? given : {});
  const tool = name.toLowerCase();
  if (QUIET.has(tool)) return null;
  if (tool.startsWith("mcp__hive__browser_")) return { kind: "browse", text: "" };
  if (HIVE_TALK.test(tool)) return { kind: "talk", text: "" };
  if (HUB_CALL.test(tool)) return { kind: "use", text: short(input.server || input.tool) };
  if (tool.startsWith("mcp__")) return { kind: "use", text: short(name.split("__")[1].replace(/^claude[_-]ai[_-]/i, "").replace(/_/g, " ")) };
  if (typeof input.description === "string" && input.description.trim()) return { kind: "said", text: short(input.description) };
  if (tool === "bash") return { kind: "run", text: short(input.command) };
  if (/^(read|notebookread)$/.test(tool)) return { kind: "read", text: fileOf(input) };
  if (/^(write|edit|multiedit|notebookedit)$/.test(tool)) return { kind: "edit", text: fileOf(input) };
  if (/^(grep|glob|ls)$/.test(tool)) return { kind: "find", text: "" };
  if (tool === "websearch") return { kind: "web", text: "" };
  if (tool === "webfetch") return { kind: "read", text: hostOf(input.url) };
  return { kind: "use", text: short(input.skill || name) };
}

function afterBlock(held, block) {
  if (block?.type === "text" || block?.type === "aside") {
    const text = short(block.text);
    return text ? { ...held, line: { kind: "says", text: String(block.text).trim().slice(0, 2 * TEXT_MAX) }, tool: "", over: 0 } : held;
  }
  if (block?.type !== "tool_use") return held;
  if (Array.isArray(block.input?.todos)) {
    const { plan, now } = planOf(block.input.todos);
    return { ...held, plan, line: now ? { kind: "said", text: now } : held.line, tool: "", over: 0 };
  }
  const line = lineOfTool(block.name, block.input);
  return line ? { ...held, line, tool: String(block.id || ""), over: 0 } : held;
}

export function afterEvent(held, event) {
  if (!event || event.replayed || event.parent_tool_use_id) return held;
  if (event.type === "driver") return ENDS.has(event.subtype) ? EMPTY : held;
  if (event.type === "result") return { ...held, tool: "", over: 0, ended: true };
  if (event.type === "assistant" && event.error) return held;
  if (held.ended && SPEAKS.has(event.type)) return afterEvent({ ...EMPTY, plan: held.plan && held.plan.done < held.plan.total ? held.plan : null }, event);
  const blocks = Array.isArray(event.message?.content) ? event.message.content : [];
  if (event.type === "assistant") return blocks.reduce(afterBlock, held);
  if (event.type !== "user" || !held.tool) return held;
  const landed = blocks.some((one) => one?.type === "tool_result" && one.tool_use_id === held.tool);
  return landed ? { ...held, over: Date.parse(event.ts || "") || 0 } : held;
}

export function afterTail(tail) {
  let held = EMPTY;
  for (const line of String(tail || "").split("\n")) {
    if (!line) continue;
    try { held = afterEvent(held, JSON.parse(line)); } catch {}
  }
  return held;
}

export function doingOf(held, now) {
  const thinks = !held.line || (held.over > 0 && now - held.over > THINKS_AFTER_MS);
  return { ...(thinks ? { kind: "think", text: "" } : held.line), ...(held.plan ? { plan: held.plan } : {}) };
}

export function createDoing({ tailOf, now = Date.now }) {
  const seats = new Map();
  const tails = new Map();

  return {
    keepOnly(names) {
      for (const held of [seats, tails]) for (const name of held.keys()) if (!names.has(name)) held.delete(name);
    },
    hear(name, event) {
      const held = seats.get(name);
      if (held) seats.set(name, afterEvent(held, event));
    },
    async of(name) {
      if (!seats.has(name)) {
        seats.set(name, EMPTY);
        const before = afterTail(await tailOf(name));
        const since = seats.get(name) || EMPTY;
        seats.set(name, since === EMPTY ? before : { ...since, plan: since.plan || before.plan });
      }
      return doingOf(seats.get(name), now());
    },
    ofTail(name, tail) {
      if (tails.get(name)?.tail !== tail) tails.set(name, { tail, held: afterTail(tail) });
      return doingOf(tails.get(name).held, now());
    }
  };
}
