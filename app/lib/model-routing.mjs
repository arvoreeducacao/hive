import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { ROUTER_KEY_NAME } from "../../server/engine/routing.mjs";

export const ROUTES_FILE = "routing.json";
export const ROUTES_KEPT_FOR = 14 * 24 * 60 * 60 * 1000;
export const KEY_RETRY_MS = 2 * 60 * 1000;
export const ROUTER_KEY_SECRET = "ai-costs/keys/hive-model-router";
export const ROUTER_KEY_REGION = "us-east-1";

const SEAT = /^[a-z0-9][a-z0-9_-]{0,79}$/;
const KINDS = new Set(["spawn", "turn", "subagent", "steer"]);

export const routesFile = (home) => join(home, ROUTES_FILE);

function objectIn(text) {
  try {
    const said = JSON.parse(text);
    return said && typeof said === "object" && !Array.isArray(said) ? said : {};
  } catch {
    return {};
  }
}

export function readRoutes(home, { read = (file) => readFileSync(file, "utf8") } = {}) {
  try { return objectIn(read(routesFile(home))); } catch { return {}; }
}

function writeRoutes(home, all, write) {
  try {
    mkdirSync(dirname(routesFile(home)), { recursive: true });
    write(routesFile(home), `${JSON.stringify(all, null, 2)}\n`);
  } catch {}
}

export function decisionLine(decision, now = Date.now()) {
  const line = { source: String(decision?.source || ""), reason: String(decision?.reason || "").slice(0, 160), at: now };
  if (decision?.model !== undefined) line.model = String(decision.model || "");
  if (decision?.effort !== undefined) line.effort = String(decision.effort || "");
  if (decision?.action !== undefined) line.action = String(decision.action || "");
  if (Number.isFinite(decision?.probability)) line.probability = Math.round(decision.probability * 100) / 100;
  return line;
}

export function noteRoute(home, seat, kind, decision, { now = Date.now(), read, write = writeFileSync } = {}) {
  const name = String(seat || "").trim().toLowerCase();
  if (!SEAT.test(name) || !KINDS.has(kind)) return null;
  const all = readRoutes(home, read ? { read } : {});
  for (const [one, row] of Object.entries(all)) if (now - Number(row?.at || 0) > ROUTES_KEPT_FOR) delete all[one];
  const line = decisionLine(decision, now);
  all[name] = { ...(all[name] || {}), [kind]: line, at: now };
  writeRoutes(home, all, write);
  return all[name];
}

export function pinRoute(home, seat, reason, { now = Date.now(), read, write = writeFileSync } = {}) {
  const name = String(seat || "").trim().toLowerCase();
  if (!SEAT.test(name)) return null;
  const all = readRoutes(home, read ? { read } : {});
  all[name] = { ...(all[name] || {}), pinned: String(reason || "pinned"), at: now };
  writeRoutes(home, all, write);
  return all[name];
}

export const pinnedIn = (routes, seat) => !!routes?.[String(seat || "").trim().toLowerCase()]?.pinned;

export const withRoutes = (sessions, routes) =>
  (sessions || []).map((seat) => {
    const row = routes?.[String(seat.name || "").toLowerCase()];
    if (!row) return seat;
    const route = {};
    for (const kind of KINDS) if (row[kind]) route[kind] = row[kind];
    if (row.pinned) route.pinned = row.pinned;
    return Object.keys(route).length ? { ...seat, route } : seat;
  });

