import { mkdir, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ensureGateway, hubFor } from "../gateway/mcp-gateway.mjs";
import { codeModeWanted } from "./agents.mjs";
import { builtinClaudePath, chosenClaude } from "./claude-binary.mjs";
import { claudeEnv, claudeMcpServers, claudeOptions } from "./claude-options.mjs";
import { hiveRoot, sideOf, spareSockPath, stateDir } from "./paths.mjs";
import { parseCommand } from "./protocol.mjs";
import { importSdk } from "./sdk-module.mjs";
import { aFullPaneMustNeverWedgeTheSeat, arg } from "./seat-core.mjs";
import { configFaces } from "./spare-fit.mjs";
import { callbacksBoundLater, holdSpare } from "./warm-session.mjs";

aFullPaneMustNeverWedgeTheSeat();

const OWNER_LOOK_MS = 2000;
const LEAVE_WITHIN_MS = 2000;
const id = arg("--spare");
const cwd = arg("--cwd");
if (!/^[a-z0-9-]+$/i.test(id) || !cwd) {
  console.error("usage: node spare.mjs --spare <id> --cwd <dir> --session-id <id> --idle-ms <ms> [--owner <pid>] [--model <model>] [--effort <level>] [--fast] [--autocompact <size>]");
  process.exit(2);
}

const HERE = dirname(fileURLToPath(import.meta.url));
const base = stateDir();
const side = sideOf(base);
const sock = spareSockPath(base, id);
const startedAt = Date.now();
const idleMs = Number(arg("--idle-ms")) || 60_000;

for (const key of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "HIVE_SEAT", "CLAUDE_ENV_FILE"]) delete process.env[key];
if (base === hiveRoot()) process.env.IS_SANDBOX = "1";
process.env.HIVE_SIDE = side;
process.env.HIVE_STATE_DIR = base;
claudeEnv(process.env);

const configDir = process.env.CLAUDE_CONFIG_DIR || "";
const later = callbacksBoundLater();
const builtin = builtinClaudePath();
const claude = chosenClaude({ builtin });

function launchOptions(gateway) {
  const { hive, ...mcpServers } = claudeMcpServers({ name: "", side, base, cwd, configDir, gateway });
  const { bind, ...callbacks } = later;
  const options = claudeOptions({
    cwd,
    side,
    nameless: true,
    codeMode: codeModeWanted({ env: process.env }),
    mcpServers,
    model: arg("--model"),
    sessionId: arg("--session-id"),
    effortLevel: arg("--effort"),
    fastMode: process.argv.includes("--fast"),
    autocompactAsked: arg("--autocompact"),
    claudePath: claude.path && claude.path !== builtin ? claude.path : "",
    ...callbacks,
  });
  if (options.extraArgs) delete options.extraArgs["remote-control"];
  return options;
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

let trouble = "";
let ready = false;
let claimed = false;
let leaving = false;

async function warmUp() {
  const [sdk, gateway] = await Promise.all([
    importSdk(),
    ensureGateway({ hub: hubFor(cwd) }).catch((e) => ({ ok: false, reason: String(e?.message || e) })),
  ]);
  const options = launchOptions(gateway);
  const spare = { startedAt, options, faces: { ...configFaces({ configDir, cwd, hub: hubFor(cwd) }), claude: claude.version || "" }, bind: later.bind };
  spare.warming = sdk.startup({ options });
  spare.warming.then(() => { ready = true; }, (e) => { trouble = String(e?.message || e); });
  return spare;
}

const born = warmUp();
born.catch((e) => { trouble = String(e?.message || e); });

async function leave() {
  leaving = true;
  setTimeout(() => process.exit(0), LEAVE_WITHIN_MS);
  await rm(sock, { force: true }).catch(() => {});
  const spare = await born.catch(() => null);
  const warm = await Promise.resolve(spare?.warming).catch(() => null);
  try { warm?.close(); } catch {}
  process.exit(0);
}

const quit = () => { if (!leaving) void leave(); };
const idle = setTimeout(quit, idleMs);
const owner = Number(arg("--owner")) || 0;
const orphaned = owner ? setInterval(() => { if (!isAlive(owner)) quit(); }, OWNER_LOOK_MS) : null;

function refusalOf(cmd) {
  if (claimed) return "this spare already became a chat";
  if (leaving) return "this spare is on its way out";
  if (trouble) return trouble;
  const driver = String(cmd.argv?.[0] || "");
  if (dirname(resolve(driver)) !== HERE) return "the chat runs another engine";
  return "";
}

async function become({ argv, env = {}, title = "" }) {
  clearTimeout(idle);
  clearInterval(orphaned);
  server.close();
  process.off("SIGTERM", quit);
  process.off("SIGINT", quit);
  await rm(sock, { force: true }).catch(() => {});
  process.argv = [process.argv[0], ...argv.map(String)];
  for (const [key, value] of Object.entries(env)) process.env[key] = String(value);
  if (title) process.title = title;
  const spare = await born.catch(() => null);
  if (spare) holdSpare(spare);
  await import(pathToFileURL(argv[0]).href);
}

const answers = {
  state: (cmd, reply) => reply({ ok: !trouble && !leaving, ready, error: trouble, pid: process.pid, age_ms: Date.now() - startedAt }),
  leave: (cmd, reply) => { reply({ ok: true, pid: process.pid }); quit(); },
  claim: (cmd, reply) => {
    const refused = refusalOf(cmd);
    if (refused) return reply({ ok: false, error: refused });
    claimed = true;
    reply({ ok: true, pid: process.pid });
    become(cmd).catch((e) => { console.error(e); process.exit(1); });
  },
};

const server = createServer((conn) => {
  let buf = "";
  conn.on("error", () => {});
  conn.on("data", (data) => {
    buf += data;
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const cmd = parseCommand(buf.slice(0, nl).trim());
      buf = buf.slice(nl + 1);
      const reply = (said) => { try { conn.write(`${JSON.stringify(said)}\n`); } catch {} };
      if (Object.hasOwn(answers, cmd?.type)) answers[cmd.type](cmd, reply);
      else reply({ ok: false, error: "a spare takes state, claim or leave" });
    }
  });
});

process.on("SIGTERM", quit);
process.on("SIGINT", quit);

await mkdir(dirname(sock), { recursive: true });
await rm(sock, { force: true });
server.listen(sock);
