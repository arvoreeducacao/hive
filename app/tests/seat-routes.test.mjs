import test from "node:test";
import assert from "node:assert/strict";
import { registerSeatRoutes } from "../routes/seats.mjs";

const PNG = "data:image/png;base64,YQ==";

function seatHarness() {
  const routes = new Map();
  const calls = {
    spares: [],
    erased: [],
    retitled: [],
    guessed: [],
    jobs: [],
    says: [],
    answers: [],
    typed: [],
    saved: [],
    bridge: [],
    buzzes: [],
    phoned: [],
    shells: [],
    renamed: [],
    reads: [],
    uploads: [],
    killed: [],
    archiveFixed: [],
    forgotten: [],
    shotsForgotten: [],
    archived: [],
    noted: [],
    revived: [],
    pods: [],
    retired: []
  };
  const spawning = new Map([["opening", { id: "opening" }]]);
  const archivedSeats = new Map([["local:seat", { name: "seat" }]]);
  const state = {
    wake: { ok: true, woke: false },
    ticks: 0,
    structured: false,
    say: { ok: true },
    pod: { ok: true },
    answer: { ok: true, left: 0 },
    save: { files: ["/tmp/one.png"], error: "" },
    bridge: { oneshot: async (...args) => { calls.bridge.push(args); return { ok: true }; } },
    server: { client: { post: async () => ({ ok: true, body: {} }) } },
    buzz: { ok: true },
    shell: { ok: true, name: "terminal" },
    shellError: "",
    invalidations: 0,
    archivedWrites: 0,
    upload: { ok: true },
    kill: undefined,
    archive: { ok: true, archived: "seat" },
    archiveError: "",
    revive: { ok: true, name: "seat-2" },
    comesBack: false,
    reopen: { ok: true, name: "seat", title: "Seat" },
    reopenError: "",
    errands: {},
    opening: new Set(),
    tied: new Set(),
    strangers: new Set()
  };
  registerSeatRoutes((method, path, handler) => routes.set(path, { method, handler }), {
    knowsHost: (id) => !state.strangers.has(id),
    bodyOf: async (req) => req.body || {},
    warmASpare: async (body) => {
      calls.spares.push(body);
      if (state.spareError) throw new Error(state.spareError);
      return { ok: true, kept: false };
    },
    openJob: (body) => {
      calls.jobs.push(["open", body]);
      return { id: `job-${calls.jobs.filter((one) => one[0] === "open").length}`, name: body.name || "seat" };
    },
    runJob: (job, body) => { calls.jobs.push(["run", job, body]); },
    isSeatName: (name) => name === "seat" || name === "from",
    deliverSay: async (...args) => { calls.says.push(args); return state.say; },
    wakeAndWait: async () => state.wake,
    fleetTick: async () => { state.ticks++; },
    structuredSeat: () => state.structured,
    typeText: async (...args) => { calls.typed.push(args); },
    podSay: async (...args) => { calls.pods.push(args); return state.pod; },
    deliverAnswer: async (...args) => { calls.answers.push(args); return state.answer; },
    saveFiles: async (...args) => { calls.saved.push(args); return state.save; },
    bridgeFor: () => state.bridge,
    phoneBridgeFor: () => ({
      buzz: async (...args) => { calls.buzzes.push(args); return state.buzz; },
      call: async (...args) => { calls.phoned.push(args); return { ok: true, id: "a1b2c3d4" }; },
      hangUp: async (...args) => { calls.phoned.push(args); return { ok: true }; },
      takeCallOff: async (...args) => { calls.phoned.push(args); return { ok: false, error: "no call waiting with that id" }; }
    }),
    hiveHome: "/hive",
    readErrands: () => state.errands,
    selfCloseDelay: 0,
    serverFor: async () => state.server,
    openShell: async (body) => {
      calls.shells.push(body);
      if (state.shellError) throw new Error(state.shellError);
      return state.shell;
    },
    spawning,
    invalidateFleetCache: () => { state.invalidations++; },
    renameSeat: (...args) => { calls.renamed.push(args); return "New title"; },
    regenerateSeatTitle: async (...args) => { calls.retitled.push(args); return args[0] === "seat" ? { ok: true, title: "Fresh title" } : { ok: false, error: "no such chat" }; },
    guessNextPrompt: async (...args) => {
      calls.guessed.push(args);
      if (state.guessError) throw new Error(state.guessError);
      return { text: "roda os testes de novo" };
    },
    cloudReach: { putFile: async (...args) => { calls.uploads.push(args); return state.upload; } },
    killSeatWindow: async (...args) => { calls.killed.push(args); return state.kill; },
    cancelOpeningShell: (name) => state.opening.has(name),
    retireTiedShell: (name, where) => { calls.retired.push([name, where]); return state.tied.has(name); },
    historyClosedSeat: (...args) => { calls.archiveFixed.push(args); },
    forgetSeat: (...args) => { calls.forgotten.push(args); },
    forgetShots: async (name) => { calls.shotsForgotten.push(name); },
    noteClosedSeat: (...args) => { calls.noted.push(args); return state.comesBack; },
    reopenLastClosed: async () => {
      if (state.reopenError) throw new Error(state.reopenError);
      return state.reopen;
    },
    archiveSeat: async (...args) => {
      calls.archived.push(args);
      if (state.archiveError) throw new Error(state.archiveError);
      return state.archive;
    },
    reviveArchivedSeat: async (...args) => { calls.revived.push(args); return state.revive; },
    eraseConversation: async (...args) => {
      calls.erased.push(args);
      if (state.eraseError) throw new Error(state.eraseError);
      return { ok: true, name: args[0], where: args[1] };
    },
    archivedSeats,
    saveArchivedSeats: () => { state.archivedWrites++; },
    readFileImpl: async (path) => { calls.reads.push(path); return state.kept ?? Buffer.from(path); }
  });
  const call = async (path, body = {}, query = "") => {
    const answers = [];
    const json = (value, status = 200) => { answers.push({ value, status }); };
    await routes.get(path).handler({ body }, {}, new URL(`http://hive${path}${query}`), json);
    return answers;
  };
  return { routes, calls, spawning, archivedSeats, state, call };
}

