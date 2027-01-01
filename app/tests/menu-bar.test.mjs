import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { createMenuBar, menuBarTemplate, rowLabel, sideDockTemplate, titleOf } = require("../main/menu-bar.js");

const chat = (name, state) => ({ name, title: `The ${name}`, state });
const said = { chats: [chat("site", "needs"), chat("search", "answered"), chat("plan", "working")], rest: [chat("books", "working")], menu: { waiting: "Calling you" } };

test("the number counts the chats that wait for the person, and nobody waiting leaves only the mark", () => {
  assert.equal(titleOf(said), "1");
  assert.equal(titleOf({ chats: [chat("a", "answered"), chat("b", "working")] }), "");
  assert.equal(titleOf(null), "");
});

test("the menu lists who waits, who works, and the ways in", () => {
  const acts = [];
  const rows = menuBarTemplate({ said, dock: { on: true, side: "right", shut: "" }, act: (what) => acts.push(what) });
  assert.deepEqual(rows.map((one) => one.label || "—"), ["Calling you", "The site", "Working", "The plan", "The books", "—", "New chat", "Open the Hive", "—", "Show the side dock", "Side of the screen"]);
  rows[1].click();
  rows[6].click();
  rows[9].click();
  rows[10].submenu[2].click();
  assert.deepEqual(acts, [{ do: "open", chat: "site" }, { do: "new" }, { do: "dock", on: false }, { do: "side", side: "left" }]);
  assert.equal(rows[9].checked, true);
  assert.deepEqual(rows[10].submenu.map((one) => [one.label, one.checked]), [["Top", false], ["Bottom", false], ["Left", false], ["Right", true]]);
});

test("a quiet hive has a short menu, and a side the Mac Dock holds cannot be picked", () => {
  const rows = menuBarTemplate({ said: null, dock: { on: false, side: "left", shut: "right" }, headers: false, act() {} });
  assert.equal(rows[0].label, "New chat");
  assert.equal(rows.at(-1).enabled, false);
  assert.deepEqual(sideDockTemplate({ said, dock: { side: "left", shut: "right" }, act() {} }).slice(0, 4).map((one) => one.enabled), [true, true, true, false]);
});

test("a long title is cut and an ampersand stays an ampersand", () => {
  assert.equal(rowLabel("Q&A"), "Q&&A");
  assert.equal(rowLabel("x".repeat(80)).length, 48);
});

test("the menu is not swapped under the person who is reading it", async () => {
  const menus = [];
  let now = [{ label: "one" }];
  const bar = createMenuBar({
    Tray: class { setToolTip() {} setTitle() {} setContextMenu(menu) { menus.push(menu.rows[0].label); this.menu = menu; } destroy() {} },
    Menu: { buildFromTemplate: (rows) => { const heard = {}; const menu = { rows, heard, on: (name, fn) => { heard[name] = fn; } }; menus.last = menu; return menu; } },
    picture: () => ({ setTemplateImage() {} }), template: () => now
  });
  bar.wear(true);
  bar.show(said);
  bar.show(said);
  assert.deepEqual([...menus], ["one"], "the same rows do not rebuild the menu");
  menus.last.heard["menu-will-show"]();
  now = [{ label: "two" }];
  bar.show(said);
  assert.deepEqual([...menus], ["one"]);
  menus.last.heard["menu-will-close"]();
  await new Promise((done) => setImmediate(done));
  assert.deepEqual([...menus], ["one", "two"]);
});

test("the icon ships at both sizes", () => {
  const size = (name) => readFileSync(new URL(`../assets/${name}`, import.meta.url)).readUInt32BE(16);
  assert.equal(size("menu-bar-Template.png"), 18);
  assert.equal(size("menu-bar-Template@2x.png"), 36);
});
