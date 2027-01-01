import { misfitOf, shapeOf } from "./spare-fit.mjs";

export const WARMING_WAIT_MS = 5000;
export const WEARING_WAIT_MS = 1500;

let held = null;

export function holdSpare(spare) {
  held = spare;
}

export function takeSpare() {
  const one = held;
  held = null;
  return one;
}

export function callbacksBoundLater() {
  const bound = {};
  const late = (name, unbound) => (...args) => (bound[name] || unbound)(...args);
  return {
    bind(real) { Object.assign(bound, real); },
    canUseTool: late("canUseTool", async () => ({ behavior: "deny", message: "this chat has not started yet" })),
    promptSubmitted: late("promptSubmitted", async () => ({})),
    routeSubagent: late("routeSubagent", async () => ({})),
    toolDone: late("toolDone", async () => ({})),
    turnStopping: late("turnStopping", async () => ({})),
  };
}

function soon(promise, ms, says) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(says)), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

async function* onceDressed(input, dressed) {
  if (!(await dressed)) return;
  yield* input;
}

const settingOf = (options, name) => options.settings?.[name] ?? null;

function flagsToWear(spare, options, env) {
  const flags = { env: { ...(options.settings?.env || {}), ...env } };
  for (const name of ["effortLevel", "fastMode"]) {
    if (settingOf(options, name) !== settingOf(spare.options, name)) flags[name] = settingOf(options, name);
  }
  return flags;
}

export async function wearSpare({ spare, options, faces, env = {}, callbacks = {}, input, warmingMs = WARMING_WAIT_MS, wearingMs = WEARING_WAIT_MS }) {
  const letGo = (reason) => {
    Promise.resolve(spare.warming).then((warm) => warm.close()).catch(() => {});
    return { session: null, reason };
  };
  const misfit = misfitOf(shapeOf(spare.options), shapeOf(options));
  if (misfit) return letGo(`it was started with another ${misfit}`);
  const moved = misfitOf(spare.faces, faces);
  if (moved) return letGo(`its ${moved} changed after it started`);
  let warm;
  try {
    warm = await soon(spare.warming, warmingMs, "it was still starting");
  } catch (e) {
    return letGo(String(e?.message || e));
  }
  let dress;
  const dressed = new Promise((resolve) => { dress = resolve; });
  let session = null;
  try {
    session = warm.query(onceDressed(input, dressed));
    spare.bind(callbacks);
    const asked = [session.applyFlagSettings(flagsToWear(spare, options, env)), session.setMcpServers(options.mcpServers || {})];
    if ((options.model || "") !== (spare.options.model || "")) asked.push(session.setModel(options.model || undefined));
    const [, servers] = await soon(Promise.all(asked), wearingMs, "it did not take the identity of the chat in time");
    const failed = Object.keys(servers?.errors || {});
    if (failed.length) throw new Error(`these servers did not come up on it: ${failed.join(", ")}`);
  } catch (e) {
    dress(false);
    try { session?.close(); } catch {}
    return letGo(String(e?.message || e));
  }
  dress(true);
  return { session, reason: "" };
}
