import { SCOPES } from "./memory-files.mjs";

export const JUDGE_BATCH = 40;

export const JUDGE_TIMEOUT_MS = 240_000;

const BODY_ROOM = 700;

export const SCOPE_SCHEMA = {
  type: "object",
  properties: {
    verdicts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          scope: { type: "string", enum: SCOPES },
          reason: { type: "string" }
        },
        required: ["id", "scope", "reason"]
      }
    }
  },
  required: ["verdicts"]
};

export const SCOPE_PROMPT = `You sort the saved memories of one person's coding agent into two scopes.
Each memory is one fact in a markdown file with a name, a description and a body.

team: the fact holds for anyone on the team. A system, code, an architecture, a process, the business domain, a product name, how a service behaves.
personal: the fact is about this person. A preference, the way they like to work or be answered, their machine, their accounts, their own projects outside the company.
When in doubt, answer personal.

Answer one verdict per memory, with the id exactly as given. reason: one short sentence in the language the memory is written in.`;

export function headlessArgs({ schema, system, model = "" }) {
  const args = [
    "-p",
    "--output-format", "json",
    "--json-schema", JSON.stringify(schema),
    "--system-prompt", system,
    "--tools", "",
    "--strict-mcp-config",
    "--setting-sources", "",
    "--disable-slash-commands",
    "--no-session-persistence"
  ];
  if (model) args.push("--model", model);
  return args;
}

export function agyHeadlessArgs({ schema, prompt = "", model = "", timeoutMs = JUDGE_TIMEOUT_MS }) {
  const args = [
    "-p", String(prompt || ""),
    "--output-format", "json",
    "--json-schema", JSON.stringify(schema),
    "--disable-slash-commands",
    "--print-timeout", `${Math.ceil(timeoutMs / 1000)}s`
  ];
  if (model) args.push("--model", model);
  return args;
}

export const judgeArgs = ({ model = "" } = {}) => headlessArgs({ schema: SCOPE_SCHEMA, system: SCOPE_PROMPT, model });

export const agyJudgeArgs = ({ prompt = "", model = "" } = {}) => agyHeadlessArgs({ schema: SCOPE_SCHEMA, prompt, model });

export function judgePrompt(memories) {
  return memories.map((one) => [
    `## id: ${one.id}`,
    `name: ${one.name}`,
    `description: ${one.description}`,
    "",
    "~~~~markdown",
    String(one.body || "").trim().slice(0, BODY_ROOM),
    "~~~~"
  ].join("\n")).join("\n\n");
}

export function structuredOf(stdout, wanted) {
  let envelope;
  try { envelope = JSON.parse(String(stdout || "")); } catch { return { error: "the judge did not answer in JSON" }; }
  if (envelope?.is_error) return { error: String(envelope.result || "the judge answered with an error").slice(0, 300) };
  if (envelope?.status && envelope.status !== "SUCCESS") {
    return { error: String(envelope.error || envelope.response || "the judge answered with an error").slice(0, 300) };
  }
  if (wanted(envelope?.structured_output)) return { value: envelope.structured_output };
  if (typeof envelope?.response === "string") {
    try {
      const parsed = JSON.parse(envelope.response);
      if (wanted(parsed)) return { value: parsed };
    } catch {}
  }
  return { error: "the judge did not answer in the expected shape" };
}

export function readVerdicts(stdout, ids) {
  const read = structuredOf(stdout, (value) => Array.isArray(value?.verdicts));
  if (read.error) return { error: read.error };
  const verdicts = read.value.verdicts;
  const wanted = new Set(ids);
  const out = new Map();
  for (const one of verdicts) {
    if (!one || !wanted.has(one.id) || !SCOPES.includes(one.scope) || out.has(one.id)) continue;
    out.set(one.id, { id: one.id, scope: one.scope, reason: String(one.reason || "").slice(0, 300) });
  }
  return { verdicts: [...out.values()] };
}

export function batches(list, size = JUDGE_BATCH) {
  const out = [];
  for (let at = 0; at < list.length; at += size) out.push(list.slice(at, at + size));
  return out;
}

export const JUDGE_LANES = 3;

export function createScopeJudge({ run, fallbackRun = null, model = "", lanes = JUDGE_LANES }) {
  async function one(batch) {
    const prompt = judgePrompt(batch);
    const ids = batch.map((memory) => memory.id);
    const said = await run(judgeArgs({ model }), prompt);
    const primary = said?.ok || said?.out
      ? readVerdicts(said.out, ids)
      : { error: String(said?.error || "the judge did not run").slice(0, 300) };
    if (!primary.error || !fallbackRun) return primary;
    const alt = await fallbackRun(agyJudgeArgs({ prompt: `${SCOPE_PROMPT}\n\n${prompt}` }));
    if (!alt?.ok && !alt?.out) return primary;
    const second = readVerdicts(alt.out, ids);
    return second.error ? primary : second;
  }
  return async function judge(memories) {
    const queue = batches(memories);
    const answers = new Array(queue.length);
    let next = 0;
    const lane = async () => {
      while (next < queue.length) {
        const at = next++;
        answers[at] = await one(queue[at]);
      }
    };
    await Promise.all(Array.from({ length: Math.min(lanes, queue.length) }, lane));
    return {
      verdicts: answers.flatMap((answer) => answer.verdicts || []),
      failures: answers.filter((answer) => answer.error).map((answer) => answer.error)
    };
  };
}
