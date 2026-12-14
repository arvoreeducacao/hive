export const JEV_MODEL = "typesafe-ai/jev";
export const DECISIONS_URL = "https://ai-gateway.vercel.sh/v1/decisions";
export const ROUTER_KEY_NAME = "HIVE_ROUTER_AI_GATEWAY_API_KEY";
export const ROUTER_TIMEOUT_MS = 2000;
export const SONNET_AT = 0.8;
export const XHIGH_AT = 0.8;
export const HAIKU_AT = 0.8;
export const ROUTINE_EFFORT = "medium";
export const DEFAULT_EFFORT = "high";
export const HARD_EFFORT = "xhigh";

const INPUT_CHARS = 6000;
const ROUTINE_CHARS = 60;

export const MISSION_QUESTION = {
  type: "predicate",
  name: "routineMission",
  instructions: "Is this mission routine work with a clear, complete spec that needs no design judgment: a mechanical code change, running a script, a data lookup, or a docs edit?",
  criteria: {
    true: "The mission says exactly what to change, run, look up or write, and done is obvious from the text",
    false: "The mission asks to plan, design, decide, investigate an unknown cause, debug, review, or work across several repositories, or leaves the approach open",
  },
};

export const TURN_QUESTION = {
  type: "predicate",
  name: "hardTask",
  instructions: "Does this message ask for hard work that needs deep reasoning: planning, system or product design, architecture choices, or debugging a problem across several repositories or services?",
  criteria: {
    true: "Planning a build, designing a system or a screen, weighing architecture options, or finding the cause of a bug that crosses repositories or services",
    false: "A question, a small change, a follow-up, a confirmation, a lookup, or work whose path is already clear",
  },
};

export const SUBAGENT_QUESTION = {
  type: "predicate",
  name: "readOnlyTask",
  instructions: "Does this task only read, search or explore (find files, read code, look things up, summarize) without editing files or running commands that change anything?",
  criteria: {
    true: "Finding, reading, listing, searching, comparing or summarizing, with nothing written",
    false: "Editing or writing files, running builds, tests, migrations or scripts that change state, or opening pull requests",
  },
};

const ROUTINE_WORDS = String.raw`(ok(ay|ey)?|k+|blz|beleza|sim|s|n[aã]o|yes|y|no|go( on| ahead)?|vai|vamos|manda( ver| bala)?|segue|pode( (ir|seguir|mandar|fazer|continuar|subir|mergear))?|continu[ae]|prossiga|valeu|vlw|obrigad[oa]|thanks|thank you|thx|perfeito|show|isso|fechado|certo|top|boa|done|feito|👍|🙏|status|e a[ií]|como (est[aá]|t[aá]|anda)( (isso|indo|a[ií]))?|terminou|acabou|andamento|tudo certo|alguma novidade|any news|how is it going|where are we)`;
const ROUTINE_REPLY = new RegExp(`^${ROUTINE_WORDS}(?:[\\s,;.!?-]+${ROUTINE_WORDS}){0,3}[\\s.!?]*$`, "iu");

const NOTICE_HEAD = /^(\[hive\]|\(the hive\b)/i;
const RACE_HEAD = /^\[hive\] race:/i;
const EXPLORE_TYPES = new Set(["explore"]);
const INHERITING_TYPES = new Set(["fork"]);

const clip = (text, max = INPUT_CHARS) => String(text || "").slice(0, max);

export function routineReply(text) {
  const said = String(text || "").trim();
  return !!said && said.length <= ROUTINE_CHARS && ROUTINE_REPLY.test(said);
}

export function hiveNotice(text) {
  const said = String(text || "").trimStart();
  return NOTICE_HEAD.test(said) && !RACE_HEAD.test(said);
}

export function effortCommand(text) {
  return /^\/effort(\s|$)/i.test(String(text || "").trim());
}

export async function askJev({ key, input, questions, fetchImpl = globalThis.fetch, timeoutMs = ROUTER_TIMEOUT_MS }) {
  if (!key) return { error: "no key" };
  try {
    const answer = await fetchImpl(DECISIONS_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ model: JEV_MODEL, input: clip(input), questions }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!answer.ok) return { error: `HTTP ${answer.status}` };
    const said = await answer.json();
    return { answers: Array.isArray(said?.answers) ? said.answers : [] };
  } catch (wrong) {
    return { error: wrong?.name === "TimeoutError" || wrong?.name === "AbortError" ? "timeout" : String(wrong?.message || wrong) };
  }
}

