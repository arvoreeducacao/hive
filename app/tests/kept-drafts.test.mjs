import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

await views();

document.body.classList.add("experience-raycast");

const { getStructured, soakDrafts } = await app("chat-stretches");
const st = await state();

const posted = [];
globalThis.fetch = async (path, options = {}) => {
  posted.push({ path: String(path), body: JSON.parse(options.body || "{}") });
  return { ok: true, status: 200, text: async () => "{}", json: async () => ({ ok: true }) };
};

const rest = (ms) => new Promise((done) => setTimeout(done, ms));

const boxOf = (e) => e.host.querySelector(".sv-composer textarea");

function type(e, text) {
  const box = boxOf(e);
  box.value = text;
  box.dispatchEvent(new window.Event("input", { bubbles: true }));
}

test("what is typed and not sent is kept, and comes back when the chat is drawn again", async () => {
  st.data = { sessions: [], drafts: {} };
  const e = getStructured({ name: "cadencia", where: "local" });
  document.body.appendChild(e.host);

  type(e, "vou pedir o relatório de ");
  await rest(400);
  const kept = posted.filter((one) => one.path === "/api/draft");
  assert.equal(kept.length, 1, "typing writes the draft once, not once per letter");
  assert.equal(kept[0].body.name, "cadencia");
  assert.equal(kept[0].body.text, "vou pedir o relatório de ");
  assert.ok(kept[0].body.at > 0, "the draft carries the moment it was typed");

  st.data.drafts = { antes: { text: "isto ficou de ontem", at: Date.now() } };
  const back = getStructured({ name: "antes", where: "local" });
  assert.equal(boxOf(back).value, "isto ficou de ontem", "a chat drawn for the first time opens with what was left in it");
});

test("what was typed on the other device lands in the box, and what is being typed here is not run over", async () => {
  st.data = { sessions: [], drafts: {} };
  const e = getStructured({ name: "cadencia-dois", where: "local" });
  document.body.appendChild(e.host);

  st.data.drafts = { "cadencia-dois": { text: "escrito no celular", at: Date.now() } };
  soakDrafts();
  assert.equal(boxOf(e).value, "escrito no celular");

  type(e, "escrito no celular e continuado aqui");
  await rest(400);
  st.data.drafts = { "cadencia-dois": { text: "escrito no celular", at: Date.now() - 5000 } };
  soakDrafts();
  assert.equal(boxOf(e).value, "escrito no celular e continuado aqui", "an older draft never wins over what is newer here");
});

test("sending empties the draft on the spot", async () => {
  st.data = { sessions: [], drafts: {} };
  const e = getStructured({ name: "cadencia-tres", where: "local" });
  document.body.appendChild(e.host);
  type(e, "manda isso");
  await rest(400);
  posted.length = 0;

  boxOf(e).dispatchEvent(new window.Event("blur", { bubbles: true }));
  e.host.querySelector(".sv-composer textarea").value = "";
  const { keepDraftNow } = await app("kept-drafts");
  keepDraftNow("cadencia-tres", "");
  assert.deepEqual(posted.map((one) => one.body.text), [""], "the empty box is written through at once");
});

const drafts = () => posted.filter((one) => one.path === "/api/draft").map((one) => one.body);

const QUESTION = { id: "q-from-away", questions: [{ header: "Order", question: "Where do I start?", options: [{ label: "The list" }, { label: "All of them" }] }] };

test("words written on the phone under a question never come back once they are sent", async () => {
  st.data = { sessions: [], drafts: {} };
  const { closeAsk, noteAsk } = await app("composer-ask");
  posted.length = 0;
  const e = getStructured({ name: "asked-from-away", where: "local" });
  document.body.appendChild(e.host);
  noteAsk(e, QUESTION, null);
  await rest(400);
  assert.deepEqual(drafts(), [], "a question that opens writes no empty draft over what is being typed elsewhere");

  st.data.drafts = { "asked-from-away": { text: "all three of them", at: Date.now() } };
  soakDrafts();
  assert.equal(boxOf(e).value, "", "the box of the question belongs to the answer written here");
  posted.length = 0;

  closeAsk(e, { id: QUESTION.id, subtype: "question_dismissed" }, null);
  await rest(400);
  assert.deepEqual(drafts(), [], "the question that closed does not write the words again as if they were new");

  st.data.drafts = {};
  soakDrafts();
  assert.equal(boxOf(e).value, "", "the words sent from the phone leave this box too");
  await rest(400);
  assert.deepEqual(drafts(), []);
});

test("an answer half written here is still given back when the question closes", async () => {
  st.data = { sessions: [], drafts: {} };
  const { closeAsk, noteAsk } = await app("composer-ask");
  const e = getStructured({ name: "asked-here", where: "local" });
  document.body.appendChild(e.host);
  noteAsk(e, QUESTION, null);
  type(e, "start with the");
  closeAsk(e, { id: QUESTION.id, subtype: "question_dismissed" }, null);
  assert.equal(boxOf(e).value, "start with the");
});

test("a draft emptied on the other device empties here, and one the server has not seen yet stays", async () => {
  st.data = { sessions: [], drafts: {} };
  const e = getStructured({ name: "emptied-away", where: "local" });
  document.body.appendChild(e.host);
  st.data.drafts = { "emptied-away": { text: "written on the phone", at: Date.now() } };
  soakDrafts();
  assert.equal(boxOf(e).value, "written on the phone");
  st.data.drafts = {};
  soakDrafts();
  assert.equal(boxOf(e).value, "");

  st.data.drafts = { "left-yesterday": { text: "left yesterday", at: Date.now() } };
  const drawn = getStructured({ name: "left-yesterday", where: "local" });
  document.body.appendChild(drawn.host);
  soakDrafts();
  assert.equal(boxOf(drawn).value, "left yesterday");
  st.data.drafts = {};
  soakDrafts();
  assert.equal(boxOf(drawn).value, "", "a box drawn with a kept draft empties too");

  type(e, "written here");
  await rest(400);
  soakDrafts();
  assert.equal(boxOf(e).value, "written here", "an answer from the server that is older than the words does not wipe them");
  st.data = { sessions: [] };
  soakDrafts();
  assert.equal(boxOf(e).value, "written here", "a server that said nothing about drafts wipes nothing");
});
