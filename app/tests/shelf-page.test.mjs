import { test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, views } from "./dom.mjs";

const st = await state();
await views();
const NOW = Date.now();
const HOUR = 3600000;
const EARLIER_TODAY = Math.max(NOW - HOUR, new Date(NOW).setHours(0, 0, 0, 0));
const sent = [];
let held = {};
let refuse = "";
let said = [];
const reply = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
globalThis.fetch = async (path, init) => {
  const at = String(path);
  if (init?.method === "POST") {
    sent.push([at, JSON.parse(init.body)]);
    return reply(refuse ? { error: refuse } : { comment: { id: "new" }, comments: said, pushed: true });
  }
  if (at.startsWith("/api/shelf/comments")) return reply({ comments: said, me: "ana-prado" });
  if (!at.startsWith("/api/shelf")) return reply({});
  if (held === "never") return new Promise(() => {});
  if (held === "down") throw new Error("Load failed");
  return reply(held);
};
const { closeShelf, openShelf, shelfOnScreen } = await app("shelf");
await app("cell");
await app("hold-numbers");

const el = (sel) => document.querySelector(`#shelf ${sel}`);
const all = (sel) => [...document.querySelectorAll(`#shelf ${sel}`)];
const settle = () => new Promise((done) => setTimeout(done, 30));
const press = async (one) => { one.dispatchEvent(new dom.MouseEvent("click", { bubbles: true, cancelable: true })); await settle(); };
const key = async (name, more = {}) => { document.body.dispatchEvent(new dom.KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...more })); await settle(); };
const write = async (box, value, kind = "input") => { box.value = value; box.dispatchEvent(new dom.Event(kind, { bubbles: true })); await settle(); };
const version = (n) => ({ n, at: EARLIER_TODAY, label: "", bytes: 100 });
const page = (over) => ({ owner: "ana-prado", label: "draft", description: "", at: EARLIER_TODAY, thumbs: {}, tabs: { documento: { versions: [version(1)] } }, ...over });
const team = {
  repo: "https://github.com/acme/shelf", me: "ana-prado",
  pages: [
    page({ slug: "checkout", title: "New checkout", owner: "rita-moura", label: "in-review", description: "What changes", url: "https://pages.example.com/checkout", tabs: { documento: { versions: [version(1), version(2)] }, plano: { versions: [version(1)] } } }),
    page({ slug: "export", title: "Orders export" }),
    page({ slug: "old", title: "Old search", label: "delivered" })
  ]
};

function wear(look) {
  document.body.classList.toggle("look-cell", look === "cell");
  document.dispatchEvent(new dom.CustomEvent("hive:look", { detail: look }));
}

async function open(shelf, check, comments = []) {
  held = shelf;
  refuse = "";
  said = comments;
  sent.length = 0;
  Object.assign(st, { shelf: null, shelfOpen: null, shelfQuery: "", shelfWho: "team", shelfState: "", shelfAt: "", shelfShut: new Set(["stateless", "done"]) });
  Object.assign(st.shelfTalk, { slug: "", comments: [], open: false, pinning: false, draftPin: null, draftRe: "", note: "" });
  wear("cell");
  openShelf();
  await settle();
  try { await check(); } finally {
    closeShelf();
    wear("hive");
  }
}

test("the first page is read next to the list, with no step in between", () => open(team, async () => {
  assert.equal(el(".pw-head"), null);
  assert.equal(document.body.dataset.place, "shelf");
  assert.deepEqual(all(".mm-row .mm-name").map((one) => one.textContent), ["New checkout", "Orders export"]);
  assert.equal(el(".sf-head h1").textContent, "New checkout");
  assert.match(el(".sf-head p").textContent, /^Rita Moura · Today .* · In review · pages\.example\.com\/checkout$/);
  assert.equal(el(".sf-lead").textContent, "What changes");
  assert.equal(el("#sh-frame").dataset.here, "/api/shelf/page?slug=checkout&tab=documento&v=2");
  await press(el('[data-slug="export"]'));
  assert.equal(el(".sf-head h1").textContent, "Orders export");
  assert.equal(el(".sf-parts"), null, "one part and one version need no choice");
}));

