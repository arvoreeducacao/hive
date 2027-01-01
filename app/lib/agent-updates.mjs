import { compareVersions } from "../../server/engine/claude-binary.mjs";

export const AGENT_UPDATES = {
  claude: { npm: "@anthropic-ai/claude-code", native: ["update"], knowsItsInstall: true, nativeAt: ["/.local/bin/claude", "/.local/share/claude/"] },
  codex: { npm: "@openai/codex", native: ["update"], knowsItsInstall: true, nativeAt: ["/.codex/packages/standalone/"] },
  opencode: { npm: "opencode-ai", native: ["upgrade"], knowsItsInstall: true, nativeAt: ["/.opencode/bin/opencode"] },
  kiro: { npm: "", native: ["update", "--non-interactive"], nativeAt: ["/.local/bin/kiro-cli", "/.local/share/kiro-cli/"] },
  cursor: { npm: "", native: ["update"], nativeAt: ["/.local/share/cursor-agent/", "/.local/bin/cursor-agent"] },
  gemini: { npm: "@google/gemini-cli", native: [], nativeAt: [] },
  antigravity: { npm: "", native: ["update"], nativeAt: ["/.local/bin/agy"] },
  kimi: { npm: "", native: ["upgrade", "--yes"], nativeAt: ["/.kimi-code/bin/"] },
};

export const AGENT_INSTALLS = {
  claude: { unix: "curl -fsSL https://claude.ai/install.sh | bash", windows: "irm https://claude.ai/install.ps1 | iex", dirs: ["/.local/bin"], windowsDirs: ["%USERPROFILE%\\.local\\bin"] },
  codex: { npm: "@openai/codex", dirs: [], windowsDirs: [] },
  opencode: { npm: "opencode-ai", dirs: [], windowsDirs: [] },
  kiro: { unix: "curl -fsSL https://cli.kiro.dev/install | bash", windows: "irm https://cli.kiro.dev/install.ps1 | iex", dirs: ["/.local/bin"], windowsDirs: [] },
  cursor: { unix: "curl -fsS https://cursor.com/install | bash", windows: "irm 'https://cursor.com/install?win32=true' | iex", dirs: ["/.local/bin"], windowsDirs: ["%LOCALAPPDATA%\\cursor-agent"] },
  gemini: { npm: "@google/gemini-cli", dirs: [], windowsDirs: [] },
  antigravity: { unix: "curl -fsSL https://antigravity.google/cli/install.sh | bash", windows: "irm https://antigravity.google/cli/install.ps1 | iex", dirs: ["/.local/bin"], windowsDirs: ["%LOCALAPPDATA%\\agy\\bin"] },
  kimi: { unix: "curl -fsSL https://code.kimi.com/kimi-code/install.sh | bash", windows: "irm https://code.kimi.com/kimi-code/install.ps1 | iex", dirs: ["/.kimi-code/bin"], windowsDirs: ["%USERPROFILE%\\.kimi-code\\bin"] },
};

function windowsDirOf(dir, env) {
  const filled = dir.replace(/%([A-Z_]+)%/g, (_, name) => env[name] || "");
  return filled.startsWith("\\") ? "" : filled;
}

const CARRIED_NODE = /[\\/]tools[\\/](?:[0-9a-f]{12}[\\/])?node[\\/]?$/;

export const needsOwnPrefix = ({ prefix, writable }) => !prefix || CARRIED_NODE.test(prefix) || !writable;

