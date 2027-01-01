import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { app } from "./dom.mjs";

const realFetch = globalThis.fetch;
const asked = [];
const GONE = "/hub/.hive/assets/files/old.pdf";
globalThis.fetch = (url) => {
  const said = String(url);
  asked.push(said);
  if (!said.startsWith("/api/media/facts?")) return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
  const path = new URLSearchParams(said.split("?")[1]).get("path");
  if (path === GONE) return Promise.resolve({ ok: false, status: 404, json: async () => ({ error: "gone" }) });
  return Promise.resolve({ ok: true, status: 200, json: async () => ({ size: 20480, type: "application/pdf" }) });
};
after(() => { globalThis.fetch = realFetch; });
globalThis.IntersectionObserver = undefined;

const { paintSaidChips } = await app("context-chips");
const { cardHtml, liftImage, liftMedia, minisHtml, wireMedia } = await app("media-card");
const { mediaItem } = await app("media-face");
const { markedMedia, markMedia, onOpenMedia } = await app("media-open");

const e = { name: "demo", where: "local" };
const VIDEO = "/hub/.hive/assets/files/tour.mov";
const PDF = "/hub/.hive/assets/files/report.pdf";
const NOTES = "/hub/.hive/assets/files/notes.txt";
const settle = () => new Promise((go) => setTimeout(go, 20));

const bubble = (text, seat = e) => {
  const hold = document.createElement("div");
  hold.textContent = text;
  document.body.replaceChildren(hold);
  return liftMedia(paintSaidChips(hold), seat);
};
const cards = (root) => [...root.querySelectorAll(".mc")].map((one) => one.dataset.path);
const wordsOf = (root) => {
  const copy = root.cloneNode(true);
  copy.querySelector(".mc-strip")?.remove();
  return copy.textContent;
};

beforeEach(() => {
  document.body.classList.add("look-cell");
  asked.length = 0;
});

test("a file at the start or at the end of a message leaves the words and becomes a card", () => {
  const said = bubble(`@${VIDEO} look at the end of this @${PDF}`);
  assert.deepEqual(cards(said), [VIDEO, PDF]);
  assert.equal(wordsOf(said), "look at the end of this");
  assert.equal(said.querySelectorAll(".ctx-chip").length, 0);
  assert.equal(said.querySelector(".mc-strip").classList.contains("alone"), false);
});

test("the words sit apart from the cards, so a long message folds its words and keeps its cards whole", () => {
  const said = bubble(`@${VIDEO} first line, then @${PDF} and the rest`);
  assert.deepEqual([...said.children].map((one) => one.className), ["mc-strip", "mc-words"]);
  assert.match(said.querySelector(".mc-words").textContent, /^first line, then .* and the rest$/);
  const hold = document.createElement("div");
  hold.innerHTML = liftImage(said.innerHTML, 1, "/hub/shots/demo/one.png", e);
  assert.equal(hold.querySelectorAll(".mc-words").length, 1);
});

test("a file in the middle of a sentence keeps its chip there and has its card too", () => {
  const said = bubble(`compare @${PDF} with last month`);
  assert.deepEqual(cards(said), [PDF]);
  assert.equal(said.querySelectorAll(".ctx-chip[data-kind=file]").length, 1);
  assert.match(wordsOf(said), /^compare .* with last month$/);
});

test("a message that is only files leaves no words, and the pictures come before the documents", () => {
  const said = bubble(`@${PDF} @${VIDEO}`);
  assert.deepEqual(cards(said), [VIDEO, PDF]);
  assert.equal(wordsOf(said).trim(), "");
  assert.equal(said.querySelector(".mc-strip").classList.contains("alone"), true);
});

test("source files of the project stay as they were, and so does every other look", () => {
  assert.deepEqual(cards(bubble("read @app/server.mjs first")), []);
  document.body.classList.remove("look-cell");
  assert.deepEqual(cards(bubble(`@${VIDEO} look`)), []);
});

test("an image of the message is lifted by its number and the others keep their marks", () => {
  const body = paintSaidChips(Object.assign(document.createElement("div"), { textContent: "[Image #1] before, [Image #2] after it" })).innerHTML;
  const hold = document.createElement("div");
  hold.innerHTML = liftImage(body, 1, "/hub/shots/demo/one.png", e);
  assert.deepEqual(cards(hold), ["/hub/shots/demo/one.png"]);
  assert.equal(hold.querySelectorAll('.ctx-chip[data-kind="image"]').length, 1);
  assert.match(wordsOf(hold), /^before, /);
});

test("the card says its kind and its name to a screen reader, then its size when the file is read", async () => {
  const said = bubble(`@${PDF}`);
  const card = () => said.querySelector(".mc");
  assert.equal(card().tagName, "BUTTON");
  assert.equal(card().getAttribute("aria-label"), "PDF report.pdf, opens beside the chat");
  wireMedia(e, said);
  await settle();
  assert.equal(card().getAttribute("aria-label"), "PDF report.pdf, 20 KB, opens beside the chat");
  assert.equal(card().querySelector(".mc-meta").textContent, "PDF · 20 KB");
  assert.match(card().querySelector(".mc-img").getAttribute("src"), /^\/api\/media\/poster\?/);
});

test("a file that is no longer on the machine says so and asks for no picture", async () => {
  const said = bubble(`@${GONE}`);
  wireMedia(e, said);
  await settle();
  assert.equal(said.querySelector(".mc").classList.contains("gone"), true);
  assert.equal(said.querySelector(".mc-meta").textContent, "no longer here");
  assert.equal(said.querySelector(".mc-img"), null);
});

test("a click on the card, and Enter on the chip in the sentence, open the same file", () => {
  const opened = [];
  onOpenMedia((from, item) => opened.push([from.className.split(" ")[0], item.path, item.seat]));
  const said = bubble(`compare @${NOTES} with last month`);
  wireMedia(e, said);
  said.querySelector(".mc").click();
  const chip = said.querySelector(".ctx-chip");
  assert.equal(chip.getAttribute("role"), "button");
  assert.equal(chip.tabIndex, 0);
  chip.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  assert.deepEqual(opened, [["mc", NOTES, "demo"], ["ctx-chip", NOTES, "demo"]]);
  onOpenMedia(null);
});

test("a file the agent names in its answer gains no card", async () => {
  const answer = document.createElement("div");
  answer.innerHTML = '<p>Saved in <code class="md-pathish" data-path="/hub/out/plan.pdf">plan.pdf</code> and <a href="#" class="md-file" data-path="/hub/out/tour.mp4">the film</a></p>';
  document.body.replaceChildren(answer);
  const before = answer.innerHTML;
  wireMedia(e, answer);
  await settle();
  assert.equal(answer.innerHTML, before);
});

test("a name with markup stays text, in the card and in the small one of the queue", () => {
  const path = '/hub/.hive/assets/files/a"><img src=x onerror=alert(1)>.mov';
  for (const html of [cardHtml(mediaItem(path, { seat: "demo" })), minisHtml([path], e)]) {
    const hold = document.createElement("div");
    hold.innerHTML = html;
    assert.equal(hold.children.length, 1);
    assert.equal(hold.querySelector("img"), null);
    assert.equal(hold.firstElementChild.dataset.path, path);
  }
});

test("a chip remembers the file it stands for", () => {
  const chip = document.createElement("span");
  assert.equal(markedMedia(chip), null);
  markMedia(chip, () => ({ path: VIDEO }));
  assert.deepEqual(markedMedia(chip), { path: VIDEO });
});
