import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SYNC_WALK, readSyncWalk } from "../routes/workspace.mjs";
import { PULL_HEADS_ARGS, WORKTREE_STATS, createGoneReader, createPullHeads, readWorktreeStats } from "../lib/unpushed.mjs";

const git = (dir, ...args) => execFileSync("git", ["-C", dir, "-c", "user.name=seat", "-c", "user.email=seat@hive", "-c", "commit.gpgsign=false", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

const statsOf = (...paths) => readWorktreeStats(execFileSync("bash", ["-c", WORKTREE_STATS, "bash", ...paths], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));

function commit(dir, name) {
  writeFileSync(join(dir, name), name);
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", name);
  return git(dir, "rev-parse", "HEAD");
}

function hub({ remote = true } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "hive-unpushed-")));
  const main = join(root, "api");
  mkdirSync(main);
  git(main, "init", "-q", "-b", "main");
  commit(main, "one");
  if (remote) {
    git(root, "init", "-q", "--bare", "origin.git");
    git(main, "remote", "add", "origin", join(root, "origin.git"));
    git(main, "push", "-q", "origin", "main");
  }
  const tree = (name, ...how) => {
    const path = join(root, name);
    git(main, "worktree", "add", "-q", ...(how.length ? how : ["--no-track", "-b", name]), path);
    return path;
  };
  return { root, main, origin: join(root, "origin.git"), tree };
}

test("a branch that was never pushed holds its commits, with no upstream to compare with", () => {
  const { tree } = hub();
  const fresh = tree("fresh");
  const side = tree("side");
  commit(side, "two");
  commit(side, "three");
  const stats = statsOf(fresh, side);
  assert.equal(stats.get(fresh).ahead, 0, "a worktree with nothing new in it was held");
  assert.equal(stats.get(side).ahead, 2, "two commits only this computer has were called clean");
  git(side, "push", "-q", "origin", "side");
  assert.equal(statsOf(side).get(side).ahead, 0, "a push with no upstream still counts as pushed");
  commit(side, "four");
  assert.equal(statsOf(side).get(side).ahead, 1);
});

test("a commit no branch holds is counted, and so is a file nobody committed", () => {
  const { tree } = hub();
  const loose = tree("loose", "--detach");
  commit(loose, "two");
  writeFileSync(join(loose, "draft.txt"), "draft");
  const said = statsOf(loose).get(loose);
  assert.equal(said.ahead, 1);
  assert.equal(said.loose, 1);
  assert.equal(said.unread, false);
});

test("a repository with no remote compares with its other branches", () => {
  const { main, tree } = hub({ remote: false });
  const side = tree("side");
  assert.equal(statsOf(side).get(side).ahead, 0);
  commit(side, "two");
  assert.equal(statsOf(side).get(side).ahead, 1);
  git(main, "merge", "-q", "--ff-only", "side");
  assert.equal(statsOf(side).get(side).ahead, 0);
});

test("a folder git cannot read is unread, never clean", () => {
  const { root } = hub();
  const broken = join(root, "broken");
  mkdirSync(broken);
  writeFileSync(join(broken, ".git"), `gitdir: ${join(root, "nowhere")}\n`);
  assert.equal(statsOf(broken).get(broken).unread, true);
  assert.equal(readWorktreeStats("/a\tb\t0\t0\tabc\n").get("/a\tb").ahead, 0, "a tab in the path moved the numbers");
  assert.equal(readWorktreeStats("nonsense\n/a\t0\t0\n").size, 0);
});