test("the seat room registers every extracted route in server order, and only a read is not a POST", () => {
  const { routes } = seatHarness();
  assert.deepEqual([...routes].map(([path, route]) => [path, route.method]), [
    ["/api/spare", "POST"],
    ["/api/spawn", "POST"],
    ["/api/say", "POST"],
    ["/api/answer", "POST"],
    ["/api/show", "POST"],
    ["/api/buzz", "POST"],
    ["/api/call", "POST"],
    ["/api/shell", "POST"],
    ["/api/spawning/forget", "POST"],
    ["/api/rename", "POST"],
    ["/api/retitle", "POST"],
    ["/api/next-prompt", "POST"],
    ["/api/attach", "POST"],
    ["/api/screenshot", "POST"],
    ["/api/seat/compact", "POST"],
    ["/api/seat/size", null],
    ["/api/seat/leftovers", "POST"],
    ["/api/kill", "POST"],
    ["/api/seat/archive", "POST"],
    ["/api/seat/erase", "POST"],
    ["/api/seat/unarchive", "POST"],
    ["/api/seat/reopen", "POST"],
    ["/api/seat/forget-archived", "POST"]
  ]);
});

test("a spare that cannot be warmed answers why and never fails the screen that asked", async () => {
  const hive = seatHarness();
  assert.deepEqual(await hive.call("/api/spare", { where: "local", structured: true }), [{ value: { ok: true, kept: false }, status: 200 }]);
  assert.deepEqual(hive.calls.spares, [{ where: "local", structured: true }]);
  assert.deepEqual(hive.calls.jobs, [], "warming a spare opened a chat");
  hive.state.spareError = "tmux would not open the spare";
  assert.deepEqual(await hive.call("/api/spare"), [{ value: { ok: false, why: "tmux would not open the spare" }, status: 200 }]);
});

test("spawn validates the mission and starts the accepted job without waiting", async () => {
  const hive = seatHarness();
  assert.deepEqual(await hive.call("/api/spawn"), [{ value: { error: "write the mission or give it a name" }, status: 400 }]);
  const body = { prompt: " Build it " };
  assert.deepEqual(await hive.call("/api/spawn", body), [{ value: { ok: true, id: "job-1", name: "seat", settled: false }, status: 202 }]);
  assert.deepEqual(hive.calls.jobs, [["open", { ...body, count: 1 }], ["run", { id: "job-1", name: "seat" }, { ...body, count: 1 }]]);
});

