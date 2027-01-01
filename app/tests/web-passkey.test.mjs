import test from "node:test";
import assert from "node:assert/strict";
import { app } from "./dom.mjs";

const { answerQuestion, questionOn, questionSaid, sayQuestion, startWebQuestions } = await app("web-questions");

const answers = [];
const stopped = [];
window.seatBrowser = { onQuestion: () => {}, answer: async (id, said) => { answers.push({ id, ...said }); return { ok: true }; } };
startWebQuestions({
  pageOf: () => ({ name: "ana", tab: { id: "t1" } }),
  stageOf: () => ({ left: 0, top: 0, width: 600, height: 500, tab: "t1", lift: false }),
  tabDriven: () => "t1",
  mayFocus: () => true,
  giveBack: () => {},
  stopped: (name, line) => stopped.push(line)
});

const face = (more = {}) => questionSaid({ id: "k1", wcId: 7, kind: "passkey", host: "github.com", making: false, browser: "Google Chrome", text: "", step: "scan", code: "FIDO:/0123456789", ...more });
const card = () => document.querySelector(".web-ask");
const words = () => card().querySelector(".web-key-text").textContent;
const button = (way) => card().querySelector(`[data-way="${way}"]`);
const settled = () => new Promise((done) => setTimeout(done, 0));

test("the page that asks for a passkey shows the code on top of itself", () => {
  face();
  assert.match(card().querySelector(".web-key-title").textContent, /github\.com/);
  assert.ok(card().querySelector('.web-key-stage svg[role="img"] path').getAttribute("d").length > 100);
  assert.equal(card().querySelector("form").getAttribute("role"), "dialog");
  assert.equal(document.activeElement, card().querySelector("form"));
  assert.match(stopped.at(-1), /only the person can do that/);
  assert.equal(button("chrome").hidden, false);
  assert.equal(card().querySelector(".web-ask-yes").hidden, true);
});

test("the same card follows the phone, step by step", () => {
  const same = card();
  face({ step: "found" });
  assert.equal(card(), same);
  assert.equal(card().querySelector('svg[role="img"]'), null, "a code that was used is gone");
  assert.equal(button("chrome").hidden, true);
  const found = words();
  face({ step: "approve" });
  assert.notEqual(words(), found);
  assert.equal(card().dataset.step, "approve");
});

test("a Bluetooth that is off says so in place of the code, and the code comes back with it", () => {
  face({ radio: "off" });
  assert.equal(card().dataset.step, "blocked");
  assert.equal(card().querySelector('svg[role="img"]'), null);
  assert.match(words(), /Bluetooth/);
  face({ radio: "denied" });
  assert.equal(card().querySelector(".web-ask-yes").dataset.way, "settings");
  face({ radio: "on" });
  assert.ok(card().querySelector('svg[role="img"]'));
});

test("what the person clicks is what is sent", async () => {
  button("chrome").click();
  face({ step: "failed", why: "none", code: "" });
  assert.match(words(), /github\.com/);
  card().querySelector("form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
  button("stop").click();
  await settled();
  assert.deepEqual(answers.map((one) => one.way), ["chrome", "again", ""]);
  assert.equal(answers.some((one) => one.ok), false);
});

test("a chat hears that only the person can do it, and can still cancel", async () => {
  const before = answers.length;
  assert.equal((await answerQuestion(questionOn("ana"), { ok: true })).error, sayQuestion(questionOn("ana")));
  assert.equal(answers.length, before);
  await answerQuestion(questionOn("ana"), { ok: false });
  assert.equal(answers.at(-1).ok, false);
  questionSaid({ id: "k1", over: true });
  assert.equal(card(), null);
});

test("with no Chrome there is no button for it", () => {
  face({ id: "k2", browser: "" });
  assert.equal(button("chrome").hidden, true);
  questionSaid({ id: "k2", over: true });
});
