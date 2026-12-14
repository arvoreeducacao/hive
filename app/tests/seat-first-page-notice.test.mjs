import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { app, state } from "./dom.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const polling = readFileSync(join(here, "..", "src", "app", "focus-navigation.js"), "utf8");
const drafts = readFileSync(join(here, "..", "src", "app", "draft-seat.js"), "utf8");
const words = readFileSync(join(here, "..", "assets", "i18n.mjs"), "utf8");

Object.defineProperty(navigator, "userAgent", { value: "Mozilla/5.0 Hive/1.0 Electron/38.0.0", configurable: true });

const st = await state();
const { driveBrowsers, webStateOf, browsersPolled } = await app("chat-and-panes");
const { announceSeatPages, hostOfPage } = await app("chimes-and-notices");

const reset = () => {
  st.webChat = "";
  st.open = "";
};

test("a seat already there when the app opens is not announced for the page it had", () => {
  reset();
  browsersPolled.once = false;
  st.data = { sessions: [{ name: "old", browser: { want: { url: "https://kept.example", seq: 101 } } }] };
  assert.deepEqual(driveBrowsers(), [], "the first poll only learns the fleet");
  assert.equal(webStateOf("old").tabs[0].url, "https://kept.example", "the page still loads");
});

test("the first page a seat opens is announced once, and later pages are not", () => {
  reset();
  st.data = { sessions: [{ name: "child", browser: null }] };
  assert.deepEqual(driveBrowsers(), []);
  st.data.sessions[0].browser = { want: { url: "localhost:3000/login", seq: 102 } };
  assert.deepEqual(driveBrowsers(), [{ name: "child", url: "http://localhost:3000/login" }]);
  assert.deepEqual(driveBrowsers(), [], "the same navigation is not announced again");
  st.data.sessions[0].browser.want = { url: "https://two.example", seq: 103 };
  assert.deepEqual(driveBrowsers(), [], "a seat that already has a page is not announced again");
  assert.equal(st.webChat, "", "the announcement never opens the pane by itself");
});

test("a seat born after the app opened is announced even when its first poll already carries the page", () => {
  reset();
  st.data = { sessions: [{ name: "born-browsing", browser: { want: { url: "https://fast.example", seq: 110 } } }] };
  assert.deepEqual(driveBrowsers(), [{ name: "born-browsing", url: "https://fast.example" }]);
});

test("a seat whose pane the person is already watching is not announced", () => {
  reset();
  st.data = { sessions: [{ name: "watched", browser: null }] };
  driveBrowsers();
  st.webChat = "watched";
  st.open = "watched";
  st.data.sessions[0].browser = { want: { url: "https://seen.example", seq: 104 } };
  assert.deepEqual(driveBrowsers(), []);
});

test("the notice names the seat and the host, and its button opens the pane beside", () => {
  reset();
  st.data = { sessions: [{ name: "child2", title: "check the login", browser: null }] };
  const stack = document.getElementById("canopyNotices");
  stack.innerHTML = "";
  announceSeatPages([{ name: "child2", url: "https://app.example/login?next=1" }]);
  const card = stack.querySelector(".cn-page");
  assert.ok(card, "a card shows");
  assert.match(card.textContent, /child2|check the login/);
  assert.match(card.querySelector(".cn-tab").textContent, /^app\.example$/);
  announceSeatPages([{ name: "child2", url: "https://app.example/again" }]);
  assert.equal(stack.querySelectorAll('.cn-page[data-seat="child2"]').length, 1, "one card per seat");
  stack.querySelector('.cn-page[data-seat="child2"] .cn-go').click();
  assert.equal(st.webChat, "child2", "see it beside opens the seat's browser");
  st.open = "child2";
  announceSeatPages([{ name: "child2", url: "https://app.example/third" }]);
  stack.querySelector('.cn-page[data-seat="child2"] .cn-go').click();
  assert.equal(st.webChat, "child2", "see it beside never closes a pane that is already open");
});

test("the host of a page reads like the page chip", () => {
  assert.equal(hostOfPage("http://localhost:3000/x"), "localhost:3000");
  assert.equal(hostOfPage("file:///tmp/pages/report.html"), "report.html");
  assert.equal(hostOfPage("not a url"), "not a url");
});

test("the poll hands the seats that opened a first page to the notice", () => {
  assert.match(polling, /const firstPages = driveBrowsers\(\);[\s\S]*?announceSeatPages\(firstPages\);/);
});

test("a new chat can open its browser before it is sent, and the chat it becomes keeps it", () => {
  assert.match(drafts, /querySelector\("\.t-web"\)\.addEventListener\("click", \(ev\) => \{ ev\.stopPropagation\(\); openBrowser\(it\.key\); \}\)/);
  assert.match(drafts, /if \(st\.webChat === d\.key\) st\.webChat = born;/);
  for (const said of ["opened a page", "open the browser beside", "open the browser beside — the new chat keeps it"]) {
    assert.ok(words.includes(`"${said}":`), `the interface translates "${said}"`);
  }
});
