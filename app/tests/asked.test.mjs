import { test } from "node:test";
import assert from "node:assert/strict";
import { ASKED_KEPT, ASKED_LIFE, createAsked } from "../lib/asked.mjs";

function desk(at = 1000) {
  let kept = "";
  const clock = { at };
  const open = () => createAsked({ read: () => kept, write: (text) => { kept = text; }, now: () => clock.at });
  return { open, clock, text: () => kept, put: (text) => { kept = text; } };
}

const QUESTION = { id: "q1", to: "ana", agent: "login" };

const ANSWER = { id: "q1", from: "ana", seat: "login" };

test("an answer lands only in the chat that asked, from the person it asked, and only once", () => {
  const asked = desk().open();
  asked.sent(QUESTION);
  assert.equal(asked.claim({ ...ANSWER, from: "bia" }), false);
  assert.equal(asked.claim({ ...ANSWER, seat: "billing" }), false);
  assert.equal(asked.claim({ ...ANSWER, id: "q2" }), false);
  assert.equal(asked.claim(ANSWER), true);
  assert.equal(asked.claim(ANSWER), false);
});

test("an answer nobody asked for goes nowhere", () => {
  const asked = desk().open();
  assert.equal(asked.claim(ANSWER), false);
  assert.equal(asked.claim({ ...ANSWER, id: "" }), false);
  assert.equal(asked.claim(null), false);
});

test("a question survives a restart and ages out", () => {
  const { open, clock } = desk();
  open().sent(QUESTION);
  assert.equal(open().claim(ANSWER), true);
  open().sent(QUESTION);
  clock.at += ASKED_LIFE;
  assert.equal(open().claim(ANSWER), false);
});

test("a broken file does not stop the next question, and the list has an end", () => {
  const { open, put, text } = desk();
  put("{not json");
  const asked = open();
  for (let at = 0; at < ASKED_KEPT + 20; at++) asked.sent({ ...QUESTION, id: `q${at}` });
  assert.equal(JSON.parse(text()).asked.length, ASKED_KEPT);
  assert.equal(asked.claim({ ...ANSWER, id: "q0" }), false);
  assert.equal(asked.claim({ ...ANSWER, id: `q${ASKED_KEPT + 19}` }), true);
});
