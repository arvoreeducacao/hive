import test from "node:test";
import assert from "node:assert/strict";
import { closeSync, existsSync, ftruncateSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { STT_ERR_BACKEND, STT_BACKEND_AUTO, STT_BACKEND_CPU, STT_OK, childHost, createSttEngine } from "../lib/stt-engine.mjs";
import { STT_MODEL, sttModel, sttPaths } from "../lib/stt-download.mjs";

const AS = { platform: "linux", arch: "x64" };

const noHandy = (home) => ({ env: { HF_HUB_CACHE: join(home, "no-handy") }, userHome: join(home, "nobody") });

const nests = [];

function modelSized(path, bytes) {
  const handle = openSync(path, "w");
  ftruncateSync(handle, bytes);
  closeSync(handle);
}

test.after(() => { for (const nest of nests) rmSync(nest, { recursive: true, force: true }); });

function machineWithEngine({ model = true } = {}) {
  const home = mkdtempSync(join(tmpdir(), "hive-engine-"));
  const paths = sttPaths(home, AS);
  mkdirSync(paths.engineDir, { recursive: true });
  writeFileSync(paths.libPath, "pretend");
  writeFileSync(paths.contractPath, JSON.stringify({ version: "0.2.3" }));
  if (model) modelSized(paths.modelPath, STT_MODEL.bytes);
  nests.push(home);
  return home;
}

function fakeLibrary({ openStatus = () => STT_OK, runStatus = () => STT_OK, text = "o que eu falei" } = {}) {
  const calls = { open: [], files: [], run: [], freed: 0, atOnce: 0, mostAtOnce: 0 };
  const lib = {
    version: () => "0.2.3",
    statusString: (code) => (code === STT_OK ? "ok" : `status ${code}`),
    initBackends: () => STT_OK,
    fullText: () => text,
    freeSession: () => { calls.freed++; },
    backendOf: () => (calls.open.at(-1) === STT_BACKEND_CPU ? "CPU" : "Vulkan1"),
    open(modelPath, backend) {
      calls.open.push(backend);
      calls.files.push(modelPath);
      const status = openStatus(backend, calls.open.length);
      return { status, session: status === STT_OK ? { id: calls.open.length } : null };
    },
    async run(session, pcm, language) {
      calls.run.push({ samples: pcm.length, language, at: Date.now() });
      calls.atOnce += 1;
      calls.mostAtOnce = Math.max(calls.mostAtOnce, calls.atOnce);
      await new Promise((done) => setTimeout(done, 5));
      calls.atOnce -= 1;
      return runStatus(calls.run.length);
    }
  };
  return { lib, calls, bindings: () => lib };
}

const saying = (seconds = 1) => new Float32Array(16000 * seconds).fill(0.1);

test("a machine without the engine says so instead of loading nothing", async () => {
  const home = mkdtempSync(join(tmpdir(), "hive-bare-"));
  nests.push(home);
  const engine = createSttEngine({ home, ...AS, ...noHandy(home), bindings: fakeLibrary().bindings });
  assert.deepEqual(engine.status(), { engine: "none", active: "whisper-medium", model: "none", loaded: false, backend: null, loadMs: 0 });
  await assert.rejects(engine.load(), (wrong) => wrong.code === "no-engine");
});

test("the engine without its model refuses to load, and says which piece is missing", async () => {
  const home = machineWithEngine({ model: false });
  const engine = createSttEngine({ home, ...AS, ...noHandy(home), bindings: fakeLibrary().bindings });
  assert.equal(engine.status().engine, "ready");
  await assert.rejects(engine.load(), (wrong) => wrong.code === "no-model");
});

test("the model loads once and stays in memory for the next thing said", async () => {
  const home = machineWithEngine();
  const fake = fakeLibrary();
  const engine = createSttEngine({ home, ...AS, ...noHandy(home), bindings: fake.bindings, idleMs: 0 });
  const first = await engine.transcribe(saying(2), { language: "pt" });
  const second = await engine.transcribe(saying(1), { language: "pt" });
  assert.equal(first.text, "o que eu falei");
  assert.equal(second.backend, "Vulkan1");
  assert.equal(fake.calls.open.length, 1);
  assert.deepEqual(fake.calls.run.map((one) => one.samples), [32000, 16000]);
  assert.deepEqual(fake.calls.run.map((one) => one.language), ["pt", "pt"]);
  assert.equal(engine.status().loaded, true);
});

test("two people talking at once are written down one after the other, never at the same time", async () => {
  const home = machineWithEngine();
  const fake = fakeLibrary();
  const engine = createSttEngine({ home, ...AS, ...noHandy(home), bindings: fake.bindings, idleMs: 0 });
  const both = await Promise.all([engine.transcribe(saying(1)), engine.transcribe(saying(3))]);
  assert.equal(both.length, 2);
  assert.deepEqual(fake.calls.run.map((one) => one.samples), [16000, 48000]);
  assert.equal(fake.calls.mostAtOnce, 1, "the library was asked to write down two things at the same time");
});

test("a run that fails does not wedge the queue for what comes next", async () => {
  const home = machineWithEngine();
  const fake = fakeLibrary({ runStatus: (nth) => (nth === 1 ? 3 : STT_OK) });
  const engine = createSttEngine({ home, ...AS, ...noHandy(home), bindings: fake.bindings, idleMs: 0 });
  await assert.rejects(engine.transcribe(saying(1)), (wrong) => wrong.code === "run");
  assert.equal((await engine.transcribe(saying(1))).text, "o que eu falei");
});

test("a graphics backend that refuses the model is retried on the processor", async () => {
  const home = machineWithEngine();
  const fake = fakeLibrary({ openStatus: (backend) => (backend === STT_BACKEND_CPU ? STT_OK : STT_ERR_BACKEND) });
  const engine = createSttEngine({ home, ...AS, ...noHandy(home), bindings: fake.bindings, idleMs: 0 });
  const out = await engine.transcribe(saying(1));
  assert.deepEqual(fake.calls.open, [0, STT_BACKEND_CPU]);
  assert.equal(out.backend, "CPU");
});

test("a graphics backend that gives out mid-run reloads on the processor and finishes the job", async () => {
  const home = machineWithEngine();
  const fake = fakeLibrary({ runStatus: (nth) => (nth === 1 ? STT_ERR_BACKEND : STT_OK) });
  const engine = createSttEngine({ home, ...AS, ...noHandy(home), bindings: fake.bindings, idleMs: 0 });
  const out = await engine.transcribe(saying(1));
  assert.deepEqual(fake.calls.open, [0, STT_BACKEND_CPU]);
  assert.equal(fake.calls.freed, 1);
  assert.equal(out.text, "o que eu falei");
});

test("silence never reaches the model", async () => {
  const home = machineWithEngine();
  const fake = fakeLibrary();
  const engine = createSttEngine({ home, ...AS, ...noHandy(home), bindings: fake.bindings, idleMs: 0 });
  await assert.rejects(engine.transcribe(new Float32Array(0)), (wrong) => wrong.code === "empty");
  await assert.rejects(engine.transcribe(null), (wrong) => wrong.code === "empty");
  assert.deepEqual(fake.calls.open, []);
});

test("the model leaves memory after sitting idle, and comes back when someone talks", async () => {
  const home = machineWithEngine();
  const fake = fakeLibrary();
  const engine = createSttEngine({ home, ...AS, ...noHandy(home), bindings: fake.bindings, idleMs: 30 });
  await engine.transcribe(saying(1));
  assert.equal(engine.status().loaded, true);
  await new Promise((done) => setTimeout(done, 70));
  assert.equal(engine.status().loaded, false);
  assert.equal(fake.calls.freed, 1);
  await engine.transcribe(saying(1));
  assert.equal(fake.calls.open.length, 2);
  engine.close();
});

test("closing lets the model go", async () => {
  const home = machineWithEngine();
  const fake = fakeLibrary();
  const engine = createSttEngine({ home, ...AS, ...noHandy(home), bindings: fake.bindings, idleMs: 0 });
  await engine.transcribe(saying(1));
  engine.close();
  assert.equal(fake.calls.freed, 1);
  assert.equal(engine.status().loaded, false);
});

const realHome = process.env.HIVE_STT_REAL_HOME || "";

const realSound = process.env.HIVE_STT_REAL_WAV || "";

test("the real library writes down a real recording", { skip: !realHome || !realSound ? "set HIVE_STT_REAL_HOME and HIVE_STT_REAL_WAV to run this against the engine on disk" : false }, async () => {
  const { readFileSync } = await import("node:fs");
  const engine = createSttEngine({ home: realHome, idleMs: 0 });
  assert.equal(engine.status().engine, "ready");
  const wav = readFileSync(realSound);
  const shorts = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) >> 1);
  const out = await engine.transcribe(Float32Array.from(shorts, (one) => one / 32768), { language: "pt" });
  assert.ok(out.text.length > 0, "the engine came back with nothing to write");
  assert.ok(out.ms > 0);
  assert.ok(out.backend);
  engine.close();
});

