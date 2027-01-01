import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { app, state, until, views } from "./dom.mjs";

await state();
await views();
const { paintBackdrop } = await app("cell-backdrop");
const { spread } = await app("cell-motion");

const DARK = { "--bg": "#0C0C0C", "--txt": "#EDEBE7", "--txt-2": "#9C988F", "--txt-3": "#85817B" };
const LIGHT = { "--bg": "#FAFAF7", "--txt": "#1B1A17", "--txt-2": "#5E5A52", "--txt-3": "#767168" };

const worn = document.documentElement.classList;
const settled = () => new Promise((go) => setTimeout(go, 0));

let asked = [];
let landings = [];

function wear(theme) {
  for (const [name, value] of Object.entries(theme)) document.body.style.setProperty(name, value);
  paintBackdrop(true);
}

beforeEach(() => {
  asked = [];
  landings = [];
  window.hiveWindow = { act() {}, glass: (on, tone) => asked.push(on ? tone : "off") };
  document.body.classList.add("look-cell");
  wear(DARK);
  asked = [];
  document.startViewTransition = (apply) => {
    apply();
    return { ready: Promise.resolve(), finished: new Promise((go) => landings.push(go)) };
  };
});

afterEach(async () => {
  for (const land of landings) land();
  await settled();
  delete document.startViewTransition;
  document.body.classList.remove("look-cell");
  paintBackdrop();
  delete window.hiveWindow;
});

test("the glass behind the sidebar waits for the circle, and only then turns and clears", async () => {
  assert.equal(spread(() => wear(LIGHT)), true);
  assert.deepEqual(asked, [], "the glass is the one of the old theme while the circle opens");
  assert.equal(worn.contains("cell-glass-shut"), true, "the new theme brings its own ground");
  landings[0]();
  await settled();
  assert.deepEqual(asked, ["light"]);
  assert.equal(worn.contains("cell-spreading"), false);
  assert.equal(worn.contains("cell-glass-shut"), true, "the ground holds until the glass has turned");
  await until(() => worn.contains("cell-glass-clearing"));
  assert.equal(worn.contains("cell-glass-shut"), false);
  await until(() => !worn.contains("cell-glass-clearing"));
  assert.equal(worn.contains("cell-glass-clearing"), false);
});

test("between two themes of the same tone the glass stays as it is", async () => {
  spread(() => wear({ ...DARK, "--bg": "#1A1B26" }));
  assert.equal(worn.contains("cell-glass-shut"), false);
  landings[0]();
  await settled();
  assert.deepEqual(asked, []);
});

test("a second theme picked while the circle opens is the one the glass turns to", async () => {
  spread(() => wear(LIGHT));
  spread(() => wear(DARK));
  assert.equal(worn.contains("cell-glass-shut"), false, "back to the tone the glass still has");
  landings[0]();
  await settled();
  assert.equal(worn.contains("cell-spreading"), true, "the first circle does not undress the second");
  landings[1]();
  await settled();
  assert.deepEqual(asked, []);
  assert.equal(worn.contains("cell-spreading"), false);
});

test("where nothing can be animated the glass turns with the theme", () => {
  delete document.startViewTransition;
  assert.equal(spread(() => wear(LIGHT)), false);
  assert.deepEqual(asked, ["light"]);
});