test("a chat opened by another chat opens its own, the same way the person's chat does", async () => {
  const hive = seatHarness();
  hive.state.errands = { "chat-abre-chat": { errand: "acervo" }, "reader-capas": { errand: "acervo", by: "chat-abre-chat" } };

  const [child] = await hive.call("/api/spawn", { prompt: "olha o acervo", by: "chat-abre-chat" });
  assert.equal(child.status, 202);

  const [grandchild] = await hive.call("/api/spawn", { prompt: "olha as capas", by: "reader-capas" });
  assert.equal(grandchild.status, 202);
  assert.equal(hive.calls.jobs.filter((one) => one[0] === "open").length, 2);
});

test("a race opens one job per chat, each carrying the same mission, its place, and one errand", async () => {
  const hive = seatHarness();
  assert.deepEqual(await hive.call("/api/spawn", { name: "login", count: 3 }), [{ value: { error: "a race needs a mission — the chats have to be given the same thing to do" }, status: 400 }]);
  const [answer] = await hive.call("/api/spawn", { prompt: "fix the login", name: "login", count: 3, where: "local" });
  assert.equal(answer.status, 202);
  assert.deepEqual(answer.value, { ok: true, id: "job-1", name: "login-1", settled: false, ids: ["job-1", "job-2", "job-3"], names: ["login-1", "login-2", "login-3"], race: 3 });
  const opened = hive.calls.jobs.filter((one) => one[0] === "open").map((one) => one[1]);
  assert.deepEqual(opened.map((one) => one.name), ["login-1", "login-2", "login-3"]);
  assert.deepEqual(opened.map((one) => one.race), [{ i: 1, of: 3 }, { i: 2, of: 3 }, { i: 3, of: 3 }]);
  assert.ok(opened.every((one) => one.errand === "fix the login"));
  assert.ok(opened.every((one) => one.prompt.endsWith("fix the login")));
  assert.match(opened[2].prompt, /chat 3 of 3/);
  assert.equal(hive.calls.jobs.filter((one) => one[0] === "run").length, 3);
});

test("say preserves peer delivery, cloud wakeup, structured seats and terminal input", async () => {
  const hive = seatHarness();
  assert.deepEqual(await hive.call("/api/say", { name: "bad", text: "hi" }), [{ value: { error: "missing name" }, status: 400 }]);
  assert.deepEqual(await hive.call("/api/say", { name: "seat", text: "hi", from: "from" }), [{ value: { ok: true, delivered: true }, status: 200 }]);
  assert.deepEqual(hive.calls.says, [["seat", "from", "hi", "", { aside: true }]]);

  hive.state.wake = { ok: true, woke: true };
  hive.state.structured = true;
  assert.deepEqual(await hive.call("/api/say", { name: "seat", text: "cloud", where: "cloud" }), [{ value: { ok: true, delivered: false }, status: 200 }]);
  assert.equal(hive.state.ticks, 1);

  hive.state.structured = false;
  assert.deepEqual(await hive.call("/api/say", { name: "seat", text: "local" }), [{ value: { ok: true, delivered: true }, status: 200 }]);
  assert.deepEqual(hive.calls.typed, [["seat", "local", "local", true]]);

  hive.state.wake = { ok: false, error: "asleep" };
  assert.deepEqual(await hive.call("/api/say", { name: "seat", text: "cloud", where: "cloud" }), [{ value: { error: "asleep" }, status: 503 }]);
});

