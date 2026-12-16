import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { SHELL_LINE_MAX, clipOutput, placeToRun, runShellLine, shellLineOf, shellProgram, taskkillTree, withoutAnsi } from "../shell-line.mjs";

test("a line that opens with ! is a shell line, and two of them keep it out of the history", () => {
  assert.deepEqual(shellLineOf("!git status"), { command: "git status", quiet: false });
  assert.deepEqual(shellLineOf("!  ls  "), { command: "ls", quiet: false });
  assert.deepEqual(shellLineOf("!!git status"), { command: "git status", quiet: true });
  for (const line of ["git status", "!", "!!", ""]) assert.equal(shellLineOf(line), null, line);
});

test("colour codes are stripped and a long output keeps its head and tail", () => {
  assert.equal(withoutAnsi("\x1b[32mok\x1b[0m \x1b]0;title\x07done"), "ok done");
  const whole = clipOutput("short", 100);
  assert.deepEqual(whole, { output: "short", truncated: false });
  const long = clipOutput(`${"a".repeat(100)}MIDDLE${"z".repeat(100)}`, 40);
  assert.equal(long.truncated, true);
  assert.ok(long.output.startsWith("aaaa"));
  assert.ok(long.output.endsWith("zzzz"));
  assert.ok(!long.output.includes("MIDDLE"));
});

test("the line runs in the chat's folder, or at home when that folder is gone", () => {
  const dir = mkdtempSync(join(tmpdir(), "hive-shell-"));
  try {
    assert.equal(placeToRun(dir, "/fallback"), dir);
    assert.equal(placeToRun(join(dir, "gone"), "/fallback"), "/fallback");
    assert.equal(placeToRun("", "/fallback"), "/fallback");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the shell is the person's own on unix, Git's bash on windows, and cmd only on a windows with no bash", () => {
  const git = "C:\\Program Files\\Git\\bin\\bash.exe";
  assert.deepEqual(shellProgram({ platform: "win32", env: { ProgramFiles: "C:\\Program Files" }, exists: (path) => path === git }), { shell: false, program: git, args: ["-lc"] });
  assert.deepEqual(shellProgram({ platform: "win32", env: { HIVE_BASH: "D:\\tools\\bash.exe" }, exists: () => true }), { shell: false, program: "D:\\tools\\bash.exe", args: ["-lc"] });
  assert.deepEqual(shellProgram({ platform: "win32", env: {}, exists: () => false }), { shell: true, program: "", args: [] });
  const unix = shellProgram({ platform: "linux", env: { SHELL: "/definitely/not/here" } });
  assert.equal(unix.program, "/bin/sh");
  assert.deepEqual(unix.args, ["-lc"]);
});

test("a line runs, its output comes back with the exit code and the time it took", async () => {
  const dir = mkdtempSync(join(tmpdir(), "hive-shell-"));
  try {
    const windows = process.platform === "win32";
    const ran = await runShellLine({ command: `echo hello; echo oops 1>&2; ${windows ? "pwd -W" : "pwd"}; exit 3`, cwd: dir, env: { ...process.env, SHELL: "/bin/sh" } });
    assert.equal(ran.ok, true);
    assert.equal(ran.code, 3);
    assert.equal(ran.cwd, dir);
    assert.ok(ran.output.includes("hello"), ran.output);
    assert.ok(ran.output.includes("oops"), ran.output);
    assert.ok(ran.output.includes(windows ? dir.replace(/\\/g, "/") : dir), ran.output);
    assert.equal(ran.timedOut, false);
    assert.ok(ran.ms >= 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an empty or oversized line is refused before any shell starts", async () => {
  assert.equal((await runShellLine({ command: "   " })).ok, false);
  assert.equal((await runShellLine({ command: "x".repeat(SHELL_LINE_MAX + 1) })).ok, false);
});

test("a line that runs too long is stopped and says so", async () => {
  const ran = await runShellLine({ command: "echo before; sleep 5; echo after", timeoutMs: 300, env: { ...process.env, SHELL: "/bin/sh" } });
  assert.equal(ran.ok, true);
  assert.equal(ran.timedOut, true);
  assert.ok(ran.output.includes("before"), ran.output);
  assert.ok(!ran.output.includes("after"), ran.output);
  assert.ok(ran.ms < 3000, `took ${ran.ms}ms`);
});

function fakeChild(pid) {
  const child = new EventEmitter();
  child.pid = pid;
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = () => { throw new Error("a tree on windows is not stopped with child.kill"); };
  return child;
}

test("on windows the line runs in Git's bash, a timeout stops its whole tree with taskkill, and the answer comes when the shell exits even if a grandchild holds its output", async () => {
  const git = "C:\\Program Files\\Git\\bin\\bash.exe";
  const started = [], stopped = [];
  const child = fakeChild(4242);
  const handle = setInterval(() => {}, 1000);
  const ran = await runShellLine({
    command: "npm run dev",
    cwd: tmpdir(),
    env: { ProgramFiles: "C:\\Program Files" },
    platform: "win32",
    exists: (path) => path === git,
    timeoutMs: 30,
    start: (file, args, options) => {
      started.push({ file, args, options });
      setTimeout(() => child.stdout.emit("data", Buffer.from("listening\n")), 5);
      return child;
    },
    stopTree: (pid) => {
      stopped.push(pid);
      setTimeout(() => child.emit("exit", 1, null), 5);
    }
  }).finally(() => clearInterval(handle));
  assert.equal(started[0].file, git);
  assert.deepEqual(started[0].args, ["-lc", "npm run dev"]);
  assert.equal(started[0].options.windowsHide, true);
  assert.equal(started[0].options.detached, undefined);
  assert.deepEqual(stopped, [4242]);
  assert.equal(ran.timedOut, true);
  assert.equal(ran.code, 1);
  assert.ok(ran.output.includes("listening"), ran.output);
});

test("taskkill is asked for the whole tree, by force, from the system folder", () => {
  const asked = [];
  taskkillTree(77, { env: { SystemRoot: "D:\\Win" }, run: (file, args, options) => asked.push({ file, args, hidden: options.windowsHide }) });
  assert.deepEqual(asked, [{ file: "D:\\Win\\System32\\taskkill.exe", args: ["/T", "/F", "/PID", "77"], hidden: true }]);
});

test("on windows a line that leaves a process running answers when its shell is done", { skip: process.platform !== "win32" }, async () => {
  const ran = await runShellLine({ command: "sleep 4 & echo started", cwd: tmpdir() });
  assert.equal(ran.ok, true);
  assert.equal(ran.code, 0);
  assert.ok(ran.output.includes("started"), ran.output);
  assert.ok(ran.ms < 2500, `took ${ran.ms}ms`);
});
