import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state } from "./dom.mjs";

const realFetch = globalThis.fetch;
window.hiveLink = { open: () => ({ send() {}, close() {} }) };

const st = await state();
const { $ } = await app("core");
const { bootSolid } = await app("shared");
const { closeRelnotes, paintUpdate, stopPhase } = await app("tour");
const { newsCardModel, seenNews, showAllNews } = await app("news-card");
const { drawScene } = await app("news-scene");
await app("cell");
bootSolid();

const both = (text) => ({ en: text, "pt-BR": `${text} (pt)` });
const told = (slug, over = {}) => ({ slug, title: both(`Title ${slug}`), text: both(`Text ${slug}`), words: {}, scene: "<p>drawn</p>", pr: "", ...over });
const newer = (over = {}) => ({ behind: 3, tag: "hive-1", number: 9, via: "pack", packaged: true, assetSize: 2097152, notes: [{ kind: "new", text: "one", pr: "#1" }, { kind: "new", text: "two", pr: "#2" }, { kind: "fixed", text: "three", pr: "#3" }], news: [told("one", { pr: "#1" }), told("two", { pr: "#2" })], ...over });
const arrived = (news) => ({ behind: 0, notes: [], news: [], mine: { tag: "hive-1", number: 9, news } });
const item = () => document.querySelector('#cell-rail [data-go="update"]');
const card = (what) => $("news-card").querySelector(what);
const press = (el) => el.dispatchEvent(new dom.MouseEvent("click", { bubbles: true, cancelable: true }));
const said = { ver: "#9", size: "2 MB", go: "Update", sub: "Your chats keep running.", why: null, busy: false };

const look = (on) => {
  document.body.classList.toggle("look-cell", on);
  document.dispatchEvent(new dom.CustomEvent("hive:look"));
};

before(() => look(true));

beforeEach(() => {
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ sessions: [] }), text: async () => "{}" });
  localStorage.removeItem("hive.newsSeen");
  Object.assign(st, { updating: false, updateWork: null, held: null });
  closeRelnotes();
  paintUpdate({ behind: 0 });
});

after(() => {
  stopPhase();
  look(false);
  globalThis.fetch = realFetch;
});

test("the card tells the news first and counts what else changed", () => {
  paintUpdate(newer());
  press(item());
  assert.equal(card(".nc-words .on h3").textContent, "Title one");
  assert.equal($("news-card").querySelectorAll(".nc-bars button").length, 2);
  assert.match(card(".nc-more").textContent, /1 more improvement/);
  assert.equal(card(".nc-go").textContent, "Update");
  assert.equal(item().getAttribute("aria-expanded"), "true");
});

test("a press inside the card answers and leaves it open", () => {
  paintUpdate(newer());
  press(item());
  press($("news-card").querySelectorAll(".nc-bars button")[1]);
  assert.equal(card(".nc-words .on h3").textContent, "Title two");
  assert.equal($("relnotes").hidden, false);
  press(card(".nc-more"));
  assert.equal(card(".nc-more").getAttribute("aria-expanded"), "true");
  assert.deepEqual([...$("news-card").querySelectorAll(".nc-rest li")].map((one) => one.textContent), ["three"]);
});

test("a version with nothing drawn still says what changed", () => {
  const plain = newsCardModel(said);
  assert.equal(plain.plain, true);
  paintUpdate(newer({ news: [] }));
  const model = newsCardModel(said);
  assert.equal(model.slides.length, 1);
  assert.equal(model.slides[0].text, "3 improvements since yours.");
  assert.equal(model.rest.length, 3);
  assert.equal(model.more, "");
});

test("after the update the rail offers the news once, and puts them away when they were read", () => {
  paintUpdate(arrived([told("one"), told("two")]));
  assert.equal(item().getAttribute("aria-label"), "What's new");
  press(item());
  assert.equal(card(".nc-go").textContent, "Got it");
  press(card(".nc-go"));
  assert.equal($("relnotes").hidden, true);
  assert.deepEqual(seenNews(), ["one", "two"]);
  assert.equal(item(), null);
  paintUpdate(arrived([told("three"), told("one"), told("two")]));
  press(item());
  assert.equal(card(".nc-words .on h3").textContent, "Title three");
  assert.equal(card(".nc-bars"), null, "what was already read does not come back by itself");
});

test("asked for from the menu, the news come back even when they were read", () => {
  localStorage.setItem("hive.newsSeen", JSON.stringify(["one", "two"]));
  paintUpdate(arrived([told("one"), told("two")]));
  assert.equal(item(), null);
  showAllNews();
  assert.equal($("relnotes").hidden, false);
  assert.equal($("news-card").querySelectorAll(".nc-bars button").length, 2);
});

test("a word of the scene goes in as text", () => {
  paintUpdate(newer({ news: [told("one", { words: { who: both("<b>Ana</b>") }, scene: "<p>{{who}}</p>" })] }));
  press(item());
  assert.equal(newsCardModel(said).slides[0].scene, "<p>&lt;b&gt;Ana&lt;/b&gt;</p>");
});

test("a scene is drawn apart from the page, and only what draws stays in it", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = drawScene(host, '<style>.a{color:red}</style><div class="a" onclick="x()"><a href="https://example.com">out</a><button>press</button><img src="https://example.com/a.png" alt=""><img src="data:image/png;base64,AA" alt="kept"></div>', true);
  assert.equal(root, host.shadowRoot);
  assert.ok(root.querySelector(".stage.still .a"));
  assert.equal(root.querySelector(".a").hasAttribute("onclick"), false);
  assert.equal(root.querySelector("a, button"), null);
  assert.deepEqual([...root.querySelectorAll("img")].map((one) => one.getAttribute("src")), [null, "data:image/png;base64,AA"]);
  host.remove();
});
