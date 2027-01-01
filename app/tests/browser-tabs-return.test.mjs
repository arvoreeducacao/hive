import test from "node:test";
import assert from "node:assert/strict";
import { app, dom, state } from "./dom.mjs";

Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 Electron/30.0.0 hive", configurable: true });

const KEY = "hive.web.tabs";
const WEEK = 7 * 24 * 60 * 60 * 1000;

localStorage.setItem(KEY, JSON.stringify({ old: [{ url: "https://example.com/old", title: "A private title", icon: "data:image/png;base64,AAAA" }] }));

const st = await state();
const web = await app("chat-and-panes");
const pages = await app("kept-pages");
const { $ } = await app("core");
const { render } = await app("arrange");
const { bootSolid } = await app("shared");

const stored = () => JSON.parse(localStorage.getItem(KEY) || "{}");

function fleet(names, more = {}) {
  st.data = { sessions: names.map((one) => (typeof one === "string" ? { name: one, state: "idle" } : { state: "idle", ...one })), spawning: [], archived: [], shut: [], pod: { up: false, name: "" }, ...more };
}

function restart() {
  for (const yard of web.webYards.values()) yard.remove();
  web.webYards.clear();
  web.webOfSeat.clear();
  web.drivenTab.clear();
  web.shutByThePerson.clear();
  web.webTouch.clear();
  web.browserApplied.clear();
  web.browsersPolled.once = false;
  st.webChat = null;
  $("webyard").innerHTML = "";
}

function clean() {
  restart();
  for (const name of Object.keys(stored())) pages.forgetPages(name);
}

function open(name, url) {
  const tab = web.addWebTab(name);
  tab.url = url;
  return tab;
}

async function tabsSaid(name, job = { act: "list" }) {
  const was = globalThis.fetch;
  let said = null;
  globalThis.fetch = async (_url, asked) => { said = JSON.parse(asked.body); return { ok: true, json: async () => ({}) }; };
  try { web.runBrowserTabs(name, "job", job); } finally { globalThis.fetch = was; }
  return said;
}

test("what an older version kept loses its titles and icons as soon as the app opens", () => {
  assert.deepEqual(stored().old, { urls: ["https://example.com/old"], active: 0, driven: -1 });
});

test("after a restart a chat has the same tabs, in the same order, with the same one in front and the same one driven", async () => {
  clean();
  fleet(["ada"]);
  open("ada", "https://example.com/one");
  web.landSeatOn("ada", "http://localhost:3000/two");
  open("ada", "file:///tmp/sample/three.html");
  open("ada", "https://example.com/four");
  web.webStateOf("ada").active = 2;
  web.paintYards();
  restart();
  web.driveBrowsers();
  const own = web.webOfSeat.get("ada");
  assert.deepEqual(own.tabs.map((one) => one.url), ["https://example.com/one", "http://localhost:3000/two", "file:///tmp/sample/three.html", "https://example.com/four"]);
  assert.equal(own.active, 2);
  assert.equal(web.tabOfSeatDriving("ada").url, "http://localhost:3000/two");
  const said = await tabsSaid("ada");
  assert.match(said.value, /2\. \(untitled\) http:\/\/localhost:3000\/two {2}← yours/);
});

test("the tabs come back asleep, and load when somebody looks at them", () => {
  clean();
  fleet(["ada"]);
  open("ada", "https://example.com/one");
  web.paintYards();
  restart();
  web.driveBrowsers();
  web.paintYards();
  assert.equal(web.webOfSeat.get("ada").asleep, true);
  assert.equal($("webyard").querySelectorAll("webview").length, 0, "opening the app loaded a page nobody asked for");
  web.touchWeb("ada");
  web.paintYards();
  assert.equal($("webyard").querySelector("webview").dataset.here, "https://example.com/one");
});

test("only addresses are kept, never a title, an icon or an empty tab", () => {
  clean();
  fleet(["ada"]);
  const tab = open("ada", "https://example.com/one");
  tab.title = "A private title";
  tab.icon = "data:image/png;base64,AAAA";
  web.addWebTab("ada");
  open("ada", "about:blank");
  web.paintYards();
  assert.deepEqual(stored().ada, { urls: ["https://example.com/one"], active: 0, driven: -1 });
});

test("an address the page changed without loading again is the one that comes back", () => {
  clean();
  fleet(["ada"]);
  const tab = open("ada", "https://example.com/");
  web.touchWeb("ada");
  web.paintYards();
  const frame = $("webyard").querySelector("webview");
  const inFrame = Object.assign(new dom.Event("did-navigate-in-page"), { url: "https://ads.example/", isMainFrame: false });
  frame.dispatchEvent(inFrame);
  assert.equal(tab.url, "https://example.com/", "a frame inside the page took the address of the tab");
  frame.dispatchEvent(Object.assign(new dom.Event("did-navigate-in-page"), { url: "https://example.com/item/7", isMainFrame: true }));
  assert.equal(frame.dataset.here, "https://example.com/item/7", "the next paint would load the page again");
  web.paintYards();
  assert.deepEqual(stored().ada.urls, ["https://example.com/item/7"]);
});

