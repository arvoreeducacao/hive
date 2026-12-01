import { isBranchName } from "./hub-projects.mjs";
import { slug } from "./naming.mjs";
import { prKey } from "./prs.mjs";

export const PR_WORK_INTENTS = ["work", "explain", "conflict"];

export const PR_WORK_PLACES = ["worktree", "here"];

export const PR_WORK_FIELDS = "headRefName,baseRefName,isCrossRepository,headRepositoryOwner,headRepository,maintainerCanModify,title,url,state,author,mergeable";

export const TITLE_CAP = 100;

const CHAT_NAME_CAP = 40;

const REPO_SLUG = /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9._][A-Za-z0-9._-]*$/;

const BREAKS_A_LINE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g;

const DOUBLE_QUOTES = /["\u201c\u201d\u201e\u201f\u2033\uff02]/g;

const CHAT_CHOICES = ["agent", "model", "effort", "account"];

export function readPrWorkAsk(body) {
  const key = prKey(body?.key);
  if (!key) return { error: "send the PR url or owner/repo#number" };
  const [repo, number] = key.split("#");
  if (!REPO_SLUG.test(repo)) return { error: `${repo} is not an owner/repo GitHub knows` };
  const intent = String(body?.intent || "");
  if (!PR_WORK_INTENTS.includes(intent)) return { error: "say what to do with the PR: work, explain or conflict" };
  const asked = String(body?.place || "");
  if (asked && !PR_WORK_PLACES.includes(asked)) return { error: "the place is worktree or here" };
  const place = intent === "explain" ? "" : intent === "conflict" ? "worktree" : asked || "worktree";
  const [owner, name] = repo.split("/");
  return { key, repo, owner, name, number: Number(number), intent, place };
}

export function chatChoicesOf(body) {
  const picked = {};
  for (const field of CHAT_CHOICES) {
    const value = body?.[field];
    if (typeof value === "string" && value.trim()) picked[field] = value.trim();
  }
  if (typeof body?.structured === "boolean") picked.structured = body.structured;
  return picked;
}

const plainLogin = (text) => String(text || "").replace(/[^\w.[\]/-]/g, "").slice(0, 60);

const plainRef = (text) => String(text || "").replace(/[^\w./-]/g, "").slice(0, 120);

export function prFacts(raw, ask) {
  const forkOwner = plainLogin(raw?.headRepositoryOwner?.login);
  const forkName = String(raw?.headRepository?.name || "");
  const forkRepo = `${forkOwner}/${forkName}`;
  return {
    url: `https://github.com/${ask.repo}/pull/${ask.number}`,
    title: String(raw?.title || ""),
    author: plainLogin(raw?.author?.login),
    state: String(raw?.state || "").toLowerCase(),
    head: String(raw?.headRefName || ""),
    base: plainRef(raw?.baseRefName),
    fork: raw?.isCrossRepository === true,
    forkRepo: REPO_SLUG.test(forkRepo) ? forkRepo : "",
    canPush: raw?.isCrossRepository !== true || raw?.maintainerCanModify === true,
    mergeable: String(raw?.mergeable || "").toUpperCase()
  };
}

export function refusalOf(ask, facts) {
  if (ask.intent === "explain") return "";
  if (facts.state === "merged") return "this PR is merged; there is nothing to work on";
  if (facts.state === "closed") return "this PR is closed; there is nothing to work on";
  if (ask.intent !== "conflict") return "";
  if (facts.mergeable === "MERGEABLE") return `this PR does not conflict with ${facts.base || "its base"}; there is nothing to resolve`;
  if (!facts.canPush) return "this PR comes from a fork whose author does not let maintainers push to it; the agent could not push the fix";
  return "";
}

export function prChatName(repoName, number) {
  const tail = `-${number}`;
  const stem = slug(`pr-${repoName}`).slice(0, CHAT_NAME_CAP - tail.length).replace(/-+$/, "");
  return `${stem}${tail}`;
}

export const prWorktreeFolder = (number) => `pr-${number}`;

export function oneLineTitle(title, cap = TITLE_CAP) {
  const flat = String(title || "").replace(BREAKS_A_LINE, " ").replace(DOUBLE_QUOTES, "'").replace(/\s+/g, " ").trim();
  const chars = Array.from(flat);
  return chars.length > cap ? `${chars.slice(0, cap - 1).join("").trimEnd()}\u2026` : flat;
}

export const quotedTitle = (title) => `"${oneLineTitle(title) || "untitled"}"`;

export const chatTitleOf = (number, title) => `#${number} ${oneLineTitle(title, 60)}`.trim();

function forkBranchOf(number, head) {
  const named = `pr-${number}-${head}`;
  return isBranchName(named) ? named : `pr-${number}`;
}

export function checkoutPlan(facts, number) {
  if (facts.fork) {
    const ref = `refs/pull/${number}/head`;
    return { local: forkBranchOf(number, facts.head), fetch: ["fetch", "--quiet", "origin", `+${ref}:${ref}`], start: ref, track: false };
  }
  if (!isBranchName(facts.head)) return { error: `the PR's branch ${plainRef(facts.head) || "(none)"} is not a name the Hive checks out in a worktree; open it here instead` };
  const remote = `origin/${facts.head}`;
  return { local: facts.head, fetch: ["fetch", "--quiet", "origin", `+refs/heads/${facts.head}:refs/remotes/${remote}`], start: remote, track: true };
}

export const branchExistsArgs = (plan) => ["rev-parse", "--verify", "--quiet", `refs/heads/${plan.local}`];

export function worktreeAddArgs(plan, path, fresh) {
  if (!fresh) return ["worktree", "add", path, plan.local];
  return ["worktree", "add", plan.track ? "--track" : "--no-track", "-b", plan.local, path, plan.start];
}

export const catchUpArgs = (plan) => ["merge", "--ff-only", "--quiet", plan.start];

export const upstreamArgs = (plan) => (plan.track ? ["branch", `--set-upstream-to=${plan.start}`, plan.local] : null);

export const DIRTY_ARGS = ["status", "--porcelain", "--untracked-files=no"];

export const BRANCH_NOW_ARGS = ["rev-parse", "--abbrev-ref", "HEAD"];

export const ORIGIN_ARGS = ["remote", "get-url", "origin"];

export const prCheckoutArgs = (ask) => ["pr", "checkout", String(ask.number), "-R", ask.repo];

export function branchHolder(porcelain, branch) {
  let path = "";
  for (const line of String(porcelain || "").split("\n")) {
    if (line.startsWith("worktree ")) path = line.slice(9).trim();
    else if (line.trim() === `branch refs/heads/${branch}`) return path;
  }
  return "";
}

export function originIs(url, repo) {
  const said = String(url || "").trim().toLowerCase().replace(/\/+$/, "").replace(/\.git$/, "");
  const wanted = String(repo || "").toLowerCase();
  return !!wanted && (said.endsWith(`/${wanted}`) || said.endsWith(`:${wanted}`));
}

export const lastLineOf = (text) => String(text || "").trim().split("\n").map((line) => line.trim()).filter(Boolean).pop() || "";

function checkoutNotes({ facts, plan, place, reused, diverged }) {
  const notes = [];
  if (reused) notes.push("This folder was already on that branch before this chat, so it may hold work that is not pushed yet.");
  if (diverged) notes.push(`The local branch ${plan.local} and the PR's head have diverged: reconcile them before you push.`);
  if (facts.fork && !facts.canPush) notes.push("The PR comes from a fork whose author does not let maintainers push to it, so no push will reach it.");
  else if (facts.fork && place === "worktree") {
    const remote = facts.forkRepo ? `https://github.com/${facts.forkRepo}.git` : "the fork's remote";
    notes.push(`The PR comes from a fork, so a plain push does not reach it: push with git push ${remote} HEAD:${plainRef(facts.head)}.`);
  }
  return notes;
}

export function prWorkPrompt({ intent, facts, branch = "", plan = null, place = "", reused = false, diverged = false }) {
  const title = quotedTitle(facts.title);
  const by = facts.author ? ` by ${facts.author}` : "";
  const link = `First call link_pr with ${facts.url}.`;
  if (intent === "explain") {
    return [
      `Explain ${facts.url} (${title}${by}) to the person: what it changes, why, how, and what to look at when reviewing.`,
      link,
      "Read it with pull_request_read including the body, checks, threads and diff.",
      "Do not change any file."
    ].join(" ");
  }
  const notes = checkoutNotes({ facts, plan: plan || { local: branch }, place, reused, diverged });
  const shown = plainRef(branch);
  if (intent === "conflict") {
    return [
      `${facts.url} (${title}) conflicts with ${facts.base}.`,
      `This folder has its branch ${shown} checked out.`,
      ...notes,
      link,
      `Fetch ${facts.base} from origin and bring origin/${facts.base} into the branch with a merge, resolve the conflicts keeping what both sides meant, run the checks you can, commit and push to the PR branch, then say what you resolved and how.`
    ].join(" ");
  }
  return [
    `This chat works on ${facts.url} (${title}${by}), whose branch ${shown} is checked out in this folder.`,
    ...notes,
    link,
    "Then read it with pull_request_read and wait for the person to say what to do."
  ].join(" ");
}
