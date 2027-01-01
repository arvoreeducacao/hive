import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { browserState, registerBrowserRoutes } from "../routes/browser.mjs";
import { registerSecretAskRoutes } from "../routes/secret-asks.mjs";
import { createSecretAsks } from "../lib/secret-asks.mjs";
import { shapedFor } from "../lib/secret-items.mjs";

let seats = 0;

function hive({ read = async () => ({ values: [] }) } = {}) {
  const routes = new Map();
  const on = (method, path, handler) => routes.set(`${method} ${path}`, handler);
  const bodyOf = async (req) => req.body;
  const browser = registerBrowserRoutes(on, { isSeatName: (name) => /^[a-z0-9-]+$/.test(String(name)), bodyOf, fleet: new Map(), moved: () => {} });
  const secrets = createSecretAsks({ dir: join(mkdtempSync(join(tmpdir(), "fill-")), "secrets"), fill: { read, shape: (fields, values) => values.map((one, at) => shapedFor(fields[at].name, one)), type: browser.typeFields } });
  registerSecretAskRoutes(on, { bodyOf, secrets, aim: browser.aimFields });
  const call = (route, body = {}) => new Promise((done, fail) => {
    const path = route.split(" ")[1];
    Promise.resolve(routes.get(`${route.split(" ")[0]} ${path.split("?")[0]}`)({ body }, {}, new URL(`http://hive${path}`), (value, status = 200) => done({ value, status }))).catch(fail);
  });
  return { call, seat: `seat-${++seats}` };
}

const jobOf = async (seat, op) => {
  for (let turn = 0; turn < 200; turn += 1) {
    const job = browserState(seat)?.ops.find((one) => one.op === op);
    if (job) return job;
    await new Promise((next) => setTimeout(next, 1));
  }
  throw new Error(`no ${op} reached the window`);
};

const FIELDS = [{ field: "Card Number", x: 10, y: 20 }, { field: "security code", ref: "e7" }];

async function askToFill(h, extra = {}) {
  const opening = h.call("POST /api/secrets/fill", { seat: h.seat, why: "pay", fields: FIELDS, ...extra });
  const aim = await jobOf(h.seat, "aim");
  assert.deepEqual(aim.spots, [{ x: 10, y: 20 }, { ref: "e7" }]);
  await h.call("POST /api/browser/result", { id: aim.id, value: { page: "https://shop.example/pay", spots: [{ host: "js.pay.example", said: "Number" }, { host: "js.pay.example", said: "CVC" }] } });
  return { aim, opened: await opening };
}

test("the fields are found on the page before the person is asked, and the card says the page's own site", async () => {
  const h = hive();
  const { opened } = await askToFill(h, { item: "loja" });
  assert.equal(opened.status, 200);
  assert.deepEqual(opened.value.ask.fill, { page: "https://shop.example/pay", item: "loja", choices: [], fields: [{ name: "card number", said: "Number", host: "js.pay.example" }, { name: "security code", said: "CVC", host: "js.pay.example" }] });
});

const RANDOM_ID = /^(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{32})$/;
const ID_FIELDS = new Set(["id", "mark", "ticket"]);
const wordsOf = (value) => JSON.stringify(value, (field, one) => (ID_FIELDS.has(field) && RANDOM_ID.test(one) ? "random" : one));

test("the value travels once, by a ticket, and is in no op, no answer and no later reading of the page", async () => {
  const h = hive({ read: async () => ({ values: [{ text: "4242424242424242" }, { text: "987" }] }) });
  const { aim, opened } = await askToFill(h, { item: "loja" });
  const answering = h.call("POST /api/secrets/answer", { id: opened.value.ask.id });
  const fill = await jobOf(h.seat, "fill");
  assert.equal(fill.mark, aim.mark);
  assert.doesNotMatch(wordsOf(browserState(h.seat)), /4242\b|\b987\b/);
  const taken = await h.call("POST /api/browser/fill-values", { ticket: fill.ticket });
  assert.deepEqual(taken.value.values, [{ text: "4242424242424242", hide: true }, { text: "987", hide: true }]);
  assert.equal((await h.call("POST /api/browser/fill-values", { ticket: fill.ticket })).status, 404);
  await h.call("POST /api/browser/result", { id: fill.id, value: { spots: [{ host: "js.pay.example", kept: true }, { host: "js.pay.example", kept: true }] } });
  const answered = await answering;
  const seen = await h.call(`GET /api/secrets/ask?id=${opened.value.ask.id}&seat=${h.seat}`);
  assert.equal(seen.value.ask.state, "filled");
  assert.deepEqual(seen.value.ask.filled.map((one) => [one.name, one.kept]), [["card number", true], ["security code", true]]);
  assert.doesNotMatch(wordsOf([answered, seen]), /4242\b|\b987\b/);

  const reading = h.call("POST /api/browser/eval", { name: h.seat, code: "x" });
  const job = await jobOf(h.seat, "eval");
  await h.call("POST /api/browser/result", { id: job.id, value: '{"n":"4242 4242 4242 4242","c":"987","total":"9870"}' });
  assert.equal((await reading).value.value, '{"n":"••••••••","c":"••••••••","total":"9870"}');
});