test("a tab the person closed does not come back, and closing one to the left keeps the same tab in front", () => {
  clean();
  fleet(["ada"]);
  const first = open("ada", "https://example.com/one");
  open("ada", "https://example.com/two");
  const third = open("ada", "https://example.com/three");
  web.closeWebTab("ada", first.id);
  assert.equal(web.webTabNow("ada").id, third.id);
  restart();
  web.driveBrowsers();
  assert.deepEqual(web.webOfSeat.get("ada").tabs.map((one) => one.url), ["https://example.com/two", "https://example.com/three"]);
  for (const tab of [...web.webOfSeat.get("ada").tabs]) web.closeWebTab("ada", tab.id);
  restart();
  web.driveBrowsers();
  assert.equal(web.webOfSeat.has("ada"), false);
  assert.equal(stored().ada, undefined);
});

test("closing the only tab in the panel is closing it, until a page is opened there again", () => {
  clean();
  fleet(["ada"]);
  st.LIMIT = 4;
  st.blocks = [{ id: "b1", label: "", manual: true, keys: ["ada"] }];
  st.block = 0;
  st.focus = 0;
  st.open = "ada";
  st.seatsKnown = true;
  bootSolid();
  web.landSeatOn("ada", "https://example.com/one");
  web.openBrowser("ada");
  render();
  render();
  assert.ok(stored().ada);
  document.querySelector('.art.sp[data-name="ada"] .sp-tab[data-tab="browser"] .sp-tx').click();
  render();
  assert.equal(stored().ada, undefined);
  web.landSeatOn("ada", "https://example.com/two");
  web.paintYards();
  assert.deepEqual(stored().ada.urls, ["https://example.com/two"]);
  st.blocks = [];
  st.open = null;
});

test("a closed or archived chat leaves nothing behind, and one that is only late keeps its tabs", () => {
  clean();
  fleet(["ada", "bea", "cleo"]);
  for (const name of ["ada", "bea", "cleo"]) open(name, `https://example.com/${name}`);
  web.paintYards();
  fleet([], { shut: ["ada"], archived: [{ name: "bea" }] });
  web.driveBrowsers();
  assert.deepEqual(Object.keys(stored()), ["cleo"]);
  restart();
  fleet(["cleo"]);
  web.driveBrowsers();
  assert.deepEqual(web.webOfSeat.get("cleo").tabs.map((one) => one.url), ["https://example.com/cleo"]);
  assert.equal(stored().cleo.gone, undefined);
});

test("a chat that vanished without a word is let go after a week", () => {
  clean();
  pages.keepPages("ada", { tabs: [{ id: "w1", kind: "web", url: "https://example.com/" }], active: 0 });
  const now = Date.now();
  pages.sweepPages(new Set(), new Set(), now);
  pages.sweepPages(new Set(), new Set(), now + WEEK - 1000);
  assert.ok(stored().ada);
  pages.sweepPages(new Set(), new Set(), now + WEEK + 1000);
  assert.equal(stored().ada, undefined);
});

test("an anonymous chat and a draft keep no address", () => {
  clean();
  pages.keepPages("ghost", { tabs: [{ id: "w1", kind: "web", url: "https://example.com/before" }], active: 0 });
  fleet([{ name: "ghost", anon: true }]);
  web.driveBrowsers();
  open("ghost", "https://example.com/");
  web.paintYards();
  pages.keepPages("draft:1", { tabs: [{ id: "w1", kind: "web", url: "https://example.com/" }], active: 0 });
  assert.deepEqual(stored(), {});
});

test("a page asked for before the window loaded again is not opened a second time, and a new one is", () => {
  clean();
  const seq = Date.now();
  const asked = (want) => fleet([{ name: "ada", browser: { want, ops: [] } }]);
  asked({ url: "https://example.com/start", seq });
  web.driveBrowsers();
  web.tabOfSeatDriving("ada").url = "https://example.com/later";
  web.paintYards();
  restart();
  web.driveBrowsers();
  assert.equal(web.tabOfSeatDriving("ada").url, "https://example.com/later", "the old address ran over where the page was");
  web.closeWebTab("ada", web.tabOfSeatDriving("ada").id);
  restart();
  web.driveBrowsers();
  assert.equal(web.webOfSeat.has("ada"), false, "a closed tab came back");
  restart();
  asked({ url: "https://example.com/new", seq: seq + 1 });
  web.driveBrowsers();
  assert.equal(web.tabOfSeatDriving("ada").url, "https://example.com/new", "a page asked for while the window was loading was lost");
});
