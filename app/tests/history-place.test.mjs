import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { closeHistory, openHistory, searchTyped } = await app("history");

const now = Date.now();
const DAY = 86400000;
const noon = new Date(now).setHours(12, 0, 0, 0);
const HEAD = "[hive] message from seat crm (local). Answer it by name with the hive tools — or say nothing to it if it does not need an answer.";
const chat = (id, title, at, more = {}) => ({ id, where: "local", at, cwd: "/home/ana/school", title, prompt: title, ...more });
const chats = () => [
  chat("a1", "Reading report", now),
  chat("a2", `${HEAD} The filter takes two schools`, noon - DAY),
  chat("a3", "Slow login on the phone", noon - 40 * DAY, { where: "cloud" })
];

let answers = {};
const asked = [];
globalThis.fetch = async (url, init) => {
  const path = String(url).split("?")[0];
  asked.push({ path, url: String(url), body: init?.body ? JSON.parse(init.body) : null });
  const said = answers[path];
  return { json: async () => (typeof said === "function" ? said(String(url), init) : said ?? {}) };
};

const settle = async (ms = 0) => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, i ? 0 : ms)); };
const page = () => document.getElementById("history");
const names = () => [...page().querySelectorAll(".hs-row .hs-name")].map((one) => one.textContent);
const chosen = () => page().querySelector(".hs-row[aria-current] .hs-name")?.textContent;
const press = (key) => document.getElementById("hist-search").dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
const button = (said) => [...page().querySelectorAll("button")].find((one) => one.textContent === said);

async function open(more = {}) {
  answers = {
    "/api/archive": { sessions: chats() },
    "/api/archive/preview": { ok: true, messages: [{ role: "user", text: "How much did we read?", at: "" }, { role: "assistant", text: "**18 thousand** hours", at: new Date(now).toISOString() }] },
    "/api/archive/search": { found: [] },
    "/api/archive/meaning": { found: [] },
    "/api/session-sync": { engine: false },
    ...more
  };
  asked.length = 0;
  st.histSessions = [];
  openHistory();
  for (let i = 0; i < 100 && page().querySelector(".kp-wait"); i++) await settle(10);
}

before(() => { document.body.classList.add("look-cell"); document.dispatchEvent(new window.CustomEvent("hive:look")); });

after(() => { closeHistory(); document.body.classList.remove("look-cell"); document.dispatchEvent(new window.CustomEvent("hive:look")); });

test("the page lists the chats by day and opens the newest beside the list", async () => {
  await open();
  assert.deepEqual([...page().querySelectorAll(".hs-list h4")].map((one) => one.textContent).slice(0, 2), ["Today", "Yesterday"]);
  assert.equal(chosen(), "Reading report");
  assert.equal(page().querySelector(".hs-head h3").textContent, "Reading report");
  assert.equal(page().querySelector(".hs-mine p").textContent, "How much did we read?");
  assert.equal(page().querySelector(".hs-said b").textContent, "18 thousand");
  assert.equal(page().querySelector(".box"), null, "the classic window is still there");
});

const LEFT = {
  asked: [{ key: "1", title: "Count the hours", state: "done", at: now }, { key: "2", title: "Send it to Rita", state: "queued", at: now }],
  prs: [{ key: "o/school#7", repo: "o/school", number: 7, title: "feat(report): the hours by school", state: "MERGED", files: 4, url: "https://example.com/7", at: now }],
  memories: [{ id: "school/hours.md", title: "Hours come from the sessions", said: "never from the books", at: now }],
  by: "", opened: ["slow-login"]
};

const parts = () => [...page().querySelectorAll(".bs-part")].map((one) => [one.querySelector("h2").firstChild.textContent, [...one.querySelectorAll(".bs-row b")].map((title) => title.textContent)]);