test("a page that fails half way says what was filled, and the request is over", async () => {
  const h = hive();
  const { opened } = await askToFill(h);
  const answering = h.call("POST /api/secrets/answer", { id: opened.value.ask.id, values: ["4242424242424242", "987"] });
  const fill = await jobOf(h.seat, "fill");
  await h.call("POST /api/browser/result", { id: fill.id, value: { spots: [{ host: "js.pay.example", kept: true }], wrong: "field 2: the field left the page" } });
  assert.equal((await answering).status, 409);
  const seen = await h.call(`GET /api/secrets/ask?id=${opened.value.ask.id}&seat=${h.seat}`);
  assert.deepEqual([seen.value.ask.state, seen.value.ask.filled.map((one) => one.name), seen.value.ask.note], ["failed", ["card number"], "field 2: the field left the page"]);
});

test("several items that fit wait on the card for the person's choice", async () => {
  const items = [{ id: "a", account: "P", title: "Loja casa", hint: "•• 1", vault: "Casa" }, { id: "b", account: "P", title: "Loja trabalho", hint: "•• 2", vault: "Time" }];
  const reads = [];
  const h = hive({ read: async (asked) => { reads.push(asked.picked); return asked.picked ? { error: "stop here" } : { choices: items }; } });
  const { opened } = await askToFill(h, { item: "loja" });
  const id = opened.value.ask.id;
  const first = await h.call("POST /api/secrets/answer", { id });
  assert.equal(first.value.ask.state, "pending");
  assert.deepEqual(first.value.ask.fill.choices, [{ title: "Loja casa", hint: "•• 1", vault: "Casa" }, { title: "Loja trabalho", hint: "•• 2", vault: "Time" }]);
  assert.match((await h.call("POST /api/secrets/answer", { id })).value.error, /choose one/);
  await h.call("POST /api/secrets/answer", { id, pick: 1 });
  assert.deepEqual(reads, [null, items[1]]);
});

test("a request with no field, no place, no name, or from the cloud never reaches the page", async () => {
  const h = hive();
  const ask = (over) => h.call("POST /api/secrets/fill", { seat: h.seat, fields: FIELDS, ...over });
  assert.equal((await ask({ fields: [] })).status, 400);
  assert.equal((await ask({ fields: [{ field: "password" }] })).status, 400);
  assert.equal((await ask({ fields: [{ field: " ", ref: "e1" }] })).status, 400);
  assert.equal((await ask({ where: "cloud" })).status, 409);
  assert.equal(browserState(h.seat), null);
});

test("nothing is typed for a chat that gave up while 1Password was being approved", async () => {
  let approve;
  const h = hive({ read: () => new Promise((done) => { approve = () => done({ values: [{ text: "4242424242424242" }, { text: "987" }] }); }) });
  const { opened } = await askToFill(h, { item: "loja" });
  const answering = h.call("POST /api/secrets/answer", { id: opened.value.ask.id });
  await new Promise((next) => setTimeout(next, 2));
  await h.call("POST /api/secrets/cancel", { id: opened.value.ask.id, seat: h.seat });
  approve();
  assert.match((await answering).value.error, /already cancelled/);
  assert.equal(browserState(h.seat), null);
});

test("six boxes named one by one become one code on the card, and the whole code goes to the first mark", async () => {
  const h = hive();
  const boxes = Array.from({ length: 6 }, (_, at) => ({ field: `digit ${at + 1}`, x: 10 + at * 50, y: 20 }));
  const opening = h.call("POST /api/secrets/fill", { seat: h.seat, fields: [...boxes, { field: "password", ref: "e9" }] });
  const aim = await jobOf(h.seat, "aim");
  await h.call("POST /api/browser/result", { id: aim.id, value: { page: "https://shop.example/in", spots: [...boxes.map((_, at) => ({ host: "shop.example", said: `Digit ${at + 1}`, boxes: 6, ...(at ? { joins: 0 } : {}) })), { host: "shop.example", said: "Password" }] } });
  const { ask } = (await opening).value;
  assert.deepEqual(ask.fill.fields, [{ name: "one-time code", said: "Digit 1", host: "shop.example", code: 6 }, { name: "password", said: "Password", host: "shop.example" }]);
  const answering = h.call("POST /api/secrets/answer", { id: ask.id, values: ["482913", "hidden"] });
  const fill = await jobOf(h.seat, "fill");
  const taken = await h.call("POST /api/browser/fill-values", { ticket: fill.ticket });
  assert.deepEqual(taken.value.values, [{ text: "482913", hide: true, code: true }, { text: "hidden", hide: true, at: 6 }]);
  await h.call("POST /api/browser/result", { id: fill.id, value: { spots: [{ host: "shop.example", kept: true }, { host: "shop.example", kept: true }] } });
  assert.equal((await answering).status, 200);
});
