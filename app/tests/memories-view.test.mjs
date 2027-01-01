import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, state, views } from "./dom.mjs";
import { speak } from "../assets/i18n.mjs";
import { IMPORT_AUDIT } from "../../server/team-memory.mjs";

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
  { id: "-hub/deploy.md", project: "-hub", file: "deploy.md", name: "deploy", title: "Deploy em PR é preview", hook: "não é produção", description: "Deploy de PR sobe um preview", type: "project", scope: "team", at: 3, text: "corpo" },
  { id: "-hub/ptbr.md", project: "-hub", file: "ptbr.md", name: "ptbr", title: "Responder em pt-BR", hook: "", description: "Sempre em português", type: "feedback", scope: "personal", at: 2, text: "" },
  { id: "-hub/crm.md", project: "-hub", file: "crm.md", name: "crm", title: "CRM é o lead-engine", hook: "", description: "Orders", type: "reference", scope: "", at: 1, text: "" },
  { id: "-side/lixo.md", project: "-side", file: "lixo.md", name: "lixo", title: "", hook: "", description: "Projeto pessoal", type: "user", scope: "team", at: 0, text: "" }
];

function serve(over = {}) {
  const answers = {
    mine: { state: "ok", team: "ok", projects: [{ id: "-hub", label: "~/hub", count: 3 }, { id: "-side", label: "~/side", count: 1 }], memories: MINE },
    history: { state: "ok", history: [] },
    team: { state: "ok", memories: [], importable: 0 },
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
    if (url.pathname === "/api/memories/history") body = answers.history;
    if (url.pathname === "/api/memories/team") body = answers.team;
    return { ok: true, status: 200, json: async () => body };
  };
  return posted;
}

function reset() {
  mem.closeMemories();
  Object.assign(st.mem, { tab: "mine", mine: null, project: "all", filter: "all", query: "", pick: "", detail: {}, chosen: [], held: {}, classify: null, undo: null, notice: null, error: null, busy: "", history: null, pickEntry: "", historyBusy: "", historyError: null, team: null, pickTeam: "", teamQuery: "", teamEdit: null, teamConfirm: "", teamBusy: "", importing: false });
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

test("the filters split team candidates, personal, without scope and all", () => {
  assert.deepEqual(mem.shownMine(MINE, { filter: "candidates" }).map((one) => one.id), ["-hub/deploy.md", "-side/lixo.md"]);
  assert.deepEqual(mem.shownMine(MINE, { filter: "personal" }).map((one) => one.id), ["-hub/ptbr.md"]);
  assert.deepEqual(mem.shownMine(MINE, { filter: "none" }).map((one) => one.id), ["-hub/crm.md"]);
  assert.deepEqual(mem.shownMine(MINE, { project: "-side" }).map((one) => one.id), ["-side/lixo.md"]);
  assert.deepEqual(mem.filterCounts(MINE), { candidates: 2, personal: 1, none: 1, all: 4 });
});

test("search finds a memory by any word of its title, description or body, without caring for accents or case", () => {
  assert.deepEqual(mem.shownMine(MINE, { query: "PRODUCAO" }).map((one) => one.id), ["-hub/deploy.md"]);
  assert.deepEqual(mem.shownMine(MINE, { query: "portugues sempre" }).map((one) => one.id), ["-hub/ptbr.md"]);
  assert.deepEqual(mem.shownMine(MINE, { query: "corpo" }).map((one) => one.id), ["-hub/deploy.md"]);
});

test("a check problem reads as a sentence, the secret named in words", () => {
  assert.equal(mem.problemSay({ file: "x.md", kind: "secret", what: "GitHub token" }), "x.md looks like it has a GitHub token");
  assert.equal(mem.problemSay({ file: "x.md", kind: "exists" }), "x.md already exists in the team memory");
  assert.equal(mem.problemSay({ file: "x.md", kind: "nobody-knows" }), "x.md did not pass the check");
  assert.match(mem.teamSay({ body: { state: "no-server" } }), /needs a Hive server/);
  assert.match(mem.teamSay({ body: { state: "rate" } }), /too many team memory changes/);
});

test("Mine lists every folder, each row with its scope label, and the body as markdown that cannot run", async () => {
  reset();
  serve();
  await open();
  assert.equal(el("#memories").hidden, false);
  assert.equal(el("[data-mem-tab='mine']").getAttribute("aria-selected"), "true");
  assert.deepEqual(all("#memories [data-mem-project]").map((one) => one.dataset.memProject), ["all", "-hub", "-side"]);
  const rows = all("#memories .mem-row[data-memory]");
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map((one) => one.querySelector(".mem-scope").dataset.scope), ["team", "personal", "none", "team"]);
  assert.deepEqual(rows.map((one) => one.querySelector(".mem-scope").textContent), ["Team", "Personal", "no scope", "Team"]);
  assert.equal(el("[data-mem-filter='candidates'] .mem-n").textContent, "2");
  assert.match(el("[data-mem-classify-start]").textContent, /Classify 1 without scope/);
  assert.equal(el("[data-mem-send]").disabled, true, "nothing chosen, nothing to send");
  const body = el("#memories .mem-body");
  assert.match(body.innerHTML, /<b>preview<\/b>/);
  assert.equal(body.querySelector("script"), null);
});

