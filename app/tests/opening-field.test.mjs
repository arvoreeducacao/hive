import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();

const { render } = await app("arrange");
const { drafts, newDraft, sendDraft } = await app("draft-seat");
const { dropOpening, firstWordsOf, openingField, openingSays } = await app("cell-opening");
const { focusedComposer } = await app("composer-focus");
const { justCreated } = await app("leader-key");
const { structPool } = await app("structured-seats");

window.hiveLink = window.hiveLink || { open: (path, handlers) => ({ path, send() {}, close() { handlers?.close?.(); } }) };

const PICTURE = "/hub/.hive/assets/mission-screen-1.png";
const OTHER_PICTURE = "/hub/.hive/assets/mission-screen-2.png";

const realFetch = globalThis.fetch;
const realAnimate = window.Element.prototype.animate;

let hive = null;
let spawn = null;
let asked = [];

const seat = (name) => ({ name, title: name, where: "local", state: "working", kind: "structured", structured: true, agent: "kimi" });
const job = (id, name, more = {}) => ({ id, name, where: "local", step: "starting", mission: "", error: "", model: "", at: Date.now(), naming: false, settled: true, ...more });

function serve(next) {
  hive = { archived: [], pod: { up: false, name: "" }, sessions: [], spawning: [], ...next };
  st.data = { ...hive };
}

before(() => {
  document.body.classList.add("look-cell");
  window.Element.prototype.animate = () => ({ finished: Promise.resolve(), cancel() {} });
  globalThis.fetch = async (url, init) => {
    asked.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null });
    const said = String(url).startsWith("/api/spawn") && !String(url).includes("spawning") ? await spawn : String(url).startsWith("/api/hive") ? hive : { ok: true };
    return { ok: true, status: 200, json: async () => said, text: async () => JSON.stringify(said) };
  };
});

after(() => {
  document.body.classList.remove("look-cell");
  window.Element.prototype.animate = realAnimate;
  globalThis.fetch = realFetch;
});

beforeEach(() => {
  asked = [];
  drafts.clear();
  justCreated.clear();
  st.LIMIT = 4;
  st.block = 0;
  st.focus = 0;
  st.seatsKnown = true;
  st.mirrorDev = "";
  st.holding = "";
  serve({});
});

function open() {
  const d = newDraft();
  st.blocks = [{ id: "blk0", label: "", manual: false, keys: [d.key] }];
  st.open = d.key;
  render();
  return { d, box: d.e.host.querySelector("textarea"), send: d.e.host.querySelector(".sv-send") };
}

function write(box, text) {
  box.value = text;
  box.dispatchEvent(new Event("input"));
}

const bubbles = (d) => [...d.e.host.querySelectorAll(".sv-sent .sv-user")].map((one) => one.textContent);

async function opening(id, name, text) {
  const b = open();
  write(b.box, text);
  spawn = { ok: true, id, name, settled: false };
  serve({ spawning: [job(id, name)] });
  await sendDraft(b.d, b.box.value);
  return b;
}

test("the field is empty and free from the moment the message goes, while the server has not answered", async () => {
  const b = open();
  write(b.box, "unlock her account");
  let answer;
  spawn = new Promise((done) => { answer = done; });
  const sent = sendDraft(b.d, b.box.value);
  assert.equal(b.box.value, "");
  assert.equal(b.box.disabled, false);
  assert.deepEqual(bubbles(b.d), ["unlock her account"]);
  write(b.box, "and her class too");
  assert.equal(b.send.disabled, false);
  await sendDraft(b.d, b.box.value);
  assert.equal(b.box.value, "");
  assert.deepEqual(bubbles(b.d), ["unlock her account", "and her class too"]);
  assert.equal(asked.filter((one) => one.url === "/api/spawn").length, 1, "the second message waits for the chat, it does not open another one");
  answer({ ok: false, error: "stop here" });
  await sent;
  assert.equal(b.box.value, "unlock her account\n\nand her class too");
  assert.equal(b.d.error, "stop here");
});

