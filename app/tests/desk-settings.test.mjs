import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { app, dom, state, views } from "./dom.mjs";
import { cleanPatch } from "../lib/config.mjs";
import { PT_BR } from "../assets/i18n.mjs";

const told = [];
let act = null;
dom.hiveDesk = { show: (said) => told.push(said), does: (heard) => { act = heard; } };

const st = await state();
await views();
const posted = [];
let doing = {};
globalThis.fetch = async (url, options) => {
  const body = options?.body ? JSON.parse(options.body) : null;
  posted.push([String(url), body]);
  const said = String(url) === "/api/config" ? { config: { sideDock: st.sideDock, menuBarIcon: st.menuBarIcon, ...body?.config } } : String(url).startsWith("/api/doing") ? { doing } : { ok: true };
  return { ok: true, status: 200, text: async () => JSON.stringify(said), json: async () => said };
};
const { $ } = await app("core");
const { SETTING_DEFAULTS } = await app("settings-cards");
const desk = await app("desk");

const lay = (...keys) => { st.blocks = [{ id: "one", label: "", manual: false, keys }]; };
const rest = () => new Promise((done) => setTimeout(done, 5));

test("the switches are off until the person turns them on, in the file and in a patch", () => {
  const server = readFileSync(new URL("../server.mjs", import.meta.url), "utf8");
  for (const key of ["menuBarIcon", "sideDock", "sideDockInCaptures"]) {
    assert.ok(server.includes(`${key}: cleanFlag(raw.${key}, "${key}", tilde(CONFIG_FILE), problems, false)`));
    assert.equal(cleanPatch({ [key]: true }).clean[key], true);
    assert.equal(cleanPatch({ [key]: "yes" }).clean[key], false);
  }
  assert.equal(SETTING_DEFAULTS["t-side-dock"], false);
  assert.equal(SETTING_DEFAULTS["t-side-dock-captures"], false);
  assert.equal(SETTING_DEFAULTS["t-menu-bar-icon"], false);
});

test("the switches live in This computer and only where the Mac app can draw them", () => {
  desk.adoptDesk({ config: {} });
  assert.equal($("set-desk").closest(".pref-pane").dataset.pane, "machines");
  assert.equal($("set-desk").hidden, false);
  const html = readFileSync(new URL("../app.html", import.meta.url), "utf8");
  assert.match(html, /id="set-desk" hidden>/, "a browser, Windows and Linux never see the group");
});

test("nothing leaves the page while both are off, and a switch takes effect at once", async () => {
  st.seatsKnown = true;
  st.data = { sessions: [{ name: "site", title: "Site", kind: "structured", structured: true, where: "local", raw: "needs", state: "needs", asks: [{ id: "q1", questions: [{ question: "Now?", options: [{ label: "Yes" }] }] }] }], marks: {}, archived: [] };
  desk.adoptDesk({ config: {} });
  assert.deepEqual(told.at(-1), { menuBar: false, dock: false, inCaptures: false, model: null });
  $("t-side-dock").click();
  assert.equal(told.at(-1).dock, true);
  assert.equal(told.at(-1).model.chats[0].title, "Site");
  await rest();
  assert.deepEqual(posted.find(([url]) => url === "/api/config")[1], { config: { sideDock: true } });
  const count = told.length;
  desk.tellDesk();
  assert.equal(told.length, count, "the same model is not said twice");
});

test("the dock shows in screenshots only after the person asks", async () => {
  desk.adoptDesk({ config: { sideDock: true } });
  assert.equal(told.at(-1).inCaptures, false);
  $("t-side-dock-captures").click();
  assert.equal(told.at(-1).inCaptures, true);
  await rest();
  assert.ok(posted.some(([url, one]) => url === "/api/config" && one.config?.sideDockInCaptures === true));
  desk.adoptDesk({ config: { sideDock: true } });
});

test("the menu reaches the switch through the page", () => {
  act({ do: "dock", on: false });
  assert.equal(st.sideDock, false);
});

test("the live line is asked only for who works, only while the dock is on, and says itself at once", async () => {
  const asked = () => posted.filter(([url]) => url.startsWith("/api/doing")).map(([url]) => url);
  lay("plan", "site");
  const line = () => told.at(-1).model.chats.find((one) => one.name === "plan").line;
  st.data = { sessions: [
    { name: "plan", title: "Plan", kind: "structured", structured: true, where: "local", raw: "working", state: "working", asks: [] },
    { name: "site", title: "Site", kind: "structured", structured: true, where: "local", raw: "needs", state: "needs", asks: [{ id: "q1", questions: [{ question: "Now?", options: [] }] }] }
  ], marks: {}, archived: [] };
  desk.adoptDesk({ config: { menuBarIcon: true } });
  await desk.pullDoing();
  assert.deepEqual(asked(), [], "the menu shows no line");
  desk.adoptDesk({ config: { sideDock: true } });
  assert.equal(line(), "Working");
  doing = { plan: { kind: "read", text: "page.tsx", plan: { done: 1, total: 3 } } };
  await desk.pullDoing();
  assert.deepEqual(asked(), ["/api/doing?chats=plan"]);
  assert.equal(line(), "Reading page.tsx");
  assert.deepEqual(told.at(-1).model.chats.find((one) => one.name === "plan").plan, { done: 1, total: 3 });
  st.away = true;
  await desk.pullDoing();
  st.away = false;
  assert.equal(asked().length, 1, "a screen that is off asks nothing");
  desk.adoptDesk({ config: {} });
});

