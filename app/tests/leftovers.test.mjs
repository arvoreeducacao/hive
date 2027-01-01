import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { lendsToAnother, lentPackages, onlyOnThisMachine, scratchRoot, sweepScratch } from "../lib/leftovers.mjs";

const HOUR = 60 * 60 * 1000;
const CLOSED = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const BUSY = "bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee";
const OPEN = "11111111-2222-3333-4444-555555555555";
const fresh = (name) => realpathSync(mkdtempSync(join(tmpdir(), name)));
const age = (path, hours) => utimesSync(path, (Date.now() - hours * HOUR) / 1000, (Date.now() - hours * HOUR) / 1000);

function put(path, hours, text = "draft") {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  age(path, hours);
  return path;
}

const git = async (args) => {
  try { return { ok: true, out: execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }) }; }
  catch { return { ok: false, out: "" }; }
};

function repository() {
  const home = fresh("leftovers-");
  const run = (cwd, ...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "init.defaultBranch=main", ...args], { cwd, stdio: "ignore" });
  const remote = join(home, "remote.git");
  const main = join(home, "main");
  run(home, "init", "--bare", remote);
  run(home, "clone", remote, main);
  writeFileSync(join(main, ".gitignore"), "node_modules\n.env\nbackups/\n*.tsbuildinfo\n");
  writeFileSync(join(main, "a.txt"), "a");
  run(main, "add", ".");
  run(main, "commit", "-m", "first");
  run(main, "push", "origin", "HEAD:main");
  run(main, "fetch", "origin");
  const copy = join(home, "copy");
  run(main, "worktree", "add", "-b", "task", copy);
  return { home, main, copy, run };
}

test("the drafts of a closed chat go after a quiet day, and those of an open, busy or unknown chat stay", async () => {
  const root = fresh("scratch-");
  const chat = (id, hours) => { const file = put(join(root, "-work", id, "scratchpad", "a.txt"), hours); age(join(root, "-work", id), 30); return file; };
  const closed = chat(CLOSED, 30);
  const busy = chat(BUSY, 2);
  const open = chat(OPEN, 30);
  const other = put(join(root, "-work", "notes", "a.txt"), 30);
  const said = await sweepScratch({ root, closedIds: new Set([CLOSED, BUSY]) });
  assert.equal(said.gone, 1);
  assert.equal(existsSync(join(root, "-work", CLOSED)), false, closed);
  for (const path of [busy, open, other]) assert.equal(existsSync(path), true, path);
});

test("a link inside the drafts is dropped without following it", { skip: process.platform === "win32" }, async () => {
  const root = fresh("scratch-");
  const outside = put(join(fresh("kept-"), "mine.txt"), 1);
  put(join(root, "-work", CLOSED, "a.txt"), 30);
  symlinkSync(dirname(outside), join(root, "-work", CLOSED, "link"));
  age(join(root, "-work", CLOSED), 30);
  await sweepScratch({ root, closedIds: new Set([CLOSED]), now: Date.now() + 30 * HOUR });
  assert.equal(existsSync(join(root, "-work", CLOSED)), false);
  assert.equal(existsSync(outside), true);
});

test("the drafts live where Claude Code puts them", () => {
  assert.equal(scratchRoot({ env: { CLAUDE_CODE_TMPDIR: "/nowhere" }, platform: "linux", uid: 501 }), join("/nowhere", "claude-501"));
});

test("a copy with everything on the remote holds nothing only this machine has, packages and a copied env included", async () => {
  const { copy, main, run } = repository();
  put(join(copy, ".husky", "pre-commit"), 1);
  run(copy, "add", ".");
  run(copy, "commit", "-m", "hook");
  run(copy, "push", "origin", "HEAD:main");
  put(join(copy, "node_modules", "x", "index.js"), 1);
  put(join(copy, "tsconfig.tsbuildinfo"), 1);
  put(join(copy, ".husky", "_", "h"), 1);
  put(join(copy, ".husky", "_", ".gitignore"), 1, "*");
  put(join(copy, ".env"), 1, "PORT=1");
  put(join(main, ".env"), 1, "PORT=1");
  assert.equal(await onlyOnThisMachine(copy, git, main), "");
});

test("an env that differs from the origin, and a git hook of this machine only, keep the copy", async () => {
  const env = repository();
  put(join(env.copy, ".env"), 1, "PORT=2");
  assert.equal(await onlyOnThisMachine(env.copy, git, env.main), "ignored");
  put(join(env.main, ".env"), 1, "PORT=1");
  assert.equal(await onlyOnThisMachine(env.copy, git, env.main), "ignored");
  const hook = repository();
  put(join(hook.copy, ".husky", "pre-push"), 1);
  put(join(hook.copy, ".husky", ".gitignore"), 1, "*");
  assert.equal(await onlyOnThisMachine(hook.copy, git, hook.main), "ignored");
});

test("a loose file, a commit that never left, and an ignored folder nothing rebuilds each keep the copy", async () => {
  const loose = repository();
  writeFileSync(join(loose.copy, "new.txt"), "n");
  assert.equal(await onlyOnThisMachine(loose.copy, git), "loose");
  const ahead = repository();
  writeFileSync(join(ahead.copy, "b.txt"), "b");
  ahead.run(ahead.copy, "add", ".");
  ahead.run(ahead.copy, "commit", "-m", "second");
  assert.equal(await onlyOnThisMachine(ahead.copy, git), "ahead");
  const ignored = repository();
  put(join(ignored.copy, "backups", "rows.json"), 1);
  assert.equal(await onlyOnThisMachine(ignored.copy, git), "ignored");
  assert.equal(await onlyOnThisMachine(join(ignored.home, "missing"), git), "unreadable");
});

test("a copy whose packages another copy uses through a link is seen as lending", { skip: process.platform === "win32" }, async () => {
  const home = fresh("lent-");
  const lender = join(home, "lender");
  const user = join(home, "user");
  mkdirSync(join(lender, "node_modules"), { recursive: true });
  mkdirSync(join(user, "web"), { recursive: true });
  symlinkSync(join(lender, "node_modules"), join(user, "web", "node_modules"));
  const lent = await lentPackages([lender, user], git);
  assert.equal(lent.length, 1);
  assert.equal(lendsToAnother(lender, lent), true);
  assert.equal(lendsToAnother(user, lent), false);
});

test("a link deep inside a copy is found beside its package.json", { skip: process.platform === "win32" }, async () => {
  const { copy, home, run } = repository();
  const lender = join(home, "lender");
  mkdirSync(join(lender, "node_modules"), { recursive: true });
  put(join(copy, "apps", "site", "web", "package.json"), 1, "{}");
  run(copy, "add", ".");
  symlinkSync(join(lender, "node_modules"), join(copy, "apps", "site", "web", "node_modules"));
  const lent = await lentPackages([lender, copy], git);
  assert.equal(lendsToAnother(lender, lent), true);
  assert.equal(lendsToAnother(copy, lent), false);
});