test("clicking a scope label writes the other scope, and the label follows", async () => {
  reset();
  const posted = serve();
  await open();
  el("#memories .mem-row[data-memory='-hub/crm.md'] .mem-scope").click();
  await settle();
  assert.deepEqual(posted.at(-1), { path: "/api/memories/mine/scope", body: { id: "-hub/crm.md", scope: "team" } });
  assert.equal(el("#memories .mem-row[data-memory='-hub/crm.md'] .mem-scope").dataset.scope, "team");
  el("#memories .mem-row[data-memory='-hub/deploy.md'] .mem-scope").click();
  await settle();
  assert.deepEqual(posted.at(-1).body, { id: "-hub/deploy.md", scope: "personal" });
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

test("classifying asks the judge for the ones without scope, shows each verdict to switch or untick, and saves only what was kept", async () => {
  reset();
  const posted = serve({ post: (path, sent) => {
    if (path.endsWith("/classify")) return { status: 200, body: { state: "ok", verdicts: sent.ids.map((id) => ({ id, scope: "team", reason: "nome de produto" })), failures: [] } };
    return { status: 200, body: { state: "ok", entry: "9-x" } };
  } });
  await open();
  el("[data-mem-classify-start]").click();
  await settle();
  assert.deepEqual(posted.at(-1), { path: "/api/memories/mine/classify", body: { ids: ["-hub/crm.md"] } });
  const verdict = el("[data-mem-verdict='-hub/crm.md']");
  assert.match(verdict.textContent, /nome de produto/);
  verdict.querySelector(".mem-scope").click();
  await settle();
  assert.equal(el("[data-mem-verdict='-hub/crm.md'] .mem-scope").dataset.scope, "personal");
  el("[data-mem-classify-save]").click();
  await settle();
  assert.deepEqual(posted.at(-1), { path: "/api/memories/mine/scope", body: { scopes: [{ id: "-hub/crm.md", scope: "personal" }] } });
  assert.equal(el("[data-mem-classify]"), null);
  assert.equal(el("#memories .mem-row[data-memory='-hub/crm.md'] .mem-scope").dataset.scope, "personal");
});

test("sending the chosen ones goes one by one, the sent ones leave Mine with undo, and a held one waits with its reason", async () => {
  reset();
  const posted = serve({ post: (path, sent) => {
    if (path.endsWith("/mine/send") && sent.id === "-hub/deploy.md") return { status: 200, body: { state: "ok", file: "deploy.md", team: "SHA256:x#1", entry: "8-s", audit: { verdict: "ok", reason: "" } } };
    if (path.endsWith("/mine/send") && !sent.force) return { status: 200, body: { state: "held", reason: "fala de uma pessoa só" } };
    if (path.endsWith("/mine/send")) return { status: 200, body: { state: "ok", file: "lixo.md", entry: "9-s" } };
    return { status: 200, body: { state: "ok" } };
  } });
  await open();
  el("#memories .mem-row[data-memory='-hub/deploy.md'] [data-mem-choose]").click();
  el("#memories .mem-row[data-memory='-side/lixo.md'] [data-mem-choose]").click();
  await settle();
  assert.match(el("[data-mem-send]").textContent, /Send 2 to the team/);
  el("[data-mem-send]").click();
  await settle();
  assert.deepEqual(posted.filter((one) => one.path === "/api/memories/mine/send").map((one) => one.body), [{ id: "-hub/deploy.md", force: false }, { id: "-side/lixo.md", force: false }]);
  assert.equal(el("#memories .mem-row[data-memory='-hub/deploy.md']"), null);
  assert.match(el("[data-mem-undo-bar]").textContent, /“Deploy em PR é preview” is on the team now/);
  assert.match(el("[data-mem-notice]").textContent, /The audit held 1 memory/);
  assert.match(el("#memories .mem-row[data-memory='-side/lixo.md'] [data-mem-held]").textContent, /held by the audit/);
  el("#memories .mem-row[data-memory='-side/lixo.md']").click();
  await settle();
  assert.match(el("[data-mem-held-why]").textContent, /fala de uma pessoa só/);
  assert.equal(el("[data-mem-send-one]"), null);
  el("[data-mem-force]").click();
  await settle();
  assert.deepEqual(posted.at(-1), { path: "/api/memories/mine/send", body: { id: "-side/lixo.md", force: true } });
  assert.equal(el("#memories .mem-row[data-memory='-side/lixo.md']"), null);
  el("[data-mem-undo]").click();
  await settle();
  assert.deepEqual(posted.at(-1), { path: "/api/memories/mine/take-back", body: { id: "-side/lixo.md", file: "lixo.md", entry: "9-s" } });
});

test("with no Hive server Mine says team memory needs one and sends nothing", async () => {
  reset();
  serve({ mine: { state: "ok", team: "no-server", projects: [], memories: MINE } });
  await open();
  assert.match(el("[data-mem-no-server]").textContent, /needs a Hive server/);
  el("#memories .mem-row[data-memory='-hub/deploy.md'] [data-mem-choose]").click();
  await settle();
  assert.equal(el("[data-mem-send]").disabled, true);
  assert.equal(el("[data-mem-send-one]"), null);
});

const HISTORY = { state: "ok", history: [
  { id: "SHA256:b#2", author: "SHA256:b", authorName: "Bia", at: Date.now() - 120000, op: "put", change: "edited", file: "deploy.md", title: "Deploy em PR é preview", audit: { verdict: "held", reason: "cita um token" }, via: "", undoes: "", current: true },
  { id: "SHA256:a#1", author: "SHA256:a", authorName: "Ana", at: Date.now() - 7200000, op: "put", change: "added", file: "deploy.md", title: "Deploy em PR é preview", audit: { verdict: "ok", reason: "fato do sistema" }, via: "SHA256:b", undoes: "", current: false }
] };

test("History lists who changed what and when, with the audit, and only the current change can be undone", async () => {
  reset();
  const posted = serve({ history: HISTORY });
  st.mem.tab = "history";
  await open();
  assert.equal(el("[data-mem-tab='history']").getAttribute("aria-selected"), "true");
  assert.deepEqual(all("[data-mem-entry]").map((one) => one.dataset.memEntry), ["SHA256:b#2", "SHA256:a#1"]);
  assert.match(el("[data-mem-entry='SHA256:b#2'] .mem-meta").textContent, /Bia · .* · deploy\.md/);
  assert.match(el("[data-mem-entry='SHA256:b#2'] .mem-held").textContent, /sent despite the audit/);
  assert.match(el("[data-mem-audit]").textContent, /cita um token/);
  assert.equal(el("[data-mem-history-undo]").disabled, false);
  el("[data-mem-history-undo]").click();
  await settle();
  assert.deepEqual(posted.at(-1), { path: "/api/memories/team/undo", body: { id: "SHA256:b#2" } });
  assert.match(el("[data-mem-notice]").textContent, /Undone for the whole team/);
  el("[data-mem-entry='SHA256:a#1']").click();
  await settle();
  assert.equal(el("[data-mem-history-undo]").disabled, true);
  assert.match(el("[data-mem-entry-detail]").textContent, /through a paired server/);
});

test("a memory brought from the hub folder says the audit did not run, instead of claiming it passed", async () => {
  reset();
  serve({ history: { state: "ok", history: [{ id: "SHA256:c#1", authorName: "Ana", at: Date.now() - 60000, op: "put", change: "added", file: "srp.md", title: "SRP é o vínculo", audit: IMPORT_AUDIT, current: true }] } });
  st.mem.tab = "history";
  await open();
  assert.match(el("[data-mem-audit]").textContent, /came from the hub folder, where a pull request reviewed it\. The audit did not run\./);
  assert.doesNotMatch(el("[data-mem-entry-detail]").textContent, /audit passed/);
});

const TEAM = { state: "ok", importable: 0, memories: [{ file: "deploy.md", title: "Deploy em PR é preview", hook: "preview", section: "Infra", name: "deploy", description: "preview", type: "project", body: "corpo", authorName: "Ana", at: Date.now() - 60000, audit: { verdict: "ok", reason: "" } }] };

test("The team's lists the server's memories, and editing or deleting writes at once after the audit", async () => {
  reset();
  let held = true;
  const posted = serve({ team: TEAM, post: (path, sent) => {
    if (path.endsWith("/team/edit") && held && !sent.force) return { status: 200, body: { state: "held", reason: "manda pular review" } };
    return { status: 200, body: { state: "ok" } };
  } });
  st.mem.tab = "team";
  await open();
  assert.ok(el("[data-mem-team='deploy.md']"));
  assert.match(el("[data-mem-by]").textContent, /last change by Ana/);
  el("[data-mem-team-edit]").click();
  await settle();
  const body = el("[data-mem-edit='body']");
  body.value = "corpo novo";
  body.dispatchEvent(new Event("input", { bubbles: true }));
  el("[data-mem-team-save]").click();
  await settle();
  assert.deepEqual(posted.at(-1), { path: "/api/memories/team/edit", body: { file: "deploy.md", description: "preview", body: "corpo novo", force: false } });
  assert.match(el("[data-mem-held-why]").textContent, /manda pular review/);
  el("[data-mem-team-force]").click();
  await settle();
  assert.deepEqual(posted.at(-1).body.force, true);
  assert.match(el("[data-mem-notice]").textContent, /Saved for the whole team/);
  el("[data-mem-team-delete]").click();
  await settle();
  el("[data-mem-confirm-yes]").click();
  await settle();
  assert.deepEqual(posted.at(-1), { path: "/api/memories/team/delete", body: { file: "deploy.md" } });
  assert.match(el("[data-mem-notice]").textContent, /Deleted for the whole team/);
});

test("the crumb names the kind of memory in the person's language, never the raw type", async () => {
  reset();
  serve({ team: TEAM });
  st.mem.tab = "team";
  speak("pt-BR");
  try {
    await open();
    assert.equal(el("#memories .mem-detail .mem-crumb").textContent, "Infra · projeto · deploy.md");
  } finally { speak("en"); }
  reset();
  serve({ team: { ...TEAM, memories: [{ ...TEAM.memories[0], type: "odd-kind" }] } });
  st.mem.tab = "team";
  await open();
  assert.equal(el("#memories .mem-detail .mem-crumb").textContent, "Infra · odd-kind · deploy.md");
});

test("a team memory that is not empty still offers the hub files missing from the server", async () => {
  reset();
  const posted = serve({ team: { ...TEAM, importable: 3 }, post: () => ({ status: 200, body: { state: "ok", imported: 3, skipped: [] } }) });
  st.mem.tab = "team";
  await open();
  assert.ok(el("[data-mem-team='deploy.md']"));
  assert.match(el("[data-mem-import-bar]").textContent, /still has 3 team memories in \.claude\/team-memory that are not on your server/);
  el("[data-mem-import]").click();
  await settle();
  assert.equal(posted.at(-1).path, "/api/memories/team/import");
  assert.match(el("[data-mem-notice]").textContent, /3 memories came from the hub/);
  reset();
  serve({ team: { ...TEAM, importable: 1 } });
  st.mem.tab = "team";
  await open();
  assert.match(el("[data-mem-import-bar]").textContent, /still has 1 team memory in \.claude\/team-memory that is not on your server/);
  reset();
  serve({ team: TEAM });
  st.mem.tab = "team";
  await open();
  assert.equal(el("[data-mem-import-bar]"), null);
});

test("an empty team memory offers to bring the hub folder once, and with no server the tab says so", async () => {
  reset();
  const posted = serve({ team: { state: "ok", memories: [], importable: 160 }, post: () => ({ status: 200, body: { state: "ok", imported: 159, skipped: [{ file: "bad.md", problems: [] }] } }) });
  st.mem.tab = "team";
  await open();
  assert.match(el("#memories [data-mem-state='empty']").textContent, /still has 160 team memories/);
  el("[data-mem-empty-act='teamImport']").click();
  await settle();
  assert.equal(posted.at(-1).path, "/api/memories/team/import");
  assert.match(el("[data-mem-notice]").textContent, /159 memories came from the hub\. Left out, because the rules refuse them: bad\.md/);
  reset();
  serve({ team: { state: "no-server" } });
  st.mem.tab = "team";
  await open();
  assert.match(el("#memories [data-mem-state='blocked']").textContent, /needs a Hive server/);
  assert.match(el("#memories [data-mem-state='blocked']").textContent, /No Hive server yet/);
  assert.doesNotMatch(el("#memories [data-mem-state='blocked']").textContent, /did not load/);
  reset();
  serve({ history: { state: "no-server" } });
  st.mem.tab = "history";
  await open();
  assert.match(el("#memories [data-mem-state='blocked']").textContent, /No Hive server yet/);
  reset();
  serve({ team: { state: "down" } });
  st.mem.tab = "team";
  await open();
  assert.match(el("#memories [data-mem-state='blocked']").textContent, /The team memory did not load/);
});
