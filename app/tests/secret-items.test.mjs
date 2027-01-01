import { test } from "node:test";
import assert from "node:assert/strict";
import { monthOf, pickedFrom, readForFill, shapedFor, strangerTo } from "../lib/secret-items.mjs";

const card = { id: "c1", title: "Cartão Loja", category: "CREDIT_CARD", fields: [{ id: "cardholder", value: "ANA L" }, { id: "ccnum", value: "4242424242424242" }, { id: "cvv", value: "123" }, { id: "expiry", type: "MONTH_YEAR", value: "202812" }] };
const login = { id: "l1", title: "Loja", category: "LOGIN", urls: [{ href: "https://www.loja.com.br/entrar" }], fields: [{ id: "username", purpose: "USERNAME", value: "ana" }, { id: "password", purpose: "PASSWORD", value: "s3nha" }, { id: "x1", type: "OTP", value: "otpauth://x", totp: "998877" }, { id: "x2", label: "PIN da loja", value: "7788" }] };
const other = { id: "c2", title: "Banco", category: "CREDIT_CARD", fields: [] };

function vault({ items = { P: [card, login, other], W: [] }, refuse = [] } = {}) {
  const asked = [];
  const op = async (args) => {
    asked.push(args.join(" "));
    if (args[0] === "account") return { ok: true, out: JSON.stringify([{ url: "my.1password.com", email: "ana@casa", account_uuid: "P" }, { url: "acme.1password.com", email: "ana@acme", account_uuid: "W" }]) };
    const account = args[args.indexOf("--account") + 1];
    if (refuse.includes(account)) return { ok: false, out: "", error: "authorization prompt dismissed" };
    if (args[1] === "list") return { ok: true, out: JSON.stringify(items[account].map(({ id, title, category }) => ({ id, title, category, vault: { name: "Casa" } }))) };
    return { ok: true, out: JSON.stringify(items[account].find((one) => one.id === args[2])) };
  };
  return { op, asked };
}

const on = (host, ...names) => names.map((name) => ({ name, host }));

test("a card is found by the name the person used, and each field gets its own shape", async () => {
  const { op } = vault();
  const got = await readForFill({ query: "loja", account: "", fields: on("js.pay.example", "card number", "expiry", "expiry month", "expiry year", "security code", "cardholder name"), op });
  assert.deepEqual(got.values, [{ text: "4242424242424242" }, { text: "12/28", long: "12/2028" }, { text: "12" }, { text: "28" }, { text: "123" }, { text: "ANA L" }]);
});

test("a card name that matches nothing offers every card, and the person's choice is read without another search", async () => {
  const { op, asked } = vault();
  const got = await readForFill({ query: "cartão de crédito", account: "", fields: on("js.pay.example", "card number"), op });
  assert.deepEqual(got.choices.map((one) => one.title), ["Cartão Loja", "Banco"]);
  asked.length = 0;
  const picked = await readForFill({ query: "x", account: "", fields: on("js.pay.example", "card number"), picked: got.choices[0], op });
  assert.deepEqual(picked.values, [{ text: "4242424242424242" }]);
  assert.deepEqual(asked, ["item get c1 --account P --format json"]);
});

test("a login only goes to its own site, a one-time code is the code and not its seed, and any label works", async () => {
  const { op } = vault();
  const own = await readForFill({ query: "Loja", account: "", fields: on("conta.loja.com.br", "username", "password", "one-time code", "pin da loja"), op });
  assert.deepEqual(own.values.map((one) => one.text), ["ana", "s3nha", "998877", "7788"]);
  const away = await readForFill({ query: "Loja", account: "", fields: on("loja-segura.com.br", "password"), op });
  assert.match(away.error, /belongs to www\.loja\.com\.br, not to this page/);
  assert.doesNotMatch(JSON.stringify(away), /s3nha/);
  assert.equal(strangerTo(login, ["loja.com.br"]), "");
  assert.notEqual(strangerTo(login, ["outra.com.br"]), "", "com.br is not a site");
  const tenant = { ...login, urls: [{ href: "https://ana.pages.example" }] };
  assert.equal(strangerTo(tenant, ["ana.pages.example:443"]), "");
  assert.notEqual(strangerTo(tenant, ["evil.pages.example"]), "", "a neighbour on a shared domain is another site");
  assert.notEqual(strangerTo(tenant, ["pages.example"]), "");
  assert.notEqual(strangerTo(login, ["evilloja.com.br"]), "");
});

test("the account narrows the search, and one that refuses does not hide what the other has", async () => {
  const personal = vault();
  await readForFill({ query: "loja", account: "personal", fields: on("loja.com.br", "password"), op: personal.op });
  assert.equal(personal.asked.some((one) => one.includes("--account W")), false);
  const refused = vault({ refuse: ["W"] });
  assert.ok((await readForFill({ query: "loja", account: "", fields: on("loja.com.br", "password"), op: refused.op })).values);
  const shut = vault({ refuse: ["P", "W"] });
  assert.match((await readForFill({ query: "loja", account: "", fields: on("loja.com.br", "password"), op: shut.op })).error, /dismissed/);
  assert.match((await readForFill({ query: "loja", account: "nobody", fields: on("loja.com.br", "password"), op: shut.op })).error, /no 1Password account here matches/);
});

test("a missing field is said by name, and nothing is filled by halves", async () => {
  const { op } = vault();
  const got = await readForFill({ query: "banco", account: "", fields: on("js.pay.example", "card number"), op });
  assert.deepEqual(got, { error: '"Banco" has no card number' });
});

test("months are read in the ways people and 1Password write them", () => {
  assert.deepEqual(monthOf("202812"), { month: "12", year: "2028" });
  assert.deepEqual(monthOf("2028/03"), { month: "03", year: "2028" });
  assert.deepEqual(monthOf("3/28"), { month: "03", year: "2028" });
  assert.equal(monthOf("soon"), null);
  assert.deepEqual(shapedFor("expiry", "soon"), { text: "soon" });
  assert.deepEqual(shapedFor("password", "12/28"), { text: "12/28" });
  assert.deepEqual(shapedFor("password", " two words "), { text: " two words " });
  assert.deepEqual(shapedFor("card number", " 4242 "), { text: "4242" });
});

test("two items that fit equally are a question, not a guess", () => {
  const twins = [{ id: "a", title: "Loja casa", category: "LOGIN", hint: "" }, { id: "b", title: "Loja trabalho", category: "LOGIN", hint: "" }];
  assert.deepEqual(pickedFrom(twins, "loja"), { items: twins, sure: false });
  assert.equal(pickedFrom(twins, "loja casa").sure, true);
});
