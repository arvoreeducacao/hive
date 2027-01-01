import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { app, state, views } from "./dom.mjs";

await views();
const st = await state();
const { suggestMarkup, suggestMenu } = await app("suggest-menu");
const { effortSays } = await app("effort-words");
const { bringBack, takeAway } = await app("cell-leave");
const { closeSeatPicker, openSeatPicker } = await app("chat-and-panes");

if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};

const wear = (on) => document.body.classList.toggle("look-cell", on);

const INFO = {
  model: { description: "Set the AI model for Claude Code", argumentHint: "[model]", family: "seat" },
  release: { description: "Ship the week", argumentHint: "[number]", family: "repo" }
};

function field(text) {
  const host = document.createElement("div");
  host.className = "sv";
  host.innerHTML = `${suggestMarkup()}<textarea></textarea>`;
  document.body.append(host);
  const textarea = host.querySelector("textarea");
  const suggest = host.querySelector(".sv-suggest");
  const menu = suggestMenu({ textarea, suggest, mine: () => "me", commands: () => ({ list: Object.keys(INFO), info: INFO }), files: { searching: () => "", none: () => "", find: async () => ({ files: [] }) } });
  textarea.value = text;
  textarea.setSelectionRange(text.length, text.length);
  menu.compute();
  return { suggest, menu };
}

afterEach(() => {
  wear(false);
  st.providers = [];
  for (const el of document.querySelectorAll(".sv, .tile, .sv-menu")) el.remove();
});

test("the levels of thought are said in words a person uses", () => {
  assert.deepEqual(["low", "medium", "high", "xhigh", "max", "ultra"].map((level) => effortSays(level)), ["Low", "Medium", "High", "Extra high", "Maximum", "Ultra"]);
  assert.equal(effortSays("deep", "deep thought"), "Deep thought");
  assert.equal(effortSays("on", "Thinking on"), "On");
  assert.equal(effortSays(""), "");
});

test("the commands of the chat say what they do, and the skills keep their own words", () => {
  wear(true);
  const { suggest } = field("/");
  const says = Object.fromEntries([...suggest.querySelectorAll(".sg")].map((row) => [row.querySelector(".val").textContent, [row.querySelector(".hint")?.textContent || "", row.querySelector(".desc").textContent]]));
  assert.deepEqual(says.model, ["", "Change the model of this chat"]);
  assert.deepEqual(says.release, ["[number]", "Ship the week"]);
  assert.deepEqual([...suggest.querySelectorAll(".grp")].map((head) => head.textContent), ["in this chat", "skills of the project"]);
});

test("the other looks keep the words of the engine", () => {
  const { suggest } = field("/");
  const row = [...suggest.querySelectorAll(".sg")].find((one) => one.querySelector(".val").textContent === "model");
  assert.equal(row.querySelector(".hint").textContent, "[model]");
  assert.equal(row.querySelector(".desc").textContent, "Set the AI model for Claude Code");
});

test("a menu that closes keeps its rows while it fades", () => {
  wear(true);
  const { suggest, menu } = field("/");
  menu.close?.();
  menu.key(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  assert.equal(suggest.hidden, true);
  assert.equal(suggest.querySelectorAll(".sg").length, 2);
});

function accountChat() {
  const tile = document.createElement("div");
  tile.className = "tile";
  tile.innerHTML = '<div class="sv"><div class="sv-composer"><div class="sv-pick"><span class="sv-pill sv-pill-account"></span></div><textarea></textarea></div></div>';
  document.body.append(tile);
  st.accountsAsked = true;
  st.providers = [{ id: "claude", label: "Claude", name: "Claude", color: "#D97757", version: "2.0", enabled: true, installed: true, ready: true, why: "", order: [], accounts: [
    { name: "default", label: "Home", email: "ana@school.example", tier: "Max", loggedIn: true, spent: null },
    { name: "work", label: "Work", email: "time@school.example", tier: "Max", loggedIn: true, spent: { why: "limit", until: Date.now() + 3600000 } }
  ] }];
  return { name: `account-${Math.random()}`, host: tile.firstElementChild, draft: true, agent: "claude", account: "work", accountPicked: true, model: "", effort: "", catalog: [] };
}

test("the account picker names itself and starts on the account in use", () => {
  wear(true);
  const e = accountChat();
  openSeatPicker(e, "account");
  const menu = document.querySelector(".sv-menu");
  assert.ok(menu.classList.contains("cp-logins"));
  assert.equal(menu.querySelector(".mh").textContent, "Account of the new chat");
  assert.equal(menu.querySelector(".sv-row.on b").textContent, "Work");
  assert.equal(menu.querySelector(".sv-row.cursor b").textContent, "Work");
  assert.match([...menu.querySelectorAll(".sv-row")].find((row) => row.textContent.includes("Work")).querySelector(".key").textContent, /until/);
  closeSeatPicker(e);
});

test("a piece that leaves goes at once where nothing can animate, and can be called back", () => {
  wear(true);
  const el = document.createElement("div");
  document.body.append(el);
  const kept = el.animate;
  el.animate = undefined;
  takeAway(el);
  assert.equal(el.isConnected, false);
  document.body.append(el);
  el.animate = () => ({ finished: new Promise(() => {}), cancel() {} });
  takeAway(el);
  assert.ok(el.classList.contains("leaving"));
  bringBack(el);
  assert.equal(el.classList.contains("leaving"), false);
  assert.equal(el.isConnected, true);
  el.animate = kept;
  el.remove();
});

test("the page and the server both know the sheet of the chat pieces", () => {
  const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
  assert.match(read("app.html"), /href="\/assets\/cell-chat\.css"/);
  assert.match(read("server.mjs"), /"\/assets\/cell-chat\.css": \["assets\/cell-chat\.css"/);
});
