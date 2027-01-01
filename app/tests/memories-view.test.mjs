import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, state, views } from "./dom.mjs";
import { speak } from "../assets/i18n.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const page = readFileSync(join(HERE, "app.html"), "utf8");

const st = await state();
await views();
const mem = await app("memories");
const { MAC_KEYS, CTRL_KEYS, DEFAULT_CHORDS } = await app("core");

const el = (sel) => document.querySelector(sel);
const all = (sel) => [...document.querySelectorAll(sel)];
const settle = () => new Promise((done) => setTimeout(done, 30));

const MINE = [
  { id: "-hub/deploy.md", project: "-hub", file: "deploy.md", name: "deploy", title: "Deploy em PR é preview", hook: "não é produção", description: "Deploy de PR sobe um preview", type: "project", at: 3, text: "corpo" },
  { id: "-hub/ptbr.md", project: "-hub", file: "ptbr.md", name: "ptbr", title: "Responder em pt-BR", hook: "", description: "Sempre em português", type: "feedback", at: 2, text: "" },
  { id: "-hub/crm.md", project: "-hub", file: "crm.md", name: "crm", title: "CRM é o lead-engine", hook: "", description: "Orders", type: "reference", at: 1, text: "" },
  { id: "-side/lixo.md", project: "-side", file: "lixo.md", name: "lixo", title: "", hook: "", description: "Projeto pessoal", type: "user", at: 0, text: "" }
];

function serve(over = {}) {
  const answers = {
    mine: { state: "ok", projects: [{ id: "-hub", label: "~/hub", count: 3 }, { id: "-side", label: "~/side", count: 1 }], memories: MINE },
    ...over
  };
  const posted = [];
  globalThis.fetch = async (path, init = {}) => {
    const url = new URL(path, "http://hive");
    if (init.method === "POST") {
      const sent = JSON.parse(init.body || "{}");
      posted.push({ path: url.pathname, body: sent });
      const said = answers.post ? answers.post(url.pathname, sent) : { status: 200, body: { state: "ok" } };
      return { ok: said.status >= 200 && said.status < 300, status: said.status, json: async () => said.body };
    }
    let body = {};
    if (url.pathname === "/api/memories/mine") body = answers.mine;
    if (url.pathname === "/api/memories/mine/one") body = { state: "ok", memory: { body: "Roda em **preview**.\n\n<script>alert(1)</script>" } };
    return { ok: true, status: 200, json: async () => body };
  };
  return posted;
}

function reset() {
  mem.closeMemories();
  st.mem = mem.freshMemories();
}

async function open() {
  mem.openMemories();
  await settle();
  await settle();
}

test("the shortcut is option shift M, with a chord and a palette line", () => {
  assert.deepEqual(MAC_KEYS.memories, { alt: true, shift: true, code: "KeyM" });
  assert.deepEqual(CTRL_KEYS.memories, { ctrl: true, alt: true, code: "KeyM" });
  assert.equal(DEFAULT_CHORDS.memories, "shift+m");
  assert.match(page, /<button class="ghost" id="btn-memories">memories <kbd id="k-memories">/);
  assert.match(readFileSync(join(HERE, "src/app/palette.js"), "utf8"), /keyHint\("memories"\), go: \(\) => run\("memories"\)/);
});

test("the newest memory comes first, and a folder narrows the list to its own", () => {
  assert.deepEqual(mem.shownMine(MINE).map((one) => one.file), ["deploy.md", "ptbr.md", "crm.md", "lixo.md"]);
  assert.deepEqual(mem.shownMine(MINE, { project: "-side" }).map((one) => one.id), ["-side/lixo.md"]);
});

test("search finds a memory by any word of its title, description or body, without caring for accents or case", () => {
  assert.deepEqual(mem.shownMine(MINE, { query: "PRODUCAO" }).map((one) => one.id), ["-hub/deploy.md"]);
  assert.deepEqual(mem.shownMine(MINE, { query: "portugues sempre" }).map((one) => one.id), ["-hub/ptbr.md"]);
  assert.deepEqual(mem.shownMine(MINE, { query: "corpo" }).map((one) => one.id), ["-hub/deploy.md"]);
});

