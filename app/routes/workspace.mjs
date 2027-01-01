import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { stackOf } from "../manifest/scan.mjs";
import { repoName } from "../manifest/resolve.mjs";
import { envWithValue, moveToVault, readVaultValue, runOp, vaultSetupOf } from "../lib/hub-vault.mjs";
import { oneAtATime } from "../lib/shelf.mjs";
import { DEFAULT_GATEWAY_PORT, MANAGED_FILES, MANIFEST_FILE, SKILL_TO_WRITE, VAULT_REF, credentialAnswerOf, credentialCheckOf, credentialsOf, envValuesOf, linePlanOf, mcpEntryOf, mcpPlanOf, repoEntryOf, repoPlanOf, skillDescriptionOf, skillEntryOf, skillPlanOf, withRepoLine } from "../lib/hub-workspace.mjs";

const VAULT_CHECK_WAIT_MS = 150 * 1000;

const SYNC_WALK = [
  'for root in "$1" "$1/.worktrees"; do',
  '  [ -d "$root" ] || continue',
  '  home=$(cd -P "$root" && pwd)',
  '  renamed="/"',
  '  for link in "$root"/*; do',
  '    [ -L "$link" ] && [ -e "$link/.git" ] || continue',
  '    real=$(cd -P "$link" && pwd)',
  '    [ "${real%/*}" = "$home" ] && renamed="$renamed${real##*/}/"',
  '  done',
  '  for dir in "$root"/*/ "$root"/*/*/; do',
  '    [ -e "$dir.git" ] || continue',
  '    rel=${dir#"$root/"}',
  '    case "$renamed" in *"/${rel%%/*}/"*) continue ;; esac',
  '    branch=$(git -C "$dir" symbolic-ref --quiet --short HEAD 2>/dev/null) || continue',
  '    loose=$(git -C "$dir" status --porcelain 2>/dev/null | grep -cv " \\.worktrees/\\{0,1\\}$" | tr -d " ")',
  '    ahead=0',
  '    if git -C "$dir" rev-parse --quiet --verify "@{u}" >/dev/null 2>&1; then ahead=$(git -C "$dir" rev-list --count "@{u}..HEAD" 2>/dev/null)',
  '    elif [ -n "$(git -C "$dir" remote 2>/dev/null)" ] && ! git -C "$dir" config "branch.$branch.merge" >/dev/null 2>&1; then ahead=$(git -C "$dir" rev-list --count HEAD --not --remotes 2>/dev/null); fi',
  '    top=0; [ "$root" = "$1" ] && case "$rel" in */*/) ;; *) top=1 ;; esac',
  '    printf "%s\\t%s\\t%s\\t%s\\t%s\\n" "$(basename "${dir%/}")" "$branch" "$loose" "$ahead" "$top"',
  '  done',
  'done',
  'true'
].join("\n");

function readSyncWalk(raw) {
  const repos = [];
  for (const line of String(raw || "").split("\n")) {
    const [name, branch, loose, ahead, top] = line.split("\t");
    if (!name || !branch) continue;
    repos.push({ name, branch, loose: Number(loose) || 0, ahead: Number(ahead) || 0, top: top === "1" });
  }
  return repos;
}

function sideOf(repos) {
  const pending = repos.filter((repo) => repo.loose || repo.ahead);
  return {
    repos: repos.length,
    pending: pending.length,
    loose: pending.reduce((total, repo) => total + repo.loose, 0),
    ahead: pending.reduce((total, repo) => total + repo.ahead, 0),
    list: pending.sort((left, right) => (right.loose + right.ahead) - (left.loose + left.ahead)),
    every: repos
  };
}