test("switching the model lets the old one out of memory and opens the new one on the next thing said", async () => {
  const home = machineWithEngine();
  const parakeet = sttPaths(home, { ...AS, model: "parakeet-v3" });
  modelSized(parakeet.modelPath, sttModel("parakeet-v3").bytes);
  const fake = fakeLibrary();
  const engine = createSttEngine({ home, ...AS, ...noHandy(home), bindings: fake.bindings, idleMs: 0 });
  await engine.transcribe(saying(1));
  assert.equal(engine.choose("whisper-medium"), false, "choosing the model already in use changes nothing");
  assert.equal(engine.choose("parakeet-v3"), true);
  assert.equal(fake.calls.freed, 1);
  assert.equal(engine.status().active, "parakeet-v3");
  await engine.transcribe(saying(1), { language: "pt" });
  assert.deepEqual(fake.calls.files, [sttPaths(home, AS).modelPath, parakeet.modelPath]);
});

test("switching to a model that is not on the machine says so instead of loading the old one", async () => {
  const home = machineWithEngine();
  const engine = createSttEngine({ home, ...AS, ...noHandy(home), bindings: fakeLibrary().bindings, idleMs: 0 });
  engine.choose("parakeet-v3");
  assert.equal(engine.status().model, "none");
  await assert.rejects(engine.load(), (wrong) => wrong.code === "no-model");
});

