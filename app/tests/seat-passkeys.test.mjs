import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createSeatPasskeys } = require("../main/seat-passkeys.js");
const { PhoneTrouble } = require("../main/passkey-phone.js");
const { createRadio } = require("../main/passkey-radio.js");
const { siteOwner } = require("../main/passkey.js");

const REQUEST = { wcId: 7, kind: "get", origin: "https://accounts.example.com", options: { challenge: "eA", rpId: "example.com" } };
const later = () => new Promise((done) => setTimeout(done, 0));

function desk(over = {}) {
  const said = [];
  const sessions = [];
  const asked = [];
  const phone = ({ tell }) => {
    const one = { tell, stopped: false };
    one.done = new Promise((resolve, reject) => Object.assign(one, { resolve, reject }));
    one.stop = () => { one.stopped = true; one.reject(new PhoneTrouble("NotAllowedError", "stopped", "stopped")); };
    sessions.push(one);
    tell({ step: "scan", code: `FIDO:/${sessions.length}` });
    return one;
  };
  const chrome = { sign: async (ask) => { asked.push(ask); return { credential: { id: "from chrome" } }; } };
  const passkeys = createSeatPasskeys({ tell: (one) => said.push(one), radio: null, chrome, browserName: () => "Google Chrome", ownsSite: async () => true, phone, ...over });
  return { passkeys, said, sessions, asked };
}

test("the card says who asks and shows the code, and the passkey of the phone goes to the page", async () => {
  const { passkeys, said, sessions, asked } = desk();
  const answer = passkeys.ask(REQUEST);
  await later();
  assert.deepEqual([said[0].kind, said[0].host, said[0].step, said[0].code, said[0].making, said[0].browser], ["passkey", "accounts.example.com", "scan", "FIDO:/1", false, "Google Chrome"]);
  sessions[0].tell({ step: "approve" });
  assert.equal(said.at(-1).step, "approve");
  sessions[0].resolve({ id: "from the phone" });
  assert.deepEqual(await answer, { credential: { id: "from the phone" } });
  assert.equal(said.at(-1).over, true);
  assert.equal(asked.length, 0, "no other browser opens");
});

test("a try that fails stays on the card, and a new code starts over", async () => {
  const { passkeys, said, sessions } = desk();
  const answer = passkeys.ask(REQUEST);
  await later();
  sessions[0].reject(new PhoneTrouble("NotAllowedError", "none", "nothing there"));
  await later();
  assert.deepEqual([said.at(-1).step, said.at(-1).why, said.at(-1).code], ["failed", "none", ""]);
  const { id } = said.at(-1);
  assert.equal(passkeys.holds(id), true);
  passkeys.answer(id, { way: "again" });
  assert.deepEqual([said.at(-1).step, said.at(-1).code, said.at(-1).why], ["scan", "FIDO:/2", undefined]);
  sessions[1].resolve({ id: "second" });
  assert.equal((await answer).credential.id, "second");
});

test("Chrome is asked only when the person says so", async () => {
  const { passkeys, said, sessions, asked } = desk();
  const answer = passkeys.ask(REQUEST);
  await later();
  passkeys.answer(said[0].id, { way: "chrome" });
  assert.equal(sessions[0].stopped, true);
  assert.equal(said.at(-1).step, "chrome");
  assert.equal((await answer).credential.id, "from chrome");
  assert.equal(asked[0].origin, REQUEST.origin);
});

test("a chat cannot approve, and closing the card is a no to the page", async () => {
  const { passkeys, said, sessions } = desk();
  const answer = passkeys.ask(REQUEST);
  await later();
  assert.match(passkeys.answer(said[0].id, { ok: true }).error, /only the phone/);
  assert.equal(passkeys.holds(said[0].id), true);
  passkeys.answer(said[0].id, { ok: false });
  assert.equal((await answer).error.name, "NotAllowedError");
  assert.equal(sessions[0].stopped, true);
  assert.ok(passkeys.answer(said[0].id, {}).error);
});

test("a page that leaves, asks again or gives up takes its card along", async () => {
  const { passkeys, said, sessions } = desk();
  const first = passkeys.ask({ ...REQUEST, token: "a" });
  await later();
  const second = passkeys.ask({ ...REQUEST, token: "b" });
  assert.equal((await first).error.name, "AbortError");
  await later();
  passkeys.drop(7, "a");
  assert.equal(passkeys.holds(said.at(-1).id), true, "the token of an older request closes nothing");
  passkeys.drop(7, "b");
  assert.equal((await second).error.name, "AbortError");
  const third = passkeys.ask(REQUEST);
  await later();
  passkeys.drop(7);
  assert.equal((await third).error.name, "AbortError");
  assert.equal(sessions.every((one) => one.stopped), true);
});

