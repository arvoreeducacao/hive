import { after, test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

const answered = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const realFetch = globalThis.fetch;
let held = [];
globalThis.fetch = (url) => (String(url).startsWith("/api/prs/")
  ? new Promise((done) => held.push({ url: String(url), done: (body) => done(answered(body)) }))
  : Promise.resolve(answered({ ok: true, sessions: [] })));
window.hiveLink = { open: () => ({ send() {}, close() {} }) };
after(() => { globalThis.fetch = realFetch; document.body.classList.remove("look-cell"); });

const st = await state();
document.body.classList.add("look-cell");
const { talks } = await app("thread");
const { closePrSide, openPrSide, prSideAct, prSideHtml } = await app("pr-side");

const icon = (name) => `<i data-icon="${name}"></i>`;
const pull = (over = {}) => ({ key: "o/web#7", repo: "o/web", number: 7, state: "open", ci: "running", checks: [], files: 2, title: "Load on demand", author: "ana", body: "", ...over });

function drawn(p, tab = "summary") {
  st.prs = [p];
  openPrSide(p.key);
  if (tab !== "summary") prSideAct({ dataset: { act: "pr-tab", tab } }, () => {});
  const { main, bar } = prSideHtml(icon, () => {});
  const host = document.createElement("div");
  host.innerHTML = main + bar;
  document.body.append(host);
  return host;
}

function away(host) {
  host.remove();
  closePrSide();
  held = [];
}

test("the panel waits with shapes, and the words of the wait are for the screen reader", () => {
  for (const [tab, shape, says] of [["summary", "notes", "reading the conversation…"], ["timeline", "notes", "reading the timeline…"], ["code", "code", "reading the diff…"]]) {
    const host = drawn(pull(), tab);
    assert.equal(host.querySelector(`[data-wait="${shape}"]`).getAttribute("aria-label"), says);
    assert.ok(!host.textContent.includes(says), `${tab} keeps the words off the page`);
    away(host);
  }
});

test("the count of comments waits for the comments", () => {
  const waiting = drawn(pull());
  assert.equal(waiting.querySelector('[data-fold="comments"]').textContent, "Comments");
  away(waiting);
  talks.set("o/web#7", [{ kind: "comment", who: "ana", when: "2026-12-26T03:00:00Z", body: "Good" }]);
  const read = drawn(pull());
  assert.equal(read.querySelector('[data-fold="comments"]').textContent, "Comments (1)");
  talks.clear();
  away(read);
});

test("the marks a robot leaves in the description never show, and its long guide comes folded", () => {
  const guide = "<details>\n<summary>How to use it</summary>\n\n- ask for a review\n\n</details>";
  talks.set("o/web#7", [{ kind: "comment", who: "robot", when: "2026-12-26T03:00:00Z", body: `All good\n\n${guide}` }]);
  const host = drawn(pull({ body: "<!-- summary:start -->\n# Summary\nIt waits.\n<!-- summary:end -->" }));
  assert.ok(!host.textContent.includes("<!--"));
  assert.equal(host.querySelector(".tp-md .md-h").textContent, "Summary");
  const fold = host.querySelector(".tp-cmt details");
  assert.equal(fold.open, false);
  assert.equal(fold.querySelector("summary").textContent.trim(), "How to use it");
  talks.clear();
  away(host);
});

test("someone with no picture on GitHub gets the first letter of the name", () => {
  const host = drawn(pull({ author: "robot" }));
  host.querySelector("img.tp-av").dispatchEvent(new window.Event("error"));
  assert.equal(host.querySelector(".tp-meta .tp-letter").textContent, "R");
  away(host);
  const again = drawn(pull({ author: "robot" }));
  assert.equal(again.querySelector(".tp-meta img"), null, "the picture that is not there is not asked for twice");
  away(again);
});

test("the buttons start with a capital", () => {
  const host = drawn(pull());
  assert.equal(host.querySelector('[data-act="pr-merge"]').textContent.trim(), "Merge when CI passes");
  away(host);
});
