import { randomUUID } from "node:crypto";
import { mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { githubRepoOf } from "../lib/config.mjs";
import { currentNames } from "../lib/github-names.mjs";
import { freeFolder, hubProjects, isProject, PROJECT_WORKTREES } from "../lib/hub-projects.mjs";
import {
  BRANCH_NOW_ARGS,
  DIRTY_ARGS,
  ORIGIN_ARGS,
  PR_WORK_FIELDS,
  branchExistsArgs,
  branchHolder,
  catchUpArgs,
  chatChoicesOf,
  chatTitleOf,
  checkoutPlan,
  lastLineOf,
  originIs,
  prChatName,
  prCheckoutArgs,
  prFacts,
  prWorkPrompt,
  prWorktreeFolder,
  readPrWorkAsk,
  refusalOf,
  upstreamArgs,
  worktreeAddArgs
} from "../lib/pr-work.mjs";

const GH_WAIT = 25000;
const FETCH_WAIT = 30000;
const WORKTREE_WAIT = 60000;
const CHECKOUT_WAIT = 90000;
const WORK_KEPT_MS = 10 * 60 * 1000;
const PR_NOT_THERE = /could not resolve to (a|an) (repository|pullrequest)|no pull requests found|could not find|\b404\b/i;

const refusal = (status, error) => Object.assign(new Error(error), { status });

const reasonOf = (said) => lastLineOf(said?.error) || "no reason given";

export function createPrWorkDomain({ gh, git, spawn, hub }) {
  let gitTurn = Promise.resolve();
  const inGitTurn = (work) => {
    const run = gitTurn.then(work);
    gitTurn = run.catch(() => {});
    return run;
  };

  async function readPr(ask) {
    const said = await gh(["pr", "view", String(ask.number), "-R", ask.repo, "--json", PR_WORK_FIELDS], { timeout: GH_WAIT });
    let raw = null;
    try { raw = said.ok ? JSON.parse(said.out) : null; } catch {}
    if (raw && typeof raw === "object") return prFacts(raw, ask);
    if (PR_NOT_THERE.test(String(said.error || ""))) throw refusal(404, "GitHub says this pull request does not exist");
    throw refusal(502, `gh did not return this PR: ${reasonOf(said)}`);
  }

  async function renamedFolderOf(ask) {
    const folders = await Promise.all(hubProjects(hub).map(async ({ name }) => ({ name, repo: githubRepoOf((await git(join(hub, name), ORIGIN_ARGS)).out) })));
    const cloned = folders.filter(({ repo }) => repo);
    if (!cloned.length) return "";
    const names = await currentNames(gh, [ask.repo, ...cloned.map(({ repo }) => repo)]);
    const wanted = names.get(ask.repo.toLowerCase());
    return (wanted && cloned.find(({ repo }) => names.get(repo) === wanted)?.name) || "";
  }

  async function hubFolderOf(ask) {
    const known = isProject(hub, ask.name);
    if (known && originIs((await git(join(hub, ask.name), ORIGIN_ARGS)).out, ask.repo)) return ask.name;
    const renamed = await renamedFolderOf(ask);
    if (renamed) return renamed;
    if (known) throw refusal(409, `the ${ask.name} folder in the hub is not a clone of ${ask.repo}`);
    throw refusal(409, `${ask.name} is not in the hub; clone ${ask.repo} into the hub first`);
  }

  async function placeInWorktree(ask, facts, folder) {
    const dir = join(hub, folder);
    const plan = checkoutPlan(facts, ask.number);
    if (plan.error) throw refusal(409, plan.error);
    const fetched = await git(dir, plan.fetch, FETCH_WAIT);
    if (!fetched.ok) throw refusal(502, `git could not fetch the PR from origin: ${reasonOf(fetched)}`);
    const holder = branchHolder((await git(dir, ["worktree", "list", "--porcelain"])).out, plan.local);
    if (holder && existsSync(holder)) return { plan, cwd: holder, tree: holder, branch: plan.local, reused: true };
    if (holder) await git(dir, ["worktree", "remove", "--force", holder]);
    const fresh = !(await git(dir, branchExistsArgs(plan))).ok;
    const home = join(hub, PROJECT_WORKTREES, folder);
    mkdirSync(home, { recursive: true });
    const path = freeFolder(home, prWorktreeFolder(ask.number));
    const made = await git(dir, worktreeAddArgs(plan, path, fresh), WORKTREE_WAIT);
    if (!made.ok) throw refusal(409, `git would not make the worktree: ${reasonOf(made)}`);
    let diverged = false;
    if (!fresh) {
      const upstream = upstreamArgs(plan);
      if (upstream) await git(dir, upstream);
      diverged = !(await git(path, catchUpArgs(plan), FETCH_WAIT)).ok;
    }
    return { plan, cwd: path, tree: path, branch: plan.local, diverged, made: { dir, path, branch: fresh ? plan.local : "" } };
  }

  async function placeHere(ask, facts, folder) {
    const dir = join(hub, folder);
    const dirty = await git(dir, DIRTY_ARGS);
    if (!dirty.ok) throw refusal(409, `git could not read ${folder} in the hub: ${reasonOf(dirty)}`);
    if (dirty.out.trim()) throw refusal(409, `${folder} in the hub has uncommitted changes; commit or stash them first`);
    const checked = await gh(prCheckoutArgs(ask), { cwd: dir, timeout: CHECKOUT_WAIT });
    if (!checked.ok) throw refusal(409, `gh could not check out the PR: ${reasonOf(checked)}`);
    const now = await git(dir, BRANCH_NOW_ARGS);
    return { cwd: dir, tree: "", branch: (now.ok && now.out.trim()) || facts.head };
  }

  async function placeFor(ask, facts) {
    if (ask.intent === "explain") {
      const project = isProject(hub, ask.name) ? ask.name : await renamedFolderOf(ask);
      return { project, cwd: project ? join(hub, project) : hub, tree: "", branch: "" };
    }
    const folder = await hubFolderOf(ask);
    const placed = await inGitTurn(() => (ask.place === "here" ? placeHere(ask, facts, folder) : placeInWorktree(ask, facts, folder)));
    return { project: folder, ...placed };
  }

  async function dropMade(made) {
    if (!made) return;
    await git(made.dir, ["worktree", "remove", "--force", made.path], WORKTREE_WAIT);
    if (made.branch) await git(made.dir, ["branch", "-D", made.branch]);
  }

  async function openChat(ask, facts, placed, body) {
    const prompt = prWorkPrompt({ intent: ask.intent, facts, branch: placed.branch, plan: placed.plan, place: ask.place, reused: !!placed.reused, diverged: !!placed.diverged });
    const chat = {
      name: prChatName(ask.name, ask.number),
      title: chatTitleOf(ask.number, facts.title),
      prompt,
      where: "local",
      agent: "claude",
      structured: true,
      ...chatChoicesOf(body),
      ...(placed.project ? { project: placed.project } : {}),
      ...(placed.tree ? { tree: placed.tree } : {})
    };
    try {
      return await spawn(chat);
    } catch (wrong) {
      await dropMade(placed.made).catch(() => {});
      throw refusal(500, `the chat did not open: ${String(wrong?.message || wrong)}`);
    }
  }

  async function runWork(ask, body, work) {
    try {
      const facts = await readPr(ask);
      const refused = refusalOf(ask, facts);
      if (refused) throw refusal(409, refused);
      const placed = await placeFor(ask, facts);
      work.phase = "chat";
      const job = await openChat(ask, facts, placed, body);
      return { state: "done", id: job.id, name: job.name, cwd: placed.cwd, branch: placed.branch };
    } catch (wrong) {
      return { state: "failed", error: String(wrong?.message || wrong), failedWith: wrong?.status || 500 };
    }
  }

  const works = new Map();

  const workView = (work) => {
    const { id, key, intent, place, state, phase, error, failedWith, chat } = work;
    return { ok: state !== "failed", work: id, key, intent, place, state, phase, ...(state === "done" ? { ...chat, settled: false } : {}), ...(state === "failed" ? { error, failedWith } : {}) };
  };

  function startWork(body) {
    const ask = readPrWorkAsk(body);
    if (ask.error) return { status: 400, value: { error: ask.error } };
    const choices = JSON.stringify(chatChoicesOf(body));
    const same = [...works.values()].find((one) => one.state === "working" && one.key === ask.key && one.intent === ask.intent && one.place === ask.place && one.choices === choices);
    if (same) return { status: 202, value: workView(same) };
    const work = { id: randomUUID(), key: ask.key, intent: ask.intent, place: ask.place, choices, state: "working", phase: ask.intent === "explain" ? "chat" : "branch" };
    works.set(work.id, work);
    work.finished = runWork(ask, body, work).then(({ state, ...said }) => {
      if (state === "done") work.chat = said;
      else Object.assign(work, said);
      work.state = state;
      setTimeout(() => works.delete(work.id), WORK_KEPT_MS).unref?.();
      return workView(work);
    });
    return { status: 202, value: workView(work) };
  }

  function workOf(id) {
    const work = works.get(String(id || ""));
    return work ? { status: 200, value: workView(work) } : { status: 404, value: { error: "the Hive has no such PR work; it may have ended more than 10 minutes ago" } };
  }

  const finishedWork = (id) => works.get(String(id || ""))?.finished;

  function register(on, bodyOf) {
    on("POST", "/api/prs/work", async (req, res, url, json) => {
      const said = startWork(await bodyOf(req));
      return json(said.value, said.status);
    });
    on("GET", "/api/prs/work", async (req, res, url, json) => {
      const said = workOf(url.searchParams.get("id"));
      return json(said.value, said.status);
    });
  }

  return { register, startWork, workOf, finishedWork };
}

export function registerPrWorkRoutes(on, context) {
  const domain = createPrWorkDomain(context);
  domain.register(on, context.bodyOf);
  return domain;
}
