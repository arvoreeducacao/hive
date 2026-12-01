import { after, test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

const answered = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const realFetch = globalThis.fetch;
const LINES = [
  { kind: "ctx", old: 56, new: 56, text: "  }" },
  { kind: "add", old: 0, new: 57, text: "  async countByClass(ids: number[]) {" },
  { kind: "add", old: 0, new: 58, text: "    const rows = await this.db" },
  { kind: "add", old: 0, new: 59, text: "      .from(enrollments)" },
  { kind: "del", old: 57, new: 0, text: "  async count() {" }
];
globalThis.fetch = (url) => {
  const said = String(url);
  if (said.startsWith("/api/changes?")) return Promise.resolve(answered({ state: "ok", branch: "bia/turmas", files: [{ path: "src/enrollments/enrollments.repository.ts", status: "M", added: 3, removed: 1 }] }));
  if (said.startsWith("/api/changes/diff?")) return Promise.resolve(answered({ state: "ok", hunks: [{ head: "@@ -56,2 +56,4 @@", context: "", lines: LINES }] }));
  return Promise.resolve(answered({ sessions: [], ok: true }));
};
window.hiveLink = { open: () => ({ send() {}, close() {} }) };
after(() => { globalThis.fetch = realFetch; });

const st = await state();
const { IS_MAC } = await app("core");
const { bootSolid } = await app("shared");
const { render } = await app("arrange");
await app("hold-numbers");
const panel = await app("side-panel");
await app("side-panel-diff");
await app("chat-bar");
const { structPool } = await app("seat-pool");
const { withQuotes } = await app("chat-stretches");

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
st.prs = [];
render();


const settle = async () => {
  for (let n = 0; n < 6; n += 1) await new Promise((done) => setTimeout(done, 5));
  render();
  for (let n = 0; n < 4; n += 1) await new Promise((done) => setTimeout(done, 5));
};
const node = () => document.querySelector('.art.sp[data-name="work"]');
const lineNumber = (row) => node().querySelectorAll(".dl:not(.dl-hunk)")[row].querySelectorAll(".dn-pick")[1];
const click = (el, shift = false) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: shift }));
const type = (text) => {
  const box = node().querySelector(".dnote-text");
  box.value = text;
  box.dispatchEvent(new Event("input", { bubbles: true }));
  return box;
};
const press = (el, key, mod = false) => el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, metaKey: mod && IS_MAC, ctrlKey: mod && !IS_MAC }));

await settle();
const chat = structPool.get("work");
const tray = chat.host.querySelector(".sv-attach");
panel.toggleSidePanel("work");
await settle();
panel.openSurface("work", "diff");
await settle();

test("a click on a line number opens the comment box under that line, with the line it is about", async () => {
  click(lineNumber(2));
  await settle();
  const box = node().querySelector(".dnote");
  assert.ok(box, "the comment box opens");
  assert.match(box.querySelector(".dnote-head").textContent, /Comment for the chat\s*line 58/);
  assert.ok(box.previousElementSibling.classList.contains("picked"), "the box sits right under the picked line");
  assert.equal(document.activeElement, box.querySelector(".dnote-text"), "the caret lands in the box");
});

test("shift-click takes more lines, and the comment goes to the composer as a chip with the file, the lines and the code", async () => {
  click(lineNumber(3), true);
  await settle();
  assert.equal(node().querySelectorAll(".dl.picked").length, 2);
  assert.match(node().querySelector(".dnote-head").textContent, /lines 58 to 59/);
  type("conta aluno inativo também?");
  await settle();
  assert.equal(node().querySelector(".dnote-text").value, "conta aluno inativo também?", "a repaint keeps what was typed");
  click(node().querySelector('[data-act="diff-note-save"]'));
  await settle();
  assert.equal(node().querySelector(".dnote"), null, "the box closes once the comment is kept");
  const [quote] = chat.quotes.pinned();
  assert.equal(quote.kind, "diff comment");
  assert.equal(quote.comment, "conta aluno inativo também?");
  assert.equal(quote.said, "src/enrollments/enrollments.repository.ts:58-59\n+    const rows = await this.db\n+      .from(enrollments)");
  assert.equal(tray.querySelector(".att.quote .qt").textContent, "enrollments.repository.ts:58-59");
  assert.match(node().querySelector(".df-notes").textContent, /1/);
  const sent = withQuotes(chat.quotes.all(), "olha esses pontos antes de seguir");
  assert.match(sent, /^> src\/enrollments\/enrollments\.repository\.ts:58-59\n> \+    const rows = await this\.db\n> \+      \.from\(enrollments\)\n\nconta aluno inativo também\?\n\nolha esses pontos antes de seguir$/);
});

