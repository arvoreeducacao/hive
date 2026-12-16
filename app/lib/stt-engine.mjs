import { fork } from "node:child_process";
import { createRequire } from "node:module";
import { STT_DEFAULT_MODEL, engineOnDisk, modelFileToLoad, modelOnDisk, sttModel, sttPaths } from "./stt-download.mjs";

export const STT_OK = 0;

export const STT_ERR_BACKEND = 8;

export const STT_BACKEND_AUTO = 0;

export const STT_BACKEND_CPU = 1;

export const STT_IDLE_MS = 10 * 60 * 1000;

export const STT_SAMPLE_RATE = 16000;

const NATIVE_STACK = 8 << 20;

const ENGINE_CHILD = new URL("./stt-engine-child.mjs", import.meta.url);

const RUN_PARAMS = {
  struct_size: "uint64",
  task: "int32",
  timestamps: "int32",
  pnc: "int32",
  itn: "int32",
  diarize: "int32",
  language: "void *",
  target_language: "void *",
  keep_special_tags: "bool",
  family: "void *",
  spec_k_drafts: "int32"
};

const LOAD_PARAMS = { struct_size: "uint64", backend: "int32", device: "void *" };

export function koffiBindings(libPath) {
  const koffi = createRequire(import.meta.url)("koffi");
  koffi.config({ sync_stack_size: NATIVE_STACK });
  const lib = koffi.load(libPath);
  const runParams = koffi.struct(`transcribe_run_params_${process.pid}`, RUN_PARAMS);
  const loadParams = koffi.struct(`transcribe_model_load_params_${process.pid}`, LOAD_PARAMS);
  const runParamsInit = lib.func(`void transcribe_run_params_init(${runParams.name} *p)`);
  const loadParamsInit = lib.func(`void transcribe_model_load_params_init(${loadParams.name} *p)`);
  const openSession = lib.func(`int transcribe_open(const char *path, ${loadParams.name} *lp, void *sp, _Out_ void **out)`);
  const runOne = lib.func(`int transcribe_run(void *s, float *pcm, int n, ${runParams.name} *p)`);
  const getModel = lib.func("void *transcribe_get_model(void *s)");

  return {
    version: lib.func("const char *transcribe_version()"),
    statusString: lib.func("const char *transcribe_status_string(int s)"),
    initBackends: lib.func("int transcribe_init_backends(const char *dir)"),
    fullText: lib.func("const char *transcribe_full_text(void *s)"),
    freeSession: lib.func("void transcribe_session_free(void *s)"),
    backendOf: (session) => lib.func("const char *transcribe_model_backend(void *m)")(getModel(session)),
    open(modelPath, backend) {
      const params = koffi.alloc(loadParams, 1);
      loadParamsInit(params);
      if (backend !== STT_BACKEND_AUTO) koffi.encode(params, loadParams, { ...koffi.decode(params, loadParams), backend });
      const out = [null];
      const status = openSession(modelPath, params, null, out);
      return { status, session: out[0] };
    },
    run(session, pcm, language) {
      const params = koffi.alloc(runParams, 1);
      runParamsInit(params);
      if (!language) return runOne(session, pcm, pcm.length, params);
      return runOne(session, pcm, pcm.length, { ...koffi.decode(params, runParams), language: Buffer.from(`${language}\0`, "utf8") });
    }
  };
}

export function nativeSession(bindings, log = () => {}) {
  let lib = null;
  let session = null;

  function free() {
    if (!session) return;
    const leaving = session;
    session = null;
    try { lib.freeSession(leaving); } catch (wrong) { log(`stt: the session did not close cleanly (${wrong.message})`); }
  }

  return {
    open({ libPath, engineDir, modelPath, backend }) {
      if (!lib) {
        lib = bindings(libPath);
        const started = lib.initBackends(engineDir);
        if (started !== STT_OK) log(`stt: the backends started with ${lib.statusString(started)}`);
      }
      free();
      const { status, session: born } = lib.open(modelPath, backend);
      if (status !== STT_OK) return { status, why: lib.statusString(status) };
      session = born;
      const where = (() => { try { return lib.backendOf(born); } catch { return "unknown"; } })();
      return { status, backend: where };
    },
    async run({ pcm, language }) {
      if (!session) throw new Error("no model is open");
      const status = await lib.run(session, pcm, language);
      if (status !== STT_OK) return { status, why: lib.statusString(status) };
      return { status, text: String(lib.fullText(session) || "") };
    },
    free
  };
}