export function probabilityOf(answers, name) {
  const found = (answers || []).find((one) => one?.name === name);
  if (found?.type !== "predicate") return null;
  const p = Number(found.probability);
  return Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : null;
}

async function predicate({ key, input, question, ask }) {
  const said = await ask({ key, input, questions: [question] });
  if (said.error) return { error: said.error };
  const probability = probabilityOf(said.answers, question.name);
  return probability === null ? { error: "no answer" } : { probability };
}

export async function routeSpawn({ mission = "", model = "", agent = "", on = true, key = "", ask = askJev } = {}) {
  if (String(model || "").trim()) return { model: String(model).trim(), source: "opener", reason: "the opener chose the model" };
  if (agent && agent !== "claude") return { model: "", source: "skipped", reason: `${agent} chats pick their own model` };
  if (!on) return { model: "", source: "off", reason: "routing is off in Settings" };
  if (!String(mission || "").trim()) return { model: "", source: "fallback", reason: "no mission to judge" };
  const judged = await predicate({ key, input: mission, question: MISSION_QUESTION, ask });
  if (judged.error) return { model: "", source: "fallback", reason: `decision model unavailable (${judged.error}), account default kept` };
  const routine = judged.probability >= SONNET_AT;
  return {
    model: routine ? "sonnet" : "",
    source: "router",
    probability: judged.probability,
    reason: routine ? "routine mission with a clear spec" : "not clearly routine, Opus kept",
  };
}

export async function routeTurn({ text = "", mission = false, pinned = false, on = true, key = "", ask = askJev } = {}) {
  if (pinned) return { effort: "", source: "pinned", reason: "effort pinned in this chat" };
  if (!on) return { effort: "", source: "off", reason: "routing is off in Settings" };
  const said = String(text || "").trim();
  if (said.startsWith("/")) return { effort: "", source: "skipped", reason: "a command, not a turn" };
  if (!mission && hiveNotice(said)) return { effort: ROUTINE_EFFORT, source: "rule", reason: "Hive notice or message from another chat" };
  if (!mission && routineReply(said)) return { effort: ROUTINE_EFFORT, source: "rule", reason: "short routine message" };
  const judged = await predicate({ key, input: said, question: TURN_QUESTION, ask });
  if (judged.error) return { effort: "", source: "fallback", reason: `decision model unavailable (${judged.error}), account default kept` };
  const hard = judged.probability >= XHIGH_AT;
  return {
    effort: hard ? HARD_EFFORT : DEFAULT_EFFORT,
    source: "router",
    probability: judged.probability,
    reason: hard ? "hard task: planning, design or cross-repo debugging" : "regular turn",
  };
}

export function definedModelOf(agents, type) {
  const found = (agents || []).find((one) => String(one?.name || "").toLowerCase() === String(type || "").toLowerCase());
  const model = String(found?.model || "").trim();
  return model && model !== "inherit" ? model : "";
}

export async function routeSubagent({ input = {}, agents = [], on = true, key = "", ask = askJev } = {}) {
  const asked = String(input?.model || "").trim();
  if (asked) return { model: "", source: "caller", reason: `the caller asked for ${asked}` };
  if (!on) return { model: "", source: "off", reason: "routing is off in Settings" };
  const type = String(input?.subagent_type || "").trim().toLowerCase();
  if (INHERITING_TYPES.has(type)) return { model: "", source: "skipped", reason: "a fork always runs on the parent model" };
  const defined = definedModelOf(agents, type);
  if (defined) return { model: "", source: "definition", reason: `the ${type} agent sets ${defined} itself` };
  if (EXPLORE_TYPES.has(type)) return { model: "haiku", source: "rule", reason: "explore agents only read and search" };
  const task = [input?.description, input?.prompt].filter(Boolean).join("\n\n");
  const judged = await predicate({ key, input: task, question: SUBAGENT_QUESTION, ask });
  if (judged.error) return { model: "sonnet", source: "rule", reason: `decision model unavailable (${judged.error}), Sonnet for work that may write` };
  const reads = judged.probability >= HAIKU_AT;
  return {
    model: reads ? "haiku" : "sonnet",
    source: "router",
    probability: judged.probability,
    reason: reads ? "read, search or explore task" : "task that writes or runs things",
  };
}