test("in a wide window what the chat made, what was asked and its linked chats stand beside it", async () => {
  window.happyDOM.setViewport({ width: 1920, height: 975 });
  try {
    await open({ "/api/archive": { sessions: [...chats(), chat("a4", "The login is slow", now - 1000, { seat: "slow-login" })] }, "/api/archive/left": LEFT });
    assert.equal(page().querySelector(".bs-tabs"), null);
    assert.deepEqual(parts(), [
      ["What this chat made", ["the hours by school", "Hours come from the sessions"]],
      ["What you asked", ["Count the hours", "Send it to Rita"]],
      ["Linked chats", ["The login is slow"]]
    ]);
    assert.match(page().querySelector(".bs-row p").textContent, /^Merged · school#7 · 4 files$/);
    page().querySelector("[data-go='chat']").click();
    await settle(10);
    assert.equal(chosen(), "The login is slow");
  } finally { window.happyDOM.setViewport({ width: 1024, height: 768 }); }
});

test("in a narrow window the details are a tab, and a chat with no board lists what the person wrote", async () => {
  await open({ "/api/archive/left": { asked: [], prs: [], memories: [], by: "", opened: [] } });
  assert.equal(page().querySelector(".bs-sheet"), null);
  page().querySelector("[data-side='details']").click();
  await settle();
  assert.deepEqual(parts(), [["What you asked", ["How much did we read?"]]]);
  page().querySelector("[data-go='said']").click();
  await settle();
  assert.equal(page().querySelector("[data-side='main']").getAttribute("aria-selected"), "true");
});

test("a late answer never replaces the chat that is being read", async () => {
  await open();
  const rows = () => page().querySelectorAll(".hs-row");
  let late;
  answers["/api/archive/preview"] = () => new Promise((done) => { late = done; });
  rows()[1].click();
  await settle();
  const first = late;
  answers["/api/archive/preview"] = { ok: true, messages: [{ role: "user", text: "Which schools?", at: "" }] };
  rows()[0].click();
  await settle();
  rows()[1].click();
  await settle();
  first({ error: "boom" });
  await settle();
  assert.equal(page().querySelector(".hs-mine p")?.textContent, "Which schools?");
});

test("a chat another chat opened shows its subject, never the header of the message", async () => {
  await open();
  assert.equal(names()[1], "The filter takes two schools");
  assert.doesNotMatch(page().textContent, /\[hive\]/);
});

test("the arrows walk the list without leaving the search, and Enter resumes the chat", async () => {
  await open({ "/api/revive": { ok: false, error: "claude is not installed" } });
  press("ArrowDown");
  assert.equal(chosen(), "The filter takes two schools");
  press("ArrowUp");
  press("ArrowUp");
  assert.equal(chosen(), "Reading report");
  press("Enter");
  await settle(10);
  const sent = asked.find((one) => one.path === "/api/revive").body;
  assert.deepEqual([sent.id, sent.structured], ["a1", true]);
  assert.match(page().querySelector(".hs-foot .kp-err").textContent, /claude is not installed/);
  assert.ok(page().classList.contains("on"), "the page closed on a chat that did not open");
});

test("words answer at once, and Enter adds what is close in meaning in a group of its own", async () => {
  await open({ "/api/archive/meaning": { found: [{ key: "cloud/a3", fit: 1 }, { key: "local/a2", fit: 0.9 }] } });
  searchTyped("schools");
  assert.deepEqual(names(), ["The filter takes two schools"]);
  assert.equal(asked.some((one) => one.path === "/api/archive/meaning"), false);
  press("Enter");
  await settle(10);
  assert.deepEqual(asked.filter((one) => one.path === "/api/archive/meaning").map((one) => one.body), [{ asked: "schools" }]);
  assert.deepEqual(names(), ["The filter takes two schools", "Slow login on the phone"], "the exact ones keep their place, and none shows twice");
  assert.deepEqual([...page().querySelectorAll(".hs-list h4")].map((one) => one.textContent), ["Close in meaning"]);
  assert.equal(chosen(), "The filter takes two schools");
  assert.equal(asked.some((one) => one.path === "/api/revive"), false, "the Enter that asked for the meaning also resumed a chat");
  press("Enter");
  await settle(10);
  assert.equal(asked.filter((one) => one.path === "/api/revive").length, 1);
});

test("a second Enter waits for the answer instead of opening a chat by surprise", async () => {
  let answer;
  await open({ "/api/archive/meaning": () => new Promise((done) => { answer = done; }) });
  searchTyped("schools");
  press("Enter");
  press("Enter");
  await settle(10);
  assert.equal(asked.some((one) => one.path === "/api/revive"), false);
  assert.equal(asked.filter((one) => one.path === "/api/archive/meaning").length, 1);
  press("ArrowDown");
  press("Enter");
  await settle(10);
  assert.equal(asked.filter((one) => one.path === "/api/revive").length, 1, "a chat picked by hand still opens at once");
  answer({ found: [] });
  await settle(10);
});

test("a pause asks for the meaning only when the words found little", async () => {
  const many = Array.from({ length: 6 }, (_, n) => chat(`m${n}`, `School number ${n}`, now - n));
  await open({ "/api/archive": { sessions: [...many, ...chats()] }, "/api/archive/meaning": { found: [{ key: "cloud/a3", fit: 1 }] } });
  searchTyped("school number");
  await settle(760);
  assert.equal(asked.some((one) => one.path === "/api/archive/meaning"), false);
  searchTyped("cannot sign in");
  assert.ok(page().querySelector(".hs-list .kp-wait"), "the list does not wait in its own shape");
  assert.doesNotMatch(page().textContent, /No chat matches/);
  await settle(760);
  assert.deepEqual(names(), ["Slow login on the phone"]);
});

test("the mark beside the search says what leaves the machine and where to turn it off", async () => {
  await open();
  const mark = page().querySelector(".hs-why");
  const said = document.getElementById(mark.getAttribute("aria-describedby")).textContent;
  assert.match(said, /titles of your 200 latest chats go to Jev/);
  assert.match(said, /To turn it off: Settings/);
});

test("without the key it is the word search: nothing found says so, the mark leaves and Enter resumes at once", async () => {
  await open({ "/api/archive/meaning": { off: true, found: [] } });
  searchTyped("cannot sign in");
  press("Enter");
  await settle(10);
  assert.equal(page().querySelector(".hs-blank").textContent, "No chat matches your search.");
  assert.equal(page().querySelector(".hs-why"), null);
  searchTyped("schools");
  press("Enter");
  await settle(10);
  assert.equal(asked.filter((one) => one.path === "/api/archive/meaning").length, 1);
  assert.equal(asked.filter((one) => one.path === "/api/revive").length, 1);
});

test("a history that could not be read says so and can be asked again", async () => {
  await open({ "/api/archive": { error: "boom" } });
  assert.match(page().querySelector(".hs-blank").textContent, /Could not read the history/);
  answers["/api/archive"] = { sessions: chats() };
  button("Try again").click();
  await settle(10);
  assert.equal(names().length, 3);
});

test("a chat that cannot be read still can be resumed", async () => {
  await open({ "/api/archive/preview": { error: "the server is down and this transcript has not synced down yet" } });
  assert.equal(page().querySelector(".hs-scroll .kp-none").textContent, "The server is off, and this chat is only there.");
  assert.equal(document.querySelector("#history [data-resume]").disabled, false);
});

test("the copy on GitHub is one quiet line that opens", async () => {
  await open({ "/api/session-sync": { engine: true, suggestion: "", local: { repo: "https://github.com/ana/chats.git", lastSync: now - 7200000 }, cloud: null } });
  const line = page().querySelector(".hs-copy-line");
  assert.equal(line.textContent, "Copied to GitHub, 2h ago");
  assert.equal(page().querySelector(".hs-copy-more"), null);
  line.click();
  assert.match(page().querySelector(".hs-copy-more").textContent, /ana\/chats.*Copy now.*Change repository/);
  answers["/api/session-sync/run"] = { error: "could not reach github.com" };
  button("Copy now").click();
  await settle(10);
  assert.equal(page().querySelector(".hs-copy-line").textContent, "The copy did not run");
  assert.equal(page().querySelector(".hs-copy-more .kp-err").textContent, "could not reach github.com");
});