export function createWorkspaceDomain({
  sh,
  inBash,
  podUp,
  onTheServer,
  hub,
  workspaceOf,
  readManifest,
  bodyOf = async () => ({}),
  shr = async () => ({ ok: false, out: "", error: "the hive cannot run commands here" }),
  gitSaid = (error) => String(error || "?").split("\n").filter(Boolean).pop() || "?",
  readFileImpl = readFile,
  writeFileImpl = writeFile,
  mkdirImpl = (path) => mkdir(path, { recursive: true }),
  existsImpl = existsSync,
  fetchImpl = globalThis.fetch,
  readdirImpl = readdir,
  stackOfImpl = stackOf,
  gatewayPort = DEFAULT_GATEWAY_PORT,
  opImpl = runOp,
  cloneTimeout = 600000,
  now = Date.now
}) {
  let syncCache = { at: 0, data: null, running: null };
  let hubCache = { at: 0, data: null, running: null };
  const jobs = new Map();
  const credentialTurn = oneAtATime();

  async function readSync(force) {
    if (!force && syncCache.data && now() - syncCache.at < 45000) return syncCache.data;
    if (!syncCache.running) {
      syncCache.running = (async () => {
        const [hereRaw, podRaw] = await Promise.all([
          sh(...inBash(`set -- ${JSON.stringify(hub)}\n${SYNC_WALK}`), { timeout: 90000 }),
          (await podUp())
            ? onTheServer(SYNC_WALK, ["$HIVE_WORKSPACE/repos"], { timeout: 90000 }).then((result) => result.out)
            : null
        ]);
        const podRepos = podRaw === null ? [] : readSyncWalk(podRaw);
        const data = { here: sideOf(readSyncWalk(hereRaw)), pod: podRaw === null || !podRepos.length ? null : sideOf(podRepos), at: new Date(now()).toISOString() };
        syncCache = { at: now(), data, running: null };
        return data;
      })().catch(() => {
        syncCache.running = null;
        return syncCache.data || { here: sideOf([]), pod: null };
      });
    }
    return syncCache.data || syncCache.running;
  }

  async function textOf(...parts) {
    return readFileImpl(join(hub, ...parts), "utf8").catch(() => null);
  }

  async function jsonOf(...parts) {
    const text = await textOf(...parts);
    if (text === null) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  async function skillFolders() {
    const entries = await readdirImpl(join(hub, ".claude", "skills"), { withFileTypes: true }).catch(() => []);
    const folders = entries.filter((entry) => entry.isDirectory() || entry.isSymbolicLink()).map((entry) => entry.name);
    const withSkill = await Promise.all(folders.map(async (name) => {
      const inside = await readdirImpl(join(hub, ".claude", "skills", name)).catch(() => []);
      return inside.some((file) => String(file?.name ?? file) === "SKILL.md") ? name : "";
    }));
    return withSkill.filter(Boolean).sort();
  }

  async function readHub(force) {
    if (!force && hubCache.data && now() - hubCache.at < 30000) return hubCache.data;
    if (force) hubCache = { ...hubCache, data: null };
    if (!hubCache.running) {
      hubCache.running = (async () => {
        const manifestText = await textOf(MANIFEST_FILE);
        const read = manifestText === null ? { state: "none" } : { ...readManifest(manifestText), path: MANIFEST_FILE };
        const [mcpJson, servers, skillDirs, envText] = await Promise.all([jsonOf(".mcp.json"), jsonOf(".mcp-servers", "servers.json"), skillFolders(), textOf(".env")]);
        const gateway = servers?.servers && typeof servers.servers === "object" ? Object.keys(servers.servers) : [];
        const data = { read, mcpJson, gateway, skillDirs, credentials: credentialsOf({ envText, servers, mcpJson }) };
        hubCache = { at: now(), data, running: null };
        return data;
      })().catch(() => {
        hubCache.running = null;
        return hubCache.data || { read: { state: "unreadable", said: "the hive could not read the hub" }, mcpJson: null, gateway: [], skillDirs: [], credentials: credentialsOf({}) };
      });
    }
    return hubCache.data || hubCache.running;
  }

  function stacksOf(repos) {
    const stacks = {};
    for (const repo of repos) {
      if (!repo.top) continue;
      try {
        stacks[repo.name] = stackOfImpl(join(hub, repo.name));
      } catch {
        stacks[repo.name] = "";
      }
    }
    return stacks;
  }

  function withJobs(repos) {
    return repos.map((repo) => {
      const job = jobs.get(repo.name);
      if (!job) return repo;
      if (job.state === "cloned" && repo.cloned) {
        jobs.delete(repo.name);
        return repo;
      }
      return { ...repo, job: { state: job.state, error: job.error || "" } };
    });
  }

  async function readWorkspace(force) {
    const [{ read, mcpJson, gateway, skillDirs, credentials }, sync] = await Promise.all([readHub(force), readSync(force)]);
    const onDisk = sync?.here?.every ?? [];
    const shaped = workspaceOf(read, onDisk, { name: basename(hub), stacks: stacksOf(onDisk), mcpJson, gateway, skillDirs, gatewayPort });
    return { ...shaped, repos: withJobs(shaped.repos), credentials, hub, at: new Date(now()).toISOString() };
  }

  async function checkCredential(asked) {
    const key = String(asked?.key ?? "").trim();
    const { credentials } = await readHub(true);
    if (!credentials.items.some((item) => item.key === key)) return { error: `${key || "?"} is not a credential of the hub` };
    const check = credentialCheckOf(key, envValuesOf(await textOf(".env")));
    const got = check.ref ? await vaultCheck(check.ref) : check.command ? await shr(check.command, check.args, { timeout: 130000 }) : null;
    return { key, ...credentialAnswerOf(check, got) };
  }

  async function vaultCheck(ref) {
    const got = await readVaultValue(ref, { op: opImpl, gateway: readThroughGateway });
    return { ok: !got.error, error: got.error || "" };
  }

  async function askGateway(route, payload, waitMs) {
    const token = ((await textOf(".mcp-servers", ".token")) || process.env.HIVE_MCP_GATEWAY_TOKEN || "").trim();
    if (!token || typeof fetchImpl !== "function") return null;
    return fetchImpl(`http://127.0.0.1:${gatewayPort}${route}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(waitMs) });
  }

  async function readThroughGateway(ref) {
    const res = await askGateway("/vault/read", { refs: [ref], fresh: true }, VAULT_CHECK_WAIT_MS);
    if (!res) throw new Error("the gateway has no credential here");
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(body.error || `the gateway answered ${res.status}`), { status: res.status });
    if (typeof body.values?.[ref] !== "string") throw new Error("the gateway did not answer the reference");
    return body.values[ref];
  }

  function moveCredential(asked) {
    return credentialTurn(() => moveCredentialNow(asked));
  }

  async function moveCredentialNow(asked) {
    const key = String(asked?.key ?? "").trim();
    const { credentials } = await readHub(true);
    const item = credentials.items.find((one) => one.key === key);
    if (!item) return { error: `${key || "?"} is not a credential of the hub` };
    if (item.kind !== "file") return { error: `${key} is not in the .env file` };
    const envText = await textOf(".env");
    const moved = await moveToVault({ key, value: envValuesOf(envText)[key], op: opImpl });
    if (!moved.ok) return { key, ok: false, reason: moved.reason || "vault-failed", detail: moved.error };
    await writeFileImpl(join(hub, ".env"), envWithValue(envText, key, moved.ref));
    invalidateSync();
    const reload = await gatewayReload([moved.ref]);
    return { key, ok: true, moved: true, ref: moved.ref, vault: moved.vault, reloaded: reload.reached };
  }

  async function credentialPlace(asked) {
    const key = String(asked ?? "").trim();
    const values = envValuesOf(await textOf(".env"));
    return { key, replaces: !!values[key], vault: Object.values(values).some((value) => VAULT_REF.test(value)) };
  }

  function keepCredential(asked) {
    return credentialTurn(() => keepCredentialNow(asked));
  }

  async function keepCredentialNow({ key, value, vault }) {
    const toVault = !!vault && !VAULT_REF.test(value);
    const moved = toVault ? await moveToVault({ key, value, op: opImpl }) : null;
    if (moved && !moved.ok) return { key, ok: false, reason: moved.reason || "vault-failed", error: `1Password did not keep the value: ${moved.error}` };
    const envText = await textOf(".env");
    await writeFileImpl(join(hub, ".env"), envWithValue(envText, key, moved ? moved.ref : value), { mode: 0o600 });
    invalidateSync();
    const rewritten = moved ? [moved.ref] : VAULT_REF.test(value) ? [value] : [];
    const reload = await gatewayReload(rewritten);
    return { key, ok: true, kept: moved || VAULT_REF.test(value) ? "vault" : "file", reloaded: reload.reached };
  }

  async function credentialSetup() {
    const vault = await vaultSetupOf({ op: opImpl });
    const values = envValuesOf(await textOf(".env"));
    const profiles = [...new Set(Object.entries(values).filter(([name]) => name === "AWS_PROFILE" || name.endsWith("_AWS_PROFILE")).map(([, value]) => value).filter(Boolean))];
    const sso = await Promise.all(profiles.map(async (profile) => {
      const got = await shr("aws", ["sts", "get-caller-identity", "--profile", profile, "--query", "Arn", "--output", "text"], { timeout: 30000 });
      return { profile, ok: !!got?.ok };
    }));
    return { vault, sso };
  }

  function invalidateSync() {
    syncCache = { at: 0, data: null, running: null };
    hubCache = { at: 0, data: null, running: null };
  }

  async function planRepoFor(typed, choices, cloned) {
    const [manifestText, ...managed] = await Promise.all([textOf(MANIFEST_FILE), ...MANAGED_FILES.map((file) => textOf(file))]);
    if (manifestText === null) return { error: `there is no ${MANIFEST_FILE} in the hub to write into` };
    const read = readManifest(manifestText);
    if (read.state !== "read") return { error: read.said || `${MANIFEST_FILE} did not read` };
    const files = Object.fromEntries(MANAGED_FILES.map((file, at) => [file, managed[at]]));
    return repoPlanOf({ entry: typed.entry, manifestText, files, cloned, choices });
  }

  async function planRepo(asked) {
    const typed = repoEntryOf(asked?.repo);
    if (typed.error) return { error: typed.error };
    const choices = asked?.block && typeof asked.block === "object" ? asked.block : {};
    return planRepoFor(typed, choices, existsImpl(join(hub, typed.name, ".git")));
  }

  async function settleStack(name) {
    let stack = "";
    try {
      stack = stackOfImpl(join(hub, name));
    } catch {
      return;
    }
    if (!stack || stack === "unknown") return;
    for (const file of MANAGED_FILES) {
      const text = await textOf(file);
      if (text === null) continue;
      const written = withRepoLine(text, name, stack);
      if (written.state === "updated") await writeFileImpl(join(hub, file), written.text).catch(() => {});
    }
  }

  function startClone(entry, name) {
    if (jobs.get(name)?.state === "cloning") return;
    jobs.set(name, { state: "cloning", at: now() });
    shr("gh", ["repo", "clone", entry, join(hub, name)], { timeout: cloneTimeout, cwd: hub }).then(async (r) => {
      if (!r.ok) {
        jobs.set(name, { state: "failed", error: gitSaid(r.error), at: now() });
        return;
      }
      jobs.set(name, { state: "cloned", at: now() });
      await settleStack(name);
      invalidateSync();
    }).catch((wrong) => {
      jobs.set(name, { state: "failed", error: String(wrong?.message || wrong), at: now() });
    }).finally(pumpClones);
  }

  function pumpClones() {
    if ([...jobs.values()].some((job) => job.state === "cloning")) return;
    const next = [...jobs.entries()].find(([, job]) => job.state === "queued");
    if (!next) return;
    const [name, job] = next;
    startClone(job.entry, name);
  }

  function queueClones(repos) {
    const queued = [];
    for (const repo of repos) {
      const state = jobs.get(repo.name)?.state;
      if (state === "cloning" || state === "queued") continue;
      jobs.set(repo.name, { state: "queued", entry: repo.entry, at: now() });
      queued.push(repo.name);
    }
    pumpClones();
    return queued;
  }

  function stopClones() {
    const stopped = [];
    for (const [name, job] of jobs) {
      if (job.state !== "queued") continue;
      jobs.delete(name);
      stopped.push(name);
    }
    return stopped;
  }

  async function addRepo(asked) {
    const plan = await planRepo(asked);
    if (plan.error) return plan;
    if (plan.asks) return { error: "say where the hive block goes before writing", plan: { ...plan, writes: undefined } };
    for (const [file, text] of Object.entries(plan.writes)) await writeFileImpl(join(hub, file), text);
    if (plan.clone) startClone(plan.entry, plan.name);
    invalidateSync();
    return { ok: true, cloning: plan.clone, plan: { ...plan, writes: undefined } };
  }

  async function manifestFor(asked) {
    const manifestText = await textOf(MANIFEST_FILE);
    if (manifestText === null) return { error: `there is no ${MANIFEST_FILE} in the hub to write into` };
    const read = readManifest(manifestText);
    if (read.state !== "read") return { error: read.said || `${MANIFEST_FILE} did not read` };
    const declared = read.manifest.repos.filter((entry) => typeof entry === "string").map(repoName);
    const choices = asked?.block && typeof asked.block === "object" ? asked.block : {};
    return { manifestText, declared, choices };
  }

  async function writePlan(plan) {
    for (const [file, text] of Object.entries(plan.writes)) {
      const path = join(hub, file);
      if (file.includes("/")) await mkdirImpl(dirname(path));
      await writeFileImpl(path, text);
    }
  }

  async function gatewayReload(forget = []) {
    try {
      const res = await askGateway("/reload", { forget }, 4000);
      if (!res) return { reached: false };
      const body = await res.json().catch(() => ({}));
      return { reached: res.ok, servers: body.servidores || null, missing: body.faltando || {} };
    } catch {
      return { reached: false };
    }
  }

  async function planMcp(asked) {
    const base = await manifestFor(asked);
    if (base.error) return base;
    const entry = mcpEntryOf(asked, { declared: base.declared, gatewayPort });
    if (entry.error) return { error: entry.error };
    const [mcpJsonText, serversText, envText] = await Promise.all([textOf(".mcp.json"), textOf(".mcp-servers", "servers.json"), textOf(".env")]);
    return mcpPlanOf({ entry, manifestText: base.manifestText, mcpJsonText, serversText, envText });
  }

  async function addMcp(asked) {
    const plan = await planMcp(asked);
    if (plan.error) return plan;
    await writePlan(plan);
    invalidateSync();
    const gateway = plan.kind === "stdio" ? await gatewayReload() : { reached: false };
    return { ok: true, gateway, plan: { ...plan, writes: undefined } };
  }

  async function planSkill(asked) {
    const base = await manifestFor(asked);
    if (base.error) return base;
    const entry = skillEntryOf(asked, { declared: base.declared });
    if (entry.error) return { error: entry.error };
    const agentsText = await textOf("AGENTS.md");
    const exists = existsImpl(join(hub, ".claude", "skills", entry.name, "SKILL.md"));
    return skillPlanOf({ entry, manifestText: base.manifestText, agentsText, exists, choices: base.choices });
  }

  async function addSkill(asked) {
    const plan = await planSkill(asked);
    if (plan.error) return plan;
    if (plan.asks) return { error: "say where the skills block goes before writing", plan: { ...plan, writes: undefined } };
    await writePlan(plan);
    invalidateSync();
    return { ok: true, plan: { ...plan, writes: undefined }, file: join(hub, ".claude", "skills", plan.name, "SKILL.md") };
  }

  async function entryOnDisk(name) {
    const remote = await shr("git", ["-C", join(hub, name), "remote", "get-url", "origin"], { timeout: 10000, cwd: hub });
    const typed = repoEntryOf(String(remote?.out || "").trim());
    if (!remote?.ok || typed.error) return { error: `${name} has no GitHub remote the hive can write as org/name` };
    if (typed.name !== name) return { error: `${name} is checked out from ${typed.entry}, whose name differs` };
    return typed;
  }

  async function planRepoLine(name, choices) {
    const typed = await entryOnDisk(name);
    if (typed.error) return typed;
    return planRepoFor(typed, choices, true);
  }

  async function planSkillLine(name, choices) {
    const base = await manifestFor({ block: choices });
    if (base.error) return base;
    const description = skillDescriptionOf(await textOf(".claude", "skills", name, "SKILL.md")) || SKILL_TO_WRITE;
    const entry = skillEntryOf({ name, description, scope: "" }, { declared: base.declared });
    if (entry.error) return { error: entry.error };
    const agentsText = await textOf("AGENTS.md");
    return skillPlanOf({ entry, manifestText: base.manifestText, agentsText, exists: true, choices: base.choices });
  }

  async function planSkillFile(name, scope, choices) {
    const base = await manifestFor({ block: choices });
    if (base.error) return base;
    const entry = skillEntryOf({ name, description: SKILL_TO_WRITE, scope: Array.isArray(scope) ? scope.join(", ") : "" }, { declared: base.declared });
    if (entry.error) return { error: entry.error };
    const agentsText = await textOf("AGENTS.md");
    return skillPlanOf({ entry, manifestText: base.manifestText, agentsText, exists: false, choices: base.choices });
  }

  async function planMcpLine(name) {
    const manifestText = await textOf(MANIFEST_FILE);
    if (manifestText === null) return { error: `there is no ${MANIFEST_FILE} in the hub to write into` };
    return linePlanOf({ root: "mcps", name, scope: "*", manifestText });
  }

  const FIX_KINDS = ["repo-line", "clone-all", "skill-line", "skill-file", "mcp-line"];

  function fixesOf(shaped, what, name) {
    const wanted = (kind) => what === "all" || what === kind;
    const named = (item) => !name || item.name === name;
    const items = [];
    if (wanted("repo-line")) for (const r of (shaped.repos || []).filter((r) => !r.declared && r.cloned && named(r))) items.push({ what: "repo-line", name: r.name });
    if (wanted("skill-line")) for (const s of (shaped.skills || []).filter((s) => s.onDisk && !s.declared && named(s))) items.push({ what: "skill-line", name: s.name });
    if (wanted("skill-file")) for (const s of (shaped.skills || []).filter((s) => s.declared && !s.onDisk && named(s))) items.push({ what: "skill-file", name: s.name, scope: s.repos });
    if (wanted("mcp-line")) for (const m of (shaped.mcps || []).filter((m) => m.wired && !m.declared && named(m))) items.push({ what: "mcp-line", name: m.name });
    if (wanted("clone-all")) {
      const missing = (shaped.repos || []).filter((r) => r.declared && !r.cloned && !["cloning", "queued"].includes(r.job?.state));
      if (missing.length) items.push({ what: "clone-all", name: "", repos: missing.map((r) => ({ name: r.name, entry: r.entry })) });
    }
    return items;
  }

  async function planFixItem(item, choices) {
    if (item.what === "repo-line") return planRepoLine(item.name, choices);
    if (item.what === "skill-line") return planSkillLine(item.name, choices);
    if (item.what === "skill-file") return planSkillFile(item.name, item.scope, choices);
    if (item.what === "mcp-line") return planMcpLine(item.name);
    return { name: item.name, files: item.repos.map((r) => ({ file: `${r.name}/`, verdict: "new", say: "git clone" })), writes: {}, clone: item.repos.length };
  }

  async function fix(asked) {
    const what = String(asked?.what || "");
    if (what === "clone-stop") return asked?.apply ? { ok: true, stopped: stopClones() } : { plan: { items: [] } };
    if (what !== "all" && !FIX_KINDS.includes(what)) return { error: `the hive does not know how to fix ${what || "that"}` };
    const choices = asked?.block && typeof asked.block === "object" ? asked.block : {};
    const shaped = await readWorkspace(false);
    const wanted = fixesOf(shaped, what, String(asked?.name || ""));
    if (!wanted.length) return { error: "nothing here is out of step" };
    const items = [];
    let asks = false;
    for (const item of wanted) {
      const plan = await planFixItem(item, choices);
      if (plan.error) {
        items.push({ what: item.what, name: item.name, error: plan.error, files: [] });
        continue;
      }
      asks = asks || Boolean(plan.asks);
      if (asked?.apply && !plan.asks) {
        await writePlan(plan);
        if (item.what === "clone-all") queueClones(item.repos);
      }
      items.push({ what: item.what, name: item.name, asks: Boolean(plan.asks), files: plan.files, clone: plan.clone || 0 });
    }
    if (asked?.apply) {
      invalidateSync();
      return { ok: true, asks, items };
    }
    return { plan: { asks, items } };
  }

  function writeRoute(planIt, addIt) {
    return async (req, res, url, json) => {
      const asked = await bodyOf(req);
      const answer = asked?.apply ? await addIt(asked) : await planIt(asked);
      if (answer.error) return json(answer, 400);
      return json(asked?.apply ? answer : { plan: { ...answer, writes: undefined } });
    };
  }

  function register(on) {
    on(null, "/api/sync", async (req, res, url, json) => json(await readSync(!!url.searchParams.get("force"))));
    on(null, "/api/workspace", async (req, res, url, json) => json(await readWorkspace(!!url.searchParams.get("force"))));
    on("POST", "/api/workspace/repo", writeRoute(planRepo, addRepo));
    on("POST", "/api/workspace/mcp", writeRoute(planMcp, addMcp));
    on("POST", "/api/workspace/skill", writeRoute(planSkill, addSkill));
    on("POST", "/api/workspace/credential", async (req, res, url, json) => {
      const answer = await checkCredential(await bodyOf(req));
      return json(answer, answer.error ? 400 : 200);
    });
    on("POST", "/api/workspace/credential/move", async (req, res, url, json) => {
      const answer = await moveCredential(await bodyOf(req));
      return json(answer, answer.error ? 400 : 200);
    });
    on("POST", "/api/workspace/credential/setup", async (req, res, url, json) => json(await credentialSetup()));
    on("POST", "/api/workspace/fix", async (req, res, url, json) => {
      const answer = await fix(await bodyOf(req));
      return json(answer, answer.error ? 400 : 200);
    });
  }

  return { register, readSync, readWorkspace, checkCredential, moveCredential, credentialPlace, keepCredential, credentialSetup, invalidateSync, planRepo, addRepo, planMcp, addMcp, planSkill, addSkill, fix, queueClones, stopClones, jobs };
}

export function registerWorkspaceRoutes(on, context) {
  const domain = createWorkspaceDomain(context);
  domain.register(on);
  return domain;
}

export { SYNC_WALK, readSyncWalk, sideOf };
