import { execFile, spawn } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { request } from "node:http";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";

export const ANOTHER_HIVE_OWNS_THE_SOCKET = 75;
export const SOCKET_POLL_MS = 15000;
const TOKEN = /^[A-Za-z0-9_]{20,255}$/;

export function socketAnswers(socketPath, timeout = 1200) {
  return new Promise((tell) => {
    const ask = request({ socketPath, path: "/", method: "GET", timeout }, (res) => { res.resume(); tell(res.statusCode > 0 && res.statusCode < 500); });
    ask.on("error", () => tell(false));
    ask.on("timeout", () => { ask.destroy(); tell(false); });
    ask.end();
  });
}

const shellSays = (shell, args) => new Promise((done) => {
  execFile(shell, args, { timeout: 20000 }, (wrong, out) => done(String(out || "").trim().split("\n").filter(Boolean).pop() || ""));
});

export async function githubToken({ shell = process.env.SHELL || "/bin/zsh", say = shellSays } = {}) {
  const asked = 'printf %s "${GH_TOKEN:-$GITHUB_TOKEN}"';
  for (const args of [["-ilc", asked], ["-lc", asked], ["-lc", "gh auth token"]]) {
    const said = await say(shell, args);
    if (TOKEN.test(said)) return said;
  }
  return "";
}

export function serverDirOf({ appDir, hiveHome, read = readFileSync, exists = existsSync }) {
  const { readCurrent, pickJsRoot } = createRequire(join(appDir, "main.js"))("./main/ota.js");
  let build = {};
  try { build = JSON.parse(read(join(appDir, "build.json"), "utf8")); } catch {}
  const print = String(build.shell || "");
  if (!print) return appDir;
  const root = pickJsRoot({ home: hiveHome, print, current: readCurrent(join(hiveHome, "js", "current.json"), read), exists, shipped: Number(build.release) || 0, read });
  return root ? join(root, "app") : appDir;
}

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

export async function runInBackground({ appDir, env = process.env, answers = socketAnswers, token = githubToken, start = spawnServer, wait = pause, serverDir = serverDirOf, log = console.log }) {
  const hiveHome = env.HIVE_HOME || join(homedir(), ".hive");
  for (;;) {
    while (await answers(env.HIVE_SOCK)) await wait(SOCKET_POLL_MS);
    const found = await token();
    const cwd = serverDir({ appDir, hiveHome });
    log(`hive background: starting the server from ${cwd}`);
    const code = await start({ cwd, env: { ...env, HIVE_APP_SHIPPED: appDir, HIVE_BACKGROUND: "1", ...(found ? { GH_TOKEN: found } : {}) } });
    if (code === ANOTHER_HIVE_OWNS_THE_SOCKET || code === 0) { await wait(2000); continue; }
    return code;
  }
}

function spawnServer({ cwd, env }) {
  return new Promise((done) => {
    const child = spawn(process.execPath, ["./server.mjs"], { cwd, env, stdio: "inherit" });
    child.on("error", () => done(1));
    child.on("exit", (code) => done(code ?? 1));
  });
}
