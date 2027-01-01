import test from "node:test";
import assert from "node:assert/strict";
import { app } from "./dom.mjs";

const { downloadSaid, downloadsOf, openDownloads, paintDownloads, sizeSay, startWebDownloads, waitForDownloads } = await app("web-downloads");

const acts = [];
const told = [];
const settled = [];
let driven = "t1";
let hands = false;
let act = async () => ({ ok: true });

window.seatBrowser = { onDownload: () => {}, downloadAct: async (id, what) => { acts.push([id, what]); return act(); } };

const pane = document.createElement("div");
pane.className = "art web";
pane.innerHTML = `<form class="web-url"><input><span class="web-more"></span></form>`;
document.body.appendChild(pane);

startWebDownloads({
  pageOf: (id) => (id === 7 ? { name: "ana", tab: { id: "t1" } } : null),
  tabDriven: () => driven,
  handsOn: () => hands,
  tell: (name, line) => told.push(line),
  settle: (...said) => settled.push(said),
  repaint: () => paintDownloads(pane, "ana")
});

const say = (id, more = {}) => downloadSaid({ id, wcId: 7, name: "report.csv", path: "/d/report.csv", from: "", bytes: 0, total: 2048, state: "running", at: Date.now(), fresh: false, ...more });
const row = (id) => pane.querySelector(`[data-id="${id}"]`);

test("a size reads the way a person says it", () => {
  assert.deepEqual([sizeSay(12), sizeSay(2048), sizeSay(3.8 * 1024 ** 2), sizeSay(2 * 1024 ** 3), sizeSay(undefined)], ["12 B", "2 kB", "3.8 MB", "2.0 GB", "0 B"]);
});

test("nothing is drawn until a page downloads something", () => {
  paintDownloads(pane, "ana");
  assert.equal(pane.querySelector(".web-dl").hidden, true);
});

test("a download shows its name and progress, and the chat hears it when its own tab did it", () => {
  say("d1");
  assert.equal(pane.querySelector(".web-dl").hidden, false);
  assert.equal(pane.querySelector(".web-dl").dataset.state, "running");
  assert.equal(row("d1").querySelector("b").textContent, "report.csv");
  say("d1", { bytes: 1024 });
  assert.equal(row("d1").querySelector("small").textContent, "1 kB of 2 kB");
  assert.equal(Number(row("d1").querySelector("progress").getAttribute("value") || row("d1").querySelector("progress").value), 1024);
  assert.match(told.at(-1)(), /a download started: report\.csv/);
  assert.equal(settled.length, 1);
});

test("the person cancels one on its way, and opens or shows one that is done", async () => {
  row("d1").querySelector('[data-dl="cancel"]').click();
  say("d1", { state: "done", bytes: 2048 });
  assert.match(pane.querySelector(".web-dl-live").textContent, /report\.csv/, "who cannot see the screen hears it ended");
  row("d1").querySelector('[data-dl="open"]').click();
  row("d1").querySelector('[data-dl="reveal"]').click();
  assert.deepEqual(acts, [["d1", "cancel"], ["d1", "open"], ["d1", "reveal"]]);
  act = async () => ({ error: "that file is not there anymore" });
  row("d1").querySelector('[data-dl="open"]').click();
  await new Promise((done) => setTimeout(done, 0));
  assert.match(row("d1").querySelector("small").textContent, /not there anymore/);
});

test("the chat waits for the one on its way and gets the path, once", async () => {
  await waitForDownloads("ana", 0);
  say("d2", { name: "big.zip", path: "/d/big.zip" });
  const waiting = waitForDownloads("ana", 5);
  setTimeout(() => say("d2", { name: "big.zip", path: "/d/big.zip", state: "done", bytes: 2048 }), 20);
  const list = await waiting;
  assert.deepEqual([list.at(-1).name, list.at(-1).state, list.at(-1).path], ["big.zip", "done", "/d/big.zip"]);
  const started = Date.now();
  await waitForDownloads("ana", 0);
  assert.ok(Date.now() - started < 500);
});

test("a download of a tab the person is on stays between the person and the page", () => {
  driven = "t9";
  const before = told.length;
  say("d3", { name: "mine.pdf" });
  assert.equal(told.length, before);
  hands = true;
  say("d4", { name: "theirs.pdf" });
  assert.equal(told.length, before + 1, "unless it was the chat's own hands that clicked");
});

test("a download of a page nobody knows is not shown to anybody", () => {
  downloadSaid({ id: "d9", wcId: 999, name: "x", state: "running" });
  assert.equal(downloadsOf("ana").some((one) => one.id === "d9"), false);
});

test("the list opens from the menu and Escape closes it, back on the button", () => {
  openDownloads(pane);
  assert.equal(pane.querySelector(".web-dl-list").hidden, false);
  assert.equal(pane.querySelector(".web-dl-button").getAttribute("aria-expanded"), "true");
  document.activeElement.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  assert.equal(pane.querySelector(".web-dl-list").hidden, true);
  assert.equal(document.activeElement, pane.querySelector(".web-dl-button"));
});

test("a name is text, never markup", () => {
  say("d5", { name: "<img src=x>.csv" });
  assert.equal(row("d5").querySelector("img"), null);
  assert.equal(row("d5").querySelector("b").textContent, "<img src=x>.csv");
});
