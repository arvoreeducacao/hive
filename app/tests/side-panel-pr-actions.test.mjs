import { after, test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

const answered = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
const realFetch = globalThis.fetch;
const KEY = "o/api#1";
const asked = [];
let listed = [];
globalThis.fetch = (url, init) => {
  const said = String(url);
  const body = init?.body ? JSON.parse(init.body) : null;
  asked.push({ url: said, body });
  if (said === "/api/prs/tool" && body.tool === "pull_request_read") return Promise.resolve(answered({ ok: true, result: { behindBy: 3 } }));
  if (said === "/api/prs/tool" && body.tool === "pull_request_respond" && body.args.body === "falha") return Promise.resolve(answered({ error: "GitHub is down" }, 400));
  if (said === "/api/prs/tool") return Promise.resolve(answered({ ok: true, result: { repository: "o/api", number: 1 } }));
  if (said.startsWith("/api/prs/labels?")) return Promise.resolve(answered({ labels: [{ name: "backend", color: "1d76db" }, { name: "feature", color: "0e8a16" }, { name: "bug", color: "d73a4a" }] }));
  if (said.startsWith("/api/prs/reviewers?")) return Promise.resolve(answered({ reviewers: [{ name: "marina-lima" }, { name: "pedro-alves" }] }));
  if (said === "/api/prs/update-branch") return Promise.resolve(answered({ ok: true }));
  if (said === "/api/prs/revert") return Promise.resolve(answered({ ok: true, key: "o/api#9", url: "https://github.com/o/api/pull/9" }));
  if (said === "/api/prs/link") return Promise.resolve(answered({ ok: true }));
  if (said.startsWith("/api/prs")) return Promise.resolve(answered({ prs: listed }));
  return Promise.resolve(answered({ ok: true, sessions: [], prs: [] }));
};
window.hiveLink = { open: () => ({ send() {}, close() {} }) };
after(() => { globalThis.fetch = realFetch; });

const st = await state();
const { $ } = await app("core");
const { bootSolid } = await app("shared");
const { render } = await app("arrange");
await app("hold-numbers");
const panel = await app("side-panel");
await app("chat-bar");

bootSolid();

const seat = (name) => ({ name, where: "local", kind: "chat", structured: true, model: "Opus 5.5", state: "done", title: name, agent: "claude", cwd: `/tmp/${name}`, trees: [] });
const pull = (over = {}) => ({ session: "work", key: KEY, repo: "o/api", number: 1, files: 2, title: "feat: classes", body: "O que muda", state: "open", ci: "passed", url: "https://github.com/o/api/pull/1", base: "main", branch: "b", labels: [{ name: "backend", color: "1d76db" }], reviewers: ["marina-lima"], ...over });
st.LIMIT = 4;
st.data = { sessions: [seat("work")], spawning: [], archived: [], pod: { up: false, name: "" } };
st.spaces = [{ id: "w0", name: "" }];
st.space = "w0";
st.blocks = [{ id: "b0", ws: "w0", label: "", manual: true, keys: ["work"] }];
st.block = 0;
st.focus = 0;
st.open = "work";
st.seatsKnown = true;
st.prs = [pull()];
listed = st.prs;
render();

const settle = async () => {
  for (let n = 0; n < 6; n += 1) await new Promise((done) => setTimeout(done, 5));
  render();
  for (let n = 0; n < 4; n += 1) await new Promise((done) => setTimeout(done, 5));
};
const pane = () => document.querySelector('.art.sp[data-name="work"] .sp-pane[data-surface="pr"]');
const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const act = (name) => pane().querySelector(`[data-act="${name}"]`);
const words = (button) => (button.children.length ? [...button.children].map((one) => one.textContent.trim()).join(" ") : button.textContent.trim());
const menu = async () => { if (!pane().querySelector(".tp-menu")) click(act("pr-menu")); await settle(); return [...pane().querySelectorAll(".tp-menu button")].map(words); };
const confirmYes = async () => { await settle(); assert.ok($("confirm").classList.contains("on"), "a write to GitHub asks first"); click($("c-yes")); await settle(); };
const toolCall = (tool) => asked.findLast((one) => one.url === "/api/prs/tool" && one.body.tool === tool);

await settle();
panel.openPrTab("work", KEY);
await settle();

test("the ⋯ menu of an open PR has the actions, with how far behind the branch is", async () => {
  const items = await menu();
  assert.deepEqual(items.slice(0, 4), ["edit title and description", "convert to draft", "update the branch 3 behind ›", "close the PR…"]);
  assert.equal(toolCall("pull_request_read").body.name, "work", "it asks as the chat the panel belongs to");
});

test("converting to draft asks first and then goes through the agent's PR tool", async () => {
  click(act("pr-draft"));
  await confirmYes();
  assert.deepEqual(toolCall("pull_request_update").body, { name: "work", tool: "pull_request_update", args: { repository: "o/api", number: 1, ready: false } });
});

test("updating the branch picks merge or rebase, asks first, and runs the update", async () => {
  await menu();
  click(act("pr-update-menu"));
  await settle();
  click(act("pr-update-rebase"));
  await confirmYes();
  assert.deepEqual(asked.findLast((one) => one.url === "/api/prs/update-branch").body, { key: KEY, rebase: true });
});

test("editing title and description saves on GitHub with the explicit button", async () => {
  await menu();
  click(act("pr-edit"));
  await settle();
  const title = pane().querySelector(".tp-etitle");
  assert.equal(title.value, "feat: classes");
  title.value = "feat(classes): list classes with student count";
  title.dispatchEvent(new Event("input", { bubbles: true }));
  click(act("pr-edit-save"));
  await settle();
  assert.deepEqual(toolCall("pull_request_update").body.args, { repository: "o/api", number: 1, title: "feat(classes): list classes with student count", body: "O que muda" });
  assert.equal(pane().querySelector(".tp-etitle"), null, "the form closes once saved");
});

test("closing takes an optional reason that goes as a comment", async () => {
  await menu();
  click(act("pr-close-pr"));
  await settle();
  const why = pane().querySelector(".tp-eclose");
  why.value = "Fica para o próximo ciclo.";
  why.dispatchEvent(new Event("input", { bubbles: true }));
  click(act("pr-close-confirm"));
  await settle();
  const calls = asked.filter((one) => one.url === "/api/prs/tool").slice(-2).map((one) => [one.body.tool, one.body.args]);
  assert.deepEqual(calls, [["pull_request_update", { repository: "o/api", number: 1, state: "closed" }], ["pull_request_respond", { repository: "o/api", number: 1, body: "Fica para o próximo ciclo." }]]);
});

test("labels are picked from the repository's own and applied as one change", async () => {
  click(pane().querySelector('[data-act="pr-picker-open"][data-kind="labels"]'));
  await settle();
  const options = () => [...pane().querySelectorAll(".tp-opt")].map((one) => `${one.classList.contains("on") ? "x" : " "} ${one.textContent.trim()}`);
  assert.deepEqual(options(), ["x backend", "  feature", "  bug"]);
  assert.ok(act("pr-picker-apply").disabled, "nothing changed, nothing to apply");
  click(pane().querySelector('[data-act="pr-pick-option"][data-name="feature"]'));
  click(pane().querySelector('[data-act="pr-pick-option"][data-name="backend"]'));
  await settle();
  click(act("pr-picker-apply"));
  await settle();
  assert.deepEqual(toolCall("pull_request_update").body.args, { repository: "o/api", number: 1, addLabels: ["feature"], removeLabels: ["backend"] });
});

test("asking for a review adds the people picked, and the ones already asked stay asked", async () => {
  click(pane().querySelector('[data-act="pr-picker-open"][data-kind="reviewers"]'));
  await settle();
  const marina = pane().querySelector('[data-act="pr-pick-option"][data-name="marina-lima"]');
  assert.equal(marina.getAttribute("aria-disabled"), "true");
  click(marina);
  await settle();
  assert.equal(pane().querySelector('[data-act="pr-pick-option"][data-name="marina-lima"]').getAttribute("aria-checked"), "true", "an asked reviewer cannot be dropped from here");
  const query = pane().querySelector(".tp-pquery");
  query.focus();
  query.value = "ped";
  query.dispatchEvent(new Event("input", { bubbles: true }));
  await settle();
  assert.ok(document.activeElement === query, "typing in the filter keeps the caret in it");
  assert.deepEqual([...pane().querySelectorAll(".tp-opt")].filter((one) => !one.hidden).map((one) => one.dataset.name), ["pedro-alves"]);
  click(pane().querySelector('[data-act="pr-pick-option"][data-name="pedro-alves"]'));
  await settle();
  click(act("pr-picker-apply"));
  await settle();
  assert.deepEqual(toolCall("pull_request_update").body.args, { repository: "o/api", number: 1, requestReviewers: ["pedro-alves"] });
});

test("a merged PR offers a revert PR, which opens linked to the chat", async () => {
  st.prs = [pull({ state: "merged" })];
  listed = st.prs;
  render();
  await settle();
  const items = await menu();
  assert.equal(items[0], "open a revert PR");
  click(act("pr-revert"));
  await confirmYes();
  assert.deepEqual(asked.findLast((one) => one.url === "/api/prs/revert").body, { key: KEY });
  assert.deepEqual(asked.findLast((one) => one.url === "/api/prs/link").body, { name: "work", url: "o/api#9" });
});

test("a draft offers ready, and a closed PR offers reopen", async () => {
  st.prs = [pull({ state: "draft" })];
  listed = st.prs;
  render();
  await settle();
  assert.ok((await menu()).includes("mark as ready for review"));
  st.prs = [pull({ state: "closed" })];
  listed = st.prs;
  render();
  await settle();
  const items = await menu();
  assert.ok(items.includes("reopen the PR"));
  assert.ok(!items.includes("close the PR…"));
});

test("when the reason does not go as a comment after closing, the panel says so", async () => {
  st.prs = [pull()];
  listed = st.prs;
  render();
  await settle();
  await menu();
  click(act("pr-close-pr"));
  await settle();
  const why = pane().querySelector(".tp-eclose");
  why.value = "falha";
  why.dispatchEvent(new Event("input", { bubbles: true }));
  click(act("pr-close-confirm"));
  await settle();
  assert.match(pane().querySelector(".tp-trouble").textContent, /the reason did not go as a comment: GitHub is down/);
});
