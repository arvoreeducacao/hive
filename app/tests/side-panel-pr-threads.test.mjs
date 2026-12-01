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
let viewedFails = false;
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
  if (said === "/api/prs/viewed") return Promise.resolve(viewedFails ? answered({ error: "GitHub is not answering" }, 502) : answered({ ok: true, state: body.viewed ? "VIEWED" : "UNVIEWED" }));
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
st.prs = [{ session: "work", key: KEY, repo: "o/api", number: 1, files: 2, title: "PR 1", state: "open", ci: "passed", url: "https://github.com/o/api/pull/1", base: "main", branch: "b" }];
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

test("review conversations sit under their lines, resolved ones folded and outdated ones on top", () => {
  const open = pane().querySelector(".tp-fv, .tp-of");
  assert.ok(open, "the open file is painted");
  const t1 = thread("T1");
  assert.ok(t1, "the open conversation is on the page");
  assert.match(t1.closest(".tp-threads").previousElementSibling.textContent, /countStudents/, "it sits right under line 46");
  assert.match(t1.textContent, /marina-lima/);
  assert.ok(thread("T2").classList.contains("tt-folded"), "a resolved conversation folds to one line");
  assert.match(thread("T4").textContent, /older version/);
  assert.equal(pane().querySelector(".tp-threads").nextElementSibling.classList.contains("tp-ln"), true, "the outdated one comes before the first line");
});

test("the queue counts open conversations per file and GitHub's Viewed marks come in", () => {
  const rows = [...pane().querySelectorAll(".tp-qi")];
  const service = rows.find((row) => row.dataset.path === "src/classes/classes.service.ts");
  const controller = rows.find((row) => row.dataset.path === "src/classes/classes.controller.ts");
  assert.match(service.querySelector(".tp-qt").textContent, /2/);
  assert.ok(controller.classList.contains("seen"), "viewed on github.com reads as seen here");
  assert.deepEqual(seen[KEY], ["src/classes/classes.controller.ts"]);
});

test("a reply goes to GitHub and lands in the conversation", async () => {
  const box = thread("T1").querySelector(".tt-text");
  box.value = "Feito, agora é um GROUP BY.";
  box.dispatchEvent(new Event("input", { bubbles: true }));
  click(thread("T1").querySelector('[data-act="pr-thread-reply"]'));
  await settle();
  const sent = asked.find((one) => one.url === "/api/prs/review-threads/reply");
  assert.deepEqual(sent.body, { key: KEY, thread: "T1", body: "Feito, agora é um GROUP BY." });
  assert.match(thread("T1").textContent, /Feito, agora é um GROUP BY\./);
  assert.equal(thread("T1").querySelector(".tt-text").value, "");
});

test("resolving folds the conversation, and a folded one opens on a click and can be reopened", async () => {
  click(thread("T1").querySelector('[data-act="pr-thread-resolve"]'));
  await settle();
  assert.deepEqual(asked.findLast((one) => one.url === "/api/prs/review-threads/resolve").body, { key: KEY, thread: "T1", resolved: true });
  assert.ok(thread("T1").classList.contains("tt-folded"));
  click(thread("T2").querySelector('[data-act="pr-thread-open"]'));
  await settle();
  const reopen = thread("T2").querySelector('[data-act="pr-thread-resolve"][data-resolved="false"]');
  assert.ok(reopen);
  click(reopen);
  await settle();
  assert.equal(thread("T2").classList.contains("tt-folded"), false);
});

test("a reaction toggles on the comment, and the picker offers GitHub's reactions", async () => {
  click(thread("T2").querySelector('[data-act="pr-react-pick"]'));
  await settle();
  assert.equal(thread("T2").querySelectorAll(".tt-picker button").length, 8);
  click(thread("T2").querySelector(".tt-picker button"));
  await settle();
  const sent = asked.findLast((one) => one.url === "/api/prs/reactions");
  assert.equal(sent.body.subject, "C2");
  assert.equal(sent.body.on, true);
});

test("marking a file seen marks it Viewed on GitHub too", async () => {
  pane().querySelector(".tp-qi.here").focus();
  click(pane().querySelector('[data-act="pr-seen"]'));
  await settle();
  const sent = asked.findLast((one) => one.url === "/api/prs/viewed");
  assert.deepEqual(sent.body, { key: KEY, path: "src/classes/classes.service.ts", viewed: true });
});

test("a Viewed mark GitHub did not take goes again with the next mark", async () => {
  const seenFlips = () => asked.filter((one) => one.url === "/api/prs/viewed").map((one) => `${one.body.path}:${one.body.viewed}`);
  const before = seenFlips().length;
  const service = "src/classes/classes.service.ts";
  const controller = "src/classes/classes.controller.ts";
  viewedFails = true;
  click(pane().querySelector(`[data-act="pr-pick"][data-path="${service}"]`));
  await settle();
  click(pane().querySelector('[data-act="pr-seen"]'));
  await settle();
  const failed = seenFlips().slice(before);
  assert.equal(failed.length, 1);
  viewedFails = false;
  click(pane().querySelector(`[data-act="pr-pick"][data-path="${controller}"]`));
  await settle();
  click(pane().querySelector('[data-act="pr-seen"]'));
  await settle();
  const sent = seenFlips().slice(before + 1);
  assert.equal(sent.length, 2, JSON.stringify(sent));
  assert.ok(sent.includes(failed[0]), "the failed mark went again");
  assert.ok(sent.some((one) => one.startsWith(`${controller}:`)));
});

test("the open conversations go to the chat as one message", async () => {
  const typed = [];
  const e = structPool.get("work");
  e.type = (text) => typed.push(text);
  e.ws = { readyState: 1 };
  click(pane().querySelector('[data-act="pr-send-threads"]'));
  await settle();
  assert.equal(typed.length, 1);
  assert.match(typed[0], /src\/classes\/classes\.controller\.ts:12\n  marina-lima: Por que tirar o list\(\)\?/);
  assert.doesNotMatch(typed[0], /GROUP BY/, "the conversation resolved above stays out");
});