test("a chat that finishes says so in the dock until the person looks at it, even when it writes no status", async () => {
  const focused = document.hasFocus;
  document.hasFocus = () => false;
  const at = (ms) => new Date(Date.now() + ms).toISOString();
  const chat = (finish) => ({ name: "menu", title: "Menu", kind: "structured", structured: true, where: "local", raw: "idle", state: "idle", asks: [], finish });
  const shown = (finish) => { st.data = { sessions: [chat(finish)], marks: {}, archived: [] }; return desk.deskModel().chats.map((one) => `${one.name} ${one.state}`); };
  lay("menu");
  desk.adoptDesk({ config: {} });
  desk.adoptDesk({ config: { sideDock: true } });
  assert.deepEqual(shown({ seq: 4, at: at(-60_000), text: "Old." }), ["menu idle"], "what ended before the switch is not news");
  assert.deepEqual(shown({ seq: 9, at: at(1000), text: "Done." }), ["menu answered"]);
  assert.deepEqual(shown({ seq: 9, at: at(1000), text: "Done." }), ["menu answered"], "it stays while nobody looks");
  st.open = "menu";
  document.hasFocus = () => true;
  assert.deepEqual(shown({ seq: 9, at: at(1000), text: "Done." }), ["menu idle"]);
  assert.deepEqual(posted.filter(([url]) => url === "/api/seen").map(([, one]) => one.chat), ["menu"], "the hive hears it once, so the phone knows too");
  st.open = null;
  assert.deepEqual(shown({ seq: 12, quiet: true, said: 9, at: at(1000), text: "Done." }), ["menu idle"], "a quiet turn brings nothing back");
  assert.deepEqual(shown({ seq: 15, at: at(2000), text: "Again." }), ["menu answered"]);
  document.hasFocus = focused;
});

test("a chat the person watches finish is seen even with the dock off", () => {
  const focused = document.hasFocus;
  document.hasFocus = () => true;
  const seen = () => posted.filter(([url, one]) => url === "/api/seen" && one.chat === "watched").length;
  desk.adoptDesk({ config: {} });
  st.data = { sessions: [{ name: "watched", title: "Watched", kind: "structured", structured: true, where: "local", raw: "idle", state: "idle", asks: [], finish: { seq: 3, at: new Date().toISOString(), text: "Done." } }], marks: {}, archived: [] };
  desk.hearHive(true);
  assert.equal(seen(), 0, "it is not on the screen yet");
  st.open = "watched";
  desk.hearHive(true);
  desk.hearHive(true);
  assert.equal(seen(), 1);
  st.open = null;
  document.hasFocus = focused;
});

test("a hive that stops answering leaves no chat pretending to work, and one missed look changes nothing", () => {
  st.data = { sessions: [{ name: "plan", title: "Plan", kind: "structured", structured: true, where: "local", raw: "working", state: "working", asks: [] }], marks: {}, archived: [] };
  lay("plan");
  desk.adoptDesk({ config: { sideDock: true } });
  const shown = (now) => desk.deskModel(now).chats.map((one) => one.name);
  assert.deepEqual(shown(1000), ["plan"]);
  desk.hearHive(false, 1000);
  assert.deepEqual(shown(3000), ["plan"]);
  assert.deepEqual(shown(8000), []);
  desk.hearHive(true, 9000);
  assert.deepEqual(shown(9000), ["plan"]);
});

test("a chat that leaves the window leaves the list of the dock at once", async () => {
  const { saveBlocks } = await app("blocks");
  const names = () => [told.at(-1).model.chats, told.at(-1).model.rest].map((rows) => rows.map((one) => one.name));
  st.data = { sessions: ["plan", "site"].map((name) => ({ name, title: name, kind: "structured", structured: true, where: "local", raw: "idle", state: "idle", asks: [] })), marks: {}, archived: [] };
  lay("site", "plan");
  desk.adoptDesk({ config: { sideDock: true } });
  assert.deepEqual(names(), [["site", "plan"], []]);
  lay("site");
  saveBlocks();
  assert.deepEqual(names(), [["site"], ["plan"]]);
});

test("every word of the dock and its menu is said in Portuguese", () => {
  const source = readFileSync(new URL("../src/app/desk.js", import.meta.url), "utf8");
  const words = [...source.matchAll(/phrase\("([^"]+)"/g)].map((one) => one[1]);
  assert.ok(words.length > 20);
  assert.deepEqual(words.filter((one) => !PT_BR[one]), []);
});
