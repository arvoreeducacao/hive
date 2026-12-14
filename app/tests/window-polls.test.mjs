import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const asked = [];
let answers = () => ({});
const realFetch = globalThis.fetch;
globalThis.fetch = async (path) => {
  asked.push(String(path));
  return new Response(JSON.stringify(answers(String(path))), { headers: { "content-type": "application/json" } });
};
test.after(() => { globalThis.fetch = realFetch; });

const st = await state();
await views();
const { takeSecretAsks } = await app("secret-asks");
const { pullPrs } = await app("thread");

const settle = () => new Promise((done) => setTimeout(done, 5));
const pendingAsked = () => asked.filter((path) => path.startsWith("/api/secrets/pending")).length;
const ask = (id, seat = "cedro") => ({ id, seat, label: `secret ${id}`, why: "", state: "pending", at: 1 });

test("secrets waiting for the person arrive with the fleet answer, and the window stops asking on its own clock", async (t) => {
  await settle();
  t.mock.timers.enable({ apis: ["setInterval"] });
  const before = pendingAsked();
  takeSecretAsks([ask("a1")]);
  assert.deepEqual(st.secretAsks.map((one) => one.id), ["a1"]);
  assert.equal(document.querySelectorAll("#secret-asks .sa-card").length, 1);
  t.mock.timers.tick(10000);
  assert.equal(pendingAsked(), before, "five beats of the old clock passed and none asked the server");
  takeSecretAsks([]);
  assert.equal(st.secretAsks.length, 0);
  assert.equal(document.querySelectorAll("#secret-asks .sa-card").length, 0);
});

test("a server too old to carry them leaves the window asking on its own clock, and a newer answer stops it again", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  answers = () => ({ asks: [ask("b1")] });
  const before = pendingAsked();
  takeSecretAsks(undefined);
  assert.equal(pendingAsked(), before + 1, "it asks at once");
  t.mock.timers.tick(4000);
  assert.equal(pendingAsked(), before + 3, "and keeps its two second beat");
  takeSecretAsks(undefined);
  t.mock.timers.tick(2000);
  assert.equal(pendingAsked(), before + 4, "a second old answer does not stack a second clock");
  takeSecretAsks([]);
  t.mock.timers.tick(6000);
  assert.equal(pendingAsked(), before + 4);
  answers = () => ({});
});

const pr = (number, over = {}) => ({ key: `o/r#${number}`, repo: "o/r", number, title: `pr ${number}`, url: `https://github.com/o/r/pull/${number}`, state: "open", ci: "passed", checks: [], review: "", session: "", updatedAt: "2026-12-01T10:00:00Z", ...over });

test("the window says which list it holds, and an answer of 'same' leaves that list in place", async () => {
  let list = [pr(1), pr(2)];
  let stamp = "aaaa000000000001";
  answers = (path) => (path.includes(`seen=${stamp}`) ? { same: true, stamp, me: "jonas" } : { prs: list, me: "jonas", stamp });
  asked.length = 0;
  await pullPrs();
  assert.deepEqual(asked.filter((path) => path.startsWith("/api/prs")), ["/api/prs"]);
  const held = st.prs;
  assert.deepEqual(held.map((one) => one.key), ["o/r#1", "o/r#2"]);
  const readAt = st.prsReadAt;
  await settle();
  await pullPrs();
  assert.equal(asked.at(-1), `/api/prs?seen=${stamp}`);
  assert.equal(st.prs, held, "the very same list stays, so nothing that hangs on it is painted again");
  assert.ok(st.prsReadAt > readAt, "and the window still knows it just checked");
  list = [pr(1, { ci: "failed" }), pr(2)];
  stamp = "aaaa000000000002";
  await pullPrs();
  assert.notEqual(st.prs, held);
  assert.equal(st.prs[0].ci, "failed");
  await pullPrs();
  assert.equal(asked.at(-1), `/api/prs?seen=${stamp}`, "the next ask carries the newer stamp");
  answers = () => ({});
});

test("a secret the person just answered does not come back on a fleet answer that left before the save", async () => {
  takeSecretAsks([ask("c1")]);
  const card = document.querySelector('#secret-asks .sa-card[data-id="c1"]');
  card.querySelector(".sa-input").value = "the value";
  answers = (path) => (path.startsWith("/api/secrets/answer") ? { ask: { id: "c1", state: "saved" } } : { asks: [] });
  card.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await settle();
  await settle();
  assert.equal(st.secretAsks.length, 0);
  takeSecretAsks([ask("c1"), ask("c2")]);
  assert.deepEqual(st.secretAsks.map((one) => one.id), ["c2"], "the late answer still lists it, and the window keeps it closed");
  takeSecretAsks([]);
  answers = () => ({});
});