test("a chat is asked to summarize itself without being on screen, and says how big it is", async () => {
  const hive = seatHarness();
  assert.deepEqual(await hive.call("/api/seat/compact", { name: "bad" }), [{ value: { error: "missing name" }, status: 400 }]);
  assert.equal((await hive.call("/api/seat/compact", { name: "seat" }))[0].status, 400, "a terminal has no conversation to summarize");
  assert.deepEqual(hive.calls.bridge, []);

  hive.state.structured = true;
  assert.deepEqual(await hive.call("/api/seat/compact", { name: "seat" }), [{ value: { ok: true }, status: 200 }]);
  assert.match(hive.calls.bridge[0][0], /sock\/seat\.sock$/);
  assert.deepEqual(hive.calls.bridge[0][1], { type: "control", op: "compact", focus: "" });

  hive.state.bridge = { oneshot: async () => ({ ok: false, error: "driver socket: gone" }) };
  assert.deepEqual(await hive.call("/api/seat/compact", { name: "seat" }), [{ value: { error: "driver socket: gone" }, status: 400 }]);

  const size = (kept) => { hive.state.kept = kept; return hive.call("/api/seat/size", {}, "?name=seat"); };
  assert.deepEqual(await size(JSON.stringify({ idle_compact: { worked: true, tokens: 412000 } })), [{ value: { tokens: 412000, summarized: false }, status: 200 }]);
  assert.deepEqual(await size(JSON.stringify({ idle_compact: { worked: false, tokens: 38000 } })), [{ value: { tokens: 38000, summarized: true }, status: 200 }]);
  assert.deepEqual(await size(JSON.stringify({ title: "new" })), [{ value: { tokens: 0, summarized: false }, status: 200 }]);
  assert.deepEqual(await size("not json"), [{ value: { tokens: 0, summarized: false }, status: 200 }]);
  assert.equal((await hive.call("/api/seat/size", {}, "?name=bad"))[0].status, 400);
});

test("say pushes into a structured seat, here or in the cloud, only when the caller cannot type it itself", async () => {
  const hive = seatHarness();
  hive.state.structured = true;
  assert.deepEqual(await hive.call("/api/say", { name: "seat", text: "local" }), [{ value: { ok: true, delivered: false }, status: 200 }]);
  assert.deepEqual(hive.calls.bridge, []);

  assert.deepEqual(await hive.call("/api/say", { name: "seat", text: "from outside", push: true }), [{ value: { ok: true, delivered: true }, status: 200 }]);
  assert.equal(hive.calls.bridge.length, 1);
  assert.match(hive.calls.bridge[0][0], /sock\/seat\.sock$/);
  assert.deepEqual(hive.calls.bridge[0][1], { type: "say", text: "from outside" });

  assert.deepEqual(await hive.call("/api/say", { name: "seat", text: "cloud", where: "cloud", push: true }), [{ value: { ok: true, delivered: true }, status: 200 }]);
  assert.equal(hive.calls.bridge.length, 1);
  assert.deepEqual(hive.calls.pods, [["seat", "cloud"]]);
  hive.state.pod = { ok: false, error: "the pod is gone" };
  assert.deepEqual(await hive.call("/api/say", { name: "seat", text: "cloud", where: "cloud", push: true }), [{ value: { error: "the pod is gone" }, status: 400 }]);

  hive.state.bridge = { oneshot: async () => ({ ok: false, error: "busy" }) };
  assert.deepEqual(await hive.call("/api/say", { name: "seat", text: "again", push: true }), [{ value: { error: "busy" }, status: 400 }]);
});

test("answer validates the question map and returns the delivery result unchanged", async () => {
  const hive = seatHarness();
  assert.deepEqual(await hive.call("/api/answer", { name: "seat", id: "q1", answers: {} }), [{ value: { error: "an answer needs at least one question filled in" }, status: 400 }]);
  assert.deepEqual(await hive.call("/api/answer", { name: "seat", id: "q1", answers: { q1: "yes" } }), [{ value: { ok: true, left: 0 }, status: 200 }]);
  assert.deepEqual(hive.calls.answers, [["seat", "q1", { q1: "yes" }]]);
  hive.state.answer = { ok: false, error: "gone" };
  assert.deepEqual(await hive.call("/api/answer", { name: "seat", id: "q1", answers: { q1: "yes" } }), [{ value: { error: "gone" }, status: 400 }]);
});

