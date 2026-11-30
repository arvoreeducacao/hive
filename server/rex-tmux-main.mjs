import { execFile, spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { createRexTmux, fileStore, paintScreen, rexCliEnv } from "./rex-tmux.mjs";

export const FAST_POLL_MS = 120;
export const SLOW_POLL_MS = 800;
export const WRITE_BATCH_MS = 8;
export const ALIVE_EVERY_TICKS = 8;

export function runner(file, { env = process.env } = {}) {
  return (args) => new Promise((done) => {
    execFile(file, args, { env, timeout: 15000, maxBuffer: 32 << 20 }, (wrong, out, err) => done({
      ok: !wrong,
      code: wrong ? (typeof wrong.code === "number" ? wrong.code : 1) : 0,
      out: String(out || ""),
      error: wrong ? String(err || wrong.message || "").trim() : ""
    }));
  });
}

export function muxFromEnv(env = process.env) {
  const stateDir = env.HIVE_REX_STATE || join(homedir(), ".hive", "rex-tmux");
  return createRexTmux({
    rex: runner(env.HIVE_REX_BIN || "rex", { env: rexCliEnv(env) }),
    real: env.HIVE_REAL_TMUX ? runner(env.HIVE_REAL_TMUX) : null,
    store: fileStore(stateDir),
    env
  });
}

export async function watchBlock(mux, { blockId, mirror }, { input = process.stdin, output = process.stdout, signals = null, wait = (ms) => new Promise((done) => setTimeout(done, ms)) } = {}) {
  let closed = false;
  let pending = "";
  let flushing = null;
  let lastPaint = "";
  let delay = FAST_POLL_MS;

  const flush = async () => {
    while (pending) {
      const data = pending;
      pending = "";
      await mux.write(blockId, data);
    }
    flushing = null;
    delay = FAST_POLL_MS;
  };

  const sizeUp = async () => {
    if (output.columns > 0 && output.rows > 0) await mux.resize(blockId, output.columns, output.rows);
  };

  const stop = () => { closed = true; };
  if (input.isTTY) input.setRawMode?.(true);
  input.on?.("data", (chunk) => {
    pending += chunk.toString("utf8");
    if (!flushing) flushing = wait(WRITE_BATCH_MS).then(flush);
  });
  input.on?.("end", stop);
  output.on?.("resize", () => { sizeUp().catch(() => {}); lastPaint = ""; });
  signals?.on("SIGHUP", stop);
  signals?.on("SIGTERM", stop);

  await sizeUp();
  let tick = 0;
  while (!closed) {
    tick += 1;
    if (!mux.mirrorAlive(mirror)) break;
    const seen = await mux.screen(blockId);
    if (seen.error) break;
    const painted = paintScreen(seen);
    if (painted !== lastPaint) {
      output.write(painted);
      lastPaint = painted;
      delay = FAST_POLL_MS;
    } else {
      delay = Math.min(SLOW_POLL_MS, Math.round(delay * 1.5));
    }
    if (tick % ALIVE_EVERY_TICKS === 0 && !(await mux.alive(blockId))) {
      const last = await mux.screen(blockId);
      if (!last.error) output.write(paintScreen(last));
      break;
    }
    await wait(delay);
  }
  if (input.isTTY) input.setRawMode?.(false);
  input.pause?.();
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const mux = muxFromEnv(env);
  const said = await mux.run(argv);
  if (said.attach) {
    if (said.attach.real) {
      const ran = spawnSync(env.HIVE_REAL_TMUX, ["attach-session", ...said.attach.argv], { stdio: "inherit" });
      return ran.status ?? 1;
    }
    await watchBlock(mux, said.attach, { signals: process });
    return 0;
  }
  if (said.out) process.stdout.write(said.out);
  if (said.err) process.stderr.write(said.err);
  return said.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((code) => process.exit(code), (wrong) => {
    process.stderr.write(`${wrong?.message || wrong}\n`);
    process.exit(1);
  });
}