test("a refused chat gives the picture back with the words", async () => {
  const b = open();
  write(b.box, "what broke here ");
  b.d.e.tray.add(PICTURE);
  spawn = { ok: false, error: "stop here" };
  await sendDraft(b.d, b.box.value);
  const { body } = asked.find((one) => one.url === "/api/spawn");
  assert.deepEqual(body.images, [PICTURE]);
  assert.match(b.box.value, /^what broke here \[Image #1\]/);
  assert.deepEqual([...b.d.e.tray.marks], [[1, PICTURE]]);
});

test("a server that forgets the chat it was opening gives back everything that was written", async () => {
  const b = await opening("n21", "stuck", "the stuck one");
  assert.equal(openingField("job:n21"), b.box);
  write(b.box, "sent meanwhile");
  await sendDraft(b.d, b.box.value);
  write(b.box, "still writing");
  serve({});
  justCreated.clear();
  render();
  assert.ok(drafts.has(b.d.id));
  assert.equal(b.d.sending, false);
  assert.equal(b.box.value, "the stuck one\n\nsent meanwhile\n\nstill writing");
  assert.equal(st.open, b.d.key);
  assert.deepEqual([...st.blocks[0].keys], [b.d.key]);
  assert.equal(openingField("job:n21"), null);
});

test("a chat that fails to open gives the message back with the reason, and leaves no failed tile behind", async () => {
  const b = await opening("n22", "broken", "try this");
  serve({ spawning: [job("n22", "broken", { step: "failed", error: "not signed in" })] });
  render();
  assert.equal(b.box.value, "try this");
  assert.equal(b.d.error, "not signed in");
  assert.deepEqual(st.blocks.flatMap((one) => [...one.keys]), [b.d.key]);
  assert.deepEqual(asked.find((one) => one.url === "/api/spawning/forget")?.body, { id: "n22" });
});

const unborn = (d) => ({ on: d.e.host.classList.contains("unborn"), says: d.e.host.querySelector(".sv-sent .trb-title")?.textContent, raw: d.e.host.querySelector(".sv-sent .trb-raw pre")?.textContent });

const press = (d, act) => d.e.host.querySelector(`.sv-sent [data-trouble="${act}"]`).click();

test("a chat that did not open keeps the message where it was sent, and one press asks again", async () => {
  const b = open();
  write(b.box, "plan the reading night");
  spawn = { ok: false, error: "no room here" };
  await sendDraft(b.d, b.box.value);
  assert.deepEqual(unborn(b.d), { on: true, says: "The chat did not open", raw: "no room here" });
  assert.deepEqual(bubbles(b.d), ["plan the reading night"]);
  assert.equal(b.d.e.host.querySelector(".sv-empty-said").hidden, true, "the reason is said once");
  const [bubble] = b.d.e.host.querySelectorAll(".sv-sent .sv-user");
  render();
  assert.equal(b.d.e.host.querySelector(".sv-sent .sv-user"), bubble, "a paint of the page does not draw it again");
  let answer;
  spawn = new Promise((done) => { answer = done; });
  press(b.d, "again");
  assert.equal(unborn(b.d).on, false);
  assert.ok(b.d.sending);
  assert.deepEqual(bubbles(b.d), ["plan the reading night"]);
  assert.equal(asked.filter((one) => one.url === "/api/spawn").at(-1).body.prompt, "plan the reading night");
  answer({ ok: false, error: "still no room" });
  await new Promise((done) => setTimeout(done, 0));
  assert.equal(unborn(b.d).raw, "still no room");
});

test("editing a chat that did not open brings the field back with the message in it", async () => {
  const b = open();
  write(b.box, "plan the reading night");
  spawn = { ok: false, error: "no room here" };
  await sendDraft(b.d, b.box.value);
  press(b.d, "edit");
  assert.equal(unborn(b.d).on, false);
  assert.equal(b.box.value, "plan the reading night");
  assert.equal(document.activeElement, b.box);
  assert.equal(b.d.error, "");
});

test("a chat closed while it opens does not come back as a draft", async () => {
  const b = await opening("n23", "unwanted", "never mind");
  dropOpening("unwanted");
  serve({});
  justCreated.clear();
  render();
  assert.ok(!drafts.has(b.d.id));
});

test("what was written while the chat opened lands in the field of the chat", async () => {
  const b = await opening("n24", "alive", "hello");
  write(b.box, "one more thing ");
  assert.equal(focusedComposer().box, b.box, "the keyboard goes to the field on the screen");
  serve({ sessions: [seat("alive")], spawning: [job("n24", "alive", { landed: 1 })] });
  render();
  const e = structPool.get("alive");
  assert.ok(e, "the chat is on the canvas");
  const said = document.createElement("div");
  said.className = "sv-user";
  e.scroll.append(said);
  render();
  assert.equal(e.box.textarea.value, "one more thing ");
  assert.equal(openingField("alive"), null);
});

function land(name) {
  serve({ sessions: [seat(name)] });
  render();
  const e = structPool.get(name);
  const typed = [];
  e.type = (text, images) => typed.push({ text, images });
  const said = document.createElement("div");
  said.className = "sv-user";
  e.scroll.append(said);
  render();
  return { e, typed };
}

test("pictures sent or left in the field while the chat opens come back with the words", async () => {
  const b = await opening("n27", "pictures-back", "the first one");
  write(b.box, "look at this ");
  b.d.e.tray.add(PICTURE);
  await sendDraft(b.d, b.box.value);
  assert.equal(b.d.e.tray.count(), 0);
  write(b.box, "and at this ");
  b.d.e.tray.add(OTHER_PICTURE);
  serve({});
  justCreated.clear();
  render();
  assert.equal(b.box.value.trim(), "the first one\n\nlook at this [Image #1]\n\nand at this [Image #2]");
  assert.deepEqual([...b.d.e.tray.marks], [[1, PICTURE], [2, OTHER_PICTURE]]);
});

test("pictures sent or left in the field while the chat opens reach the chat", async () => {
  const b = await opening("n28", "pictures-land", "the first one");
  write(b.box, "look at this ");
  b.d.e.tray.add(PICTURE);
  await sendDraft(b.d, b.box.value);
  write(b.box, "and at this ");
  b.d.e.tray.add(OTHER_PICTURE);
  const { e, typed } = land("pictures-land");
  assert.deepEqual(typed, [{ text: "look at this [Image #1]", images: [PICTURE] }]);
  const { text, images } = e.box.snapshot();
  assert.equal(text.trim(), "and at this [Image #1]");
  assert.deepEqual(images, [[1, OTHER_PICTURE]]);
});

test("a chat started in the background that does not open gives its text back, and leaves the person where they are", async () => {
  const b = open();
  write(b.box, "look into the slow report");
  spawn = { ok: true, id: "n29", name: "behind", settled: false };
  serve({ spawning: [job("n29", "behind")] });
  await sendDraft(b.d, b.box.value, true);
  const [fresh] = [...drafts.values()];
  assert.notEqual(fresh, b.d);
  assert.equal(openingField("job:n29"), null, "nobody is looking at a chat that starts in the background");
  serve({ spawning: [job("n29", "behind", { step: "failed", error: "not signed in" })] });
  render();
  assert.equal(drafts.get(b.d.id), b.d);
  assert.equal(b.box.value, "look into the slow report");
  assert.equal(b.d.error, "not signed in");
  assert.equal(st.open, fresh.key);
});

test("what is written while a background chat is being asked for goes to the next draft", async () => {
  const b = open();
  write(b.box, "look into the slow report");
  let answer;
  spawn = new Promise((done) => { answer = done; });
  const sent = sendDraft(b.d, b.box.value, true);
  write(b.box, "the next idea");
  serve({ spawning: [job("n30", "behind-too")] });
  answer({ ok: true, id: "n30", name: "behind-too", settled: false });
  await sent;
  const [fresh] = [...drafts.values()];
  assert.notEqual(fresh, b.d);
  assert.equal(fresh.e.host.querySelector("textarea").value, "the next idea");
});

test("the title of an opening chat says the words, not the address of a link", async () => {
  await opening("n25", "linked", "https://acme.slack.com/archives/C01/p1798332387971189 unlock her account");
  assert.equal(firstWordsOf({ name: "linked" }), "unlock her account");
  await opening("n26", "only-link", "https://acme.slack.com/archives/C01/p1798332387971189");
  assert.equal(firstWordsOf({ name: "only-link" }), "Slack");
});

test("a chat that takes long to open says so", () => {
  assert.equal(openingSays(0, 9_000), "Opening the chat");
  assert.equal(openingSays(0, 11_000), "Still opening, this is taking longer than usual");
});
