import test from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const COMPUTER = [
  { name: "Avenir Next", fixed: false },
  { name: "Georgia", fixed: false },
  { name: "Inter", fixed: false },
  { name: "Menlo", fixed: true },
  { name: "Source Sans 3", fixed: false }
];

let answer = () => ({ fonts: COMPUTER });
const saved = [];
globalThis.fetch = async (where, opts) => {
  if (String(where) === "/api/config" && opts?.body) saved.push(JSON.parse(opts.body).config);
  const said = String(where) === "/api/fonts" ? answer() : {};
  return { ok: said !== null, status: said === null ? 500 : 200, text: async () => JSON.stringify(said || {}), json: async () => said || {} };
};

const st = await state();
await views();
const { $ } = await app("core");
const { applyFonts } = await app("shared");
await app("themes");
await app("appearance-panel");
const { familyOf, quoted } = await app("font-picker");

const settle = () => new Promise((done) => setTimeout(done, 10));
const box = () => document.querySelector(".font-list");
const rows = () => [...box().querySelectorAll('[role="option"]')];
const names = () => rows().map((row) => row.textContent);
const heads = () => [...box().querySelectorAll(".fl-head")].map((head) => head.textContent);
const active = (input) => document.getElementById(input.getAttribute("aria-activedescendant") || "none")?.textContent || "";

const press = (input, key) => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  input.dispatchEvent(event);
  return event;
};

const type = (input, text) => {
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};

async function opened(id) {
  const input = $(id);
  input.blur();
  input.focus();
  input.click();
  await settle();
  return input;
}

function fresh() {
  st.fontDefaults = { sans: "a", mono: "b", terminalSize: 12, chatLineHeight: 1.55, chatSpacing: 10 };
  applyFonts({ ...st.fontDefaults });
  for (const id of ["f-sans", "f-mono", "f-font-prompt", "f-font-code", "f-font-terminal"]) $(id).value = "";
  saved.length = 0;
}

test("a click on the font field opens the list, with the fonts of the Hive first and each name in its own font", async () => {
  fresh();
  const input = await opened("f-sans");
  assert.equal(input.getAttribute("role"), "combobox");
  assert.equal(input.getAttribute("aria-expanded"), "true");
  assert.ok(document.getElementById(input.getAttribute("aria-controls")), "the field points at its list");
  assert.equal(box().hidden, false);
  assert.deepEqual(names(), ["Default", "Figtree", "Inter", "Geist", "DM Sans", "Geist Mono", "Hack", "Avenir Next", "Georgia", "Menlo", "Source Sans 3"], "a font the Hive brings is not said twice");
  assert.deepEqual(heads(), ["With the Hive", "On this computer"]);
  assert.match(rows().at(-1).querySelector(".fl-name").getAttribute("style"), /font-family: "Source Sans 3"/);
  assert.equal(rows()[0].getAttribute("aria-selected"), "true", "nothing chosen is the default");
  input.click();
  assert.equal(box().hidden, true, "a second click closes it");
  assert.equal(input.getAttribute("aria-expanded"), "false");
});

test("typing searches, Enter wears the first one, and the choice is saved by the field's own road", async () => {
  fresh();
  const input = await opened("f-sans");
  type(input, "georg");
  assert.deepEqual(names(), ["Georgia"]);
  assert.equal(active(input), "Georgia");
  assert.equal(press(input, "Enter").defaultPrevented, true);
  assert.equal(input.value, "Georgia");
  assert.equal(box().hidden, true);
  assert.equal(saved.at(-1).font.sans, "Georgia");
  assert.match(input.style.fontFamily, /Georgia/, "the field shows its font");
  input.click();
  assert.equal(rows().find((row) => row.getAttribute("aria-selected") === "true").textContent, "Georgia");
  input.blur();
});

test("the arrows walk the list both ways, and Home and End reach its ends", async () => {
  fresh();
  const input = await opened("f-sans");
  assert.equal(active(input), "Default");
  press(input, "ArrowDown");
  assert.equal(active(input), "Figtree");
  press(input, "ArrowUp");
  press(input, "ArrowUp");
  assert.equal(active(input), "Source Sans 3", "above the first is the last");
  press(input, "Home");
  assert.equal(active(input), "Default");
  press(input, "End");
  press(input, "Enter");
  assert.equal(input.value, '"Source Sans 3"', "a name CSS cannot read bare goes in quotes");
  input.blur();
  input.focus();
  press(input, "ArrowDown");
  assert.equal(box().hidden, false, "the keyboard opens it too");
  input.blur();
  assert.equal(box().hidden, true);
});

