import { accessSync, chmodSync, constants, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { createRexTmux, fileStore, rexCliEnv, singleQuoted } from "./rex-tmux.mjs";
import { runner } from "./rex-tmux-main.mjs";

export const LAUNCHER_MAIN = join(dirname(fileURLToPath(import.meta.url)), "rex-tmux-main.mjs");

export function findOnPath(name, pathValue, runnable = isRunnable) {
  for (const dir of String(pathValue || "").split(delimiter)) {
    if (!dir) continue;
    const file = join(dir, name);
    if (runnable(file)) return file;
  }
  return "";
}

function isRunnable(file) {
  try { accessSync(file, constants.X_OK); return true; } catch { return false; }
}

export function launcherScript({ node, main, rex, realTmux, stateDir }) {
  return [
    "#!/bin/sh",
    `HIVE_REX_BIN=${singleQuoted(rex)}`,
    `HIVE_REAL_TMUX=${singleQuoted(realTmux)}`,
    `HIVE_REX_STATE=${singleQuoted(stateDir)}`,
    "export HIVE_REX_BIN HIVE_REAL_TMUX HIVE_REX_STATE",
    `exec ${singleQuoted(node)} ${singleQuoted(main)} "$@"`,
    ""
  ].join("\n");
}

export function installLauncher({ home, node, main = LAUNCHER_MAIN, rex, realTmux }) {
  const binDir = join(home, "rex-tmux", "bin");
  const stateDir = join(home, "rex-tmux", "state");
  mkdirSync(binDir, { recursive: true, mode: 0o700 });
  mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  const file = join(binDir, "tmux");
  const temp = `${file}.${process.pid}`;
  writeFileSync(temp, launcherScript({ node, main, rex, realTmux, stateDir }), { mode: 0o755 });
  chmodSync(temp, 0o755);
  renameSync(temp, file);
  return { binDir, file, stateDir };
}

export function setUpRex({ home, env = process.env, node = process.execPath, main = LAUNCHER_MAIN, spawn } = {}) {
  const shimDir = join(home, "rex-tmux", "bin");
  const searchPath = String(env.PATH || "").split(delimiter).filter((dir) => dir && dir !== shimDir).join(delimiter);
  const rex = findOnPath("rex", searchPath);
  if (!rex) return { error: "rex is not on the PATH" };
  const realTmux = findOnPath("tmux", searchPath);
  const installed = installLauncher({ home, node, main, rex, realTmux });
  env.PATH = [installed.binDir, searchPath].join(delimiter);
  const mux = createRexTmux({ rex: runner(rex, { env: rexCliEnv(env) }), real: realTmux ? runner(realTmux) : null, store: fileStore(installed.stateDir), env, spawn });
  return { mux, rex, realTmux, tmux: installed.file, stateDir: installed.stateDir };
}

export function execFileOf(mux) {
  return (file, args, options, done) => {
    const answer = typeof options === "function" ? options : done;
    mux.run((args || []).map(String)).then((said) => {
      if (said.attach) return answer?.(Object.assign(new Error("attaching needs a terminal"), { code: 1 }), "", "attaching needs a terminal");
      if (said.code === 0) return answer?.(null, said.out || "", said.err || "");
      return answer?.(Object.assign(new Error(String(said.err || "").trim() || `tmux answered ${said.code}`), { code: said.code }), said.out || "", said.err || "");
    }, (wrong) => answer?.(wrong, "", String(wrong?.message || wrong)));
  };
}