test("show validates and saves phone images before using the bridge or terminal", async () => {
  const hive = seatHarness();
  assert.deepEqual(await hive.call("/api/show", { oversized: true }), [{ value: { error: "that is more than this door carries in one go" }, status: 413 }]);
  assert.deepEqual(await hive.call("/api/show", { name: "seat", image: PNG, text: "look" }), [{ value: { ok: true, delivered: true, path: "/tmp/one.png" }, status: 200 }]);
  assert.deepEqual(hive.calls.saved[0], [[{ name: "phone.png", data: PNG }], "seat"]);
  assert.deepEqual(hive.calls.typed, [["seat", "local", "look /tmp/one.png", true]]);

  hive.state.structured = true;
  assert.deepEqual(await hive.call("/api/show", { name: "seat", image: PNG, where: "cloud" }), [{ value: { ok: true, delivered: true, path: "/tmp/one.png" }, status: 200 }]);
  assert.deepEqual(hive.calls.bridge, [["/hive/sock/seat.sock", { type: "say", text: "/tmp/one.png" }]]);
  hive.state.bridge = null;
  assert.deepEqual(await hive.call("/api/show", { name: "seat", image: PNG }), [{ value: { error: "bridge.mjs not found" }, status: 500 }]);
});

test("buzz goes to the phone through the sync door, and shell turns thrown errors into input errors", async () => {
  const hive = seatHarness();
  assert.deepEqual(await hive.call("/api/buzz", { seat: 7, text: 9, where: "elsewhere" }), [{ value: { sent: 1 }, status: 200 }]);
  assert.deepEqual(hive.calls.buzzes, [["7", "9", { answers: [] }]]);
  hive.state.buzz = { ok: false, error: "that chat is not travelling to the phone from this machine" };
  assert.deepEqual(await hive.call("/api/buzz"), [{ value: { error: "that chat is not travelling to the phone from this machine" }, status: 409 }]);

  assert.deepEqual(await hive.call("/api/shell", { cwd: "/repo" }), [{ value: { ok: true, name: "terminal" }, status: 200 }]);
  hive.state.shellError = "cannot open";
  assert.deepEqual(await hive.call("/api/shell", { cwd: "/repo" }), [{ value: { error: "cannot open" }, status: 400 }]);
});

test("a call goes to the phone with its time and answers, and is taken off by its id", async () => {
  const hive = seatHarness();
  assert.deepEqual(await hive.call("/api/call", { seat: "trip", text: "Get changed", at: 1773060000000, answers: ["Going"] }), [{ value: { ok: true, id: "a1b2c3d4" }, status: 200 }]);
  assert.deepEqual(await hive.call("/api/call", { seat: "trip", off: "a1b2c3d4" }), [{ value: { error: "no call waiting with that id" }, status: 409 }]);
  assert.deepEqual(hive.calls.phoned, [["trip", "Get changed", { answers: ["Going"], at: 1773060000000 }], ["trip", "a1b2c3d4"]]);
  assert.deepEqual(await hive.call("/api/call", { seat: "trip", over: true }), [{ value: { ok: true }, status: 200 }]);
  assert.deepEqual(hive.calls.phoned.at(-1), ["trip"]);
});

test("a terminal asked on a host the hive does not keep is refused before any shell opens", async () => {
  const hive = seatHarness();
  hive.state.strangers.add("ada@nowhere");
  const [said] = await hive.call("/api/shell", { where: "cloud", host: "ada@nowhere" });
  assert.equal(said.status, 400);
  assert.match(said.value.error, /keeps no host by that name/);
  assert.deepEqual(hive.calls.shells, []);
  assert.deepEqual(await hive.call("/api/shell", { where: "cloud", host: "ada@devbox" }), [{ value: { ok: true, name: "terminal" }, status: 200 }]);
  assert.deepEqual(hive.calls.shells, [{ where: "cloud", host: "ada@devbox" }]);
});

