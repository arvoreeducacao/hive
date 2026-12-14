import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TURN_COUNTS_AT_ONCE, createTurnCheckpoints, gitRunner, numstatOf } from "../lib/turn-checkpoints.mjs";

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } });

function repo() {
  const dir = mkdtempSync(join(tmpdir(), "ckpt-"));
  git(dir, "init", "-q", "-b", "main");
  writeFileSync(join(dir, "a.txt"), "one\n");
  writeFileSync(join(dir, ".gitignore"), "ignored.txt\n");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "start");
  return dir;
}

test("a turn is kept as a hidden commit, the user's stage is left alone, and a turn with no change keeps nothing new", async () => {
  const dir = repo();
  const ck = createTurnCheckpoints();
  writeFileSync(join(dir, "a.txt"), "one\nstaged\n");
  git(dir, "add", "a.txt");
  const first = await ck.capture("seat-a", dir);
  assert.equal(first.ordinal, 1);
  assert.equal(git(dir, "diff", "--cached", "--name-only").trim(), "a.txt", "what the user staged is still staged");
  assert.equal(git(dir, "for-each-ref", "refs/heads").split("\n").filter(Boolean).length, 1, "no branch was made");
  assert.deepEqual(await ck.capture("seat-a", dir), { same: true, ordinal: 1 });
  writeFileSync(join(dir, "b.txt"), "new file\n");
  writeFileSync(join(dir, "ignored.txt"), "never kept\n");
  const second = await ck.capture("seat-a", dir);
  assert.equal(second.ordinal, 2);
  const turns = await ck.turns("seat-a", dir);
  assert.deepEqual(turns.map((one) => [one.ordinal, one.added, one.removed, one.files]), [[1, 0, 0, 0], [2, 1, 0, 1]]);
  const said = await ck.diff("seat-a", dir, 2);
  assert.match(said.patch, /\+\+\+ b\/b\.txt/);
  assert.doesNotMatch(said.patch, /ignored/);
  assert.ok(readdirSync(join(dir, ".git")).every((name) => !name.startsWith("hive-checkpoint-index")), "the temporary index is gone");
});

test("going back puts the files of that turn back, keeps what was there as a new checkpoint, and leaves ignored files alone", async () => {
  const dir = repo();
  const ck = createTurnCheckpoints();
  await ck.capture("seat-b", dir);
  writeFileSync(join(dir, "a.txt"), "changed\n");
  writeFileSync(join(dir, "c.txt"), "made later\n");
  writeFileSync(join(dir, "ignored.txt"), "keep me\n");
  const back = await ck.restore("seat-b", dir, 1);
  assert.equal(back.ok, true);
  assert.equal(back.kept, 2);
  assert.equal(readFileSync(join(dir, "a.txt"), "utf8"), "one\n");
  assert.equal(existsSync(join(dir, "c.txt")), false);
  assert.equal(readFileSync(join(dir, "ignored.txt"), "utf8"), "keep me\n");
  const forward = await ck.restore("seat-b", dir, 2);
  assert.equal(forward.ok, true);
  assert.equal(readFileSync(join(dir, "c.txt"), "utf8"), "made later\n");
});

test("the observer keeps a baseline the first time and a checkpoint when a turn ends", async () => {
  const dir = repo();
  const ck = createTurnCheckpoints();
  const seat = (state) => ({ name: "seat-c", where: "local", state, trees: [{ path: dir }] });
  await ck.observe([seat("idle")]);
  assert.equal((await ck.list("seat-c", dir)).length, 1);
  await ck.observe([seat("working")]);
  writeFileSync(join(dir, "d.txt"), "turn work\n");
  await ck.observe([seat("working")]);
  assert.equal((await ck.list("seat-c", dir)).length, 1, "nothing is kept mid-turn");
  await ck.observe([seat("done")]);
  assert.equal((await ck.list("seat-c", dir)).length, 2);
  await ck.observe([{ ...seat("done"), where: "cloud", name: "other" }]);
  assert.equal((await ck.list("other", dir)).length, 0, "cloud chats are not touched from here");
  await ck.observe([{ name: "on-main", where: "local", state: "idle", trees: [{ path: dir, main: true }] }]);
  assert.equal((await ck.list("on-main", dir)).length, 0, "a main checkout is left alone — only worktrees are kept");
});

test("a bad seat name or a folder outside git keeps nothing", async () => {
  const ck = createTurnCheckpoints();
  assert.ok((await ck.capture("../x", repo())).error);
  assert.ok((await ck.capture("seat-d", mkdtempSync(join(tmpdir(), "nogit-")))).error);
});

test("each turn says which files it touched and how many lines each one gained and lost, a renamed file under its new name", async () => {
  const dir = repo();
  const ck = createTurnCheckpoints();
  writeFileSync(join(dir, "long.txt"), Array.from({ length: 20 }, (_, n) => `line ${n}`).join("\n") + "\n");
  await ck.capture("seat-e", dir);
  renameSync(join(dir, "long.txt"), join(dir, "moved.txt"));
  writeFileSync(join(dir, "a.txt"), "uno\ntwo\n");
  await ck.capture("seat-e", dir);
  const [, turn] = await ck.turns("seat-e", dir);
  assert.deepEqual(turn.paths, [{ path: "a.txt", added: 2, removed: 1 }, { path: "moved.txt", added: 0, removed: 0 }]);
  assert.deepEqual([turn.files, turn.added, turn.removed], [2, 2, 1]);
});

