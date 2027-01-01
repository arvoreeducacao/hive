import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, views } from "./dom.mjs";

const st = await state();
await views();
const { $, phrase } = await app("core");
const { closePrs, openPrs, prMidWindowModel, pullPrs } = await app("thread");

let answer = { prs: [] };
let broken = false;
let calls = 0;
globalThis.fetch = async (where) => {
  if (String(where).startsWith("/api/prs")) calls += 1;
  const body = JSON.stringify(answer);
  return { ok: !broken, status: broken ? 500 : 200, text: async () => body, json: async () => JSON.parse(body) };
};

const pr = (over = {}) => ({ key: "o/r#1", repo: "o/r", number: 1, title: "Week view", state: "open", ci: "passed", review: "", mergeable: "mergeable", mine: true, ...over });
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((done) => setTimeout(done, 2)); };

before(() => {
  document.body.classList.add("experience-raycast", "look-cell");
  document.dispatchEvent(new dom.CustomEvent("hive:experience", { detail: { experience: "raycast", was: "current" } }));
  document.dispatchEvent(new dom.CustomEvent("hive:look"));
  st.data = { sessions: [], spawning: [], archived: [], pod: {} };
});

after(() => {
  closePrs();
  document.body.classList.remove("experience-raycast", "look-cell");
  document.dispatchEvent(new dom.CustomEvent("hive:experience", { detail: { experience: "current", was: "raycast" } }));
});

test("a list that could not be read says it in plain words and tries again from the page", async () => {
  broken = true;
  st.prs = [];
  openPrs();
  await pullPrs();
  await settle();
  const said = $("pr-mid").querySelector(".pw-empty");
  assert.equal(said.querySelector("h3").textContent, phrase("GitHub did not answer"));
  assert.doesNotMatch(said.textContent, /\/api\/|500/);
  broken = false;
  answer = { prs: [pr()], stamp: "a" };
  const before = calls;
  said.querySelector("[data-page-again]").click();
  assert.ok($("pr-mid").querySelector(".kp-wait"), "nothing moved after the click");
  await settle();
  assert.ok(calls > before, "it did not ask again");
  assert.equal($("pr-mid").querySelector("h2").textContent, "Week view");
});

test("an empty list offers the field and no table of keys", () => {
  st.prs = [];
  st.openPr = null;
  st.prsRead = true;
  st.prsTrouble = "";
  const { empty } = prMidWindowModel();
  assert.equal(empty.head, phrase("No open PRs"));
  assert.deepEqual([empty.tips, empty.paste.keys], [[], []]);
});

test("the search field says what it takes in words that fit it", () => {
  assert.equal($("pr-url").placeholder, phrase("Search or paste a PR link"));
});

test("a PR that could not be read keeps its name and offers to leave the list", async () => {
  answer = { prs: [pr({ title: "", state: "?", ci: "", error: "could not resolve to a PullRequest" })], stamp: "lost" };
  await pullPrs();
  st.openPr = "o/r#1";
  openPrs();
  await settle();
  assert.equal($("pr-mid").querySelector("h2").textContent, "r#1");
  assert.doesNotMatch($("pr-items").textContent, /could not resolve/);
  const lost = $("pr-detail").querySelector(".pr-lost");
  assert.match(lost.textContent, /The Hive could not read this PR\..*Could not resolve to a PullRequest/);
  assert.equal(lost.querySelector('[data-action="forget"]').textContent, "Take off the list");
});

const changed = (path, over = {}) => ({ path, mode: "modified", added: 1, removed: 0, lines: [{ t: "added", d: 1, h: "let total = 0;" }], ...over });

test("in a wide window the changed files stand beside the description, one after the other", async () => {
  window.happyDOM.setViewport({ width: 1920, height: 975 });
  try {
    answer = { prs: [pr({ key: "o/r#9", number: 9 })], stamp: "wide", files: [changed("src/cart.js"), changed("src/checkout/the-name-of-a-long-file.test.js")] };
    await pullPrs();
    openPrs();
    await settle();
    const code = $("pr-code");
    assert.ok($("prs").classList.contains("beside"));
    assert.doesNotMatch($("pr-detail").querySelector(".pr-tabs").textContent, /diff/i);
    assert.deepEqual([...code.querySelectorAll(".file .name")].map((one) => one.textContent), ["cart.js src", "the-name-of-a-long-file.test.js src/checkout"]);
    assert.match(code.querySelector(".pr-code-read").textContent, /^0 of 2 files read/);
    assert.equal(code.querySelector(".file.here").dataset.path, "src/cart.js");
    $("pr-next").focus();
    $("pr-next").click();
    assert.equal(code.querySelector(".file.here").dataset.path, "src/checkout/the-name-of-a-long-file.test.js");
    assert.equal($("pr-next").disabled, true);
    assert.equal(document.activeElement.id, "pr-seen", "the focus was lost with the last file");
  } finally { window.happyDOM.setViewport({ width: 1024, height: 768 }); }
  assert.equal($("prs").classList.contains("beside"), false);
  assert.equal($("pr-code").childElementCount, 0);
  assert.match($("pr-detail").querySelector(".pr-tabs").textContent, /diff/i);
});
