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
const one = (id, extra = {}) => ({ id, project: "shop", file: `${id}.md`, name: id, title: id, description: `about ${id}`, type: "project", scope: "", at: NOW - HOUR, ...extra });

function serve(over = {}) {
  const answers = {
    "/api/memories/mine": { state: "ok", team: "ok", projects: [{ id: "shop", label: "/Users/ana/code/shop", count: 2 }, { id: "site", label: "/Users/ana/code/site", count: 1 }], memories: [one("freight", { scope: "team" }), one("coupon"), one("photos", { project: "site", scope: "personal" })] },
    "/api/memories/mine/one": { memory: { body: "The **cart** asks first.\n\n<script>alert(1)</script>" } },
    "/api/memories/history": { state: "ok", history: [{ id: "h1", file: "deploy.md", title: "Deploy until Thursday", change: "edited", authorName: "Rita", at: Date.now() - HOUR, current: true, audit: { verdict: "passed" } }] },
    "/api/memories/team": { state: "ok", memories: [{ file: "deploy.md", name: "deploy", title: "Deploy until Thursday", description: "Nobody ships on Friday", type: "project", body: "Text", authorName: "Rita", at: Date.now() - HOUR }], importable: 0 },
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
  Object.assign(st.mem, { side: "main", chats: {}, tab: "mine", mine: null, project: "all", filter: "all", query: "", pick: "", detail: {}, chosen: [], held: {}, broken: {}, classify: null, undo: null, notice: null, error: null, busy: "", history: null, pickEntry: "", historyBusy: "", historyError: null, team: null, pickTeam: "", teamQuery: "", teamEdit: null, teamConfirm: "", teamBusy: "", importing: false });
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

test("a memory opens as a page: title, what it says, and who it is for at the foot", () => open({}, async () => {
  assert.deepEqual(texts(".mm-name"), ["coupon", "freight", "photos"]);
  press(el("[data-memory='freight']"));
  assert.equal(el("h1").textContent, "freight");
  assert.equal(el(".bs-sheet"), null, "a narrow window has no room for two pages");
  press(el("[data-side='details']"));
  await settle();
  assert.equal(el(".mm-body"), null);
  assert.equal(row("Folder").querySelector("small").textContent, "~/code/shop");
  assert.equal(row("Kind").querySelector("small").textContent, "Project");
  assert.equal(el(".mm-foot [aria-pressed='true']").dataset.memSetScope, "team");
  assert.equal(el(".mem-top"), null);
}));

test("the text of a memory is shown as Markdown, and a script in it never runs", () => open({}, () => {
  assert.equal(el(".mm-body b").textContent, "cart");
  assert.equal(el(".mm-body script"), null);
}));

test("folder and kind are two quiet lists, and each kind says how many it holds", () => open({}, async () => {
  assert.deepEqual(texts("[data-mem-pick='filter'] option"), ["All of them (3)", "For the team (1)", "Only yours (1)", "Not sorted (1)"]);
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

test("choosing a memory swaps the button under the list for the one that sends it", () => open({ "/api/memories/mine/send": { state: "ok", file: "x.md", entry: "e" } }, async (posted) => {
  assert.match(el("[data-mem-classify-start]").textContent, /Sort 1 with Claude/);
  press(el("[data-memory='freight'] [data-mem-choose]"));
  await settle();
  assert.equal(el("[data-mem-classify-start]"), null);
  press(el("[data-mem-send]"));
  await settle();
  assert.deepEqual(posted, [["/api/memories/mine/send", { id: "freight", force: false }]]);
  assert.match(el("[data-mem-undo-bar]").textContent, /on the team now/);
}));

test("what Claude suggests is read and changed on the page before it is saved", () => open({ "/api/memories/mine/classify": { verdicts: [{ id: "coupon", scope: "team", reason: "anyone in the shop needs it" }] } }, async (posted) => {
  press(el("[data-mem-classify-start]"));
  await settle();
  assert.equal(el("[data-mem-verdict] p").textContent, "Anyone in the shop needs it");
  press(el("[data-mem-verdict] [data-mem-set-scope='personal']"));
  press(el("[data-mem-classify-save]"));
  await settle();
  assert.deepEqual(posted.at(-1), ["/api/memories/mine/scope", { scopes: [{ id: "coupon", scope: "personal" }] }]);
}));

test("a memory that does not open says so and tries again", () => open({ "/api/memories/mine/one": { status: 500 } }, async () => {
  assert.match(el(".mm-body").textContent, /did not open/);
  serve();
  press(el("[data-page-again]"));
  await settle();
  assert.equal(el(".mm-body b").textContent, "cart");
}));

test("deleting a memory of the team asks first and says how to undo it", () => open({}, async (posted) => {
  press(el("[data-mem-tab='team']"));
  await settle();
  press(el("[data-mem-team-delete]"));
  await settle();
  const box = document.querySelector("#confirm");
  assert.match(box.textContent, /for the whole team/);
  assert.match(box.textContent, /History tab can undo it/);
  assert.deepEqual(posted, []);
}));

test("the history says who changed what", () => open({}, async () => {
  press(el("[data-mem-tab='history']"));
  await settle();
  assert.match(el(".mm-said").textContent, /^Edited · Rita, /);
  assert.equal(el("[data-mem-history-undo]").disabled, false);
}));

test("no server is a plain state, and a server that did not answer is an error with a retry", async () => {
  await open({ "/api/memories/team": { state: "no-server" } }, async () => {
    press(el("[data-mem-tab='team']"));
    await settle();
    assert.equal(el(".kp-empty b").textContent, "No Hive server yet");
    assert.equal(el("[data-page-again]"), null);
  });
  await open({ "/api/memories/team": { state: "down", why: "timeout" } }, async () => {
    press(el("[data-mem-tab='team']"));
    await settle();
    assert.match(el("[role='alert']").textContent, /did not load/);
    assert.ok(el("[data-page-again]"));
  });
});

const CART = { id: "chat-1", where: "local", at: NOW, cwd: "/Users/ana/code/shop", title: "The cart of the shop", prompt: "The cart" };

const LINKED = {
  "/api/memories/mine": { state: "ok", team: "ok", projects: [{ id: "shop", label: "/Users/ana/code/shop", count: 3 }], memories: [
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

test("a memory of the team shows who changed it, and each change opens", () => wideWindow(() => open({}, async () => {
  press(el("[data-mem-tab='team']"));
  await settle();
  assert.deepEqual(heads(".bs-sheet"), ["Changes", "Where it came from"]);
  press(row("Edited by Rita"));
  await settle();
  assert.equal(el("[data-mem-tab='history']").getAttribute("aria-selected"), "true");
  assert.deepEqual(heads(".bs-sheet"), ["How it is today"]);
})));

test("while it reads, the list and the page show the shape of what is coming", () => open({ "/api/memories/mine": "never" }, () => {
  assert.equal(all(".kp-wait").length, 2);
  assert.equal(el(".mem-loading"), null);
}));