const FAKE_ENGINE = new URL("./stt-fake-engine.mjs", import.meta.url).href;

function machineScripted(script = {}) {
  const home = machineWithEngine();
  writeFileSync(sttPaths(home, AS).libPath, JSON.stringify(script));
  return home;
}

function callsIn(home) {
  const diary = `${sttPaths(home, AS).libPath}.calls`;
  if (!existsSync(diary)) return [];
  return readFileSync(diary, "utf8").trim().split("\n").map((one) => JSON.parse(one));
}

const alive = (pid) => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};

async function until(check, what, ms = 10000) {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) assert.fail(`${what} did not happen within ${ms}ms`);
    await new Promise((done) => setTimeout(done, 20));
  }
}

function engineApart(home, more = {}) {
  const said = [];
  const host = childHost({ module: FAKE_ENGINE, name: "fakeBindings" });
  const engine = createSttEngine({ home, ...AS, ...noHandy(home), host, idleMs: 0, log: (line) => said.push(line), ...more });
  return { engine, said };
}

test("the native library is only ever called synchronously, never from a pool thread", () => {
  const source = readFileSync(new URL("../lib/stt-engine.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /\.async\(/, "a koffi async call runs on a libuv pool thread with a 128 KiB stack, and the Vulkan backend overflows it");
});

test("every call into the native library happens in one process of its own, on its main thread", async () => {
  const home = machineScripted();
  const { engine } = engineApart(home);
  const first = await engine.transcribe(saying(1), { language: "pt" });
  await engine.transcribe(saying(2));
  assert.equal(first.text, "words from the other process");
  assert.equal(first.backend, "Vulkan0");
  const [{ pid }] = callsIn(home);
  engine.close();
  await until(() => !alive(pid), "the engine process leaving after close");
  const calls = callsIn(home);
  assert.deepEqual([...new Set(calls.map((one) => one.call))].sort(), ["backendOf", "freeSession", "fullText", "initBackends", "open", "run"]);
  assert.equal(new Set(calls.map((one) => one.pid)).size, 1, "the library was called from more than one process");
  assert.notEqual(pid, process.pid, "the library ran inside the server");
  assert.ok(calls.every((one) => one.thread === 0), "a call into the library left the main thread of the engine process");
  assert.deepEqual(calls.filter((one) => one.call === "run").map((one) => [one.samples, one.language]), [[16000, "pt"], [32000, ""]]);
});

test("the server keeps answering while the engine writes the words down", async () => {
  const home = machineScripted({ busyMs: 600 });
  const { engine } = engineApart(home);
  await engine.load();
  let ticks = 0;
  const beat = setInterval(() => { ticks += 1; }, 20);
  const out = await engine.transcribe(saying(1));
  clearInterval(beat);
  engine.close();
  assert.ok(out.ms >= 550, `the run took ${out.ms}ms, so the engine was never really busy`);
  assert.ok(ticks >= 10, `the server ticked ${ticks} times in ${out.ms}ms, so the run held its event loop`);
});

test("an engine that dies mid-run on the graphics backend comes back on the processor and still writes the words down", async () => {
  const home = machineScripted({ diesOnRuns: 1 });
  const { engine, said } = engineApart(home);
  const out = await engine.transcribe(saying(1));
  assert.equal(out.text, "words from the other process");
  assert.equal(out.backend, "CPU");
  assert.ok(said.some((line) => /stopped mid-run on Vulkan0 .*falling back to the processor/.test(line)), said.join("\n"));
  const opens = callsIn(home).filter((one) => one.call === "open");
  assert.deepEqual(opens.map((one) => one.backend), [STT_BACKEND_AUTO, STT_BACKEND_CPU]);
  assert.notEqual(opens[0].pid, opens[1].pid);
  await engine.transcribe(saying(1));
  assert.equal(callsIn(home).filter((one) => one.call === "open").length, 2, "the engine on the processor was not kept for the next recording");
  engine.close();
});

test("an engine that dies on the processor too fails that recording, and the next one gets a fresh engine", async () => {
  const home = machineScripted({ diesOnRuns: 2 });
  const { engine } = engineApart(home);
  await assert.rejects(engine.transcribe(saying(1)), (wrong) => wrong.code === "run" && /stopped/.test(wrong.message));
  assert.equal(engine.status().loaded, false);
  const out = await engine.transcribe(saying(1));
  assert.equal(out.backend, "CPU");
  assert.equal(new Set(callsIn(home).map((one) => one.pid)).size, 3);
  engine.close();
});

test("an engine that dies while nobody talks is noticed, and the next recording opens a new one on the same backend", async () => {
  const home = machineScripted();
  const { engine, said } = engineApart(home);
  await engine.transcribe(saying(1));
  const [{ pid }] = callsIn(home);
  process.kill(pid, "SIGKILL");
  await until(() => !engine.status().loaded, "the engine noticing its process left");
  assert.ok(said.some((line) => line.includes("the dictation engine stopped")), said.join("\n"));
  const out = await engine.transcribe(saying(1));
  assert.equal(out.backend, "Vulkan0", "a process that died between recordings is no reason to leave the graphics card");
  assert.notEqual(callsIn(home).at(-1).pid, pid);
  engine.close();
});

test("a model that sat idle leaves memory together with the process that held it", async () => {
  const home = machineScripted();
  const { engine } = engineApart(home, { idleMs: 50 });
  await engine.transcribe(saying(1));
  const [{ pid }] = callsIn(home);
  await until(() => !alive(pid), "the idle engine process leaving");
  assert.equal(engine.status().loaded, false);
  assert.ok(callsIn(home).some((one) => one.call === "freeSession" && one.pid === pid), "the session was not freed before the process left");
  await engine.transcribe(saying(1));
  assert.notEqual(callsIn(home).at(-1).pid, pid);
  engine.close();
});

test("a recording sent while the model is still opening waits for it instead of opening a second one", async () => {
  const home = machineScripted({ openMs: 200 });
  const { engine } = engineApart(home);
  const [loaded, out] = await Promise.all([engine.load(), engine.transcribe(saying(1))]);
  assert.equal(loaded.backend, "Vulkan0");
  assert.equal(out.text, "words from the other process");
  assert.equal(callsIn(home).filter((one) => one.call === "open").length, 1);
  engine.close();
});

test("switching the model while the old one is still opening opens the new one instead", async () => {
  const home = machineScripted({ openMs: 200 });
  const parakeet = sttPaths(home, { ...AS, model: "parakeet-v3" });
  modelSized(parakeet.modelPath, sttModel("parakeet-v3").bytes);
  const { engine } = engineApart(home);
  const loading = engine.load();
  await until(() => callsIn(home).some((one) => one.call === "open"), "the first model starting to open");
  assert.equal(engine.choose("parakeet-v3"), true);
  await loading;
  const opens = callsIn(home).filter((one) => one.call === "open");
  assert.deepEqual(opens.map((one) => one.model), [basename(sttPaths(home, AS).modelPath), basename(parakeet.modelPath)]);
  assert.equal(engine.status().active, "parakeet-v3");
  assert.equal(engine.status().loaded, true);
  await until(() => !alive(opens[0].pid), "the engine process of the old model leaving");
  engine.close();
});

test("closing while the model is still opening leaves no engine process behind", async () => {
  const home = machineScripted({ openMs: 300 });
  const { engine } = engineApart(home);
  const loading = engine.load();
  await until(() => callsIn(home).some((one) => one.call === "open"), "the model starting to open");
  const [{ pid }] = callsIn(home);
  engine.close();
  await assert.rejects(loading, (wrong) => wrong.code === "closed");
  await until(() => !alive(pid), "the engine process leaving after close");
  assert.equal(engine.status().loaded, false);
  assert.equal(new Set(callsIn(home).map((one) => one.pid)).size, 1, "closing started another engine process");
});
