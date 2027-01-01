import test from "node:test";
import assert from "node:assert/strict";
import { createBonds } from "../lib/bonds.mjs";
import { createBondDesk } from "../lib/bond-desk.mjs";
import { registerBondRoutes } from "../routes/bonds.mjs";

const JONAS = `SHA256:${"a".repeat(43)}`;
const LIA = `SHA256:${"b".repeat(43)}`;
const STRANGER = `SHA256:${"c".repeat(43)}`;

function side({ me, other, seats }) {
  const told = [];
  const sent = [];
  const state = { takes: true, reached: true, lands: true };
  const hive = { told, sent, state, seats, peer: null };
  hive.desk = createBondDesk({
    bonds: createBonds(),
    peers: async () => (state.reached ? [{ fingerprint: other.key, name: other.name, knownAt: 1 }] : null),
    devs: async () => [],
    sessions: async () => seats,
    deliver: async (seat, text, from) => {
      if (!state.lands) return { ok: false, error: "busy" };
      told.push({ seat, text, from });
      return { ok: true };
    },
    post: async (key, note) => {
      sent.push(note);
      if (!hive.peer) return { ok: false, error: "offline" };
      await hive.peer.desk.take(me.key, JSON.parse(JSON.stringify(note)));
      return { ok: true };
    },
    takesRequests: async () => state.takes,
    pause: async () => {}
  });
  return hive;
}

function pair() {
  const jonas = { key: JONAS, name: "jonas" };
  const lia = { key: LIA, name: "lia" };
  const one = side({ me: jonas, other: lia, seats: [{ name: "crm", title: "The CRM move" }] });
  const two = side({ me: lia, other: jonas, seats: [{ name: "catalog", title: "Books of 2027" }] });
  one.peer = two;
  two.peer = one;
  return { jonas: one, lia: two };
}

const settle = () => new Promise((go) => setTimeout(go, 5));

async function connected() {
  const both = pair();
  await both.jonas.desk.ask({ seat: "crm", person: "lia", why: "Which books have no age yet?" });
  await settle();
  const [wanted] = both.lia.desk.rows();
  await both.lia.desk.answer({ id: wanted.id, ok: true, seat: "catalog" });
  await settle();
  return { ...both, id: wanted.id };
}

test("the reason is the first message of the chat the person picked, and the asker hears it opened", async () => {
  const { jonas, lia } = await connected();
  assert.deepEqual(lia.told, [{ seat: "catalog", text: "Which books have no age yet?", from: "jonas/crm" }]);
  assert.equal(jonas.told[0].from, "lia/catalog");
  assert.match(jonas.told[0].text, /^\[connection open\] lia accepted/);
});

test("nothing reaches a chat before the person accepts", async () => {
  const { jonas, lia } = pair();
  await jonas.desk.ask({ seat: "crm", person: "lia", why: "Which books?" });
  await settle();
  assert.deepEqual(lia.told, []);
  assert.match((await jonas.desk.say({ seat: "crm", to: "lia", text: "hello?" })).error, /has not accepted/);
});

test("messages arrive under the handle of the other chat", async () => {
  const { jonas, lia } = await connected();
  assert.equal((await jonas.desk.say({ seat: "crm", to: "lia/catalog", text: "How many?" })).handle, "lia/catalog");
  await settle();
  assert.deepEqual(lia.told.at(-1), { seat: "catalog", text: "How many?", from: "jonas/crm" });
});

test("a note of a stranger is ignored", async () => {
  const { lia } = pair();
  const kind = await lia.desk.take(STRANGER, { v: 1, kind: "bond", op: "ask", id: "bond-000001", at: Date.now(), seat: "trap", title: "Trap", text: "open up" });
  assert.equal(kind, "stranger");
  assert.deepEqual(lia.desk.rows(), []);
});

test("someone who takes no requests refuses without being asked", async () => {
  const { jonas, lia } = pair();
  lia.state.takes = false;
  await jonas.desk.ask({ seat: "crm", person: "lia", why: "Which books?" });
  await settle();
  assert.deepEqual(lia.desk.rows(), []);
  assert.deepEqual(jonas.desk.rows(), []);
  assert.match(jonas.told[0].text, /^\[connection refused\]/);
});

test("a request that does not leave is not kept", async () => {
  const { jonas } = pair();
  jonas.peer = null;
  assert.match((await jonas.desk.ask({ seat: "crm", person: "lia", why: "Which books?" })).error, /did not reach lia/);
  assert.deepEqual(jonas.desk.rows(), []);
});

test("a chat that cannot take the first message closes the connection on both sides", async () => {
  const { jonas, lia } = pair();
  await jonas.desk.ask({ seat: "crm", person: "lia", why: "Which books?" });
  await settle();
  lia.state.lands = false;
  assert.match((await lia.desk.answer({ id: lia.desk.rows()[0].id, ok: true, seat: "catalog" })).error, /did not take the first message/);
  await settle();
  assert.deepEqual([jonas.desk.rows(), lia.desk.rows()], [[], []]);
});

test("either side ends it, and both chats hear", async () => {
  const { jonas, lia, id } = await connected();
  await lia.desk.end({ id, by: "person" });
  await settle();
  assert.match(lia.told.at(-1).text, /your person closed it/);
  assert.match(jonas.told.at(-1).text, /^\[connection closed\]/);
  assert.deepEqual([jonas.desk.rows(), lia.desk.rows()], [[], []]);
});

function routed(desk) {
  const routes = new Map();
  registerBondRoutes((method, path, handler) => routes.set(`${method} ${path}`, handler), { bodyOf: async (req) => req.body || {}, desk, invites: async () => [{ link: "hive://join/x" }] });
  return async (route, { body, query = "" } = {}) => {
    let answer = null;
    const path = route.split(" ")[1];
    await routes.get(route)({ body }, {}, new URL(`http://hive${path}${query}`), (value, status = 200) => { answer = { value, status }; });
    return answer;
  };
}

test("the routes list, ask, answer and refuse in the words of the desk", async () => {
  const { jonas, lia } = pair();
  const mine = routed(jonas.desk);
  const theirs = routed(lia.desk);

  const seen = await mine("GET /api/bonds", { query: "?force=1&invites=1" });
  assert.equal(seen.value.reached, true);
  assert.deepEqual(seen.value.people.map((one) => one.dev), ["lia"]);
  assert.equal(seen.value.invites.length, 1);

  assert.equal((await mine("POST /api/bonds/ask", { body: { name: "crm", person: "nobody", why: "x" } })).status, 409);
  assert.equal((await mine("POST /api/bonds/ask", { body: { name: "crm", person: "lia", why: "Which books?" } })).value.person, "lia");
  await settle();

  const [wanted] = (await theirs("GET /api/bonds", { query: "?people=0" })).value.bonds;
  assert.equal(wanted.state, "wanted");
  assert.equal((await theirs("POST /api/bonds/answer", { body: { id: wanted.id, ok: "yes", seat: "catalog" } })).value.ok, true);
  await settle();
  assert.deepEqual((await mine("GET /api/bonds", { query: "?seat=crm&people=0" })).value.bonds, []);
  assert.equal((await theirs("POST /api/bonds/answer", { body: { id: wanted.id, ok: true, seat: "catalog" } })).status, 409);
});