test("spawning forget, rename and attach retain cache and file contracts", async () => {
  const hive = seatHarness();
  assert.deepEqual(await hive.call("/api/spawning/forget", { id: "opening" }), [{ value: { ok: true }, status: 200 }]);
  assert.equal(hive.spawning.has("opening"), false);
  assert.equal(hive.state.invalidations, 1);

  assert.deepEqual(await hive.call("/api/rename", { name: "  " }), [{ value: { error: "no seat to rename" }, status: 400 }]);
  assert.deepEqual(await hive.call("/api/rename", { name: " seat ", where: "cloud", title: "New title" }), [{ value: { title: "New title" }, status: 200 }]);
  assert.deepEqual(hive.calls.renamed, [["seat", "cloud", "New title"]]);
  assert.equal(hive.state.invalidations, 2);

  assert.deepEqual(await hive.call("/api/retitle", { name: "../x" }), [{ value: { error: "no seat to retitle" }, status: 400 }]);
  assert.deepEqual(await hive.call("/api/retitle", { name: " seat ", where: "cloud" }), [{ value: { ok: true, title: "Fresh title" }, status: 200 }]);
  assert.deepEqual(hive.calls.retitled, [["seat", "cloud"]]);
  assert.equal(hive.state.invalidations, 3);
  assert.deepEqual(await hive.call("/api/retitle", { name: "seat", by: "agent" }), [{ value: { ok: true, title: "Fresh title" }, status: 200 }]);
  assert.deepEqual(hive.calls.retitled.at(-1), ["seat", "local", { keepHand: true }], "a chat that asks for its own title never writes over the person's");

  hive.state.save = { files: ["/tmp/a.txt", "/tmp/b.txt"], error: "" };
  assert.deepEqual(await hive.call("/api/attach", { images: ["a", "b"] }), [{ value: { ok: true, paths: ["/tmp/a.txt", "/tmp/b.txt"], path: "/tmp/a.txt" }, status: 200 }]);
  assert.deepEqual(hive.calls.saved.at(-1), [["a", "b"], "mission"]);
  assert.deepEqual(await hive.call("/api/attach", { oversized: true }), [{ value: { error: "that is more than this app carries in one go" }, status: 413 }]);
});

test("the next-prompt guess names a seat, keeps local unless asked for cloud, and turns a failure into an empty guess", async () => {
  const hive = seatHarness();
  assert.deepEqual(await hive.call("/api/next-prompt", { name: "../x" }), [{ value: { error: "no seat to guess for" }, status: 400 }]);
  assert.deepEqual(await hive.call("/api/next-prompt", { name: " seat " }), [{ value: { text: "roda os testes de novo" }, status: 200 }]);
  assert.deepEqual(hive.calls.guessed, [["seat", "local"]]);
  hive.state.guessError = "codex is not installed";
  assert.deepEqual(await hive.call("/api/next-prompt", { name: "seat", where: "cloud" }), [{ value: { text: "", error: "codex is not installed" }, status: 200 }]);
  assert.deepEqual(hive.calls.guessed.at(-1), ["seat", "cloud"]);
});

test("screenshot copies cloud files and only types paths when they are not attachments", async () => {
  const hive = seatHarness();
  hive.state.save = { files: ["/tmp/a.png", "/tmp/b.png"], error: "" };
  assert.deepEqual(await hive.call("/api/screenshot", { name: "seat", where: "cloud", images: ["a", "b"] }), [{
    value: { ok: true, paths: ["/workspace/hive/assets/a.png", "/workspace/hive/assets/b.png"], path: "/workspace/hive/assets/a.png" },
    status: 200
  }]);
  assert.deepEqual(hive.calls.reads, ["/tmp/a.png", "/tmp/b.png"]);
  assert.deepEqual(hive.calls.uploads.map(([path]) => path), ["/workspace/hive/assets/a.png", "/workspace/hive/assets/b.png"]);
  assert.deepEqual(hive.calls.typed, [["seat", "cloud", "/workspace/hive/assets/a.png /workspace/hive/assets/b.png"]]);

  hive.calls.typed.length = 0;
  assert.deepEqual(await hive.call("/api/screenshot", { name: "seat", image: "a", attach: true }), [{ value: { ok: true, paths: ["/tmp/a.png", "/tmp/b.png"], path: "/tmp/a.png" }, status: 200 }]);
  assert.deepEqual(hive.calls.typed, []);
  assert.deepEqual(await hive.call("/api/screenshot", { name: "bad", image: "a" }), [{ value: { error: "missing name" }, status: 400 }]);
});

test("a close the server refused reaches the caller, and the fleet keeps the seat", async () => {
  const hive = seatHarness();
  hive.state.kill = { ok: false, error: "the pod hung up" };
  assert.deepEqual(await hive.call("/api/kill", { name: "seat", where: "cloud" }), [{ value: { error: "the pod hung up" }, status: 502 }]);
  assert.deepEqual(hive.calls.killed, [["seat", "cloud", { reapLater: true }]]);
  assert.deepEqual(hive.calls.forgotten, [], "a seat that did not close was forgotten anyway");
  assert.deepEqual(hive.calls.archiveFixed, []);
  assert.equal(hive.state.invalidations, 0);
});

