import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { closeArchived, openArchived } = await app("archived");
const { phrase } = await app("core");
await app("hold-numbers");

const now = Date.now();
const DAY = 86400000;
const noon = new Date(now).setHours(12, 0, 0, 0);
const parked = (name, title, archivedAt, more = {}) => ({ name, title, where: "local", agent: "claude", model: "Opus 5.6", id: `id-${name}`, cwd: "/home/ana/school", archivedAt, ...more });
const chats = () => [parked("report", "Reading report", now), parked("login", "Slow login on the phone", noon - DAY, { where: "cloud", agent: "codex" }), parked("site", "Text of the site", noon - 40 * DAY)];

let answers = {};
const asked = [];
globalThis.fetch = async (url, init) => {
  const path = String(url).split("?")[0];
  asked.push({ path, url: String(url), body: init?.body ? JSON.parse(init.body) : null });
  const said = answers[path];
  const value = typeof said === "function" ? await said(String(url), init) : said ?? {};
  return { ok: true, status: 200, json: async () => value, text: async () => JSON.stringify(value) };
};

const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 2)); };
const page = () => document.getElementById("arch-page");
const names = () => [...page().querySelectorAll(".hs-name")].map((one) => one.textContent);
const chosen = () => page().querySelector(".hs-row[aria-current] .hs-name")?.textContent;
const press = (key) => document.getElementById("ar-search").dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

function type(text) {
  const field = document.getElementById("ar-search");
  field.value = text;
  field.dispatchEvent(new window.Event("input", { bubbles: true }));
}

function check(at) {
  const box = page().querySelectorAll(".kp-check")[at];
  box.checked = !box.checked;
  box.dispatchEvent(new window.Event("change", { bubbles: true }));
}

async function open(list = chats(), more = {}) {
  closeArchived();
  answers = { "/api/archive/preview": { ok: true, messages: [{ role: "user", text: "How much did we read?", at: "" }, { role: "assistant", text: "**18 thousand** hours", at: "" }] }, ...more };
  asked.length = 0;
  st.seatsKnown = true;
  st.data = { sessions: [], spawning: [], pod: {}, archived: list };
  openArchived();
  await settle();
}

before(() => { document.body.classList.add("look-cell"); document.dispatchEvent(new window.CustomEvent("hive:look")); });

after(() => { closeArchived(); document.body.classList.remove("look-cell"); document.dispatchEvent(new window.CustomEvent("hive:look")); });

test("the page lists the archived chats by day and opens the newest beside the list", async () => {
  await open();
  assert.deepEqual([...page().querySelectorAll("h4")].map((one) => one.textContent).slice(0, 2), [phrase("Today"), phrase("Yesterday")]);
  assert.equal(chosen(), "Reading report");
  assert.equal(page().querySelector(".hs-head h3").textContent, "Reading report");
  assert.match(page().querySelector(".hs-head p").textContent, /school · Opus 5\.6$/);
  assert.equal(page().querySelector(".hs-mine p").textContent, "How much did we read?");
  assert.equal(page().querySelector(".hs-said b, .hs-said strong").textContent, "18 thousand");
});

test("the chat is read by its conversation, its place and its agent", async () => {
  await open();
  page().querySelectorAll(".hs-row")[1].click();
  await settle();
  assert.match(asked.filter((one) => one.path === "/api/archive/preview").at(-1).url, /id=id-login&where=cloud&agent=codex/);
  assert.match(page().querySelector(".hs-head p").textContent, new RegExp(`Codex · Opus 5\\.6 · ${phrase("On the server")}$`));
});

test("searching keeps what matches and says when nothing does", async () => {
  await open();
  type("site");
  await settle();
  assert.deepEqual(names(), ["Text of the site"]);
  assert.equal(chosen(), "Text of the site");
  type("zzz");
  assert.equal(page().querySelector(".hs-blank").textContent, phrase("No chat matches your search."));
  assert.equal(page().querySelector(".hs-foot"), null);
});

test("no archived chat, and a list still on its way, each say so", async () => {
  await open([]);
  assert.equal(page().querySelector(".hs-blank").textContent, phrase("No archived chats. A chat you archive comes here."));
  st.seatsKnown = false;
  type("");
  assert.equal(page().querySelector(".hs-blank"), null);
  assert.ok(page().querySelector(".hs-list .kp-wait"));
  st.seatsKnown = true;
});

test("the arrows walk the list and Enter resumes the chat that is open", async () => {
  await open(chats(), { "/api/seat/unarchive": () => ({ error: "this archived seat can no longer be brought back" }) });
  press("ArrowDown");
  assert.equal(chosen(), "Slow login on the phone");
  press("Enter");
  await settle();
  assert.deepEqual(asked.find((one) => one.path === "/api/seat/unarchive").body, { name: "login", where: "cloud" });
  assert.equal(page().querySelector(".kp-err").textContent, phrase("This chat has nothing left to open."));
  assert.equal(page().querySelector("[data-resume]").disabled, false);
  press("ArrowUp");
  assert.equal(page().querySelector(".kp-err"), null, "the trouble of one chat is shown on another");
});

test("a chat that cannot be read says why, and can still be resumed or deleted", async () => {
  await open(chats(), { "/api/archive/preview": { error: "the server is down and this transcript has not synced down yet" } });
  assert.equal(page().querySelector(".hs-sheet .kp-none").textContent, phrase("The server is off, and this chat is only there."));
  assert.ok(page().querySelector("[data-resume]"));
  assert.ok(page().querySelector("[data-erase-one]"));
});

test("an answer from before the page was closed does not replace the one of now", async () => {
  let late;
  await open(chats(), { "/api/archive/preview": () => new Promise((done) => { late = done; }) });
  const first = late;
  await open();
  assert.equal(page().querySelector(".hs-mine p").textContent, "How much did we read?");
  first({ error: "boom" });
  await settle();
  assert.equal(page().querySelector(".hs-sheet .kp-none"), null);
  assert.equal(page().querySelector(".hs-mine p").textContent, "How much did we read?");
});

test("several chats are selected and deleted after one question", async () => {
  await open();
  assert.equal(page().querySelector(".ar-bar"), null);
  check(0);
  check(2);
  assert.equal(page().querySelector(".ar-bar span").textContent, phrase("{n} selected", { n: 2 }));
  page().querySelector("[data-erase-picked]").click();
  await settle();
  assert.equal(document.getElementById("c-title").textContent, phrase("Delete {n} conversations for good?", { n: 2 }));
  assert.equal(asked.some((one) => one.path === "/api/seat/erase"), false, "it deleted before the answer");
  document.getElementById("confirm").dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  assert.equal(document.getElementById("confirm").classList.contains("on"), false, "Escape did not close the question");
  assert.equal(document.getElementById("archived").classList.contains("on"), true, "Escape closed the page under the question");
  await settle();
  assert.equal(page().querySelectorAll(".kp-check:checked").length, 2, "saying no lost the selection");
  page().querySelector(".ar-bar .txt").click();
  assert.equal(page().querySelector(".ar-bar"), null);
});

test("closing forgets the selection and the search", async () => {
  await open();
  check(0);
  type("site");
  closeArchived();
  openArchived();
  assert.equal(page().querySelector(".ar-bar"), null);
  assert.equal(names().length, 3);
});
