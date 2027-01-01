import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { app, dom, state } from "./dom.mjs";

const realFetch = globalThis.fetch;
window.hiveLink = { open: () => ({ send() {}, close() {} }) };
globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ sessions: [] }), text: async () => "{}" });

const st = await state();
const { $ } = await app("core");
const { bootSolid } = await app("shared");
const { closeRelnotes, openRelnotes, stopPhase } = await app("tour");
await app("cell");
bootSolid();

const wait = (ms) => new Promise((go) => setTimeout(go, ms));
const item = () => document.querySelector('#cell-rail [data-go="alerts"]');
const point = (el, type, over = {}) => el.dispatchEvent(new dom.PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerType: "mouse", ...over }));
const press = (el, detail = 1) => el.dispatchEvent(new dom.MouseEvent("click", { bubbles: true, cancelable: true, detail }));

let on = false;
const panel = document.createElement("div");
panel.id = "doctor-panel";
document.body.append(panel);

const turn = (next) => {
  if (on === next) return;
  on = next;
  panel.innerHTML = on ? '<div class="dr-card"><button type="button">Fix</button></div>' : "";
  document.dispatchEvent(new dom.CustomEvent("hive:alerts-card"));
};

const look = (cell) => {
  document.body.classList.toggle("look-cell", cell);
  document.dispatchEvent(new dom.CustomEvent("hive:look"));
};

before(() => {
  window.hiveDoctorPanel = turn;
  window.hiveDoctorPanelOn = () => on;
  look(true);
});

beforeEach(() => {
  turn(false);
  closeRelnotes();
  st.alerts = { count: 1, state: "warn", items: [] };
  document.dispatchEvent(new dom.CustomEvent("hive:update"));
});

after(() => {
  stopPhase();
  look(false);
  delete window.hiveDoctorPanel;
  delete window.hiveDoctorPanelOn;
  globalThis.fetch = realFetch;
});

test("resting on the triangle opens the card, and leaving closes it", async () => {
  assert.equal(item().getAttribute("aria-haspopup"), "dialog");
  point(item(), "pointerenter", { bubbles: false });
  await wait(140);
  assert.equal(on, true);
  assert.equal(item().getAttribute("aria-expanded"), "true");
  point(item(), "pointerleave", { bubbles: false });
  await wait(320);
  assert.equal(on, false);
  assert.equal(item().getAttribute("aria-expanded"), "false");
});

test("the way from the triangle to the card does not close it", async () => {
  point(item(), "pointerenter", { bubbles: false });
  await wait(140);
  point(item(), "pointerleave", { bubbles: false });
  point(panel.querySelector("button"), "pointerover");
  await wait(320);
  assert.equal(on, true);
});

test("a click holds the card until the next click", async () => {
  press(item());
  assert.equal(on, true);
  point(item(), "pointerleave", { bubbles: false });
  await wait(320);
  assert.equal(on, true);
  press(item());
  assert.equal(on, false);
});

test("a click inside holds the card, and one outside closes it", async () => {
  point(item(), "pointerenter", { bubbles: false });
  await wait(140);
  point(panel.querySelector("button"), "pointerdown");
  point(item(), "pointerleave", { bubbles: false });
  await wait(320);
  assert.equal(on, true);
  point(document.body, "pointerdown");
  assert.equal(on, false);
});

test("the keyboard goes into the card and Escape brings it back", () => {
  press(item(), 0);
  assert.equal(document.activeElement, panel.querySelector("button"));
  document.activeElement.dispatchEvent(new dom.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  assert.equal(on, false);
  assert.equal(document.activeElement, item());
});

test("only one card of the rail is open at a time", () => {
  press(item());
  openRelnotes();
  assert.equal(on, false);
  press(item());
  assert.equal($("relnotes").hidden, true);
});

test("a change of look tells about the card again, so the new one finds its place", () => {
  const strip = readFileSync(new URL("../assets/status-strip.mjs", import.meta.url), "utf8");
  const listener = strip.slice(strip.indexOf('addEventListener("hive:look"'));
  assert.match(listener.slice(0, listener.indexOf("});")), /toldOn = null;\s*draw\(\);/);
});
