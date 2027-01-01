import test from "node:test";
import assert from "node:assert/strict";
import { app } from "./dom.mjs";

const { answerQuestion, paintQuestions, questionOn, questionSaid, sayQuestion, startWebQuestions } = await app("web-questions");

const answers = [];
const stopped = [];
let stage = { left: 0, top: 0, width: 600, height: 500, tab: "t1", lift: false };

window.seatBrowser = { onQuestion: () => {}, answer: async (id, said) => { answers.push({ id, ...said }); questionSaid({ id, over: true }); return { ok: true }; } };

startWebQuestions({
  pageOf: (id) => (id === 7 ? { name: "ana", tab: { id: "t1" } } : null),
  stageOf: () => stage,
  tabDriven: () => "t1",
  mayFocus: () => true,
  giveBack: () => {},
  stopped: (name, line) => stopped.push([name, line])
});

const ask = (id, more = {}) => questionSaid({ id, wcId: 7, kind: "confirm", host: "app.example.com", text: "Delete the class?", value: "", ...more });
const card = () => document.querySelector(".web-ask");
const press = (key, more = {}) => document.activeElement.dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...more }));

test("a question of the page shows who asks, and the tool that was working hears it at once", async () => {
  ask("q1");
  assert.equal(card().querySelector(".web-ask-who").textContent.includes("app.example.com"), true);
  assert.equal(card().querySelector(".web-ask-text").textContent, "Delete the class?");
  assert.equal(card().querySelector("form").getAttribute("role"), "alertdialog");
  assert.equal(document.activeElement, card().querySelector(".web-ask-yes"));
  assert.deepEqual(stopped.at(-1), ["ana", sayQuestion(questionOn("ana"))]);
  assert.match(stopped.at(-1)[1], /a question with OK and Cancel: "Delete the class\?"/);
  card().querySelector(".web-ask-no").click();
  await new Promise((done) => setTimeout(done, 0));
  assert.deepEqual([answers.at(-1).id, answers.at(-1).ok], ["q1", false]);
  assert.equal(card(), null);
  assert.equal(questionOn("ana"), null);
});

test("what the page says is text, never markup", async () => {
  ask("q2", { text: "<img src=x onerror=alert(1)>", host: "<b>x</b>" });
  assert.equal(card().querySelector("img, b"), null);
  await answerQuestion(questionOn("ana"), { ok: true });
});

test("a prompt starts with the page's own value, and Escape is a no", async () => {
  ask("q3", { kind: "prompt", text: "Which class?", value: "5A" });
  const field = card().querySelector(".web-ask-field");
  assert.equal(field.value, "5A");
  assert.equal(document.activeElement, field);
  press("Escape");
  await new Promise((done) => setTimeout(done, 0));
  assert.deepEqual([answers.at(-1).id, answers.at(-1).ok], ["q3", false]);
});

test("from its second question on, a page can be silenced", async () => {
  ask("q4");
  const hush = card().querySelector(".web-ask-hush input");
  assert.ok(hush);
  hush.checked = true;
  card().querySelector(".web-ask-no").click();
  await new Promise((done) => setTimeout(done, 0));
  assert.equal(answers.at(-1).hush, true);
});

test("the keyboard stays inside the question", () => {
  ask("q5", { kind: "prompt", text: "Which class?" });
  const all = [...card().querySelectorAll("input, button")];
  all.at(-1).focus();
  press("Tab");
  assert.equal(document.activeElement, all[0]);
  press("Tab", { shiftKey: true });
  assert.equal(document.activeElement, all.at(-1));
  questionSaid({ id: "q5", over: true });
});

test("the question waits with its page and comes back with it", () => {
  ask("q6");
  stage = null;
  paintQuestions();
  assert.equal(card().hidden, true);
  stage = { left: 0, top: 0, width: 600, height: 500, tab: "t1", lift: false };
  paintQuestions();
  assert.equal(card().hidden, false);
  questionSaid({ id: "q6", over: true });
});

test("a page the app does not know gets a no, so it never stays frozen", () => {
  questionSaid({ id: "q7", wcId: 999, kind: "confirm", text: "?" });
  assert.deepEqual([answers.at(-1).id, answers.at(-1).ok], ["q7", false]);
});
