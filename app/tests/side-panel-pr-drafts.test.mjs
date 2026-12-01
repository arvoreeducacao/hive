import { after, test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

const answered = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
const realFetch = globalThis.fetch;
const KEY = "o/api#1";
const FILES = [
  { path: "src/classes/classes.service.ts", added: 2, removed: 0, lines: [{ t: "same", a: 45, d: 45, h: "  }" }, { t: "added", d: 46, h: "const counts = await this.countStudents(rows);" }, { t: "added", d: 47, h: "return { rows, total };" }] },
  { path: "src/classes/classes.controller.ts", added: 1, removed: 1, lines: [{ t: "removed", a: 12, h: "list()" }, { t: "added", d: 12, h: "list(page)" }] }
];
const comment = (id, author, body, reactions = []) => ({ id, author, body, createdAt: "2026-11-30T12:00:00Z", reactions });
const threads = () => [
  { id: "T1", path: "src/classes/classes.service.ts", line: 46, side: "RIGHT", isResolved: false, isOutdated: false, comments: [comment("C1", "marina-lima", "Isso faz uma consulta por turma? Dá pra trazer num GROUP BY só.", [{ content: "THUMBS_UP", count: 1, mine: false }])] },
  { id: "T2", path: "src/classes/classes.service.ts", line: 47, side: "RIGHT", isResolved: true, isOutdated: false, comments: [comment("C2", "kody-bot", "Faltou o total.")] },
  { id: "T3", path: "src/classes/classes.controller.ts", line: 12, side: "LEFT", isResolved: false, isOutdated: false, comments: [comment("C3", "marina-lima", "Por que tirar o list()?")] },
  { id: "T4", path: "src/classes/classes.service.ts", line: null, originalLine: 30, side: "RIGHT", isResolved: false, isOutdated: true, comments: [comment("C4", "bia", "Antigo")] }
];
const asked = [];
globalThis.fetch = (url, init) => {
  const said = String(url);
  const body = init?.body ? JSON.parse(init.body) : null;
  asked.push({ url: said, body });
  if (said.startsWith("/api/prs/diff?")) return Promise.resolve(answered({ files: FILES }));
  if (said.startsWith("/api/prs/review-threads?")) return Promise.resolve(answered({ me: "bia", threads: threads() }));
  if (said.startsWith("/api/prs/viewed?")) return Promise.resolve(answered({ files: { "src/classes/classes.controller.ts": "VIEWED" } }));
  if (said === "/api/prs/review-threads/reply") return Promise.resolve(answered({ ok: true, comment: comment("C9", "bia", body.body) }));
  if (said === "/api/prs/review-threads/resolve") return Promise.resolve(answered({ ok: true, isResolved: body.resolved }));
  if (said === "/api/prs/reactions") return Promise.resolve(answered({ ok: true, reactions: [{ content: "THUMBS_UP", count: 2, mine: true }] }));
  if (said === "/api/prs/viewed") return Promise.resolve(answered({ ok: true, state: body.viewed ? "VIEWED" : "UNVIEWED" }));
  if (said === "/api/prs/review") return Promise.resolve(answered({ ok: true }));
  return Promise.resolve(answered({ ok: true, sessions: [] }));
};
window.hiveLink = { open: () => ({ send() {}, close() {} }) };
after(() => { globalThis.fetch = realFetch; });

const st = await state();
const { bootSolid } = await app("shared");
const { render } = await app("arrange");
await app("hold-numbers");
const panel = await app("side-panel");
await app("chat-bar");
const { seen } = await app("seen-files");
const { structPool } = await app("seat-pool");

bootSolid();

const seat = (name) => ({ name, where: "local", kind: "chat", structured: true, model: "Opus 5.5", state: "done", title: name, agent: "claude", cwd: `/tmp/${name}`, trees: [] });
st.LIMIT = 4;
st.data = { sessions: [seat("work")], spawning: [], archived: [], pod: { up: false, name: "" } };
st.spaces = [{ id: "w0", name: "" }];
st.space = "w0";
st.blocks = [{ id: "b0", ws: "w0", label: "", manual: true, keys: ["work"] }];
st.block = 0;
st.focus = 0;
st.open = "work";
st.seatsKnown = true;
st.prs = [{ session: "work", key: KEY, repo: "o/api", number: 1, files: 2, title: "PR 1", state: "open", ci: "passed", url: "https://github.com/o/api/pull/1", base: "main", branch: "b", head: "3f2c9a1b7d4e5f60718293a4b5c6d7e8f9012345" }];
render();

const settle = async () => {
  for (let n = 0; n < 6; n += 1) await new Promise((done) => setTimeout(done, 5));
  render();
  for (let n = 0; n < 4; n += 1) await new Promise((done) => setTimeout(done, 5));
};
const pane = () => document.querySelector('.art.sp[data-name="work"] .sp-pane[data-surface="pr"]');
const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const thread = (id) => pane().querySelector(`.tt[data-thread="${id}"]`);

await settle();
panel.openPrTab("work", KEY);
await settle();
click(pane().querySelector('[data-act="pr-tab"][data-tab="code"]'));
await settle();
await settle();

const lineNumber = (path, side, n) => pane().querySelector(`.tp-lnum[data-path="${path}"][data-side="${side}"][data-line="${n}"]`);
const bar = () => document.querySelector('.art.sp[data-name="work"] .tp-barhost');

test("a click on a line number opens a review comment box under it, and Add keeps it as a draft", async () => {
  localStorage.removeItem("hive.review.drafts");
  click(lineNumber("src/classes/classes.service.ts", "RIGHT", 47));
  await settle();
  const box = pane().querySelector(".dr-text");
  assert.ok(box, "the draft box opens");
  assert.equal(document.activeElement, box);
  box.value = "Falta teste para turma sem aluno: o total tem que vir zero.";
  box.dispatchEvent(new Event("input", { bubbles: true }));
  click(pane().querySelector('[data-act="pr-draft-save"]'));
  await settle();
  const draft = pane().querySelector(".tt-draft");
  assert.match(draft.textContent, /you\s*draft\s*on line 47/);
  assert.match(draft.textContent, /turma sem aluno/);
  assert.match(bar().textContent, /Send review\s*1 draft/);
});

test("a draft can be edited and deleted before it goes", async () => {
  click(pane().querySelector('[data-act="pr-draft-edit"]'));
  await settle();
  const box = pane().querySelector(".dr-text");
  assert.equal(box.value, "Falta teste para turma sem aluno: o total tem que vir zero.");
  box.value = "Falta teste para turma sem aluno.";
  box.dispatchEvent(new Event("input", { bubbles: true }));
  click(pane().querySelector('[data-act="pr-draft-save"]'));
  await settle();
  assert.match(pane().querySelector(".tt-draft").textContent, /Falta teste para turma sem aluno\./);
  click(lineNumber("src/classes/classes.service.ts", "RIGHT", 46));
  await settle();
  const second = pane().querySelector(".dr-text");
  second.value = "Isso vira um GROUP BY?";
  second.dispatchEvent(new Event("input", { bubbles: true }));
  click(pane().querySelector('[data-act="pr-draft-save"]'));
  await settle();
  assert.match(bar().textContent, /2 drafts/);
  click(pane().querySelectorAll('[data-act="pr-draft-drop"]')[0]);
  await settle();
  assert.match(bar().textContent, /1 draft/);
});

test("Send review sends every draft as one review on the commit on screen, and the drafts go away", async () => {
  click(bar().querySelector('[data-act="pr-review-menu"]'));
  await settle();
  assert.deepEqual([...bar().querySelectorAll('[data-act="pr-review-send"][data-event]')].slice(1).map((one) => one.textContent.trim()), ["Comment", "Approve", "Request changes"]);
  click(bar().querySelector('.tp-menu [data-event="changes"]'));
  await settle();
  const sent = asked.findLast((one) => one.url === "/api/prs/review");
  assert.equal(sent.body.action, "changes");
  assert.equal(sent.body.head, "3f2c9a1b7d4e5f60718293a4b5c6d7e8f9012345");
  assert.equal(sent.body.comments.length, 1);
  assert.deepEqual(Object.keys(sent.body.comments[0]).sort(), ["body", "line", "path", "side"]);
  assert.equal(pane().querySelector(".tt-draft"), null);
  assert.equal(bar().querySelector('[data-act="pr-review-send"]'), null);
  assert.equal(localStorage.getItem("hive.review.drafts"), "{}");
});
