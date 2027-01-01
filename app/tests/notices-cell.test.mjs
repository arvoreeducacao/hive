import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state } from "./dom.mjs";

const realFetch = globalThis.fetch;
window.hiveLink = { open: () => ({ send() {}, close() {} }) };

const st = await state();
const { $ } = await app("core");
const { bootSolid } = await app("shared");
const { applyUpdate, closeRelnotes, paintUpdate, stopPhase } = await app("tour");
const { closeResPop, openResPop } = await app("resources");
await app("cell");
bootSolid();

const settle = async () => { for (let i = 0; i < 8; i += 1) await new Promise((go) => setTimeout(go, 0)); };
const newer = (over = {}) => ({ behind: 2, tag: "hive-1", number: 9, via: "release", packaged: true, assetSize: 2097152, notes: [{ kind: "new", text: "a list" }, { kind: "fixed", text: "a search" }], ...over });
const item = () => document.querySelector('#cell-rail [data-go="update"]');
const press = (el) => el.dispatchEvent(new dom.MouseEvent("click", { bubbles: true, cancelable: true }));
const json = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });

const look = (on) => {
  document.body.classList.toggle("look-cell", on);
  document.dispatchEvent(new dom.CustomEvent("hive:look"));
};

before(() => look(true));

beforeEach(() => {
  globalThis.fetch = async () => json({ sessions: [] });
  Object.assign(st, { updating: false, updateWork: null, held: null, resources: null });
  closeRelnotes();
  closeResPop();
  paintUpdate({ behind: 0 });
});

after(() => {
  stopPhase();
  look(false);
  globalThis.fetch = realFetch;
});

test("the rail offers the update only when there is a newer version", () => {
  assert.equal(item(), null);
  paintUpdate(newer());
  assert.ok(item());
  assert.equal(item().getAttribute("aria-label"), "Update Hive");
  paintUpdate({ behind: 0 });
  assert.equal(item(), null);
});

test("the rail item opens the window, and a second press closes it", () => {
  paintUpdate(newer());
  press(item());
  assert.equal($("relnotes").hidden, false);
  press(item());
  assert.equal($("relnotes").hidden, true);
});

test("a press outside the window closes it", () => {
  paintUpdate(newer());
  press(item());
  press(document.body);
  assert.equal($("relnotes").hidden, true);
});

test("the window stays open while the update runs, and says so", async () => {
  paintUpdate(newer());
  press(item());
  globalThis.fetch = () => new Promise(() => {});
  applyUpdate();
  await settle();
  assert.equal($("relnotes").hidden, false);
  assert.equal($("rp-go").disabled, true);
  assert.equal($("rp-go").textContent, "Getting ready…");
  assert.equal($("rp-later").hidden, true);
});

test("an update that failed gives the button back and says why", async () => {
  paintUpdate(newer());
  press(item());
  globalThis.fetch = async (url) => json(String(url).startsWith("/api/update/apply") ? { error: "no zip in that release" } : newer());
  await applyUpdate();
  await settle();
  assert.equal($("rp-go").disabled, false);
  assert.equal($("rp-go").textContent, "Try again");
  assert.match($("rp-why").textContent, /no zip in that release/);
  assert.ok(item());
});

test("memory that is still being measured shows its place, not a word", () => {
  globalThis.fetch = () => new Promise(() => {});
  openResPop("memory");
  assert.equal($("respop").querySelector(".name").textContent, "Memory");
  assert.equal($("respop").querySelectorAll(".kp-sk").length, 3);
});

test("a computer that could not be measured says so and tries again", async () => {
  let asked = 0;
  globalThis.fetch = async () => { asked += 1; throw new Error("offline"); };
  openResPop("disk");
  await settle();
  assert.match($("respop").textContent, /Could not measure this computer\./);
  const again = $("respop").querySelector(".rs-link");
  assert.equal(again.textContent, "Try again");
  const before = asked;
  press(again);
  await settle();
  assert.ok(asked > before);
  assert.match($("respop").textContent, /Could not measure this computer\./);
});