export function installPlanOf({ id, windows = false, home = "", env = {}, ownPrefix = false }) {
  const known = AGENT_INSTALLS[id];
  if (!known) return { action: null, command: "", dirs: [] };
  const own = !!known.npm && ownPrefix && !windows && !!home;
  const spec = own ? { ...known, dirs: ["/.local/bin"] } : known;
  const command = spec.npm ? `npm install -g ${own ? '--prefix "$HOME/.local" ' : ""}--allow-scripts=${spec.npm} ${spec.npm}@latest` : (windows ? spec.windows : spec.unix) || "";
  const dirs = windows
    ? spec.windowsDirs.map((dir) => windowsDirOf(dir, env)).filter(Boolean)
    : home ? spec.dirs.map((dir) => `${home.replace(/[\\/]+$/, "")}${dir}`) : [];
  if (!command) return { action: null, command: "", dirs };
  const action = windows
    ? { bin: "powershell", args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", command] }
    : { bin: "bash", args: ["-c", command] };
  return { action, command, dirs };
}

export function pathWith(path, dirs, delimiter = ":") {
  const held = String(path || "").split(delimiter).filter(Boolean);
  const missing = (dirs || []).filter((dir) => dir && !held.includes(dir));
  return [...held, ...missing].join(delimiter);
}

export const LATEST_FRESH = 3600000;
export const LATEST_RETRY = 600000;
export const LATEST_TIMEOUT = 4000;
export const AUTO_UPDATE_FIRST = 120000;
export const AUTO_UPDATE_EVERY = LATEST_FRESH;
export const AUTO_UPDATE_RETRY = 6 * LATEST_FRESH;

const slashed = (path) => String(path || "").replace(/\\/g, "/").toLowerCase();

const matches = (path, place) => (place.endsWith("/") ? path.includes(place) : path.endsWith(place) || path.endsWith(`${place}.exe`));

export function bundledWithHive(path) {
  const seen = slashed(path);
  return seen.includes("/node_modules/@anthropic-ai/claude-agent-sdk") || seen.includes("/hive/claude/");
}

export function npmPrefixOf(real, pkg) {
  const seen = String(real || "").replace(/\\/g, "/");
  const at = seen.toLowerCase().lastIndexOf(`/lib/node_modules/${pkg.toLowerCase()}/`);
  if (at < 0 || seen.slice(0, at).includes("/node_modules/")) return "";
  return at === 0 ? "/" : seen.slice(0, at);
}

const HOMEBREW_KEG = /^(.*)\/(cellar|caskroom)\/([^/]+)\/[^/]+\//i;

export function homebrewOf(real) {
  const found = HOMEBREW_KEG.exec(String(real || "").replace(/\\/g, "/"));
  if (!found) return null;
  const name = found[3];
  if (["node", "mise", "nvm", "asdf"].includes(name.toLowerCase())) return null;
  return { kind: found[2].toLowerCase() === "cellar" ? "formula" : "cask", name, prefix: found[1] };
}

export function updatePlanOf({ id, path, real, binary }) {
  const spec = AGENT_UPDATES[id];
  if (!spec || !path) return { action: null, command: "", bundled: false, brew: null };
  const command = [binary || id, ...spec.native].join(" ");
  if (id === "claude" && bundledWithHive(real || path)) return { action: null, command: "", bundled: true, brew: null };
  const places = [slashed(path), slashed(real)];
  if (spec.nativeAt.some((place) => places.some((one) => one && matches(one, place)))) {
    return { action: { bin: path, args: spec.native }, command, bundled: false, brew: null };
  }
  const prefix = spec.npm ? npmPrefixOf(real, spec.npm) : "";
  if (prefix) {
    const args = ["install", "-g", "--prefix", prefix, `--allow-scripts=${spec.npm}`, `${spec.npm}@latest`];
    return { action: { bin: "npm", args }, command: `npm ${args.join(" ")}`, bundled: false, brew: null };
  }
  const brew = homebrewOf(real);
  if (brew) {
    const args = brew.kind === "cask" ? ["upgrade", "--cask", brew.name] : ["upgrade", brew.name];
    return { action: { bin: "brew", args }, command: `brew ${args.join(" ")}`, bundled: false, brew };
  }
  if (spec.knowsItsInstall) return { action: { bin: path, args: spec.native }, command, bundled: false, brew: null };
  return { action: null, command, bundled: false, brew: null };
}

export function homebrewLatestOf(infoJson, brew) {
  try {
    const said = JSON.parse(String(infoJson || ""));
    const raw = brew.kind === "cask" ? said?.casks?.[0]?.version?.split(",")[0] : said?.formulae?.[0]?.versions?.stable;
    return typeof raw === "string" ? raw.trim() : "";
  } catch {
    return "";
  }
}

export function behindOf(current, latest) {
  return !!current && !!latest && compareVersions(current, latest) < 0;
}

export function agentsToAutoUpdate(list, tried = {}, now = Date.now()) {
  return (list || []).filter((one) => {
    if (!one.enabled || !one.installed || !one.behind || !one.canUpdate || one.updating) return false;
    const last = tried[one.id];
    return !last || last.latest !== one.latest || now - last.at >= AUTO_UPDATE_RETRY;
  });
}

export function autoUpdateSaid(tried, id, latest) {
  const last = tried[id];
  return last && last.latest === latest ? last.error || "" : "";
}

export function createAutoUpdater({ wanted, providers, update, log = () => {}, now = () => Date.now() }) {
  const tried = {};
  let running = false;

  async function run() {
    if (running) return [];
    running = true;
    const done = [];
    try {
      if (!(await wanted())) return done;
      for (const one of agentsToAutoUpdate(await providers(), tried, now())) {
        tried[one.id] = { latest: one.latest, at: now(), error: "" };
        const said = await Promise.resolve().then(() => update(one.id)).catch((wrong) => ({ error: wrong?.message || String(wrong) }));
        tried[one.id].error = said?.error || "";
        log(`${one.id} ${one.version} → ${one.latest} on its own: ${said?.error ? `failed — ${said.error}` : `now ${said?.after || "?"}`}`);
        done.push({ id: one.id, error: said?.error || "", after: said?.after || "" });
      }
      return done;
    } finally {
      running = false;
    }
  }

  return { run, said: (id, latest) => autoUpdateSaid(tried, id, latest) };
}

export function createLatestVersions({ fetchImpl = globalThis.fetch, now = () => Date.now(), runBrew = async () => "" } = {}) {
  const kept = new Map();

  async function ask(pkg) {
    const guard = new AbortController();
    const timer = setTimeout(() => guard.abort(), LATEST_TIMEOUT);
    try {
      const r = await fetchImpl(`https://registry.npmjs.org/${pkg.replace("/", "%2F")}/latest`, { headers: { accept: "application/json" }, signal: guard.signal });
      if (!r.ok) return "";
      const said = await r.json();
      return typeof said?.version === "string" ? said.version.trim() : "";
    } catch {
      return "";
    } finally {
      clearTimeout(timer);
    }
  }

  async function askBrew(brew) {
    const args = brew.kind === "cask" ? ["info", "--json=v2", "--cask", brew.name] : ["info", "--json=v2", brew.name];
    return homebrewLatestOf(await runBrew(args).catch(() => ""), brew);
  }

  return async function latestOf(id, plan = null) {
    const brew = plan?.brew || null;
    const pkg = AGENT_UPDATES[id]?.npm;
    if (!brew && !pkg) return "";
    const key = brew ? `brew:${brew.kind}:${brew.name}` : pkg;
    const held = kept.get(key);
    if (held && held.until > now()) return held.version;
    const pending = held?.pending || (brew ? askBrew(brew) : ask(pkg));
    kept.set(key, { ...(held || {}), pending });
    const version = await pending;
    kept.set(key, { version, until: now() + (version ? LATEST_FRESH : LATEST_RETRY) });
    return version;
  };
}

export function tailOfUpdate(text, lines = 6) {
  const plain = String(text || "")
    .replace(/\u001b\[\d*D\u001b\[J/g, "\n")
    .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "")
    .replace(/\r/g, "\n");
  const kept = plain.split("\n").map((one) => one.trim()).filter((one) => one && !/^[│◒◐◓◑]/.test(one));
  return kept.slice(-lines).join("\n");
}