test("Escape puts back what was there and never reaches the window behind", async () => {
  fresh();
  $("f-sans").value = "Georgia";
  const input = await opened("f-sans");
  let reached = 0;
  const hear = () => { reached += 1; };
  document.addEventListener("keydown", hear);
  type(input, "zzz");
  assert.match(box().querySelector(".fl-note").textContent, /No font with this name/);
  press(input, "Escape");
  assert.equal(input.value, "Georgia");
  assert.equal(box().hidden, true);
  assert.equal(reached, 0);
  press(input, "Escape");
  assert.equal(reached, 1, "with the list closed the key is the window's again");
  document.removeEventListener("keydown", hear);
  assert.deepEqual(saved, []);
  input.blur();
});

test("in the settings, Escape closes the list first and the settings only after", async () => {
  fresh();
  await app("hold-numbers");
  const settings = $("help").classList;
  settings.add("on");
  const input = await opened("f-sans");
  press(input, "Escape");
  assert.equal(box().hidden, true);
  assert.ok(settings.contains("on"), "the key was the list's");
  type(input, "Geo");
  press(input, "Escape");
  assert.equal(input.value, "");
  assert.ok(settings.contains("on"), "a half-typed name goes first");
  press(input, "Escape");
  assert.equal(settings.contains("on"), false);
  input.blur();
});

test("a half-typed name does not stay, a whole one does, and so does a stack written by hand", async () => {
  fresh();
  const input = await opened("f-sans");
  const leave = () => { input.dispatchEvent(new Event("change", { bubbles: true })); input.blur(); };
  type(input, "geor");
  leave();
  assert.equal(input.value, "");
  assert.deepEqual(saved, []);
  await opened("f-sans");
  type(input, "avenir next");
  leave();
  assert.equal(input.value, "Avenir Next");
  assert.equal(saved.at(-1).font.sans, "Avenir Next");
  await opened("f-sans");
  type(input, "Optima, Georgia, serif");
  leave();
  assert.equal(input.value, "Optima, Georgia, serif");
});

test("a field emptied by hand goes back to the default on Enter", async () => {
  fresh();
  $("f-sans").value = "Georgia";
  const input = await opened("f-sans");
  type(input, "");
  assert.equal(active(input), "Default");
  press(input, "Enter");
  assert.equal(input.value, "");
  assert.equal(saved.at(-1).font.sans, "a");
  input.blur();
});

test("the fields of code and terminal offer only the fonts where every letter has the same width", async () => {
  fresh();
  for (const id of ["f-mono", "f-font-code", "f-font-terminal"]) {
    const input = await opened(id);
    assert.deepEqual(names().slice(1), ["Geist Mono", "Hack", "Menlo"], id);
    input.blur();
  }
  const prompt = await opened("f-font-prompt");
  assert.ok(names().includes("Georgia"));
  assert.equal(names()[0], "Same as the interface");
  prompt.blur();
});

test("a font that is worn and not on this computer stays on the list", async () => {
  fresh();
  $("f-sans").value = '"Optima Nova", serif';
  const input = await opened("f-sans");
  assert.deepEqual(names().slice(0, 2), ["Default", "Optima Nova"]);
  assert.equal(rows()[1].getAttribute("aria-selected"), "true");
  input.blur();
});

test("a click on a row wears it, and the first row goes back to the default", async () => {
  fresh();
  const input = await opened("f-mono");
  rows().find((row) => row.textContent === "Hack").click();
  assert.equal(input.value, "Hack");
  assert.equal(saved.at(-1).font.mono, "Hack");
  input.click();
  rows()[0].click();
  assert.equal(input.value, "");
  assert.equal(saved.at(-1).font.mono, "b");
  input.blur();
});

test("names go bare or quoted as CSS asks, and the family of a stack is its first name", () => {
  assert.equal(quoted("DM Sans"), "DM Sans");
  assert.equal(quoted("Source Sans 3"), '"Source Sans 3"');
  assert.equal(quoted('Odd "One"'), '"Odd One"');
  assert.equal(familyOf('"Source Sans 3", serif'), "Source Sans 3");
  assert.equal(familyOf(""), "");
});
