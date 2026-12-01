import test from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { $ } = await app("core");
const { openPrSide, closePrSide, prSideAct, prSideHtml } = await app("pr-side");
const { mergeTrouble, merging } = await app("seat-menu");
const { mergePr, prKvHtml, prPanelActions, reviewHtml, reviewPr } = await app("thread");
const { headMoved, headOf, holdHead, releaseHead } = await app("seen-head");

const SEEN = "3f2c9a1b7d4e5f60718293a4b5c6d7e8f9012345";
const NEWER = "9e8d7c6b5a4f3e2d1c0b9a8f7e6d5c4b3a291807";
const MOVED_MERGE = "New commits arrived on this PR. See the changes before you merge.";
const MOVED_REVIEW = "New commits arrived on this PR. See the changes before you review.";

const sent = [];
let serve = () => ({ ok: true });

globalThis.fetch = async (where, how) => {
  const path = String(where);
  if (path.startsWith("/api/prs/merge") || path.startsWith("/api/prs/review")) {
    sent.push({ path, ...JSON.parse(how.body) });
    const said = serve(path);
    return { ok: true, text: async () => JSON.stringify(said), json: async () => said };
  }
  const body = JSON.stringify({ prs: st.prs });
  return { ok: true, text: async () => body, json: async () => JSON.parse(body) };
};

const icon = (name) => `<i data-icon="${name}"></i>`;

const pr = (over = {}) => ({
  key: "o/r#7", repo: "o/r", number: 7, url: "https://github.com/o/r/pull/7", title: "Lote consignado", author: "maria",
  state: "open", ci: "passed", review: "", mergeable: "mergeable", base: "main", branch: "maria/lote", head: SEEN,
  checks: [{ name: "tests", state: "passed" }], ...over
});

function fresh(over = {}) {
  merging.clear();
  mergeTrouble.clear();
  closePrSide();
  releaseHead("window");
  sent.length = 0;
  serve = () => ({ ok: true });
  const p = pr(over);
  st.prs = [p];
  st.openPr = p.key;
  st.data = { sessions: [], spawning: [], archived: [], pod: { up: false, name: "" } };
  return p;
}

function sideBar() {
  const { bar } = prSideHtml(icon, () => {});
  const host = document.createElement("div");
  host.innerHTML = bar;
  return {
    host,
    text: (host.querySelector(".tp-say")?.textContent || "").trim(),
    merge: host.querySelector('[data-act="pr-merge"]'),
    load: host.querySelector('[data-act="pr-new-commits"]')
  };
}

const pushed = (p) => {
  const moved = { ...p, head: NEWER };
  st.prs = [moved];
  return moved;
};

test("the side panel keeps the commit it first showed, and a push that arrives later swaps merge for loading the new commits", () => {
  const p = fresh();
  openPrSide(p.key);
  let bar = sideBar();
  assert.ok(bar.merge, "nothing moved, so the merge is there");
  assert.equal(bar.load, null);

  const moved = pushed(p);
  bar = sideBar();
  assert.equal(headOf(moved), SEEN, "the panel still answers for the commit it showed");
  assert.ok(headMoved(moved));
  assert.equal(bar.merge, null, "no merge on commits the person has not loaded");
  assert.equal(bar.text, MOVED_MERGE);
  assert.match(bar.host.querySelector(".tp-say").getAttribute("title"), /3f2c9a1/);
  assert.equal(bar.load.textContent.trim(), "Load new commits");
});

test("loading the new commits moves the panel to them and gives the merge back, on the new commit", async () => {
  const p = fresh();
  openPrSide(p.key);
  sideBar();
  const moved = pushed(p);
  prSideAct({ dataset: { act: "pr-new-commits" } }, () => {});
  const bar = sideBar();
  assert.equal(headOf(moved), NEWER);
  assert.ok(bar.merge);
  assert.equal(bar.load, null);
  serve = () => ({ ok: true, scheduled: true });
  await mergePr(moved, bar.merge, false);
  assert.equal(sent.at(-1).head, NEWER);
});