function inlineHost(bindings) {
  return ({ log }) => {
    let here = null;
    const native = () => (here ||= nativeSession(bindings, log));
    return {
      open: async (asked) => native().open(asked),
      run: async (asked) => native().run(asked),
      free: () => here?.free(),
      close() { here?.free(); here = null; }
    };
  };
}

export function childHost({ module = import.meta.url, name = "koffiBindings" } = {}) {
  return ({ log, gone }) => {
    let current = null;
    let asked = 0;

    const unreachable = (why) => Object.assign(new Error(`the dictation engine stopped (${why})`), { code: "gone", why });

    function hold(one) {
      const busy = one.waiting.size > 0;
      if (busy) { one.child.ref(); one.child.channel?.ref(); }
      else { one.child.unref(); one.child.channel?.unref(); }
    }

    function settle(one, id) {
      const asking = one.waiting.get(id);
      if (!asking) return null;
      one.waiting.delete(id);
      hold(one);
      return asking;
    }

    function start() {
      const child = fork(ENGINE_CHILD, [module, name], {
        serialization: "advanced",
        stdio: ["ignore", "inherit", "inherit", "ipc"],
        execArgv: [],
        windowsHide: true
      });
      const one = { child, waiting: new Map(), over: false };
      one.ready = new Promise((resolve) => { one.isReady = resolve; });
      child.on("message", (said) => {
        if (said?.ready) return one.isReady();
        if (said?.log) return log(said.log);
        const asking = settle(one, said?.id);
        if (!asking) return;
        if ("failed" in said) asking.reject(new Error(said.failed));
        else asking.resolve(said.answer);
      });
      const over = (why) => {
        if (one.over) return;
        one.over = true;
        one.isReady();
        for (const asking of one.waiting.values()) asking.reject(unreachable(why));
        one.waiting.clear();
        hold(one);
        if (current !== one) return;
        current = null;
        gone(why);
      };
      child.on("exit", (code, signal) => over(signal || `exit code ${code}`));
      child.on("error", (wrong) => over(wrong.message));
      hold(one);
      return one;
    }

    function ask(op, payload) {
      const one = current || (current = start());
      const id = ++asked;
      return new Promise((resolve, reject) => {
        one.waiting.set(id, { resolve, reject });
        hold(one);
        one.ready.then(() => {
          if (one.over) return;
          const missed = (wrong) => settle(one, id)?.reject(unreachable(wrong.message));
          try { one.child.send({ id, op, ...payload }, (wrong) => wrong && missed(wrong)); } catch (wrong) { missed(wrong); }
        });
      });
    }

    function end() {
      const one = current;
      if (!one) return;
      current = null;
      one.ready.then(() => {
        if (!one.over) one.child.send({ op: "close" }, () => {});
      });
    }

    return {
      open: (asking) => ask("open", asking),
      run: (asking) => ask("run", asking),
      free: end,
      close: end
    };
  };
}

