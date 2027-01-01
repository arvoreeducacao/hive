const { test } = require("node:test");
const assert = require("node:assert");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { ORDER, WORDS, initial, languageOf, reduce, shouldSwitchToBase, screen } = require("../main/boot.js");

const APP = join(__dirname, "..");
const page = readFileSync(join(APP, "boot.html"), "utf8");
const main = readFileSync(join(APP, "main.js"), "utf8");
const preload = readFileSync(join(APP, "main", "preload.js"), "utf8");

const at = (step) => reduce(initial(), { type: "step", step });

test("starts by looking for the programs it needs", () => {
  assert.deepEqual(initial(), { step: "node", error: "", details: "" });
  assert.equal(screen(initial()).says, WORDS.en.node);
});

test("each step says its own sentence", () => {
  const said = ORDER.map((step) => screen(at(step)).says);
  assert.equal(new Set(said).size, ORDER.length);
  assert.ok(said.every(Boolean));
});

test("an unknown step or event leaves the state alone", () => {
  assert.deepEqual(reduce(initial(), { type: "step", step: "banana" }), initial());
  assert.deepEqual(reduce(initial(), { type: "other" }), initial());
});

test("switches to the app only once ready", () => {
  assert.equal(shouldSwitchToBase(initial()), false);
  assert.equal(shouldSwitchToBase(at("server")), false);
  assert.equal(shouldSwitchToBase(reduce(at("server"), { type: "ready" })), true);
});

test("a failure says what happened in words of its step, and keeps the technical text apart", () => {
  for (const step of ORDER) {
    const broken = reduce(at(step), { type: "failed", details: "The server died (code 1)." });
    const view = screen(broken);
    assert.equal(view.failed, true);
    assert.equal(view.title, WORDS.en.broken);
    assert.equal(view.says, WORDS.en[`why-${step}`]);
    assert.equal(view.details, "The server died (code 1).");
    assert.doesNotMatch(view.says, /code 1|server|node/, "the sentence for the person is not the technical one");
    assert.equal(shouldSwitchToBase(broken), false);
  }
});

test("an answer that never came has a sentence of its own", () => {
  const slow = reduce(at("server"), { type: "timeout", details: "The server did not answer." });
  assert.equal(screen(slow).says, WORDS.en["why-slow"]);
  assert.equal(screen(slow).details, "The server did not answer.");
});

test("an error freezes the state: nothing after it moves", () => {
  const stuck = reduce(initial(), { type: "failed" });
  assert.deepEqual(reduce(stuck, { type: "step", step: "pod" }), stuck);
  assert.deepEqual(reduce(stuck, { type: "ready" }), stuck);
  assert.equal(shouldSwitchToBase(reduce(stuck, { type: "ready" })), false);
});

test("the screen speaks the language of the app, and the one of the computer before anything is saved", () => {
  assert.equal(languageOf("pt-BR", "en-US"), "pt-BR");
  assert.equal(languageOf("en", "pt-BR"), "en");
  assert.equal(languageOf("", "pt-PT"), "pt-BR");
  assert.equal(languageOf("", "fr"), "en");
  assert.equal(languageOf("klingon", ""), "en");
  assert.equal(screen(initial(), "pt-BR").title, "Abrindo o Hive");
  assert.equal(screen(initial(), "klingon").title, "Opening the Hive");
});

test("both languages hold the same sentences", () => {
  assert.deepEqual(Object.keys(WORDS["pt-BR"]).sort(), Object.keys(WORDS.en).sort());
  for (const [key, said] of Object.entries(WORDS["pt-BR"])) assert.notEqual(said, WORDS.en[key], key);
});

test("the page paints what the window sends, and its button opens the app again", () => {
  for (const id of ["title", "says", "again", "see", "details", "copy"]) assert.ok(page.includes(`id="${id}"`), id);
  assert.match(page, /window\.hiveBoot = function/);
  assert.match(page, /window\.hiveBootAgain\?\.\(\)/);
  assert.match(preload, /exposeInMainWorld\("hiveBootAgain", \(\) => ipcRenderer\.send\("hive:boot-again"\)\)/);
  assert.match(main, /ipcMain\.on\("hive:boot-again", \(event\) => \{\s*if \([^\n]*event\.sender === window_\.webContents && bootState\.error\) bootAgain\(\);/, "only the window that failed may start the app again");
});

test("a failure while opening stays on the page, and one after it still has a box", () => {
  const said = main.slice(main.indexOf("function sayBroken("), main.indexOf("function serverIsGone("));
  assert.match(said, /const opened = bootState\.step === "ready" \|\| !window_ \|\| window_\.isDestroyed\(\);/);
  assert.match(said, /if \(opened\) dialog\.showErrorBox\("Hive", details\);/);
  assert.equal(main.split("dialog.showErrorBox(").length - 1, 1, "every other failure goes through the page");
});

test("the page brings nothing from outside the app", () => {
  assert.doesNotMatch(page, /https?:\/\//);
  for (const [, file] of page.matchAll(/url\("([^"]+)"\)/g)) readFileSync(join(APP, file));
});