test("git's numstat is read with binaries as zero and renames under the name they took", () => {
  assert.deepEqual(numstatOf("3\t1\tsrc/a.ts\0-\t-\tlogo.png\0" + "0\t2\t\0old.ts\0new.ts\0"), [
    { path: "src/a.ts", added: 3, removed: 1 },
    { path: "logo.png", added: 0, removed: 0 },
    { path: "new.ts", added: 0, removed: 2 }
  ]);
});

test("a turn too quick to be seen working is kept all the same, by the answer it left", async () => {
  const dir = repo();
  const ck = createTurnCheckpoints();
  const seat = (at) => ({ name: "seat-f", where: "local", state: "idle", finish: at ? { at } : undefined, trees: [{ path: dir }] });
  await ck.observe([seat("")]);
  writeFileSync(join(dir, "quick.txt"), "done between two looks\n");
  await ck.observe([seat("2026-10-22T19:14:32.728Z")]);
  assert.equal((await ck.list("seat-f", dir)).length, 2);
  await ck.observe([seat("2026-10-22T19:14:32.728Z")]);
  assert.equal((await ck.list("seat-f", dir)).length, 2, "the same answer seen again keeps nothing new");
});

function countingGit({ refuse = 0 } = {}) {
  const real = gitRunner();
  const seen = { counts: 0, inFlight: 0, most: 0, refused: 0 };
  const run = async (args, options) => {
    if (args[0] !== "diff" || args[1] !== "--numstat") return real(args, options);
    seen.counts += 1;
    if (seen.refused < refuse) {
      seen.refused += 1;
      return { ok: false, out: "", error: "fatal: bad object" };
    }
    seen.inFlight += 1;
    seen.most = Math.max(seen.most, seen.inFlight);
    try { return await real(args, options); } finally { seen.inFlight -= 1; }
  };
  return { run, seen };
}

async function turnsMade(ck, seat, dir, count) {
  await ck.capture(seat, dir);
  for (let n = 1; n < count; n++) {
    writeFileSync(join(dir, `turn-${n}.txt`), `${"line\n".repeat(n)}`);
    await ck.capture(seat, dir);
  }
}

test("each turn is counted by git once, at most four at a time, and read back from memory after that", async () => {
  const dir = repo();
  const git = countingGit();
  const ck = createTurnCheckpoints({ run: git.run });
  await turnsMade(ck, "seat-g", dir, 8);
  const first = await ck.turns("seat-g", dir);
  assert.equal(git.seen.counts, 7);
  assert.equal(git.seen.most, TURN_COUNTS_AT_ONCE);
  assert.deepEqual(first.map((one) => one.added), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(first.slice(1).map((one) => one.paths.map((file) => file.path)), [1, 2, 3, 4, 5, 6, 7].map((n) => [`turn-${n}.txt`]));
  const again = await ck.turns("seat-g", dir);
  assert.equal(git.seen.counts, 7, "a pair of commits never changes, so it is never counted twice");
  assert.deepEqual(again, first);
});

test("a count git refused is shown as nothing and asked again the next time", async () => {
  const dir = repo();
  const git = countingGit({ refuse: 1 });
  const ck = createTurnCheckpoints({ run: git.run });
  await turnsMade(ck, "seat-h", dir, 2);
  const [, refused] = await ck.turns("seat-h", dir);
  assert.deepEqual([refused.added, refused.removed, refused.files, refused.paths], [0, 0, 0, []]);
  const [, counted] = await ck.turns("seat-h", dir);
  assert.deepEqual([counted.added, counted.files], [1, 1]);
  assert.equal(git.seen.counts, 2);
});

test("the folders of a chat are told when its turn ends and when its files go back to a checkpoint", async () => {
  const dir = repo();
  const main = repo();
  const told = [];
  const ck = createTurnCheckpoints({ onFilesChanged: (path) => told.push(path) });
  const seat = (state) => ({ name: "seat-i", where: "local", state, trees: [{ path: dir }, { path: main, main: true }] });
  await ck.observe([seat("idle")]);
  await ck.observe([seat("working")]);
  assert.deepEqual(told, [], "nothing is told before a turn ends");
  await ck.observe([seat("done")]);
  assert.deepEqual(told, [dir, main]);
  told.length = 0;
  writeFileSync(join(dir, "a.txt"), "changed\n");
  await ck.restore("seat-i", dir, 1);
  assert.deepEqual(told, [dir]);
});

test("a listener that throws never breaks the checkpoint of the turn", async () => {
  const dir = repo();
  const ck = createTurnCheckpoints({ onFilesChanged: () => { throw new Error("listener broke"); } });
  const seat = (state) => ({ name: "seat-j", where: "local", state, trees: [{ path: dir }] });
  await ck.observe([seat("working")]);
  writeFileSync(join(dir, "e.txt"), "turn work\n");
  await ck.observe([seat("done")]);
  assert.equal((await ck.list("seat-j", dir)).length, 2, "the baseline and the turn are both kept");
});
