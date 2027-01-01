import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { createSeatDialogs } = createRequire(import.meta.url)("../main/seat-dialogs.js");

const asks = (wcId = 5, url = "https://app.example.com/orders") => ({ sender: { id: wcId, getURL: () => url }, returnValue: undefined });

function desk() {
  const told = [];
  return { ...createSeatDialogs({ tell: (said) => told.push(said) }), told };
}

test("a question holds the page until it is answered, once", () => {
  const { ask, answer, told, open } = desk();
  const event = asks();
  const said = ask(event, { kind: "prompt", text: "Which class?", value: "5A" });
  assert.deepEqual([said.host, said.text, said.value, said.wcId], ["app.example.com", "Which class?", "5A", 5]);
  assert.equal(event.returnValue, undefined);
  assert.equal(open(5), true);
  assert.deepEqual(answer(said.id, { ok: true, text: "5B" }), { ok: true });
  assert.deepEqual(event.returnValue, { ok: true, text: "5B" });
  assert.deepEqual(told.at(-1), { id: said.id, wcId: 5, over: true });
  assert.match(answer(said.id, { ok: true }).error, /already answered/);
});

test("only a prompt answers with a text", () => {
  const { ask, answer } = desk();
  const event = asks();
  answer(ask(event, { kind: "confirm", text: "Delete?" }).id, { ok: true, text: "x" });
  assert.deepEqual(event.returnValue, { ok: true, text: "" });
});

test("leaving the page answers what it was asking, so nothing stays frozen", () => {
  const { ask, drop, open } = desk();
  const mine = asks(5);
  const other = asks(6);
  ask(mine, { kind: "confirm", text: "Stay?" });
  ask(other, { kind: "confirm", text: "Other?" });
  drop(5);
  assert.deepEqual(mine.returnValue, { ok: false, text: "" });
  assert.equal(open(5), false);
  assert.equal(open(6), true);
});

test("a page the person silenced stops asking until it goes somewhere else", () => {
  const { ask, answer, drop } = desk();
  answer(ask(asks(), { kind: "alert", text: "again" }).id, { ok: true, hush: true });
  const quiet = asks();
  assert.equal(ask(quiet, { kind: "alert", text: "again" }), null);
  assert.deepEqual(quiet.returnValue, { ok: false, text: "" });
  drop(5);
  assert.ok(ask(asks(), { kind: "alert", text: "new page" }));
});

test("anything that is not a question of a page is turned away", () => {
  const { ask, told } = desk();
  const event = asks();
  assert.equal(ask(event, { kind: "print" }), null);
  assert.equal(ask(event, null), null);
  assert.deepEqual(event.returnValue, { ok: false, text: "" });
  assert.equal(told.length, 0);
});
