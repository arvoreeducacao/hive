import test from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, views } from "./dom.mjs";

Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 Electron/30.0.0 hive", configurable: true });

const st = await state();
await views();
const { $ } = await app("core");
const { render } = await app("arrange");
const web = await app("chat-and-panes");
const { VIEWPORT_LINGER, fitToPane, viewportOutlivedTheTurn } = await app("web-viewport");

const HELD = { width: 1366, height: 768, mobile: false };
const START = 1_000_000;
const AFTER = START + VIEWPORT_LINGER;

const seat = (name, seatState) => {
  st.LIMIT = 4;
  st.data = { sessions: [{ name, title: name, where: "local", state: seatState, kind: "chat" }], spawning: [], archived: [], pod: { up: false, name: "" } };
  st.blocks = [{ id: "b1", label: "", manual: true, keys: [name] }];
  st.block = 0;
  st.focus = 0;
  st.open = null;
  st.webChat = null;
  st.seatsKnown = true;
};

const bridge = (answer = { ok: true }) => {
  const calls = [];
  dom.seatBrowser = { emulate: async (id, params) => { calls.push([id, params]); return typeof answer === "function" ? answer() : answer; } };
  return calls;
};

const settled = () => new Promise((done) => setTimeout(done, 20));

test("the size holds while the turn runs, and while the AI waits for an answer", () => {
  for (const running of ["working", "needs", "stalled"]) {
    seat("ada", running);
    assert.equal(viewportOutlivedTheTurn("ada", [{ viewport: HELD }], { now: START }), false);
    assert.equal(viewportOutlivedTheTurn("ada", [{ viewport: HELD }], { now: AFTER }), false, `${running} let go of the size`);
  }
});

test("the raw state decides, not the label the person sees", () => {
  seat("ada", "answered");
  st.data.sessions[0].raw = "working";
  viewportOutlivedTheTurn("ada", [{ viewport: HELD }], { now: START });
  assert.equal(viewportOutlivedTheTurn("ada", [{ viewport: HELD }], { now: AFTER }), false);
});

test("once the turn ends the size outlives it only by the linger", () => {
  seat("bia", "idle");
  assert.equal(viewportOutlivedTheTurn("bia", [{ viewport: HELD }], { now: START }), false);
  assert.equal(viewportOutlivedTheTurn("bia", [{ viewport: HELD }], { now: AFTER - 1 }), false);
  assert.equal(viewportOutlivedTheTurn("bia", [{ viewport: HELD }], { now: AFTER }), true);
});

test("a browser tool still at work starts the linger again", () => {
  seat("cleo", "idle");
  viewportOutlivedTheTurn("cleo", [{ viewport: HELD }], { now: START });
  assert.equal(viewportOutlivedTheTurn("cleo", [{ viewport: HELD }], { now: AFTER, driving: true }), false);
  assert.equal(viewportOutlivedTheTurn("cleo", [{ viewport: HELD }], { now: AFTER + 1 }), false);
});

test("letting go clears the emulation and forgets the size", async () => {
  const calls = bridge();
  const tab = { viewport: HELD };
  assert.equal(await fitToPane({ getWebContentsId: () => 7 }, tab), true);
  assert.deepEqual(calls, [[7, null]]);
  assert.equal(tab.viewport, null);
});

test("a refused release keeps the size on screen, because the page is still held", async () => {
  bridge({ error: "not a seat browser tab" });
  const tab = { viewport: HELD };
  assert.equal(await fitToPane({ getWebContentsId: () => 7 }, tab), false);
  assert.equal(tab.viewport, HELD);
});

test("a size the AI sets while the old one is being released survives", async () => {
  const next = { width: 390, height: 844, mobile: true };
  const tab = { viewport: HELD };
  bridge(() => { tab.viewport = next; return { ok: true }; });
  await fitToPane({ getWebContentsId: () => 7 }, tab);
  assert.equal(tab.viewport, next);
});

test("the pane shows the held size, and a click fits the page back", async () => {
  const calls = bridge();
  seat("duda", "working");
  render();
  const tab = web.addWebTab("duda");
  tab.url = "https://example.com/one";
  web.touchWeb("duda");
  web.openBrowser("duda");
  const chip = document.querySelector(".art.web .web-size");
  assert.ok(chip, "the address bar has no size button");
  assert.equal(chip.hidden, true, "a page at the pane size says nothing");
  web.paintYards();
  const frame = web.webYards.get("duda").querySelector("webview");
  frame.getWebContentsId = () => 9;
  tab.viewport = { ...HELD };
  render();
  assert.equal(chip.hidden, false);
  assert.equal(chip.textContent.trim(), "1366\u00d7768");
  assert.match(chip.getAttribute("aria-label"), /1366\u00d7768/);
  chip.click();
  await settled();
  assert.deepEqual(calls, [[9, null]]);
  assert.equal(tab.viewport, null);
  assert.equal(chip.hidden, true);
  web.closeBrowser();
});

test("a page nobody has in front keeps the size the AI gave it", async () => {
  const calls = bridge();
  seat("eva", "idle");
  const tab = web.addWebTab("eva");
  tab.url = "https://example.com/one";
  web.touchWeb("eva");
  web.paintYards();
  $("webyard").querySelector('.yard[data-name="eva"] webview').getWebContentsId = () => 11;
  tab.viewport = { ...HELD };
  viewportOutlivedTheTurn("eva", [tab], { now: Date.now() - VIEWPORT_LINGER });
  web.paintYards();
  await settled();
  assert.deepEqual(calls, []);
  const box = dom.HTMLElement.prototype.getBoundingClientRect;
  dom.HTMLElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 });
  try {
    web.openBrowser("eva");
    web.paintYards();
    await settled();
  } finally { dom.HTMLElement.prototype.getBoundingClientRect = box; }
  assert.deepEqual(calls, [[11, null]], "opening the pane after the turn did not fit the page");
  assert.equal(tab.viewport, null);
  web.closeBrowser();
});

test("a page born again has no emulation, so it carries no size", () => {
  seat("fia", "working");
  const tab = web.addWebTab("fia");
  tab.url = "https://example.com/one";
  tab.viewport = { ...HELD };
  web.touchWeb("fia");
  web.paintYards();
  assert.equal(tab.viewport, null);
});
