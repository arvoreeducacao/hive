import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { slackPlaceModel } = await app("slack-place");

const link = (more = {}) => ({ relay: "https://relay.test", linked: "", pending: null, trouble: "", ...more });

test("before the first answer the page waits in its own shape, and a failure offers another try", () => {
  assert.equal(slackPlaceModel().waiting, true);
  const failed = slackPlaceModel({ failed: true });
  assert.equal(failed.waiting, false);
  assert.equal(failed.again, "Try again");
});

test("a hive that is not connected has one button", () => {
  const model = slackPlaceModel({ state: { running: false, link: link() } });
  assert.deepEqual([model.connect, model.forget, model.code, model.tone], ["Connect", "", "", ""]);
});

test("the code comes with how long it still works", () => {
  const model = slackPlaceModel({ state: { link: link({ pending: { code: "ABCD-EFGH", until: 541000 } }) }, now: 1000 });
  assert.equal(model.code, "ABCD-EFGH");
  assert.match(model.said, /9 more min/);
  assert.equal(model.connect, "");
});

test("a failure is said in plain words, never in the words of the relay", () => {
  const late = slackPlaceModel({ state: { link: link({ trouble: "the code expired before it reached slack" }) } });
  const lost = slackPlaceModel({ state: { link: link({ trouble: "the relay did not answer — fetch failed" }) } });
  assert.match(late.said, /Ask for another one/);
  assert.match(lost.said, /The bot did not answer/);
  assert.equal(late.connect, "Connect");
});

test("a connected hive lists the open chats that came from slack, newest first and once each", () => {
  st.data = { sessions: [{ name: "a", title: "First", state: "idle" }, { name: "b", title: "Second", state: "working" }] };
  const chats = [{ seat: "a", at: 1 }, { seat: "b", at: 2 }, { seat: "a", at: 3 }, { seat: "closed", at: 4 }];
  const model = slackPlaceModel({ state: { running: true, relayed: true, chats, link: link({ linked: "U0LAB" }) } });
  assert.deepEqual(model.chats.map((one) => one.title), ["First", "Second"]);
  assert.equal(JSON.stringify(model).includes("U0LAB"), false, "an id is not a name");
});

test("a bot that went quiet is a worry, and the connection is kept", () => {
  const model = slackPlaceModel({ state: { running: false, relayed: true, link: link({ linked: "U0LAB" }) } });
  assert.deepEqual([model.tone, model.forget], ["worry", "Disconnect"]);
});
