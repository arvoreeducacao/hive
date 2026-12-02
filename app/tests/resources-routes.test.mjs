import { test } from "node:test";
import assert from "node:assert/strict";
import { registerResourceRoutes } from "../routes/resources.mjs";

function harness({ rest = async () => ({ ok: true, asleep: true }), stop = async () => ({ ok: true }) } = {}) {
  const routes = new Map();
  const calls = [];
  const report = {
    at: 1,
    memory: { usedPercent: 60, heat: "hot" },
    disk: { total: 100, free: 9, heat: "hot" },
    chats: [
      { name: "resting", bytes: 200, canRest: true, servers: [{ pid: 70, bytes: 700, canStop: true }] },
      { name: "busy", bytes: 300, canRest: false, servers: [{ pid: 71, bytes: 90, canStop: false }] }
    ],
    freeable: { chats: ["resting"], chatBytes: 200, servers: [{ seat: "resting", pid: 70 }], serverBytes: 700 }
  };
  registerResourceRoutes((method, path, handler) => routes.set(path, { method, handler }), {
    bodyOf: async (req) => req.body || {},
    isSeatName: (name) => /^[a-z0-9-]+$/.test(String(name || "")),
    resourcesReport: async (options) => { calls.push(["report", !!options?.force]); return report; },
    restChat: async (name) => { calls.push(["rest", name]); return rest(name); },
    stopServer: async (seat, pid) => { calls.push(["stop", seat, pid]); return stop(seat, pid); }
  });
  const call = async (path, { body = {}, query = "" } = {}) => {
    const answers = [];
    await routes.get(path).handler({ body }, {}, new URL(`http://hive${path}${query}`), (value, status = 200) => answers.push({ value, status }));
    return answers[0];
  };
  return { call, calls, routes };
}

test("the report is read with a GET and freeing is a POST, and a forced read asks the machine again", async () => {
  const { call, calls, routes } = harness();
  assert.equal(routes.get("/api/resources").method, null);
  assert.equal(routes.get("/api/resources/free").method, "POST");
  assert.equal((await call("/api/resources")).value.memory.heat, "hot");
  await call("/api/resources", { query: "?force=1" });
  assert.deepEqual(calls, [["report", false], ["report", true]]);
});

test("freeing rests the chats and stops the servers the report offered, and says how much they held", async () => {
  const { call, calls } = harness();
  const said = await call("/api/resources/free", { body: { chats: ["resting"], servers: [{ seat: "resting", pid: 70 }] } });
  assert.equal(said.status, 200);
  assert.deepEqual(said.value.rested, ["resting"]);
  assert.deepEqual(said.value.stopped, [{ seat: "resting", pid: 70 }]);
  assert.deepEqual(said.value.refused, []);
  assert.equal(said.value.freedBytes, 900);
  assert.equal(said.value.resources.at, 1);
  assert.deepEqual(calls, [["report", true], ["stop", "resting", 70], ["rest", "resting"], ["report", true]], "the server is stopped before its chat sleeps, and both are judged on a fresh report");
});

test("a chat that is working and a server it still uses are refused, whatever the window asked", async () => {
  const { call, calls } = harness();
  const said = await call("/api/resources/free", { body: { chats: ["busy", "resting", "resting"], servers: [{ seat: "busy", pid: 71 }, { seat: "resting", pid: 999 }] } });
  assert.deepEqual(said.value.rested, ["resting"]);
  assert.deepEqual(said.value.stopped, []);
  assert.deepEqual(said.value.refused.map((one) => one.name || one.pid), [71, 999, "busy"]);
  assert.deepEqual(calls.filter((one) => one[0] !== "report"), [["rest", "resting"]]);
});

test("a chat that refuses to sleep and a server that will not stop are named with the reason, and count for nothing freed", async () => {
  const { call } = harness({ rest: async () => ({ ok: false, error: "this chat is in the middle of a turn" }), stop: async () => ({ error: "that server is not one this chat started" }) });
  const said = await call("/api/resources/free", { body: { chats: ["resting"], servers: [{ seat: "resting", pid: 70 }] } });
  assert.equal(said.value.freedBytes, 0);
  assert.deepEqual(said.value.refused, [
    { seat: "resting", pid: 70, error: "that server is not one this chat started" },
    { name: "resting", error: "this chat is in the middle of a turn" }
  ]);
});

test("a call that names nothing, or only things that are not names, is refused before the machine is read", async () => {
  const { call, calls } = harness();
  assert.equal((await call("/api/resources/free", { body: {} })).status, 400);
  assert.equal((await call("/api/resources/free", { body: { chats: ["../x", "Not A Name"], servers: [{ seat: "resting", pid: 1 }, { seat: "../x", pid: 70 }, "70"] } })).status, 400);
  assert.deepEqual(calls, []);
});