export async function keyAsWritten({ env = process.env, hub = "", readText = (file) => readFile(file, "utf8") } = {}) {
  const fromEnv = String(env[ROUTER_KEY_NAME] || "").trim();
  if (fromEnv) return fromEnv;
  if (!hub) return "";
  try {
    const text = await readText(join(hub, ".env"));
    const line = text.split("\n").find((one) => one.trim().startsWith(`${ROUTER_KEY_NAME}=`));
    return (line || "").split("=").slice(1).join("=").trim().replace(/^["']|["']$/g, "");
  } catch {
    return "";
  }
}

export function awsProfilesOf({ envText = "", hiveProfile = "" } = {}) {
  const found = [];
  for (const line of String(envText || "").split("\n")) {
    const hit = line.match(/^\s*(?:export\s+)?[A-Z0-9_]*AWS_PROFILE\s*=\s*["']?([A-Za-z0-9._-]+)["']?\s*$/);
    if (hit) found.push(hit[1]);
  }
  if (hiveProfile) found.push(hiveProfile);
  return [...new Set(found)];
}

export const awsEnvOf = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([name, value]) => value !== undefined && name !== "AWS_PROFILE"));

export function runAws(cmd, args, { env = process.env, timeoutMs = 20000, run = execFile } = {}) {
  return new Promise((done) => {
    run(cmd, args, { timeout: timeoutMs, env: awsEnvOf(env) }, (err, out, errText) => done({ ok: !err, out: String(out || ""), error: err ? String(errText || err.message || "") : "" }));
  });
}

export function awsTrouble(text) {
  const said = String(text || "").trim();
  if (!said) return "aws did not answer";
  if (/ENOENT/.test(said)) return "the aws command is not installed";
  if (/expired|refresh failed|sso login|SSOTokenLoadError|UnauthorizedSSOToken|Unable to locate credentials/i.test(said)) return "the AWS login expired or is missing (aws sso login)";
  if (/could not be found|ProfileNotFound/i.test(said)) return "that AWS profile does not exist here";
  if (/AccessDenied/i.test(said)) return "this AWS login may not read the key";
  return said.split("\n").filter(Boolean).pop().slice(0, 120);
}

export async function keyFromAws({ run, profiles = [""], secret = ROUTER_KEY_SECRET, region = ROUTER_KEY_REGION }) {
  const tried = profiles.length ? profiles : [""];
  let trouble = "";
  for (const profile of tried) {
    const args = ["secretsmanager", "get-secret-value", "--secret-id", secret, "--region", region, "--query", "SecretString", "--output", "text"];
    if (profile) args.push("--profile", profile);
    const said = await run("aws", args).catch((wrong) => ({ ok: false, error: String(wrong?.message || wrong) }));
    const value = said?.ok ? String(said.out || "").trim() : "";
    if (value && value !== "None") return { value };
    const why = said?.ok ? "the AWS secret is empty" : awsTrouble(said?.error);
    if (!trouble || trouble === "that AWS profile does not exist here") trouble = why;
  }
  return { error: trouble };
}

export function routerKeyHolder({ written, resolve, fromCloud = null, now = Date.now, retryMs = KEY_RETRY_MS } = {}) {
  let key = "";
  let why = "not read yet";
  let triedAt = -Infinity;
  let loading = null;
  const load = () => {
    triedAt = now();
    loading = (async () => {
      const raw = await written();
      if (!raw) {
        const cloud = fromCloud ? await fromCloud() : null;
        if (cloud?.value) {
          key = cloud.value;
          why = "";
          return;
        }
        why = cloud ? `no router key: ${cloud.error || "the AWS secret is empty"}` : `no ${ROUTER_KEY_NAME} in the environment or the hub .env`;
        return;
      }
      const found = await resolve(raw);
      if (found?.error || !found?.value) {
        why = `could not read ${ROUTER_KEY_NAME}: ${found?.error || "empty"}`;
        return;
      }
      key = found.value;
      why = "";
    })().catch((wrong) => { why = String(wrong?.message || wrong); }).finally(() => { loading = null; });
    return loading;
  };
  return {
    now() {
      if (!key && !loading && now() - triedAt >= retryMs) load();
      return key;
    },
    why: () => why,
    forget(reason = "the key was refused, reading it again") {
      key = "";
      why = reason;
      triedAt = -Infinity;
    },
    load,
  };
}