test("Esc drops the box, and the chord keeps a comment on a removed line by its old number", async () => {
  click(lineNumber(1));
  await settle();
  press(type("rascunho"), "Escape");
  await settle();
  assert.equal(node().querySelector(".dnote"), null);
  assert.equal(chat.quotes.count(), 1);
  click(node().querySelectorAll(".dl:not(.dl-hunk)")[4].querySelector(".dn-pick"));
  await settle();
  press(type("por que sumiu?"), "Enter", true);
  await settle();
  assert.equal(chat.quotes.count(), 2);
  assert.match(chat.quotes.pinned()[1].said, /^src\/enrollments\/enrollments\.repository\.ts:57 \(removed lines of the old file\)\n-  async count\(\) \{$/);
  assert.equal(tray.querySelectorAll(".att.quote .qt")[1].textContent, "enrollments.repository.ts:57");
  assert.match(node().querySelector(".df-notes").textContent, /2/);
});

test("a second click on the only picked line lets go of it, and an empty comment keeps nothing", async () => {
  click(lineNumber(0));
  await settle();
  click(lineNumber(0));
  await settle();
  assert.equal(node().querySelector(".dnote"), null);
  click(lineNumber(0));
  await settle();
  click(node().querySelector('[data-act="diff-note-save"]'));
  await settle();
  assert.ok(node().querySelector(".dnote"), "nothing typed, nothing kept");
  assert.equal(chat.quotes.count(), 2);
});

test("a pick that mixes new and removed lines says both numberings apart", async () => {
  click(lineNumber(3));
  await settle();
  click(node().querySelectorAll(".dl:not(.dl-hunk)")[4].querySelector(".dn-pick"), true);
  await settle();
  assert.match(node().querySelector(".dnote-head").textContent, /line 59 · removed line 57/);
  press(type("e isso?"), "Enter", true);
  await settle();
  assert.match(chat.quotes.pinned().at(-1).said, /^src\/enrollments\/enrollments\.repository\.ts:59 \(and removed lines 57 of the old file\)\n\+      \.from\(enrollments\)\n-  async count\(\) \{$/);
});

test("the pick follows its lines when the diff moves, and lets go with a warning when they change", async () => {
  click(lineNumber(2));
  await settle();
  LINES.unshift({ kind: "add", old: 0, new: 55, text: "  // new line above" });
  for (const line of LINES.slice(1)) if (line.new) line.new += 1;
  panel.openSurface("work", "diff");
  node().querySelector('[data-act="diff-refresh"]').click();
  await settle();
  await settle();
  const picked = [...node().querySelectorAll(".dl.picked")].map((one) => one.querySelector(".dt").textContent.trim());
  assert.deepEqual(picked, ["+    const rows = await this.db"], "the same line stays picked after a row came in above it");
  LINES.splice(0, LINES.length, { kind: "add", old: 0, new: 56, text: "  totally different" });
  node().querySelector('[data-act="diff-refresh"]').click();
  await settle();
  await settle();
  assert.equal(node().querySelector(".dnote"), null);
  assert.match(node().querySelector(".dnote-lost").textContent, /changed while you wrote/);
});

test("the chip shows the file and lines even when the path has a parenthesis", async () => {
  const { diffCommentLabel } = await app("diff-comment");
  assert.equal(diffCommentLabel("app/(group)/page (old).tsx:12-14\n+ x"), "page (old).tsx:12-14");
  assert.equal(diffCommentLabel("src/a (b).ts:7 (and removed lines 6 of the old file)\n- y"), "a (b).ts:7");
  assert.equal(diffCommentLabel("src/a.ts:7 (removed lines of the old file)\n- y"), "a.ts:7");
});