test("kill, archive, unarchive and archived forgetting preserve lifecycle side effects", async () => {
  const hive = seatHarness();
  assert.deepEqual(await hive.call("/api/kill", { name: "seat", where: "other" }), [{ value: { ok: true }, status: 200 }]);
  assert.deepEqual(hive.calls.killed, [["seat", "other", { reapLater: true }]]);
  assert.deepEqual(hive.calls.forgotten, [["local", "seat"]]);
  assert.deepEqual(hive.calls.archiveFixed, [["local", "seat"]], "the history keeps a snapshot that predates the close");
  assert.equal(hive.state.invalidations, 1);

  assert.deepEqual(await hive.call("/api/seat/archive", { name: "seat", where: "cloud" }), [{ value: { ok: true, archived: "seat" }, status: 200 }]);
  assert.deepEqual(await hive.call("/api/seat/unarchive", { name: "seat", where: "cloud" }), [{ value: { ok: true, name: "seat-2" }, status: 200 }]);
  assert.deepEqual(hive.calls.archived, [["seat", "cloud"]]);
  assert.deepEqual(hive.calls.revived, [["seat", "cloud"]]);

  assert.deepEqual(await hive.call("/api/seat/forget-archived", { name: "seat", where: "other" }), [{ value: { ok: true }, status: 200 }]);
  assert.equal(hive.archivedSeats.has("local:seat"), false);
  assert.equal(hive.state.archivedWrites, 1);
  assert.equal(hive.state.invalidations, 2);

  hive.state.archiveError = "cannot archive";
  assert.deepEqual(await hive.call("/api/seat/archive", { name: "seat" }), [{ value: { error: "cannot archive" }, status: 400 }]);
});

test("deleting a conversation for good goes to the hive and says why when it cannot", async () => {
  const hive = seatHarness();
  assert.deepEqual(await hive.call("/api/seat/erase", { name: "seat", where: "cloud" }), [{ value: { ok: true, name: "seat", where: "cloud" }, status: 200 }]);
  assert.deepEqual(hive.calls.erased, [["seat", "cloud"]]);
  hive.state.eraseError = "this app does not know that conversation";
  assert.deepEqual(await hive.call("/api/seat/erase", { name: "ghost" }), [{ value: { error: "this app does not know that conversation" }, status: 400 }]);
});

test("closing a local chat takes its shots folder with it; a cloud chat leaves the pod's alone", async () => {
  const hive = seatHarness();
  await hive.call("/api/kill", { name: "seat", where: "local" });
  assert.deepEqual(hive.calls.shotsForgotten, ["seat"]);
  await hive.call("/api/kill", { name: "far", where: "cloud" });
  assert.deepEqual(hive.calls.shotsForgotten, ["seat"]);
});

test("archiving keeps the shots for the chat that may come back; forgetting the archived chat drops them", async () => {
  const hive = seatHarness();
  await hive.call("/api/seat/archive", { name: "seat", where: "local" });
  assert.deepEqual(hive.calls.shotsForgotten, []);
  await hive.call("/api/seat/forget-archived", { name: "seat", where: "local" });
  assert.deepEqual(hive.calls.shotsForgotten, ["seat"]);
});

test("a chat closes a chat it opened, and the person's close needs no opener", async () => {
  const hive = seatHarness();
  hive.state.errands = { seat: { errand: "", by: "from" } };
  assert.deepEqual(await hive.call("/api/kill", { name: "seat", where: "local", by: "from" }), [{ value: { ok: true }, status: 200 }]);
  assert.deepEqual(hive.calls.killed, [["seat", "local", { reapLater: true }]]);
  assert.deepEqual(hive.calls.forgotten, [["local", "seat"]]);
});

test("a chat cannot close a seat it did not open, and nothing is touched", async () => {
  const hive = seatHarness();
  hive.state.errands = { seat: { errand: "pedido", by: "someone-else" } };
  const [refused] = await hive.call("/api/kill", { name: "seat", where: "local", by: "from" });
  assert.equal(refused.status, 403);
  assert.match(refused.value.error, /closes only itself and the chats it opened/);
  hive.state.errands = {};
  assert.equal((await hive.call("/api/kill", { name: "seat", where: "local", by: "from" }))[0].status, 403, "a seat with no record of its opener belongs to the person");
  assert.equal((await hive.call("/api/kill", { name: "seat", where: "local", by: "Not A Seat" }))[0].status, 400);
  assert.deepEqual(hive.calls.killed, []);
  assert.deepEqual(hive.calls.forgotten, []);
});