test("the panel lists every folder, each memory with its folder, and the body as markdown that cannot run", async () => {
  reset();
  serve();
  await open();
  assert.equal(el("#memories").hidden, false);
  assert.deepEqual(all("#memories [data-mem-project]").map((one) => one.dataset.memProject), ["all", "-hub", "-side"]);
  const rows = all("#memories .mem-row[data-memory]");
  assert.deepEqual(rows.map((one) => one.querySelector(".mem-t").textContent), ["Deploy em PR é preview", "Responder em pt-BR", "CRM é o lead-engine", "lixo"]);
  assert.deepEqual(rows.map((one) => one.querySelector(".mem-meta").textContent), ["~/hub", "~/hub", "~/hub", "~/side"]);
  const body = el("#memories .mem-body");
  assert.match(body.innerHTML, /<b>preview<\/b>/);
  assert.equal(body.querySelector("script"), null);
});

test("nothing found offers the way back to every memory", async () => {
  reset();
  serve();
  st.mem.query = "zebra";
  st.mem.project = "-side";
  await open();
  assert.match(el("#memories [data-mem-state='empty']").textContent, /No memory here with those words/);
  el("[data-mem-all]").click();
  await settle();
  assert.equal(all("#memories .mem-row[data-memory]").length, 4);
});

test("with no memory yet the panel says where they come from, and a list that did not load can be tried again", async () => {
  reset();
  serve({ mine: { state: "ok", projects: [], memories: [] } });
  await open();
  assert.match(el("#memories [data-mem-state='empty']").textContent, /No memory saved on this machine yet/);
  assert.equal(el("[data-mem-all]"), null);
  reset();
  serve({ mine: { state: "down", why: "no permission" } });
  await open();
  assert.match(el("#memories [data-mem-state='blocked']").textContent, /could not read your memories.*no permission/);
  serve();
  el("#memories [data-mem-state='blocked'] button").click();
  await settle();
  assert.equal(all("#memories .mem-row[data-memory]").length, 4);
});

test("deleting is at once and offers undo, which asks the server to put it back", async () => {
  reset();
  const posted = serve({ post: (path) => ({ status: 200, body: path.endsWith("/delete") ? { state: "ok", entry: "123-abc" } : { state: "ok" } }) });
  await open();
  el("#memories .mem-row[data-memory='-hub/ptbr.md']").click();
  await settle();
  el("[data-mem-delete]").click();
  await settle();
  assert.deepEqual(posted.at(-1), { path: "/api/memories/mine/delete", body: { id: "-hub/ptbr.md" } });
  assert.equal(el("#memories .mem-row[data-memory='-hub/ptbr.md']"), null);
  assert.match(el("[data-mem-undo-bar]").textContent, /“Responder em pt-BR” was deleted/);
  el("[data-mem-undo]").click();
  await settle();
  assert.deepEqual(posted.find((one) => one.path === "/api/memories/mine/undo").body, { entry: "123-abc" });
});

test("a delete refused because the file changed says so and reads the list again", async () => {
  reset();
  serve({ post: () => ({ status: 409, body: { state: "bad" } }) });
  await open();
  el("[data-mem-delete]").click();
  await settle();
  await settle();
  assert.match(el("[data-mem-error]").textContent, /changed outside the panel/);
  assert.equal(all("#memories .mem-row[data-memory]").length, 4);
});

test("the crumb names the kind of memory in the person's language, never the raw type", async () => {
  reset();
  serve();
  speak("pt-BR");
  try {
    await open();
    assert.equal(el("#memories .mem-detail .mem-crumb").textContent, "~/hub · projeto · deploy.md");
  } finally { speak("en"); }
  reset();
  serve({ mine: { state: "ok", projects: [{ id: "-hub", label: "~/hub", count: 1 }], memories: [{ ...MINE[0], type: "odd-kind" }] } });
  await open();
  assert.equal(el("#memories .mem-detail .mem-crumb").textContent, "~/hub · odd-kind · deploy.md");
});