test("the code expires and the radio goes quiet", async () => {
  const { passkeys, said, sessions } = desk({ wait: 5 });
  passkeys.ask(REQUEST);
  await new Promise((done) => setTimeout(done, 20));
  assert.deepEqual([said.at(-1).step, said.at(-1).why], ["failed", "late"]);
  assert.equal(sessions[0].stopped, true);
});

test("a passkey the phone already has goes back to the page, which knows what to say", async () => {
  const { passkeys, sessions } = desk();
  const answer = passkeys.ask({ ...REQUEST, kind: "create", options: { challenge: "eA", rp: { id: "example.com" }, user: { id: "eA" } } });
  await later();
  sessions[0].reject(new PhoneTrouble("InvalidStateError", "known", "already there"));
  assert.equal((await answer).error.name, "InvalidStateError");
});

test("a site that is not of the page never reaches the phone", async () => {
  const { passkeys, sessions, asked } = desk({ ownsSite: async (site) => site !== "co.uk" });
  await passkeys.ask({ ...REQUEST, options: { challenge: "eA", rpId: "other.com" } });
  await passkeys.ask({ ...REQUEST, origin: "https://evil.co.uk", options: { challenge: "eA", rpId: "co.uk" } });
  assert.equal(sessions.length, 0);
  assert.equal(asked.length, 2, "Chrome judges it by its own rules");
  for (const wrong of [{ kind: "store" }, { origin: "http://example.com" }, { origin: "" }, { options: {} }, { kind: "create" }]) assert.ok((await passkeys.ask({ ...REQUEST, ...wrong })).error);
});

test("with nobody to say who owns a site, no site reaches the phone", async () => {
  const { passkeys, sessions, asked } = desk({ ownsSite: undefined });
  await passkeys.ask(REQUEST);
  assert.deepEqual([sessions.length, asked.length], [0, 1]);
});

test("a request bigger than any real one is refused before it is read", async () => {
  const { passkeys, sessions, asked } = desk();
  const list = (many, id = "eA") => Array.from({ length: many }, () => ({ id, type: "public-key" }));
  const create = { challenge: "eA", rp: { id: "example.com" }, user: { id: "eA" } };
  for (const [kind, options] of [
    ["get", { challenge: "eA", allowCredentials: list(65) }],
    ["get", { challenge: "eA", allowCredentials: list(200000) }],
    ["get", { challenge: "eA", allowCredentials: list(1, "e".repeat(5000)) }],
    ["get", { challenge: "e".repeat(9000) }],
    ["create", { ...create, excludeCredentials: list(65) }],
    ["create", { ...create, user: { id: "eA", name: "e".repeat(5000) } }]
  ]) assert.equal((await passkeys.ask({ ...REQUEST, kind, options })).error.message, "the request is too big");
  assert.deepEqual([sessions.length, asked.length], [0, 0]);
  passkeys.ask({ ...REQUEST, options: { ...REQUEST.options, allowCredentials: list(64) } });
  await later();
  assert.equal(sessions.length, 1);
  passkeys.ask({ ...REQUEST, kind: "create", options: { ...create, rp: null } });
  await later();
  assert.equal(sessions.length, 2, "a site with no name is the site of the page");
  passkeys.drop(7);
});

test("a suffix many sites share is not a site", async () => {
  const set = [];
  const owns = siteOwner({ set: async (one) => { set.push(one); if (one.domain === "co.uk") throw new Error("invalid domain"); } });
  assert.equal(await owns("evil.co.uk", "https://evil.co.uk"), true);
  assert.equal(set.length, 0);
  assert.equal(await owns("co.uk", "https://evil.co.uk"), false);
  assert.equal(await owns("example.com", "https://a.example.com"), true);
  assert.ok(set.every((one) => one.expirationDate === 1), "nothing is left behind");
});

test("the radio listens only while somebody waits for a phone", () => {
  const turns = [];
  let hear = null;
  const radio = createRadio({ open: ({ heard }) => { hear = heard; return { state: () => "on", listen: (on) => turns.push(on) }; } });
  const got = [];
  const states = [];
  const one = radio.listen({ heard: (advert) => got.push(advert), changed: (state) => states.push(state) });
  const two = radio.listen({ heard: () => {} });
  hear("advert");
  one();
  hear("later");
  two();
  two();
  assert.deepEqual(got, ["advert"]);
  assert.deepEqual(states, ["on"]);
  assert.deepEqual(turns, [true, true, false]);
});

test("main closes the card with the page and never lets a page answer it", () => {
  const main = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(main, /const dropQuestions = [\s\S]{0,120}seatPasskeys\.drop\(guestId\)/);
  assert.equal(main.match(/dropQuestions\(guestId\)/g).length, 3);
  assert.match(main, /isHiveWindow\(event\.sender\)\) return \{ error: "only a Hive window answers a page" \};\n\s+return \(seatPasskeys\.holds\(id\)/);
});
