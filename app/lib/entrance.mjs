import { existsSync } from "node:fs";
import { mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";

export const DEVICE_PAGE = "https://github.com/login/device";
export const SIGN_IN_PATIENCE = 15 * 60 * 1000;
export const PROJECTS_ASKED = 100;

const LOOK_EVERY = 2000;
const LEAVING_PATIENCE = 5000;
const DEVICE_CODE = /\b([A-Z0-9]{4}-[A-Z0-9]{4})\b/;
const SIGN_IN_ENDED = /\[hive\] the sign-in command ended/;
const NO_NETWORK = /could not resolve host|couldn't resolve|network is (?:down|unreachable)|error connecting to|no such host|timed? ?out|connection (?:reset|refused|was)|early eof|unexpected disconnect|enotfound|rpc failed/i;
const REPO_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const PRIVATE_FOLDERS = new Set(["Applications", "Desktop", "Documents", "Downloads", "Library", "Movies", "Music", "Pictures", "Public"]);
const LENT_TOOL = /[\\/]tools[\\/](?:[0-9a-f]{12}[\\/])?gh[\\/]bin[\\/]/i;

const PROJECTS = `query($first: Int!) { viewer { login repositories(first: $first, isArchived: false, orderBy: {field: PUSHED_AT, direction: DESC}, affiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER], ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]) { nodes { name pushedAt owner { login } manifest: object(expression: "HEAD:hive.json") { oid } } } } }`;

const lastLine = (text) => String(text || "").split(/[\r\n]+/).map((line) => line.trim()).filter(Boolean).pop() || "";

export const reasonOf = (text) => (NO_NETWORK.test(String(text || "")) ? "network" : "other");

export function deviceCodeOf(text) {
  return DEVICE_CODE.exec(String(text || ""))?.[1] || "";
}

export function progressOf(text) {
  const all = [...String(text || "").matchAll(/(Receiving objects|Resolving deltas|Updating files):\s+(\d{1,3})%/g)].pop();
  if (!all) return 0;
  const [, part, said] = all;
  const percent = Math.min(100, Number(said));
  if (part === "Receiving objects") return Math.round(percent * 0.9);
  return Math.min(99, (part === "Resolving deltas" ? 90 : 95) + Math.round(percent * 0.05));
}

export function projectsFrom(answer) {
  const viewer = answer?.data?.viewer;
  if (!viewer) return null;
  const list = (viewer.repositories?.nodes || [])
    .filter((one) => one?.owner?.login && REPO_NAME.test(one.name || ""))
    .map((one) => ({ owner: one.owner.login, name: one.name, pushedAt: one.pushedAt || "", team: !!one.manifest, mine: one.owner.login === viewer.login, here: "" }));
  return { login: viewer.login, list };
}

export function projectAsked(text) {
  const said = String(text || "").trim().replace(/^(?:https?:\/\/)?(?:www\.)?github\.com[/:]/i, "").replace(/^git@github\.com:/i, "").replace(/\.git$/i, "").replace(/\/+$/, "");
  const [owner, name, ...rest] = said.split("/");
  if (rest.length || !/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(owner || "") || !REPO_NAME.test(name || "")) return null;
  return { owner, name };
}

export function credentialHelperFor(gh) {
  return LENT_TOOL.test(String(gh || "")) ? "!gh auth git-credential" : "";
}

export async function placesOf(home, { list = readdir, exists = existsSync } = {}) {
  const names = await list(home, { withFileTypes: true }).catch(() => []);
  const folders = names.filter((one) => one.isDirectory() && !one.name.startsWith(".") && !PRIVATE_FOLDERS.has(one.name)).map((one) => join(home, one.name));
  return (name) => [home, ...folders].map((folder) => join(folder, name)).find((folder) => exists(join(folder, ".git"))) || "";
}

export function createEntrance({ home, shr, start, which, agentLook, installAgent, runProvider, isAgent, now = () => Date.now(), wait = (ms) => new Promise((done) => setTimeout(done, ms)), exists = existsSync, env = process.env }) {
  const live = { agent: null, github: null, clone: null };
  const turns = { agent: 0, github: 0, clone: 0 };
  const running = { github: null, clone: null };
  let leaving = Promise.resolve();

  const begin = (kind, first) => {
    const turn = ++turns[kind];
    live[kind] = first;
    return {
      holds: () => turns[kind] === turn,
      say: (more) => { if (turns[kind] === turn) live[kind] = { ...live[kind], ...more }; }
    };
  };

  const stop = (kind) => {
    turns[kind] += 1;
    live[kind] = null;
    const child = running[kind];
    running[kind] = null;
    try { child?.kill(); } catch {}
  };

  async function followAgent(id, turn) {
    const before = await agentLook(id);
    if (!turn.holds()) return;
    if (before.signed) return turn.say({ state: "done", email: before.email });
    if (!before.installed) {
      turn.say({ state: "installing" });
      const made = await installAgent(id);
      if (!turn.holds()) return;
      if (made.error) return turn.say({ state: "failed", at: "install", reason: reasonOf(made.error), why: lastLine(made.error) });
      turn.say({ state: "opening" });
    }
    const opened = await runProvider("sign-in", { provider: id, name: "default", opensItself: true });
    if (!turn.holds()) return;
    if (opened.error) return turn.say({ state: "failed", at: "sign-in", reason: reasonOf(opened.error), why: lastLine(opened.error) });
    turn.say({ state: "waiting", url: opened.url || "" });
    const until = now() + SIGN_IN_PATIENCE;
    while (turn.holds() && now() < until) {
      await wait(LOOK_EVERY);
      if (!turn.holds()) return;
      const [seen, screen] = await Promise.all([agentLook(id), runProvider("screen", { provider: id })]);
      if (!turn.holds()) return;
      if (seen.signed) {
        await runProvider("close", { provider: id });
        return turn.say({ state: "done", email: seen.email });
      }
      if (screen.url) turn.say({ url: screen.url });
      if (!screen.open || SIGN_IN_ENDED.test(screen.text || "")) break;
    }
    if (!turn.holds()) return;
    await runProvider("close", { provider: id });
    turn.say({ state: "failed", at: "sign-in", reason: "closed", why: "" });
  }

  function signInAgent(id) {
    if (!isAgent(id)) return { error: "no agent goes by that name" };
    const turn = begin("agent", { id, state: "opening", url: "", email: "", reason: "", why: "" });
    followAgent(id, turn).catch((wrong) => turn.say({ state: "failed", at: "sign-in", reason: "other", why: String(wrong?.message || wrong) }));
    return { ok: true, ...look() };
  }

  async function stopAgent() {
    const id = live.agent?.id;
    stop("agent");
    if (id) await runProvider("close", { provider: id });
    return { ok: true, ...look() };
  }

  async function keepGitReady() {
    const gh = await which("gh");
    const helper = credentialHelperFor(gh);
    if (helper) {
      await shr("git", ["config", "--global", "--replace-all", "credential.https://github.com.helper", helper], { timeout: 8000 });
    } else {
      await shr("gh", ["auth", "setup-git", "--hostname", "github.com"], { timeout: 12000 });
    }
    const [name, email] = await Promise.all(["user.name", "user.email"].map((key) => shr("git", ["config", "--global", key], { timeout: 8000 })));
    if (name.out?.trim() && email.out?.trim()) return;
    const asked = await shr("gh", ["api", "user"], { timeout: 12000 });
    let who = null;
    try { who = JSON.parse(asked.out); } catch { return; }
    if (!who?.login) return;
    if (!name.out?.trim()) await shr("git", ["config", "--global", "user.name", who.name || who.login], { timeout: 8000 });
    if (!email.out?.trim()) await shr("git", ["config", "--global", "user.email", who.email || `${who.id}+${who.login}@users.noreply.github.com`], { timeout: 8000 });
  }

  function signInGithub() {
    stop("github");
    const turn = begin("github", { state: "opening", code: "", url: DEVICE_PAGE, login: "", reason: "", why: "" });
    const { GH_TOKEN, GITHUB_TOKEN, ...clean } = env;
    const child = start("gh", ["auth", "login", "--hostname", "github.com", "--git-protocol", "https", "--web"], { env: { ...clean, NO_COLOR: "1", GH_PROMPT_DISABLED: "1" } });
    running.github = child;
    let said = "";
    const hear = (chunk) => {
      said = `${said}${chunk}`.slice(-4000);
      const code = deviceCodeOf(said);
      if (code && live.github?.state === "opening") turn.say({ state: "waiting", code });
    };
    child.stdout?.on("data", hear);
    child.stderr?.on("data", hear);
    child.on("error", (wrong) => turn.say({ state: "failed", reason: "other", why: wrong.message }));
    child.on("close", async (code) => {
      if (!turn.holds()) return;
      running.github = null;
      if (code !== 0) return turn.say({ state: "failed", reason: /expired/i.test(said) ? "expired" : reasonOf(said), why: lastLine(said) });
      delete env.GH_TOKEN;
      delete env.GITHUB_TOKEN;
      await keepGitReady().catch(() => {});
      const who = await shr("gh", ["api", "user", "--jq", ".login"], { timeout: 12000 });
      turn.say({ state: "done", login: who.ok ? lastLine(who.out) : "" });
    });
    return { ok: true, ...look() };
  }

  async function projects() {
    const asked = await shr("gh", ["api", "graphql", "-f", `query=${PROJECTS}`, "-F", `first=${PROJECTS_ASKED}`], { timeout: 30000, maxBuffer: 1 << 24 });
    let read = null;
    try { read = projectsFrom(JSON.parse(asked.out)); } catch {}
    if (!read) return { error: lastLine(asked.error) || "GitHub did not answer", reason: reasonOf(asked.error) };
    const hereOf = await placesOf(home, { exists });
    return { ok: true, login: read.login, projects: read.list.map((one) => ({ ...one, here: hereOf(one.name) })) };
  }

  async function reserveFolder(name) {
    const root = join(home, "Hive");
    await mkdir(root, { recursive: true });
    for (let copy = 1; copy < 100; copy += 1) {
      const folder = join(root, copy === 1 ? name : `${name}-${copy}`);
      try {
        await mkdir(folder);
        return folder;
      } catch (wrong) {
        if (wrong.code !== "EEXIST") throw wrong;
      }
    }
    throw new Error(`there are too many copies of ${name} in the Hive folder`);
  }

  async function clone({ owner, name }) {
    const asked = projectAsked(`${owner}/${name}`);
    if (!asked) return { error: "that is not the name of a project on GitHub" };
    stop("clone");
    const held = turns.clone;
    await Promise.race([leaving, wait(LEAVING_PATIENCE)]);
    let folder = "";
    try { folder = await reserveFolder(asked.name); } catch (wrong) { return { error: String(wrong.message || wrong) }; }
    const clean = () => rm(folder, { recursive: true, force: true }).catch(() => {});
    if (turns.clone !== held) {
      await clean();
      return { ok: true, ...look() };
    }
    const turn = begin("clone", { state: "running", name: asked.name, folder, percent: 0, reason: "", why: "" });
    const child = start("gh", ["repo", "clone", `${asked.owner}/${asked.name}`, folder, "--", "--progress"], { env: { ...env, NO_COLOR: "1", GH_PROMPT_DISABLED: "1", GIT_TERMINAL_PROMPT: "0" } });
    running.clone = child;
    let said = "";
    const hear = (chunk) => {
      said = `${said}${chunk}`.slice(-4000);
      turn.say({ percent: Math.max(live.clone?.percent || 0, progressOf(said)) });
    };
    child.stdout?.on("data", hear);
    child.stderr?.on("data", hear);
    leaving = new Promise((left) => {
      let ended = false;
      const end = async (code, broke = "") => {
        if (ended) return;
        ended = true;
        if (code !== 0 || !turn.holds()) await clean();
        left();
        if (!turn.holds()) return;
        running.clone = null;
        if (code === 0) return turn.say({ state: "done", percent: 100 });
        turn.say({ state: "failed", reason: reasonOf(said), why: broke || lastLine(said) });
      };
      child.on("error", (wrong) => end(1, wrong.message));
      child.on("close", (code) => end(code));
    });
    return { ok: true, ...look() };
  }

  const look = () => ({ agent: live.agent, github: live.github, clone: live.clone });

  async function act(action, asked = {}) {
    if (action === "agent-sign-in") return signInAgent(String(asked.agent || ""));
    if (action === "agent-code") return runProvider("type", { provider: live.agent?.id || "", text: String(asked.code || "").trim() });
    if (action === "agent-cancel") return stopAgent();
    if (action === "github-sign-in") return signInGithub();
    if (action === "github-cancel") { stop("github"); return { ok: true, ...look() }; }
    if (action === "projects") return projects();
    if (action === "clone") return clone({ owner: String(asked.owner || ""), name: String(asked.name || "") });
    if (action === "clone-cancel") { stop("clone"); return { ok: true, ...look() }; }
    return { error: "unknown action" };
  }

  return { look, act };
}
