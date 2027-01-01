import assert from "node:assert/strict";
import { test } from "node:test";

import { SETTLES_MS, createOrders, ordersFor } from "../phone/orders.mjs";

const chat = ({ place = "0", closedAt = 0, state = "done", child = false } = {}) => ({ seat: { id: "favo", closedAt }, held: { place }, state, child });

test("a chat on the screen can leave it, and one off the screen can come back", () => {
  assert.deepEqual(ordersFor(chat()), ["hide", "archive", "close"]);
  assert.deepEqual(ordersFor(chat({ place: "" })), ["show", "archive", "close"]);
});

test("what the computer did not place, what waits on you and a subchat are not moved, only archived or closed", () => {
  assert.deepEqual(ordersFor(chat({ place: null })), ["archive", "close"]);
  assert.deepEqual(ordersFor(chat({ state: "needs" })), ["archive", "close"]);
  assert.deepEqual(ordersFor(chat({ child: true })), ["archive", "close"]);
  assert.deepEqual(ordersFor(chat({ closedAt: 1 })), [], "a closed chat is only opened");
});

test("the chat goes at once, stays there while the computer works, and then follows what the computer says", async () => {
  let answer = null;
  let painted = 0;
  const orders = createOrders({ painted: () => { painted += 1; }, send: () => new Promise((done) => { answer = done; }) });
  const giving = orders.give("favo", "hide");
  assert.equal(orders.goingTo(chat()), "off");
  assert.equal(painted, 1);
  answer({ ok: true });
  await giving;
  assert.equal(orders.goingTo(chat()), "off", "the new place has not reached the phone yet");
  assert.equal(orders.goingTo(chat({ place: "" })), "");
  assert.equal(orders.goingTo(chat({ place: "2" })), "", "when it comes back on the computer, it comes back here");
});

test("a chat the computer did not move comes back to where it was, with the reason", async () => {
  let painted = 0;
  const orders = createOrders({ painted: () => { painted += 1; }, send: async () => ({ error: "the Hive window is not open on your computer" }) });
  await assert.rejects(() => orders.give("favo", "hide"), /window is not open/);
  assert.equal(orders.goingTo(chat()), "");
  assert.equal(painted, 2);
});

test("an order the computer took and never showed stops holding the row after a while", async () => {
  let clock = 1000;
  const orders = createOrders({ now: () => clock, send: async () => ({ ok: true }) });
  await orders.give("favo", "close");
  assert.equal(orders.goingTo(chat()), "closed");
  assert.equal(orders.goingTo(chat({ closedAt: 5 })), "", "closed on the computer too");
  await orders.give("favo", "archive");
  clock += SETTLES_MS + 1;
  assert.equal(orders.goingTo(chat()), "");
});
