import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const sent = [];
let answer = {};
let pending = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (path, how = {}) => {
  if (String(path) === "/api/secrets/answer") sent.push(JSON.parse(how.body));
  const said = String(path) === "/api/secrets/answer" ? answer : String(path).startsWith("/api/secrets/pending") ? { asks: pending } : {};
  return new Response(JSON.stringify(said), { headers: { "content-type": "application/json" } });
};
test.after(() => { globalThis.fetch = realFetch; });

await state();
await views();
const { takeSecretAsks } = await app("secret-asks");

const settle = () => new Promise((done) => setTimeout(done, 10));
const fields = [{ name: "card number", said: "Number", host: "js.pay.example" }, { name: "security code", said: "CVC", host: "js.pay.example" }];
const fillAsk = (id, over = {}) => ({ id, seat: "cedro", label: "loja", why: "pay the plan", state: "pending", at: 1, fill: { page: "https://shop.example/pay", item: "loja", fields, choices: [], ...over } });
const card = () => document.querySelector("#secret-asks .sa-card");
const submit = () => card().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));

test("the card names the site, the fields and the item, and one click sends no value", async () => {
  takeSecretAsks([fillAsk("f1")]);
  assert.match(card().textContent, /shop\.example/);
  assert.match(card().textContent, /js\.pay\.example/);
  assert.match(card().textContent, /card number/);
  assert.equal(card().querySelectorAll("input").length, 0);
  sent.length = 0;
  answer = { ask: { id: "f1", state: "filled" } };
  pending = [];
  submit();
  await settle();
  assert.deepEqual(sent, [{ id: "f1" }]);
  assert.equal(card(), null);
});

test("pasting shows one hidden box for each field, and an empty one sends nothing", async () => {
  takeSecretAsks([fillAsk("f2")]);
  card().querySelector("[data-hand]").click();
  const boxes = () => [...card().querySelectorAll(".sa-input")];
  assert.deepEqual(boxes().map((one) => one.type), ["password", "password"]);
  sent.length = 0;
  boxes()[0].value = "4242424242424242";
  boxes()[0].dispatchEvent(new Event("input", { bubbles: true }));
  submit();
  await settle();
  assert.deepEqual(sent, []);
  boxes()[1].value = "123";
  boxes()[1].dispatchEvent(new Event("input", { bubbles: true }));
  answer = { ask: { id: "f2", state: "filled" } };
  submit();
  await settle();
  assert.deepEqual(sent, [{ id: "f2", values: ["4242424242424242", "123"] }]);
});

test("without an item the card opens on the boxes", () => {
  takeSecretAsks([fillAsk("f3", { item: "" })]);
  assert.equal(card().querySelectorAll(".sa-input").length, 2);
  assert.equal(card().querySelector("[data-hand]"), null);
  takeSecretAsks([]);
});

test("when more than one item fits, the person chooses on the same card", async () => {
  takeSecretAsks([fillAsk("f4")]);
  const chosen = fillAsk("f4", { choices: [{ title: "Loja casa", hint: "•• 1", vault: "Casa" }, { title: "Loja <b>", hint: "•• 2", vault: "Time" }] });
  answer = { ask: chosen };
  pending = [chosen];
  submit();
  await settle();
  const radios = [...card().querySelectorAll('[name="pick"]')];
  assert.equal(radios.length, 2);
  assert.match(card().textContent, /Loja <b>/, "an item's title is text, not markup");
  radios[1].checked = true;
  radios[1].dispatchEvent(new Event("input", { bubbles: true }));
  sent.length = 0;
  pending = [];
  answer = { ask: { id: "f4", state: "filled" } };
  submit();
  await settle();
  assert.deepEqual(sent, [{ id: "f4", pick: 1 }]);
});

const lastSeen = () => new Promise((done) => setTimeout(done, 340));
const codeAsk = (id, over = {}) => fillAsk(id, { item: "", fields: [{ name: "one-time code", said: "Digit 1", host: "shop.example", code: 6 }], ...over });
const codeIn = () => card().querySelector(".sa-code-in");
const cells = () => [...card().querySelectorAll(".sa-cells i")].map((one) => one.textContent).join("|");
const write = (text) => {
  codeIn().value = text;
  codeIn().dispatchEvent(new Event("input", { bubbles: true }));
};

test("a code is one field with a place for each character, and it is sent at the last one", async () => {
  takeSecretAsks([codeAsk("c1")]);
  assert.equal(card().querySelectorAll("input").length, 1);
  sent.length = 0;
  write("48 2");
  assert.equal(cells(), "4|8|2|||");
  submit();
  await lastSeen();
  assert.deepEqual(sent, [], "half a code is not sent");
  answer = { ask: { id: "c1", state: "filled" } };
  pending = [];
  write("482913");
  await lastSeen();
  assert.deepEqual(sent, [{ id: "c1", values: ["482913"] }]);
});

test("the whole message can be pasted, and one with two codes waits for the person", async () => {
  takeSecretAsks([codeAsk("c2")]);
  const paste = (text) => {
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: { getData: () => text } });
    codeIn().dispatchEvent(event);
  };
  sent.length = 0;
  paste("Codes 111222 and 333444");
  assert.equal(cells(), "1|1|1|2|2|2");
  await lastSeen();
  assert.deepEqual(sent, []);
  answer = { ask: { id: "c2", state: "filled" } };
  pending = [];
  paste("Your code is 482 913. Do not share it.");
  await lastSeen();
  assert.deepEqual(sent, [{ id: "c2", values: ["482913"] }]);
});

test("a code beside other fields waits for all of them, and a code for a command is sent as the secret", async () => {
  takeSecretAsks([codeAsk("c3", { fields: [{ name: "username", said: "E-mail", host: "shop.example" }, { name: "one-time code", said: "Code", host: "shop.example", code: 6 }] })]);
  sent.length = 0;
  write("482913");
  await lastSeen();
  assert.deepEqual(sent, []);
  takeSecretAsks([{ id: "c4", seat: "cedro", label: "Code of the authenticator", why: "", state: "pending", at: 1, code: 6 }]);
  answer = { ask: { id: "c4", state: "saved" } };
  pending = [];
  write("731904");
  await lastSeen();
  assert.deepEqual(sent, [{ id: "c4", value: "731904" }]);
});
