import { after, test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const realFetch = globalThis.fetch;
const asked = [];
const started = { ok: true, work: "w1", state: "working", phase: "branch" };
const opened = { ok: true, work: "w1", state: "done", phase: "chat", id: "n7", name: "pr-frontend-3121", settled: false };
let answer = started;
let progress = [opened];
globalThis.fetch = async (url, init) => {
  asked.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null });
  if (String(url) === "/api/prs/work") return { ok: true, json: async () => answer };
  if (String(url) === "/api/prs/work?id=w1") return { ok: true, json: async () => (progress.length > 1 ? progress.shift() : progress[0]) };
  return { ok: true, json: async () => ({ ok: true, sessions: [], prs: [] }) };
};
window.hiveLink = { open: () => ({ send() {}, close() {} }) };
after(() => { globalThis.fetch = realFetch; });

await views();
const st = await state();
const { $ } = await app("core");
const thread = await app("thread");

const pull = (over = {}) => ({ key: "o/frontend#3121", repo: "o/frontend", number: 3121, title: "feat(panel): filter classes by grade", url: "https://github.com/o/frontend/pull/3121", state: "open", ci: "passed", mergeable: "mergeable", base: "main", branch: "pedro/filter-by-grade", author: "pedro-alves", files: 7, added: 188, removed: 34, ...over });
const settle = () => new Promise((done) => setTimeout(done, 20));
async function waitFor(check, ms = 5000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("waited too long");
    await settle();
  }
}
const actions = () => thread.prPanelActions().filter(Boolean);
const keyed = (key) => actions().find((one) => one.key === key);

function show(p) {
  st.data = { sessions: [], spawning: [], archived: [], pod: { up: false, name: "" } };
  st.spaces = [{ id: "w0", name: "" }];
  st.space = "w0";
  st.blocks = [{ id: "b0", ws: "w0", keys: [] }];
  st.block = 0;
  st.prs = [p];
  st.openPr = p.key;
  st.open = "";
}

test("someone else's open PR offers to work on it as the main button, and to explain it", () => {
  show(pull());
  const [first] = actions();
  assert.equal(first.key, "work");
  assert.equal(first.say, "Work on this PR");
  assert.equal(first.primary, true);
  assert.equal(keyed("explain").foot, true);
  assert.equal(keyed("workHere").group, "Work on this PR");
  assert.equal(keyed("conflict"), undefined, "no conflict, no conflict action");
});

test("working on the PR opens a chat in a new worktree and puts it on screen", async () => {
  show(pull());
  keyed("work").go();
  await waitFor(() => st.open === "job:n7");
  assert.deepEqual(asked.findLast((one) => one.url === "/api/prs/work").body, { key: "o/frontend#3121", intent: "work", place: "worktree" });
  assert.ok(st.blocks[0].keys.includes("job:n7"));
});

test("explaining opens a chat that knows the PR", async () => {
  show(pull());
  keyed("explain").go();
  await waitFor(() => st.open === "job:n7");
  assert.deepEqual(asked.findLast((one) => one.url === "/api/prs/work").body, { key: "o/frontend#3121", intent: "explain", place: "worktree" });
});

test("working here asks first, because it switches the hub's checkout", async () => {
  show(pull());
  const before = asked.length;
  keyed("workHere").go();
  await settle();
  assert.ok($("confirm").classList.contains("on"));
  $("c-yes").click();
  await waitFor(() => st.open === "job:n7");
  const sent = asked.slice(before).find((one) => one.url === "/api/prs/work");
  assert.deepEqual(sent.body, { key: "o/frontend#3121", intent: "work", place: "here" });
});

test("a conflicting PR shows the conflict with the way out, and it goes to a new chat", async () => {
  show(pull({ mergeable: "conflicting" }));
  const model = thread.prMidWindowModel();
  assert.equal(model.conflict.say, "Conflicts with main");
  assert.equal(model.conflict.act, "Resolve the conflict with the agent");
  keyed("conflict").go();
  await waitFor(() => st.open === "job:n7");
  assert.deepEqual(asked.findLast((one) => one.url === "/api/prs/work").body, { key: "o/frontend#3121", intent: "conflict", place: "worktree" });
});

test("when the chat does not open, the window says why", async () => {
  answer = { error: "send the PR url or owner/repo#number" };
  show(pull());
  keyed("work").go();
  await settle();
  assert.equal(thread.prMidWindowModel().trouble, "send the PR url or owner/repo#number");
  show(pull({ key: "o/frontend#3122", number: 3122 }));
  assert.equal(thread.prMidWindowModel().trouble, "");
  answer = started;
});

test("the button says the branch is coming down, then the chat is opening, and a failed fetch gives the button back with git's reason", async () => {
  const failure = "git could not fetch the PR from origin: fatal: unable to access origin";
  progress = [{ ...started, phase: "chat" }, { ok: false, work: "w1", state: "failed", phase: "branch", error: failure, failedWith: 502 }];
  show(pull());
  keyed("work").go();
  await settle();
  assert.equal(keyed("work").say, "Fetching the branch…");
  await waitFor(() => keyed("work").say === "Opening the chat…");
  await waitFor(() => thread.prMidWindowModel().trouble === failure);
  assert.equal(keyed("work").say, "Work on this PR");
  assert.equal(st.open, "");
  progress = [opened];
});

test("a merged PR without a chat only opens on GitHub, and a PR with its chat keeps Review in the chat", () => {
  show(pull({ state: "merged" }));
  assert.equal(actions()[0].key, "github");
  assert.equal(keyed("work"), undefined);
  show(pull({ session: "turmas" }));
  st.blocks[0].keys.push("turmas");
  assert.notEqual(actions()[0].key, "work");
  assert.equal(keyed("explain"), undefined);
});