test("a merge from anywhere carries the commit the open panel showed, so the server refuses what nobody loaded", async () => {
  const p = fresh();
  openPrSide(p.key);
  sideBar();
  const moved = pushed(p);
  serve = () => ({ error: "new commits arrived", moved: true });
  await mergePr(moved, null, false);
  assert.equal(sent.at(-1).head, SEEN);
  assert.equal(mergeTrouble.get(p.key), MOVED_MERGE);
  assert.ok(sideBar().load, "the panel still offers to load the new commits");
});

test("closing the panel lets go of the commit, and opening it again starts from what the PR is at now", () => {
  const p = fresh();
  openPrSide(p.key);
  sideBar();
  const moved = pushed(p);
  closePrSide();
  assert.equal(headOf(moved), NEWER);
  openPrSide(moved.key);
  assert.ok(sideBar().merge);
});

test("a commit held by the PR window stays held while the side panel closes", () => {
  const p = fresh();
  holdHead("window", p);
  openPrSide(p.key);
  sideBar();
  const moved = pushed(p);
  closePrSide();
  assert.equal(headOf(moved), SEEN);
  releaseHead("window");
  assert.equal(headOf(moved), NEWER);
});

test("a comment refused because the PR moved keeps the draft and says to see the changes first", async () => {
  const p = fresh();
  openPrSide(p.key);
  sideBar();
  prSideAct({ dataset: { act: "pr-compose" } }, () => {});
  const draft = document.createElement("textarea");
  draft.className = "tp-text";
  draft.value = "this breaks the batch";
  const { prSideTyped } = await app("pr-side");
  prSideTyped(draft);
  pushed(p);
  serve = () => ({ error: "new commits arrived", moved: true });
  let painted = 0;
  await new Promise((done) => {
    prSideAct({ dataset: { act: "pr-send" } }, () => { painted++; if (painted >= 2) done(); });
  });
  assert.equal(sent.at(-1).head, SEEN);
  const { compose } = prSideHtml(icon, () => {});
  assert.match(compose, new RegExp(MOVED_REVIEW.replace(/\./g, "\\.")));
  assert.equal((await app("pr-side")).prSideDraft(), "this breaks the batch");
});

test("the PR window says new commits arrived where the merge is, and offers to load them", () => {
  const p = fresh();
  holdHead("window", p);
  const moved = pushed(p);
  const kv = document.createElement("div");
  kv.innerHTML = prKvHtml(moved);
  assert.match(kv.textContent, /New commits arrived on this PR/);
  const load = prPanelActions().find((one) => one?.key === "newCommits");
  assert.equal(load.say, "Load new commits");
  load.go();
  assert.equal(headOf(moved), NEWER);
  assert.equal(prPanelActions().find((one) => one?.key === "newCommits"), undefined);
});

test("an approval goes out on the commit the window showed, and a refusal keeps the text and offers the new commits", async () => {
  const p = fresh();
  holdHead("window", p);
  $("pr-detail").innerHTML = reviewHtml(p);
  const moved = pushed(p);
  st.draft = "approved";
  $("pr-text").value = "approved";
  serve = () => ({ error: "new commits arrived", moved: true });
  await reviewPr(moved, "approve");
  assert.equal(sent.at(-1).path, "/api/prs/review");
  assert.equal(sent.at(-1).head, SEEN);
  assert.equal(sent.at(-1).action, "approve");
  assert.equal(st.draft, "approved", "the text the person wrote is still there");
  const painted = document.createElement("div");
  painted.innerHTML = reviewHtml(moved);
  assert.match(painted.textContent, /New commits arrived on this PR\. See the changes before you review\./);
  assert.ok(painted.querySelector('[data-action="new-commits"]'));
});
