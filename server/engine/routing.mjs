export const JEV_MODEL = "typesafe-ai/jev";
export const DECISIONS_URL = "https://ai-gateway.vercel.sh/v1/decisions";
export const CHAT_COMPLETIONS_URL = "https://ai-gateway.vercel.sh/v1/chat/completions";
export const STEER_MODEL_OFF = "off";
export const ROUTER_KEY_NAME = "HIVE_ROUTER_AI_GATEWAY_API_KEY";
export const ROUTER_TIMEOUT_MS = 2000;
export const SONNET_AT = 0.6;
export const XHIGH_AT = 0.8;
export const HAIKU_AT = 0.8;
export const STEER_AT = 0.75;
export const ROUTINE_EFFORT = "medium";
export const DEFAULT_EFFORT = "high";
export const HARD_EFFORT = "xhigh";
export const ACCOUNT_MODEL = "default";
export const ROUTER_EFFORTS = ["low", "medium", "high", "xhigh", "max"];
export const CERTAINTY_FLOOR = 50;
export const CERTAINTY_CEILING = 99;

export const ROUTER_DEFAULTS = {
  model: { routine: "sonnet", other: ACCOUNT_MODEL, readOnly: "haiku", writes: "sonnet", steer: JEV_MODEL },
  certainty: { routine: 60, hard: 80, readOnly: 80, steer: 75 },
  effort: { light: ROUTINE_EFFORT, regular: DEFAULT_EFFORT, hard: HARD_EFFORT },
};

const MODEL_SHAPE = /^[a-z0-9][a-z0-9._[\]:/@-]{0,159}$/i;

const LEAVES = {
  model: (raw) => (typeof raw === "string" && MODEL_SHAPE.test(raw.trim()) ? raw.trim() : null),
  certainty: (raw) => {
    const n = Number(raw);
    return typeof raw !== "boolean" && raw !== "" && raw !== null && Number.isInteger(n) && n >= CERTAINTY_FLOOR && n <= CERTAINTY_CEILING ? n : null;
  },
  effort: (raw) => (typeof raw === "string" && ROUTER_EFFORTS.includes(raw.trim()) ? raw.trim() : null),
};

const SHAPES = {
  model: "a model alias or id, or default for the account's own model",
  certainty: `a whole percent from ${CERTAINTY_FLOOR} to ${CERTAINTY_CEILING}`,
  effort: ROUTER_EFFORTS.join(", "),
};

const plain = (v) => !!v && typeof v === "object" && !Array.isArray(v);

export function cleanRouter(raw, where, problems) {
  if (raw === undefined) return {};
  if (!plain(raw)) {
    problems.push(`${where}: router should be an object of ${Object.keys(ROUTER_DEFAULTS).join(", ")}`);
    return {};
  }
  const clean = {};
  for (const [group, leaves] of Object.entries(raw)) {
    if (!Object.hasOwn(ROUTER_DEFAULTS, group)) { problems.push(`${where}: router.${group} is not a part of the router — ${Object.keys(ROUTER_DEFAULTS).join(", ")}`); continue; }
    if (!plain(leaves)) { problems.push(`${where}: router.${group} should be an object of ${Object.keys(ROUTER_DEFAULTS[group]).join(", ")}`); continue; }
    for (const [leaf, value] of Object.entries(leaves)) {
      if (!Object.hasOwn(ROUTER_DEFAULTS[group], leaf)) { problems.push(`${where}: router.${group}.${leaf} is not a setting — ${Object.keys(ROUTER_DEFAULTS[group]).join(", ")}`); continue; }
      if (value === null || value === "") continue;
      const kept = LEAVES[group](value);
      if (kept === null) { problems.push(`${where}: router.${group}.${leaf} should be ${SHAPES[group]}`); continue; }
      clean[group] = { ...(clean[group] || {}), [leaf]: kept };
    }
  }
  return clean;
}

export function routerFrom(config, { team = {} } = {}) {
  const own = cleanRouter(config?.router, "config", []);
  const shared = cleanRouter(team, "hub", []);
  const resolved = { model: {}, certainty: {}, effort: {}, from: { model: {}, certainty: {}, effort: {} } };
  for (const [group, leaves] of Object.entries(ROUTER_DEFAULTS)) {
    for (const [leaf, fallback] of Object.entries(leaves)) {
      const [value, from] = own[group]?.[leaf] !== undefined ? [own[group][leaf], "you"] : shared[group]?.[leaf] !== undefined ? [shared[group][leaf], "team"] : [fallback, "default"];
      resolved[group][leaf] = value;
      resolved.from[group][leaf] = from;
    }
  }
  return resolved;
}

const certaintyOf = (router, leaf) => (Number(router?.certainty?.[leaf]) || ROUTER_DEFAULTS.certainty[leaf]) / 100;
const modelOf = (router, leaf) => {
  const said = String(router?.model?.[leaf] || ROUTER_DEFAULTS.model[leaf]);
  return said === ACCOUNT_MODEL ? "" : said;
};
const effortOf = (router, leaf) => String(router?.effort?.[leaf] || ROUTER_DEFAULTS.effort[leaf]);

