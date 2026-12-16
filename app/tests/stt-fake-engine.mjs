import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import { threadId } from "node:worker_threads";

export function fakeBindings(libPath) {
  const script = JSON.parse(readFileSync(libPath, "utf8"));
  const diary = `${libPath}.calls`;
  const note = (call, more = {}) => appendFileSync(diary, `${JSON.stringify({ call, pid: process.pid, thread: threadId, ...more })}\n`);
  const runsSoFar = () => (existsSync(diary) ? readFileSync(diary, "utf8").split("\n").filter((one) => one.includes('"call":"run"')).length : 0);
  let backend = 0;
  return {
    version: () => "0.2.3",
    statusString: (code) => (code === 0 ? "ok" : `status ${code}`),
    initBackends: () => { note("initBackends"); return 0; },
    open(modelPath, asked) {
      note("open", { backend: asked, model: basename(modelPath) });
      backend = asked;
      if (script.openMs) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, script.openMs);
      return { status: 0, session: { asked } };
    },
    run(session, pcm, language) {
      const nth = runsSoFar() + 1;
      note("run", { backend, samples: pcm.length, language });
      if (nth <= (script.diesOnRuns || 0)) process.kill(process.pid, "SIGKILL");
      if (script.busyMs) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, script.busyMs);
      return 0;
    },
    fullText: () => { note("fullText"); return script.text || "words from the other process"; },
    backendOf: () => { note("backendOf"); return backend === 1 ? "CPU" : "Vulkan0"; },
    freeSession: () => note("freeSession")
  };
}