test("the parts and the versions of a page are chosen above it", () => open(team, async () => {
  await write(el("[data-shelf-version]"), "1", "change");
  assert.equal(el("#sh-frame").dataset.here, "/api/shelf/page?slug=checkout&tab=documento&v=1");
  await press(el('[data-shelf-tab="plano"]'));
  assert.equal(el("#sh-frame").dataset.here, "/api/shelf/page?slug=checkout&tab=plano&v=1");
}));

test("what is done stays folded until it is asked for", () => open(team, async () => {
  assert.equal(el('[data-slug="old"]'), null);
  await press(el('[data-shelf-band="done"]'));
  assert.ok(el('[data-slug="old"]'));
}));

test("the search narrows the list and keeps the page that is being read", () => open(team, async () => {
  await write(el("#sh-search"), "export");
  assert.deepEqual(all(".mm-row .mm-name").map((one) => one.textContent), ["Orders export"]);
  assert.equal(el(".sf-head h1").textContent, "New checkout");
  await write(el("#sh-search"), "zzz");
  assert.equal(el(".mm-none").textContent, "Nothing matches.");
}));

test("arrows walk the pages, escape leaves the full screen first and the shelf after", () => open(team, async () => {
  await key("ArrowDown");
  assert.equal(el(".sf-head h1").textContent, "Orders export");
  await press(el("#sh-wide"));
  assert.equal(document.getElementById("shelf").dataset.wide, "yes");
  await key("Escape");
  assert.equal(document.getElementById("shelf").dataset.wide, "no");
  assert.ok(shelfOnScreen());
  await key("Escape");
  assert.equal(shelfOnScreen(), false);
}));

test("comments open at the right, take an answer and keep the words of a refused one", () => open(team, async () => {
  assert.equal(el("#sh-side"), null);
  assert.equal(el("#sh-talk").textContent, "Comments (2)");
  await press(el("#sh-talk"));
  assert.deepEqual(all(".sf-c b").map((one) => one.textContent), ["Rita Moura", "Caio Lemos"]);
  assert.match(el(".sf-c.done .sf-acts").textContent, /Open it againSolved by Ana Prado$/);
  await press(el(".sf-acts button"));
  assert.match(el(".sf-ctx").textContent, /^Answering Rita Moura/);
  refuse = "the push was refused";
  await write(el("#sh-side textarea"), "Fixed");
  await press(el("#sh-side form .cell-bt.main"));
  assert.equal(sent[0][1].re, "c1");
  assert.equal(el('#sh-side [role="alert"]').textContent, "The push was refused");
  assert.equal(el("#sh-side textarea").value, "Fixed");
}, [{ id: "c1", who: "rita-moura", text: "Twice", at: NOW, v: 2 }, { id: "c2", who: "caio-lemos", text: "How long?", at: NOW, v: 2, done: true, doneBy: "ana-prado" }]));

test("an empty shelf, one without a place, one that fails and one that is late each say so", async () => {
  await open({ ...team, pages: [] }, () => assert.match(el(".mm-read").textContent, /Nothing on the shelf yet/));
  await open({ repo: "", pages: [] }, () => assert.match(el(".mm-read").textContent, /no place to keep the pages yet/));
  await open({ error: "no shelf repo yet: write the address of a private repo under 'shelf' in ~/.hive/config.jsonc" }, () => assert.match(el(".mm-read").textContent, /no place to keep the pages yet/));
  await open("never", () => assert.ok(el(".kp-wait")));
  await open("down", async () => {
    assert.match(el(".mm-read").textContent, /The shelf did not load.*The Hive did not answer/);
    held = team;
    await press(el("[data-page-again]"));
    assert.equal(all(".mm-row").length, 2);
  });
});
