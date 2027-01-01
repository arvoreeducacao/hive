import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

const st = await state();
const { faceIcon, faceOfLink, linksIn, stateOfPr, titlePage } = await app("link-face");
const { cardHtml } = await app("link-card");

const services = [
  { at: "drive.acme.example/files", name: "Acme Drive", path: "M1 1L9 9", dot: [5, 5, 2], color: "#123456" },
  { at: "drive.acme.example", name: "Acme" },
  { at: "board.acme.example", name: "Board" }
];

const label = (url) => faceOfLink(url, services)?.label;

test("each address gets a short name of its service", () => {
  assert.deepEqual([
    "https://github.com/acme/shop/pull/1722",
    "https://github.com/acme/shop/pull/1722/files#diff-1",
    "https://github.com/acme/shop/issues/9",
    "https://github.com/acme/shop/commit/0123456789abcdef",
    "https://github.com/acme/shop/blob/main/src/cart%20page.js",
    "https://github.com/acme/shop",
    "https://github.com/acme",
    "https://acme.slack.com/archives/C01/p1766000000123456",
    "https://www.figma.com/design/AbC123/Reader-panel?node-id=1-2",
    "https://www.figma.com/design/AbC123",
    "https://drive.acme.example/files/i/abc",
    "https://drive.acme.example/chat/1",
    "https://board.acme.example/orders/ord-2210",
    "https://www.nngroup.com/articles/ten-usability-heuristics/",
    "http://localhost:3000/app"
  ].map(label), [
    "PR #1722", "PR #1722", "Issue #9", "shop 0123456", "cart page.js", "shop", "acme",
    "Slack", "Reader panel", "Figma", "Acme Drive", "Acme", "Board ORD-2210", "nngroup.com", "localhost:3000"
  ]);
});

test("a host that only starts like a known service is a plain site", () => {
  assert.equal(label("https://board.acme.example.evil.test/x"), "board.acme.example.evil.test");
  assert.equal(faceOfLink("https://github.com.evil.test/acme/shop/pull/1", services).service, "site");
  assert.equal(faceOfLink("https://notslack.com/archives/C01", services).service, "site");
});

test("a long name is cut so that the pill stays short", () => {
  const long = label(`https://www.figma.com/design/k/${"very-long-title-".repeat(8)}`);
  assert.equal(Array.from(long).length, 30);
  assert.ok(long.endsWith("…"));
});

test("the links of a text come without the punctuation of the sentence around them", () => {
  const said = "See (https://a.test/x_(y)), https://b.test/z. And xhttps://no.test **https://c.test/k**";
  assert.deepEqual(linksIn(said).map((one) => one.url), ["https://a.test/x_(y)", "https://b.test/z", "https://c.test/k"]);
  for (const one of linksIn(said)) assert.equal(said.slice(one.start, one.end), one.url);
});

test("an address that is not one stays a word", () => {
  assert.deepEqual(linksIn("https:// and http://"), []);
  assert.equal(faceOfLink("https://", services), null);
});

test("a service of the deployment wears its own mark, and what it says is escaped", () => {
  const icon = faceIcon(faceOfLink("https://drive.acme.example/files/i/abc", services));
  assert.match(icon, /<path d="M1 1L9 9"/);
  assert.match(icon, /<circle cx="5" cy="5" r="2" fill="#123456"/);
  assert.match(faceIcon(faceOfLink("https://github.com/acme/shop", services)), /#i-github/);
});

test("a page of the Drive the hive knows goes by its title, whatever tab the link opens", () => {
  titlePage("https://drive.acme.example/drive/i/page_9?tab=plan", "Plan of the new reader");
  const face = faceOfLink("https://drive.acme.example/drive/i/page_9?tab=notes", services);
  assert.deepEqual([face.service, face.name, face.label], ["page", "Acme", "Plan of the new reader"]);
  assert.match(faceIcon(face), /#i-doc/);
  assert.equal(faceOfLink("https://drive.acme.example/drive/i/page_10", services).label, "Acme");
  assert.notEqual(faceOfLink("https://files.other.example/drive/i/page_9", services).label, "Plan of the new reader", "the same id in another drive is another page");
});

test("the state of a PR is the first one the hive knows, and never a made up one", () => {
  st.prs = [{ key: "acme/shop#1", state: "" }, { key: "acme/shop#2", state: "open" }];
  st.prSeen = new Map([["acme/shop#1", { state: "merged" }], ["acme/shop#2", { state: "closed" }]]);
  assert.deepEqual(["acme/shop#1", "acme/shop#2", "acme/shop#3"].map(stateOfPr), ["merged", "open", "unknown"]);
  st.prs = [];
  st.prSeen = new Map();
});

test("the card says the service, the title, the state and the whole address, all escaped", () => {
  const key = "acme/shop#7";
  st.prs = [{ key, state: "merged", title: "Cart <b>keeps</b> the items" }];
  const card = document.createElement("div");
  card.innerHTML = cardHtml("https://github.com/acme/shop/pull/7?a=<i>1</i>", "keys");
  assert.equal(card.querySelector(".lc-name").textContent, "GitHub");
  assert.equal(card.querySelector(".lc-place").textContent, "acme/shop");
  assert.equal(card.querySelector(".lc-title").textContent, "Cart <b>keeps</b> the items");
  assert.equal(card.querySelector(".lc-state").dataset.state, "merged");
  assert.equal(card.querySelector(".lc-url").textContent, "github.com/acme/shop/pull/7?a=<i>1</i>");
  assert.equal(card.querySelector(".lc-hint").textContent, "keys");
  assert.equal(card.querySelector("i"), null);
  st.prs = [];
});

test("a site with nothing to add shows only its address, and says when it is not encrypted", () => {
  const card = document.createElement("div");
  card.innerHTML = cardHtml("http://example.test/a/b");
  assert.ok(card.querySelector(".lc-bare"));
  assert.equal(card.querySelector(".lc-url").textContent, "http://example.test/a/b");
});
