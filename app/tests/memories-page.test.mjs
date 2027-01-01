import { test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, views } from "./dom.mjs";

const st = await state();
await views();
const mem = await app("memories");
const archive = await app("history");
await app("cell");

const el = (sel) => document.querySelector(`#memories ${sel}`);
const all = (sel) => [...document.querySelectorAll(`#memories ${sel}`)];
const settle = () => new Promise((done) => setTimeout(done, 30));
const press = (one) => one.dispatchEvent(new dom.MouseEvent("click", { bubbles: true, cancelable: true }));
const texts = (sel) => all(sel).map((one) => one.textContent);

const HOUR = 3600000;
const NOW = Date.now();
const one = (id, extra = {}) => ({ id, project: "shop", file: `${id}.md`, name: id, title: id, description: `about ${id}`, type: "project", at: NOW - HOUR, ...extra });

function serve(over = {}) {
  const answers = {
    "/api/memories/mine": { state: "ok", projects: [{ id: "shop", label: "/Users/ana/code/shop", count: 2 }, { id: "site", label: "/Users/ana/code/site", count: 1 }], memories: [one("freight"), one("coupon"), one("photos", { project: "site" })] },
    "/api/memories/mine/one": { memory: { body: "The **cart** asks first.\n\n<script>alert(1)</script>" } },
    ...over
  };
  const posted = [];
  globalThis.fetch = async (path, init = {}) => {
    const url = new URL(path, "http://hive");
    if (init.method === "POST") posted.push([url.pathname, JSON.parse(init.body || "{}")]);
    const said = answers[url.pathname] || { state: "ok" };
    if (said === "never") return new Promise(() => {});
    const status = said.status || 200;
    return { ok: status < 400, status, json: async () => said };
  };
  return posted;
}

function wear(look) {
  document.body.classList.toggle("look-cell", look === "cell");
  document.dispatchEvent(new dom.CustomEvent("hive:look", { detail: look }));
}

async function open(over, check) {
  const posted = serve(over);
  st.mem = mem.freshMemories();
  wear("cell");
  mem.openMemories();
  await settle();
  try { await check(posted); } finally {
    mem.closeMemories();
    wear("classic");
  }
}

const wideWindow = async (check) => {
  window.happyDOM.setViewport({ width: 1920, height: 975 });
  try { await check(); } finally { window.happyDOM.setViewport({ width: 1024, height: 768 }); }
};

const heads = (within) => all(`${within} .bs-part h2`).map((one) => one.firstChild.textContent);

const row = (title) => all(".bs-row").find((one) => one.querySelector("b").textContent === title);

test("a memory opens as a page: title, what it says, and delete at the foot", () => open({}, async () => {
  assert.deepEqual(texts(".mm-name"), ["coupon", "freight", "photos"]);
  press(el("[data-memory='freight']"));
  assert.equal(el("h1").textContent, "freight");
  assert.equal(el(".bs-sheet"), null, "a narrow window has no room for two pages");
  press(el("[data-side='details']"));
  await settle();
  assert.equal(el(".mm-body"), null);
  assert.equal(row("Folder").querySelector("small").textContent, "~/code/shop");
  assert.equal(row("Kind").querySelector("small").textContent, "Project");
  assert.deepEqual(texts(".mm-foot button"), ["Delete"]);
  assert.equal(el(".mem-top"), null);
}));

test("the text of a memory is shown as Markdown, and a script in it never runs", () => open({}, () => {
  assert.equal(el(".mm-body b").textContent, "cart");
  assert.equal(el(".mm-body script"), null);
}));

test("the folder is one quiet list, and there is nothing else to choose", () => open({}, async () => {
  assert.equal(all("[data-mem-pick]").length, 1);
  const folder = el("[data-mem-pick='folder']");
  folder.value = "site";
  folder.dispatchEvent(new dom.Event("change", { bubbles: true }));
  await settle();
  assert.deepEqual(texts(".mm-name"), ["photos"]);
}));

test("nothing found offers the way back to every memory, in every folder", () => open({}, async () => {
  st.mem.project = "site";
  st.mem.query = "zebra";
  mem.paintMemories();
  press(el(".mm-none button"));
  await settle();
  assert.equal(all(".mm-row").length, 3);
}));

test("a memory that does not open says so and tries again", () => open({ "/api/memories/mine/one": { status: 500 } }, async () => {
  assert.match(el(".mm-body").textContent, /did not open/);
  serve();
  press(el("[data-page-again]"));
  await settle();
  assert.equal(el(".mm-body b").textContent, "cart");
}));

test("deleting says what went, and undo asks the server to put it back", () => open({ "/api/memories/mine/delete": { state: "ok", entry: "1-a" } }, async (posted) => {
  press(el("[data-memory='freight']"));
  await settle();
  press(el("[data-mem-delete]"));
  await settle();
  assert.deepEqual(posted, [["/api/memories/mine/delete", { id: "freight" }]]);
  assert.match(el("[data-mem-undo-bar]").textContent, /“freight” was deleted/);
  assert.equal(el("[data-memory='freight']"), null);
  press(el("[data-mem-undo]"));
  await settle();
  assert.deepEqual(posted.at(-1), ["/api/memories/mine/undo", { entry: "1-a" }]);
}));

test("with no memory yet the page says how the first one is born", () => open({ "/api/memories/mine": { state: "ok", projects: [], memories: [] } }, () => {
  assert.match(el(".mm-read").textContent, /Ask a chat to remember something/);
  assert.equal(el(".kp-search"), null);
}));

const CART = { id: "chat-1", where: "local", at: NOW, cwd: "/Users/ana/code/shop", title: "The cart of the shop", prompt: "The cart" };

const LINKED = {
  "/api/memories/mine": { state: "ok", projects: [{ id: "shop", label: "/Users/ana/code/shop", count: 3 }], memories: [
    one("freight", { title: "Freight by weight", links: ["coupon"], origin: "chat-1", at: NOW }),
    one("coupon", { title: "One coupon a day", at: NOW - HOUR }),
    one("photos", { origin: "chat-1", at: NOW - 2 * HOUR })
  ] },
  "/api/memories/mine/one": { memory: { body: "See [[coupon]] first." } },
  "/api/archive/one": { session: CART },
  "/api/archive": { sessions: [CART] }
};

test("in a wide window what a memory is tied to stands beside it, and a click opens it", () => wideWindow(() => open(LINKED, async () => {
  press(el("[data-memory='freight']"));
  await settle();
  assert.equal(el(".bs-tabs"), null);
  assert.deepEqual(heads(".bs-sheet"), ["Linked to this one", "Written in the same chat", "Where it came from"]);
  assert.match(el(".mm-body").textContent, /See One coupon a day first/);
  press(row("One coupon a day"));
  await settle();
  assert.equal(el("h1").textContent, "One coupon a day");
  press(row("Freight by weight"));
  await settle();
  assert.equal(el("h1").textContent, "Freight by weight");
  press(row("The cart of the shop"));
  await settle();
  assert.equal(archive.historyOnScreen(), true);
  assert.equal(st.histPick, "local/chat-1");
  archive.closeHistory();
})));

test("while it reads, the list and the page show the shape of what is coming", () => open({ "/api/memories/mine": "never" }, () => {
  assert.equal(all(".kp-wait").length, 2);
  assert.equal(el(".mem-loading"), null);
}));
