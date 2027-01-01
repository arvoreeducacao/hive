import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { END_OLD_AUTOPUSH } from "../lib/old-autopush.mjs";

const HAS_TMUX = process.platform !== "win32" && spawnSync("tmux", ["-V"]).status === 0;

function machine() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "hv-")));
  const bin = join(root, "bin");
  mkdirSync(bin);
  mkdirSync(join(root, ".hive"));
  const tmux = execFileSync("sh", ["-c", "command -v tmux"], { encoding: "utf8" }).trim();
  writeFileSync(join(bin, "tmux"), `#!/bin/sh\nexec '${tmux}' -S '${join(root, "s")}' -f /dev/null "$@"\n`);
  chmodSync(join(bin, "tmux"), 0o755);
  const env = { ...process.env, HOME: root, PATH: `${bin}:${process.env.PATH}` };
  delete env.TMUX;
  delete env.TMUX_PANE;
  delete env.HIVE_HOME;
  const run = (line) => execFileSync("bash", ["-c", line], { encoding: "utf8", env, stdio: ["ignore", "pipe", "ignore"] }).trim();
  return { root, run, sessions: () => run("tmux list-sessions -F '#{session_name}'").split("\n").sort() };
}

test("the session an older version left pushing ends, and what it wrote down goes with it", { skip: !HAS_TMUX }, () => {
  const { root, run, sessions } = machine();
  const script = join(root, "it's the autopush.mjs");
  const state = join(root, ".hive", "autopush-state");
  writeFileSync(script, "setInterval(() => {}, 1000);");
  writeFileSync(state, "/hub/api\tabc\n");
  try {
    run(`tmux new-session -d -s autopush -c "$HOME" "cd \\"$HOME\\" || exit 1; exec '${process.execPath}' '${script.replace("'", `'\\''`)}' --daemon --hub '/a hub'"; tmux new-session -d -s autopush-of-somebody-else 'sleep 600'`);
    assert.deepEqual(sessions(), ["autopush", "autopush-of-somebody-else"]);
    const pid = Number(run("tmux list-panes -t =autopush: -F '#{pane_pid}'"));
    run(END_OLD_AUTOPUSH);
    assert.deepEqual(sessions(), ["autopush-of-somebody-else"]);
    const until = Date.now() + 5000;
    const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
    while (alive() && Date.now() < until) execFileSync("sleep", ["0.05"]);
    assert.equal(alive(), false, "the session closed and its process kept pushing");
    assert.equal(existsSync(state), false);
    run(END_OLD_AUTOPUSH);
    assert.deepEqual(sessions(), ["autopush-of-somebody-else"]);
  } finally {
    run("tmux kill-server; true");
  }
});

test("a session of that name that is not the Hive's stays", { skip: !HAS_TMUX }, () => {
  const { run, sessions } = machine();
  try {
    run("tmux new-session -d -s autopush 'sleep 600'");
    run(END_OLD_AUTOPUSH);
    assert.deepEqual(sessions(), ["autopush"]);
  } finally {
    run("tmux kill-server; true");
  }
});

test("nothing in the Hive starts it again", () => {
  for (const file of ["../server.mjs", "../../server/server.mjs"]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(source, /keepPushing|--set-upstream|[/"]autopush\.mjs"/, file);
  }
});