const INPUT_CHARS = 6000;
const STEER_INPUT_CHARS = 3200;
const STEER_CONTEXT_CHARS = 2000;
const STEER_MESSAGE_CHARS = 1000;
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

export const STEER_QUESTION = {
  type: "predicate",
  name: "steerCurrentTurn",
  instructions: "An AI coding assistant is mid-turn working on a task, and the user just sent a new message. Does this message provide context, a correction, a reference, or a detail that changes how the assistant should do the work in progress right now?",
  criteria: {
    true: "Changes or informs the work in progress right now: adds context, clarifies scope, points to another screen, file, artifact or design, gives a screenshot detail, adds a constraint or style preference, or corrects the direction before the assistant finishes",
    false: "Should wait until after the current turn finishes: asks for a follow-up step to do after completion (such as opening a PR, running tests or lint, or starting another task once done), asks an unrelated question, or is just a short acknowledgment",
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

function parseChatProbability(content) {
  const raw = String(content || "").trim();
  const hit = raw.match(/\{[\s\S]*\}/);
  if (hit) {
    try {
      const parsed = JSON.parse(hit[0]);
      const p = Number(parsed?.probability);
      if (Number.isFinite(p)) return Math.max(0, Math.min(1, p > 1 && p <= 100 ? p / 100 : p));
      if (typeof parsed?.steer === "boolean") return parsed.steer ? 1 : 0;
      if (typeof parsed?.answer === "boolean") return parsed.answer ? 1 : 0;
    } catch {}
  }
  const num = raw.match(/\b(0(?:\.\d+)?|1(?:\.0+)?)\b/);
  if (num) return Math.max(0, Math.min(1, Number(num[1])));
  if (/^\s*true\b/i.test(raw)) return 1;
  if (/^\s*false\b/i.test(raw)) return 0;
  return null;
}

export async function askJev({ key, input, questions, model = JEV_MODEL, options = null, fetchImpl = globalThis.fetch, timeoutMs = ROUTER_TIMEOUT_MS }) {
  if (!key) return { error: "no key" };
  const chosen = String(model || JEV_MODEL).trim() || JEV_MODEL;
  try {
    if (chosen !== JEV_MODEL) {
      const question = Array.isArray(questions) ? questions[0] : null;
      if (!question) return { error: "no question" };
      const system = [
        question.instructions || "",
        question.criteria?.true ? `True when: ${question.criteria.true}` : "",
        question.criteria?.false ? `False when: ${question.criteria.false}` : "",
        'Reply only with compact JSON: {"answer": true or false, "probability": number from 0 to 1}.',
      ].filter(Boolean).join("\n");
      const answer = await fetchImpl(CHAT_COMPLETIONS_URL, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({
          model: chosen,
          temperature: 0,
          max_tokens: 48,
          messages: [
            { role: "system", content: system },
            { role: "user", content: clip(input) },
          ],
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!answer.ok) return { error: `HTTP ${answer.status}` };
      const said = await answer.json();
      const text = said?.choices?.[0]?.message?.content;
      const probability = parseChatProbability(text);
      return probability === null
        ? { error: "no answer" }
        : { answers: [{ type: "predicate", name: question.name, probability }] };
    }
    const answer = await fetchImpl(DECISIONS_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ model: chosen, input: clip(input), questions, ...(options ? { providerOptions: options } : {}) }),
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

async function predicate({ key, input, question, model = JEV_MODEL, ask }) {
  const said = await ask(model === JEV_MODEL ? { key, input, questions: [question] } : { key, input, questions: [question], model });
  if (said.error) return { error: said.error };
  const probability = probabilityOf(said.answers, question.name);
  return probability === null ? { error: "no answer" } : { probability };
}

export async function routeSpawn({ mission = "", model = "", agent = "", on = true, key = "", ask = askJev, router = ROUTER_DEFAULTS } = {}) {
  if (String(model || "").trim()) return { model: String(model).trim(), source: "opener", reason: "the opener chose the model" };
  if (agent && agent !== "claude") return { model: "", source: "skipped", reason: `${agent} chats pick their own model` };
  if (!on) return { model: "", source: "off", reason: "routing is off in Settings" };
  if (!String(mission || "").trim()) return { model: "", source: "fallback", reason: "no mission to judge" };
  const judged = await predicate({ key, input: mission, question: MISSION_QUESTION, ask });
  if (judged.error) return { model: "", source: "fallback", reason: `decision model unavailable (${judged.error}), account default kept` };
  const routine = judged.probability >= certaintyOf(router, "routine");
  return {
    model: modelOf(router, routine ? "routine" : "other"),
    source: "router",
    probability: judged.probability,
    reason: routine ? "routine mission with a clear spec" : "not clearly routine, account default kept",
  };
}

export async function routeTurn({ text = "", mission = false, pinned = false, on = true, key = "", ask = askJev, router = ROUTER_DEFAULTS } = {}) {
  if (pinned) return { effort: "", source: "pinned", reason: "effort pinned in this chat" };
  if (!on) return { effort: "", source: "off", reason: "routing is off in Settings" };
  const said = String(text || "").trim();
  if (said.startsWith("/")) return { effort: "", source: "skipped", reason: "a command, not a turn" };
  if (!mission && hiveNotice(said)) return { effort: effortOf(router, "light"), source: "rule", reason: "Hive notice or message from another chat" };
  if (!mission && routineReply(said)) return { effort: effortOf(router, "light"), source: "rule", reason: "short routine message" };
  const judged = await predicate({ key, input: said, question: TURN_QUESTION, ask });
  if (judged.error) return { effort: "", source: "fallback", reason: `decision model unavailable (${judged.error}), account default kept` };
  const hard = judged.probability >= certaintyOf(router, "hard");
  return {
    effort: effortOf(router, hard ? "hard" : "regular"),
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

export async function routeSubagent({ input = {}, agents = [], on = true, key = "", ask = askJev, router = ROUTER_DEFAULTS } = {}) {
  const asked = String(input?.model || "").trim();
  if (asked) return { model: "", source: "caller", reason: `the caller asked for ${asked}` };
  if (!on) return { model: "", source: "off", reason: "routing is off in Settings" };
  const type = String(input?.subagent_type || "").trim().toLowerCase();
  if (INHERITING_TYPES.has(type)) return { model: "", source: "skipped", reason: "a fork always runs on the parent model" };
  const defined = definedModelOf(agents, type);
  if (defined) return { model: "", source: "definition", reason: `the ${type} agent sets ${defined} itself` };
  if (EXPLORE_TYPES.has(type)) return { model: modelOf(router, "readOnly"), source: "rule", reason: "explore agents only read and search" };
  const task = [input?.description, input?.prompt].filter(Boolean).join("\n\n");
  const judged = await predicate({ key, input: task, question: SUBAGENT_QUESTION, ask });
  if (judged.error) return { model: modelOf(router, "writes"), source: "rule", reason: `decision model unavailable (${judged.error}), the writing model for work that may write` };
  const reads = judged.probability >= certaintyOf(router, "readOnly");
  return {
    model: modelOf(router, reads ? "readOnly" : "writes"),
    source: "router",
    probability: judged.probability,
    reason: reads ? "read, search or explore task" : "task that writes or runs things",
  };
}

export function formatSteerInput({ text = "", images = 0, context = "" } = {}) {
  const parts = [];
  const turn = String(context || "").trim();
  if (turn) parts.push(`[Active turn]\n${clip(turn, STEER_CONTEXT_CHARS)}`);
  const count = Number(images) > 0 ? Math.floor(Number(images)) : 0;
  const note = count ? `[Attached ${count} ${count === 1 ? "image" : "images"}]\n` : "";
  const msg = clip(String(text || "").trim(), STEER_MESSAGE_CHARS);
  parts.push(`[New queued message]\n${note}${msg}`);
  return clip(parts.join("\n\n"), STEER_INPUT_CHARS);
}

const IMAGE_MARK = /\[Image #\d+\]/g;

export function hasSteerText(text) {
  const plain = String(text || "").replace(IMAGE_MARK, "").trim();
  return !!plain && plain !== "(image)";
}

export async function routeSteer({ text = "", images = 0, context = "", on = true, key = "", ask = askJev, router = ROUTER_DEFAULTS } = {}) {
  if (!on) return { action: "queue", steer: false, source: "off", reason: "routing is off in Settings" };
  const decisionModel = String(router?.model?.steer || JEV_MODEL).trim() || JEV_MODEL;
  if (decisionModel.toLowerCase() === STEER_MODEL_OFF) {
    return { action: "queue", steer: false, source: "off", model: STEER_MODEL_OFF, reason: "queued message auto-steer is off in Settings" };
  }
  const said = String(text || "").trim();
  const count = Number(images) > 0 ? Math.floor(Number(images)) : 0;
  if (!said && !count) return { action: "queue", steer: false, source: "skipped", reason: "no message to judge" };
  if (!hasSteerText(said)) return { action: "queue", steer: false, source: "rule", reason: "image-only message waits in the queue" };
  if (said.startsWith("/")) return { action: "queue", steer: false, source: "rule", reason: "a command waits for the turn to finish" };
  if (hiveNotice(said)) return { action: "queue", steer: false, source: "rule", reason: "Hive notice or message from another chat waits in the queue" };
  if (!count && routineReply(said)) return { action: "queue", steer: false, source: "rule", reason: "short acknowledgment waits in the queue" };
  if (!String(context || "").trim()) return { action: "queue", steer: false, source: "skipped", reason: "no active turn context to compare against" };
  const input = formatSteerInput({ text: said, images: count, context });
  const judged = await predicate({ key, input, question: STEER_QUESTION, model: decisionModel, ask });
  if (judged.error) return { action: "queue", steer: false, source: "fallback", model: decisionModel, reason: `decision model unavailable (${judged.error}), kept in queue` };
  const steer = judged.probability >= certaintyOf(router, "steer");
  return {
    action: steer ? "steer" : "queue",
    steer,
    source: "router",
    model: decisionModel,
    probability: judged.probability,
    reason: steer ? "fits the active turn, steered in now" : "reads as a next step, kept in the queue",
  };
}
