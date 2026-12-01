import { after, test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

const answered = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const realFetch = globalThis.fetch;
const FILES = {
  "o/api#1": [
    { path: "src/classes/classes.controller.ts", added: 18, removed: 2, lines: [{ t: "added", d: 1, h: "a" }] },
    { path: "package-lock.json", added: 2, removed: 2, noise: true, lines: [] },
    { path: "src/classes/classes.service.ts", added: 64, removed: 7, lines: [{ t: "removed", a: 40, h: "old" }, { t: "added", d: 40, h: "new" }] },
    { path: "src/enrollments/index.ts", added: 1, removed: 0, lines: [] },
    { path: "src/classes/index.ts", added: 3, removed: 0, lines: [] }
  ],
  "o/web#2": [{ path: "app/page.tsx", added: 9, removed: 1, lines: [] }]
};
globalThis.fetch = (url) => {
  const said = String(url);
  if (said.startsWith("/api/prs/diff?")) return Promise.resolve(answered({ files: FILES[new URLSearchParams(said.split("?")[1]).get("key")] || [] }));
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
const thread = await app("thread");

bootSolid();

const seat = (name) => ({ name, where: "local", kind: "chat", structured: true, model: "Opus 5.5", state: "done", title: name, agent: "claude", cwd: `/tmp/${name}`, trees: [] });
const pull = (key, repo, number, files, over = {}) => ({ session: "work", key, repo, number, files, title: `PR ${number}`, state: "open", ci: "passed", url: `https://github.com/${repo}/pull/${number}`, base: "main", branch: "b", ...over });

function lay(prs) {
  for (const key of Object.keys(seen)) delete seen[key];
  st.LIMIT = 4;
  st.data = { sessions: [seat("work")], spawning: [], archived: [], pod: { up: false, name: "" } };
  st.spaces = [{ id: "w0", name: "" }];
  st.space = "w0";
  st.blocks = [{ id: "b0", ws: "w0", label: "", manual: true, keys: ["work"] }];
  st.block = 0;
  st.focus = 0;
  st.open = "work";
  st.seatsKnown = true;
  st.prs = prs;
  render();
}

const settle = async () => {
  for (let n = 0; n < 6; n += 1) await new Promise((done) => setTimeout(done, 5));
  render();
  for (let n = 0; n < 4; n += 1) await new Promise((done) => setTimeout(done, 5));
};
const pane = () => document.querySelector('.art.sp[data-name="work"] .sp-pane[data-surface="pr"]');
const tabs = () => [...document.querySelectorAll('.art.sp[data-name="work"] .sp-tab')].map((one) => one.dataset.tab);
const click = (el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
const press = (code, shift = false) => {
  const ev = new KeyboardEvent("keydown", { key: code === "ArrowDown" || code === "ArrowUp" ? code : code === "KeyV" ? (shift ? "V" : "v") : code === "BracketLeft" ? "[" : "]", code, shiftKey: shift, bubbles: true, cancelable: true });
  document.activeElement.dispatchEvent(ev);
  return ev;
};
const queue = () => [...pane().querySelectorAll(".tp-qi")].map((row) => `${row.classList.contains("here") ? ">" : " "}${row.classList.contains("seen") ? "✓" : "·"} ${row.querySelector(".tp-qn").textContent}`);
const open = () => pane().querySelector(".tp-ofpath").getAttribute("title");

async function codeTabOf(prs) {
  lay(prs);
  panel.openPrTab("work", prs[0].key);
  await settle();
  click(pane().querySelector('[data-act="pr-tab"][data-tab="code"]'));
  await settle();
}

test("the code tab is a queue of files with what was seen, and the first file still to read is open", async () => {
  await codeTabOf([pull("o/api#1", "o/api", 1, 5)]);
  assert.deepEqual(queue(), [
    ">· classes.controller.ts",
    " · package-lock.json",
    " · classes.service.ts",
    " · enrollments/index.ts",
    " · classes/index.ts"
  ], "two files with the same name show the folder they live in");
  assert.equal(open(), "src/classes/classes.controller.ts");
  assert.equal(pane().querySelector(".tp-qhead").textContent.trim(), "0 of 5 seen");
  assert.match(pane().querySelector('[data-act="pr-seen"]').textContent, /Seen, next\s*V/);
  assert.equal(pane().querySelector(".tp-prs"), null, "a chat with one PR has nothing to switch to");
});

test("V marks the open file and opens the next one to read, skipping noise; ⇧V walks back and unmarks", async () => {
  await codeTabOf([pull("o/api#1", "o/api", 1, 5)]);
  pane().querySelector(".tp-qi.here").focus();
  assert.equal(press("KeyV").defaultPrevented, true);
  assert.equal(open(), "src/classes/classes.service.ts", "the lockfile is noise and waits for the end");
  assert.deepEqual(seen["o/api#1"], ["src/classes/classes.controller.ts"]);
  assert.ok(pane().contains(document.activeElement), "the focus stays in the panel, so the next V still lands");
  press("KeyV");
  press("KeyV");
  press("KeyV");
  assert.equal(open(), "package-lock.json");
  press("KeyV");
  assert.equal(pane().querySelector(".tp-qhead").textContent.trim(), "5 of 5 seen");
  assert.match(pane().querySelector('[data-act="pr-seen"]').textContent, /Unmark/);
  press("KeyV", true);
  assert.equal(open(), "package-lock.json");
  assert.equal(pane().querySelector(".tp-qhead").textContent.trim(), "4 of 5 seen");
  press("ArrowUp");
  press("ArrowUp");
  assert.equal(open(), "src/classes/classes.controller.ts", "the arrows stop at the first file");
  for (let n = 0; n < 6; n += 1) press("ArrowDown");
  assert.equal(open(), "src/classes/index.ts", "and at the last one");
});

test("a click on a file opens it and the button marks it seen like V", async () => {
  await codeTabOf([pull("o/api#1", "o/api", 1, 5)]);
  click(pane().querySelectorAll(".tp-qi")[2]);
  await settle();
  assert.equal(open(), "src/classes/classes.service.ts");
  click(pane().querySelector('[data-act="pr-seen"]'));
  await settle();
  assert.deepEqual(seen["o/api#1"], ["src/classes/classes.service.ts"]);
  assert.equal(open(), "src/classes/classes.controller.ts");
});

test("the marks are the same ones the PR window keeps", async () => {
  await codeTabOf([pull("o/api#1", "o/api", 1, 5)]);
  pane().querySelector(".tp-qi.here").focus();
  press("KeyV");
  assert.equal(thread.wasSeen("o/api#1", "src/classes/classes.controller.ts"), true);
  assert.equal(thread.seen, seen);
});

test("the chat's PRs sit on top with what was seen of each, and a click or [ ] switches without leaving the code", async () => {
  await codeTabOf([pull("o/api#1", "o/api", 1, 5), pull("o/web#2", "o/web", 2, 1), pull("o/infra#3", "o/infra", 3, 2, { state: "merged" })]);
  seen["o/infra#3"] = ["a", "b"];
  pane().querySelector(".tp-qi.here").focus();
  press("KeyV");
  const wasOn = open();
  const chips = () => [...pane().querySelectorAll(".tp-prc")].map((one) => `${one.classList.contains("on") ? ">" : " "}${[...one.querySelectorAll(":scope > span")].map((part) => part.textContent).join(" ")}`);
  assert.deepEqual(chips(), [">api #1 1/5", " web #2 0/1", " infra #3 2/2"]);
  assert.ok(pane().querySelector('.tp-prc[data-pr="o/infra#3"]').classList.contains("done"));
  assert.equal(press("BracketRight").defaultPrevented, true);
  await settle();
  assert.deepEqual(tabs(), ["pr:o/web#2"], "the tab follows the PR instead of piling up a tab per PR");
  assert.equal(open(), "app/page.tsx", "still on the code tab");
  assert.ok(pane().contains(document.activeElement));
  press("BracketLeft");
  await settle();
  press("BracketLeft");
  await settle();
  assert.deepEqual(tabs(), ["pr:o/infra#3"], "[ wraps around to the last PR");
  click(pane().querySelector('.tp-prc[data-pr="o/api#1"]'));
  await settle();
  assert.deepEqual(tabs(), ["pr:o/api#1"]);
  assert.equal(open(), wasOn, "each PR keeps the file you were on");
});

test("outside the code tab V does nothing and the brackets still switch PRs", async () => {
  lay([pull("o/api#1", "o/api", 1, 5), pull("o/web#2", "o/web", 2, 1)]);
  panel.openPrTab("work", "o/api#1");
  await settle();
  click(pane().querySelector('[data-act="pr-tab"][data-tab="summary"]'));
  await settle();
  pane().querySelector(".tp-main").focus();
  assert.equal(press("KeyV").defaultPrevented, false);
  press("BracketRight");
  await settle();
  assert.deepEqual(tabs(), ["pr:o/web#2"]);
  assert.equal(pane().querySelector('[data-act="pr-tab"].on').dataset.tab, "summary");
});