test("a chat closing itself is answered before its window goes, and answered once", async () => {
  const hive = seatHarness();
  const answers = await hive.call("/api/kill", { name: "seat", where: "local", by: "seat" });
  assert.deepEqual(answers, [{ value: { ok: true, leaving: true }, status: 200 }]);
  assert.deepEqual(hive.calls.killed, [["seat", "local", { reapLater: true }]]);
  assert.deepEqual(hive.calls.archiveFixed, [["local", "seat"]]);
  assert.deepEqual(hive.calls.forgotten, [["local", "seat"]]);
});

test("closing a chat's terminal that is still being opened only marks it, and the server drops it once it is made", async () => {
  const hive = seatHarness();
  hive.state.opening.add("seat");
  assert.deepEqual(await hive.call("/api/kill", { name: "seat", where: "local" }), [{ value: { ok: true, cancelled: true }, status: 200 }]);
  assert.deepEqual(hive.calls.killed, [], "nothing to kill yet");
  assert.deepEqual(hive.calls.forgotten, []);
});

test("a chat's terminal that would not die is handed to the server's retry queue instead of failing", async () => {
  const hive = seatHarness();
  hive.state.kill = { ok: false, error: "seat would not close" };
  hive.state.tied.add("seat");
  assert.deepEqual(await hive.call("/api/kill", { name: "seat", where: "local" }), [{ value: { ok: true, retrying: true }, status: 200 }]);
  assert.deepEqual(hive.calls.retired, [["seat", "local"]]);
  assert.deepEqual(hive.calls.forgotten, [], "the queue forgets it only when the kill is confirmed");
  const plain = seatHarness();
  plain.state.kill = { ok: false, error: "seat would not close" };
  assert.deepEqual(await plain.call("/api/kill", { name: "seat", where: "local" }), [{ value: { error: "seat would not close" }, status: 502 }], "a chat that would not close still says so");
});

test("a chat the person closed keeps its pictures while it can still be reopened", async () => {
  const hive = seatHarness();
  hive.state.comesBack = true;
  await hive.call("/api/kill", { name: "seat", where: "local" });
  assert.deepEqual(hive.calls.noted, [["local", "seat"]]);
  assert.deepEqual(hive.calls.shotsForgotten, []);
});

test("a chat closed by a chat is not one the person closed, so it is not kept to reopen", async () => {
  const hive = seatHarness();
  hive.state.comesBack = true;
  hive.state.errands = { seat: { by: "from" } };
  await hive.call("/api/kill", { name: "seat", where: "local", by: "from" });
  await hive.call("/api/kill", { name: "seat", where: "local", by: "seat" });
  assert.deepEqual(hive.calls.noted, []);
  assert.deepEqual(hive.calls.shotsForgotten, ["seat", "seat"]);
});

test("a close the server refused leaves nothing to reopen", async () => {
  const hive = seatHarness();
  hive.state.kill = { ok: false, error: "the pod hung up" };
  await hive.call("/api/kill", { name: "seat", where: "cloud" });
  assert.deepEqual(hive.calls.noted, []);
});

test("reopening answers with the chat, with nothing left, or with the reason it failed", async () => {
  const hive = seatHarness();
  assert.deepEqual(await hive.call("/api/seat/reopen"), [{ value: { ok: true, name: "seat", title: "Seat" }, status: 200 }]);
  hive.state.reopen = { ok: true, none: true };
  assert.deepEqual(await hive.call("/api/seat/reopen"), [{ value: { ok: true, none: true }, status: 200 }]);
  hive.state.reopen = { error: "tmux refused", title: "Seat" };
  assert.deepEqual(await hive.call("/api/seat/reopen"), [{ value: { error: "tmux refused", title: "Seat" }, status: 400 }]);
  hive.state.reopenError = "boom";
  assert.deepEqual(await hive.call("/api/seat/reopen"), [{ value: { error: "boom" }, status: 400 }]);
});
