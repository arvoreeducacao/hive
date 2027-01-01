import test from "node:test";
import assert from "node:assert/strict";
import { registerHiveRoutes } from "../routes/hive.mjs";

test("the hive route returns the collected fleet for every method", async () => {
  const routes = [];
  const seen = { sessions: [{ name: "cedro" }], at: "now" };
  let collections = 0;
  registerHiveRoutes((method, path, handler) => routes.push({ method, path, handler }), {
    collect: async () => { collections++; return seen; }
  });

  assert.deepEqual(routes.map(({ method, path }) => ({ method, path })), [{ method: null, path: "/api/hive" }, { method: "GET", path: "/api/doing" }, { method: "POST", path: "/api/seen" }, { method: "POST", path: "/api/on-screen" }, { method: "GET", path: "/api/internet" }]);
  const answers = [];
  await routes[0].handler({}, {}, new URL("http://hive/api/hive"), (value, status = 200) => answers.push({ value, status }));

  assert.equal(collections, 1);
  assert.deepEqual(answers, [{ value: seen, status: 200 }]);
});

test("the fleet answer carries the secrets waiting for the person, read when the answer leaves", async () => {
  const routes = [];
  const seen = { sessions: [], at: "now" };
  let waiting = [];
  registerHiveRoutes((method, path, handler) => routes.push({ method, path, handler }), {
    collect: async () => seen,
    secretAsks: () => waiting
  });
  const read = async () => {
    let said = null;
    await routes[0].handler({}, {}, new URL("http://hive/api/hive"), (value) => { said = value; });
    return said;
  };
  assert.deepEqual(await read(), { sessions: [], at: "now", secretAsks: [] });
  waiting = [{ id: "a1", seat: "cedro", label: "token" }];
  assert.deepEqual((await read()).secretAsks, [{ id: "a1", seat: "cedro", label: "token" }]);
  assert.equal("secretAsks" in seen, false, "what was collected is not changed");
});

test("the fleet answer carries the moves the phone asked for, only while one waits", async () => {
  const routes = [];
  const seen = { sessions: [], at: "now" };
  let waiting = [];
  registerHiveRoutes((method, path, handler) => routes.push({ method, path, handler }), { collect: async () => seen, seatMoves: () => waiting });
  const read = async () => {
    let said = null;
    await routes[0].handler({}, {}, new URL("http://hive/api/hive"), (value) => { said = value; });
    return said;
  };
  assert.equal(await read(), seen);
  waiting = [{ id: "m1", name: "cedro", to: "off" }];
  assert.deepEqual(await read(), { sessions: [], at: "now", seatMoves: waiting });
});

test("what the chats do now is asked by name, and nobody is asked when no name comes", async () => {
  const routes = [];
  const asked = [];
  registerHiveRoutes((method, path, handler) => routes.push({ method, path, handler }), {
    collect: async () => ({}),
    doing: async (names) => { asked.push(names); return { cedro: { kind: "think", text: "" } }; }
  });
  const read = async (query) => {
    let said = null;
    await routes[1].handler({}, {}, new URL(`http://hive/api/doing${query}`), (value) => { said = value; });
    return said;
  };
  assert.deepEqual(await read("?chats=cedro,ipe"), { doing: { cedro: { kind: "think", text: "" } } });
  assert.deepEqual(await read(""), { doing: {} });
  assert.deepEqual(asked, [["cedro", "ipe"]]);
});

test("a finish the person saw is told by the name of the chat and when it ended", async () => {
  const routes = [];
  const told = [];
  registerHiveRoutes((method, path, handler) => routes.push({ method, path, handler }), {
    collect: async () => ({}),
    saw: (...one) => { told.push(one); return one[0] === "cedro"; },
    bodyOf: async (req) => req.body
  });
  const post = async (body) => {
    let said = null;
    await routes[2].handler({ body }, {}, new URL("http://hive/api/seen"), (value) => { said = value; });
    return said;
  };
  assert.deepEqual(await post({ chat: "cedro", at: "2027-01-10T11:59:00Z" }), { ok: true });
  assert.deepEqual(await post(null), { ok: false });
  assert.deepEqual(told, [["cedro", "2027-01-10T11:59:00Z"], ["", ""]]);
});

test("the window tells what is on its screen, off it and archived as lists of chat names, and anything else counts as none", async () => {
  const routes = [];
  const told = [];
  registerHiveRoutes((method, path, handler) => routes.push({ method, path, handler }), {
    collect: async () => ({}),
    placed: async (one) => { told.push(one); return one.on.length > 0; },
    isChat: (name) => !name.includes(":"),
    bodyOf: async (req) => req.body
  });
  const { handler } = routes.find((one) => one.path === "/api/on-screen");
  const post = async (body) => {
    let said = null;
    await handler({ body }, {}, new URL("http://hive/api/on-screen"), (value) => { said = value; });
    return said;
  };
  assert.deepEqual(await post({ on: ["cedro", "agent:cedro"], off: ["ipe"], archived: ["figo", "agent:figo"] }), { ok: true });
  assert.deepEqual(await post({ on: "cedro" }), { ok: false });
  assert.deepEqual(told, [{ on: ["cedro"], off: ["ipe"], archived: ["figo"] }, { on: [], off: [], archived: [] }]);
});