export function createSttEngine({
  home,
  platform = process.platform,
  arch = process.arch,
  env = process.env,
  userHome,
  bindings,
  host = bindings ? inlineHost(bindings) : childHost(),
  log = () => {},
  idleMs = STT_IDLE_MS,
  now = Date.now
} = {}) {
  const where = { env, ...(userHome ? { home: userHome } : {}) };
  let loaded = false;
  let backend = "";
  let asked = STT_BACKEND_AUTO;
  let loadedAt = 0;
  let idleTimer = null;
  let queue = Promise.resolve();
  let chosen = STT_DEFAULT_MODEL;
  let opening = null;
  let era = 0;
  let closedIn = -1;
  let writing = 0;
  const native = host({ log, gone: lost });

  const paths = () => sttPaths(home, { platform, arch });

  function wake() {
    clearTimeout(idleTimer);
    if (!idleMs) return;
    idleTimer = setTimeout(() => (writing ? wake() : unload("it sat idle")), idleMs);
    idleTimer.unref?.();
  }

  function forget() {
    clearTimeout(idleTimer);
    idleTimer = null;
    loaded = false;
    backend = "";
    opening = null;
    era += 1;
  }

  function unload(why = "asked to") {
    if (!loaded && !opening) {
      clearTimeout(idleTimer);
      idleTimer = null;
      return false;
    }
    forget();
    native.free();
    log(`stt: the model left memory — ${why}`);
    return true;
  }

  function lost(why) {
    if (!loaded) return;
    forget();
    log(`stt: the dictation engine stopped (${why}), so the model left memory`);
  }

  function choose(model) {
    const wanted = sttModel(model).id;
    if (wanted === chosen) return false;
    unload(`the model changed to ${wanted}`);
    chosen = wanted;
    asked = STT_BACKEND_AUTO;
    return true;
  }

  async function tryOpen(modelPath, want) {
    const { libPath, engineDir } = paths();
    try {
      return await native.open({ libPath, engineDir, modelPath, backend: want });
    } catch (wrong) {
      if (wrong.code === "gone") return { gone: wrong.why };
      throw wrong;
    }
  }

  async function tryRun(pcm, language) {
    try {
      return await native.run({ pcm, language });
    } catch (wrong) {
      if (wrong.code === "gone") return { gone: wrong.why };
      throw wrong;
    }
  }

  function reopen() {
    if (era === closedIn) throw Object.assign(new Error("dictation closed while the model was opening"), { code: "closed" });
    return load();
  }

  async function openModel() {
    if (engineOnDisk(home, { platform, arch }) !== "ready") {
      throw Object.assign(new Error("the dictation engine is not on this machine yet"), { code: "no-engine" });
    }
    const modelPath = modelFileToLoad(home, { ...where, model: chosen });
    if (!modelPath) {
      throw Object.assign(new Error("the dictation model is not on this machine yet"), { code: "no-model" });
    }
    const mine = era;
    const startedAt = now();
    let out = await tryOpen(modelPath, asked);
    if (mine !== era) return reopen();
    if ((out.gone || out.status === STT_ERR_BACKEND) && asked !== STT_BACKEND_CPU) {
      log(out.gone
        ? `stt: the engine stopped while the graphics backend opened the model (${out.gone}) — falling back to the processor`
        : "stt: the graphics backend refused the model — falling back to the processor");
      asked = STT_BACKEND_CPU;
      out = await tryOpen(modelPath, asked);
      if (mine !== era) return reopen();
    }
    if (out.gone) {
      throw Object.assign(new Error(`the model did not open: the dictation engine stopped (${out.gone})`), { code: "open" });
    }
    if (out.status !== STT_OK) {
      throw Object.assign(new Error(`the model did not open: ${out.why}`), { code: "open" });
    }
    loaded = true;
    opening = null;
    backend = out.backend;
    loadedAt = now() - startedAt;
    log(`stt: ${chosen} is in memory on ${backend}, ${loadedAt}ms to load`);
    wake();
    return { loaded: true, backend, ms: loadedAt };
  }

  async function load() {
    if (loaded) { wake(); return { loaded: true, backend }; }
    if (!opening) {
      const mine = era;
      opening = openModel().catch((wrong) => {
        if (era === mine) opening = null;
        throw wrong;
      });
    }
    return opening;
  }

  async function runOnce(pcm, language) {
    await load();
    writing += 1;
    try {
      const startedAt = now();
      const ranOn = backend;
      let out = await tryRun(pcm, language);
      if ((out.gone || out.status === STT_ERR_BACKEND) && asked !== STT_BACKEND_CPU) {
        log(out.gone
          ? `stt: the engine stopped mid-run on ${ranOn} (${out.gone}) — falling back to the processor`
          : "stt: the graphics backend gave out mid-run — falling back to the processor");
        unload("the backend gave out");
        asked = STT_BACKEND_CPU;
        await load();
        out = await tryRun(pcm, language);
      }
      if (out.gone) {
        throw Object.assign(new Error(`the words did not come out: the dictation engine stopped (${out.gone})`), { code: "run" });
      }
      if (out.status !== STT_OK) {
        throw Object.assign(new Error(`the words did not come out: ${out.why}`), { code: "run" });
      }
      wake();
      return { text: String(out.text || "").trim(), ms: now() - startedAt, backend };
    } finally {
      writing -= 1;
    }
  }

  function transcribe(pcm, { language = "" } = {}) {
    if (!(pcm instanceof Float32Array) || pcm.length === 0) {
      return Promise.reject(Object.assign(new Error("there was no sound to write down"), { code: "empty" }));
    }
    const mine = queue.then(() => runOnce(pcm, language), () => runOnce(pcm, language));
    queue = mine.catch(() => {});
    return mine;
  }

  function status() {
    return {
      engine: engineOnDisk(home, { platform, arch }),
      active: chosen,
      model: modelOnDisk(home, { ...where, model: chosen }),
      loaded,
      backend: backend || null,
      loadMs: loaded ? loadedAt : 0
    };
  }

  return {
    status,
    choose,
    load,
    transcribe,
    unload: () => unload("asked to"),
    close() {
      unload("the hive is closing");
      closedIn = era;
      native.close();
    }
  };
}