test("a folder that is gone holds the commits no branch has, because git forgets them with it", async () => {
  const { main, tree } = hub();
  const read = createGoneReader({ git: async (args) => ({ ok: true, out: execFileSync("git", args, { encoding: "utf8" }) }) });
  const onBranch = tree("side");
  const adrift = tree("adrift", "--detach");
  const clean = tree("clean", "--detach");
  const rows = [
    { main, path: onBranch, branch: "side", tip: commit(onBranch, "two") },
    { main, path: adrift, branch: "", tip: commit(adrift, "three") },
    { main, path: clean, branch: "", tip: git(clean, "rev-parse", "HEAD") }
  ];
  for (const row of rows) rmSync(row.path, { recursive: true });
  assert.deepEqual((await Promise.all(rows.map(read))).map((said) => said.ahead), [0, 1, 0]);
  git(main, "worktree", "remove", "--force", clean);
  assert.match(git(main, "worktree", "list", "--porcelain"), new RegExp(rows[1].tip), "removing one lost folder made git forget the other");
  assert.equal((await createGoneReader({ git: async () => ({ ok: false, out: "" }) })(rows[1])).unread, true);
});

test("a branch deleted after its pull request merged is not held, and a commit made after it is", async () => {
  const { main, origin, tree } = hub();
  const merged = tree("merged");
  const tip = commit(merged, "two");
  git(merged, "push", "-q", "--set-upstream", "origin", "merged");
  git(origin, "update-ref", "refs/pull/7/head", tip);
  git(origin, "update-ref", "-d", "refs/heads/merged");
  git(main, "fetch", "-q", "--prune", "origin");
  const read = () => ({ main, path: merged, ...statsOf(merged).get(merged) });
  assert.equal(read().ahead, 1);

  let asked = 0;
  const real = createPullHeads({ git: async (args) => { asked += 1; return { ok: true, out: execFileSync("git", args, { encoding: "utf8" }) }; } });
  assert.equal((await real([read()]))[0].ahead, 0);
  assert.equal((await real([read()]))[0].ahead, 0);
  assert.equal(asked, 1, "a commit the remote is known to keep was asked about again");

  commit(merged, "three");
  assert.equal((await real([read()]))[0].ahead, 2, "work made after the merge was called pushed");
  rmSync(origin, { recursive: true });
});

test("the workspace panel counts a branch nobody pushed, and leaves alone one that merged and one with no remote", () => {
  const { root, main, origin } = hub();
  const walk = () => readSyncWalk(execFileSync("bash", ["-c", SYNC_WALK, "bash", root], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })).find((repo) => repo.name === "api").ahead;
  assert.equal(walk(), 0);
  git(main, "checkout", "-qb", "side");
  commit(main, "two");
  assert.equal(walk(), 1);
  git(main, "push", "-q", "--set-upstream", "origin", "side");
  assert.equal(walk(), 0);
  commit(main, "three");
  assert.equal(walk(), 1);
  git(origin, "update-ref", "-d", "refs/heads/side");
  git(main, "fetch", "-q", "--prune", "origin");
  assert.equal(walk(), 0);
  git(main, "remote", "remove", "origin");
  assert.equal(walk(), 0);
});

test("no answer from the remote keeps it held, one question serves a whole repository, and a no is asked again later", async () => {
  const asked = [];
  let clock = 0;
  let answer = { ok: false, out: "" };
  const countOut = createPullHeads({ now: () => clock, git: async (args) => { asked.push(args); if (!answer) throw new Error("no git"); return answer; } });
  const trees = () => [
    { main: "/hub/api", tip: "aaa", ahead: 1 },
    { main: "/hub/api", tip: "bbb", ahead: 3 },
    { main: "/hub/web", tip: "ccc", ahead: 0 }
  ];
  assert.deepEqual((await countOut(trees())).map((tree) => tree.ahead), [1, 3, 0]);
  assert.deepEqual(asked, [PULL_HEADS_ARGS("/hub/api")], "it asked once per worktree, or about a repository with nothing to ask");
  answer = { ok: true, out: "aaa\trefs/pull/1/head\n" };
  assert.deepEqual((await countOut(trees())).map((tree) => tree.ahead), [1, 3, 0]);
  assert.equal(asked.length, 1);
  clock = 11 * 60 * 1000;
  assert.deepEqual((await countOut(trees())).map((tree) => tree.ahead), [0, 3, 0]);
  answer = null;
  clock *= 2;
  assert.deepEqual((await countOut(trees())).map((tree) => tree.ahead), [0, 3, 0], "a git that would not start let a commit through");
});
