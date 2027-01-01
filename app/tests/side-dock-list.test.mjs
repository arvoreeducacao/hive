import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Window } from "happy-dom";

const window = new Window({ url: "http://localhost/", settings: { disableJavaScriptFileLoading: true, disableJavaScriptEvaluation: true, disableCSSFileLoading: true } });
window.document.write(readFileSync(new URL("../assets/side-dock.html", import.meta.url), "utf8").replace(/<script.*<\/script>/, "").replace(/<link[^>]*>/, ""));
const { document } = window;
let clock = 100_000;
let under = null;
let hear = null;
const acts = [];
const said = [];
const moved = [];
document.elementFromPoint = () => under;
const timed = [];
window.Element.prototype.animate = function animate(frames, options) {
  moved.push([this.dataset?.key || this.textContent, frames]);
  timed.push([this.className, frames.length, options]);
  return { finished: Promise.resolve(), cancel() {}, play() {}, pause() {} };
};
Object.defineProperty(document.documentElement, "clientHeight", { value: 800 });
Object.defineProperty(document.documentElement, "clientWidth", { value: 1200 });
Object.defineProperty(globalThis, "performance", { value: { now: () => clock }, configurable: true });
Object.assign(globalThis, {
  window, document,
  localStorage: window.localStorage,
  matchMedia: () => ({ matches: false }),
  requestAnimationFrame: (run) => setTimeout(() => run(clock += 1000), 0)
});
window.hiveSideDock = {
  hear: (one) => { hear = one; },
  act: (what) => { acts.push(what); return Promise.resolve({ ok: true }); },
  over: (on) => said.push(["over", on]),
  drag() {}, drop() {}, menu() {}, ready() {}
};
await import("../assets/side-dock.mjs");

const rest = (ms = 5) => new Promise((done) => setTimeout(done, ms));
const dock = document.getElementById("dock");
const ago = (minutes) => new Date(Date.now() - minutes * 60_000 - 1000).toISOString();
const words = { needs: "Waiting", answered: "Finished", working: "Working", now: "just now", off: "off screen", idle: "Idle", newChat: "New chat", plan: "{done} of {total}", renewsIn: "renews in {when}", renewsAt: "renews {when}" };
const chat = (name, over = {}) => ({ name, title: name.toUpperCase(), state: "working", kids: 0, at: ago(7), line: "Reading a.js", plan: null, ...over });
const show = (chats, more = {}) => hear.model({ language: "en", calm: false, words, chats, rest: [], plans: [], ...more });
const over = (node, clientX = 600) => { under = node; document.dispatchEvent(new window.MouseEvent("mousemove", { clientX, clientY: 1 })); };
const row = (key) => document.querySelector(`[data-key="${key}"]`);
const shown = () => [...document.querySelectorAll(".chats .row")].map((one) => one.dataset.key);
const linesOf = (key) => [...row(key).querySelectorAll(".line span")].map((one) => one.textContent);
const sides = (key) => [...row(key).querySelectorAll(".side")].map((one) => one.textContent);
const cut = () => document.querySelector(".column").style.clipPath;
const press = (node, clientX) => node.dispatchEvent(new window.MouseEvent("click", { clientX, clientY: 20, detail: 1, bubbles: true, cancelable: true }));
const hexes = () => document.querySelector(".skin .bar").getAttribute("d");
const top = () => dock.style.transform;
const openUp = async (key) => { over(row(key)); await rest(130); };
const leave = async () => { over(null); await rest(320); };

hear.place({ spot: "1", side: "right", share: 0.5, foot: 0 });

test("the dot that says working moves thirty times a second, so the screen rests between two moves", async () => {
  show([chat("a")]);
  await rest(20);
  const [, frames, options] = timed.find(([name]) => name === "runner");
  assert.equal(options.iterations, Infinity);
  assert.equal(options.easing, `steps(${frames - 1})`);
  assert.equal(Math.round((1000 * (frames - 1)) / options.duration), 30);
});

test("the bar opens under the pointer, keeps every mark in its place and closes when the pointer leaves", async () => {
  show([chat("a"), chat("b", { plan: { done: 3, total: 5 } })]);
  await rest(20);
  const place = top();
  assert.equal(cut(), "inset(25px 0 25px 262px)");
  await openUp("chat:b");
  assert.ok(dock.classList.contains("open"));
  assert.equal(cut(), "inset(25px 0 25px 0px)");
  assert.equal(top(), place);
  assert.deepEqual(sides("chat:b"), ["7 min", "3 of 5"]);
  assert.deepEqual(said.at(-1), ["over", true]);
  await leave();
  assert.equal(dock.classList.contains("open"), false);
  assert.equal(cut(), "inset(25px 0 25px 262px)");
  assert.deepEqual(said.at(-1), ["over", false], "the clicks go through again");
});

test("a pointer that only passes by does not open it", async () => {
  over(row("chat:a"));
  over(null);
  await rest(130);
  assert.equal(dock.classList.contains("open"), false);
});

test("a click opens the chat, the one that waits inside another when there is one, and the plus a new one", () => {
  show([chat("a", { state: "needs", line: "Now?", to: "kid" }), chat("b")]);
  row("chat:a").click();
  row("chat:b").click();
  document.querySelector(".drop").click();
  assert.deepEqual(acts.splice(0), [{ do: "open", chat: "kid" }, { do: "open", chat: "b" }, { do: "new" }]);
  assert.equal(document.querySelectorAll("textarea, input").length, 0, "nothing here takes the keyboard");
});

test("the drop hangs in the curve at the end of the bar, and the pointer on it says its name without opening the list", async () => {
  const drop = document.querySelector(".drop");
  assert.equal(drop.getAttribute("aria-label"), "New chat");
  assert.equal(drop.style.transform, `translate(295px, ${Number.parseInt(dock.style.height, 10)}px)`);
  over(drop);
  await rest(130);
  assert.ok(drop.classList.contains("near"));
  assert.ok(dock.classList.contains("held"));
  assert.equal(dock.classList.contains("open"), false);
  await openUp("chat:b");
  assert.equal(drop.classList.contains("near"), false);
  assert.ok(dock.classList.contains("held"), "the drop stays whole while the pointer goes to the list");
  over(drop);
  await rest(320);
  assert.ok(dock.classList.contains("open"), "an open list stays open under the drop");
  await leave();
  assert.equal(dock.classList.contains("held"), false);
});

test("a choice closes the bar, and it stays closed until the pointer comes back", async () => {
  await openUp("chat:b");
  row("chat:b").click();
  assert.equal(dock.classList.contains("open"), false);
  await openUp("chat:b");
  assert.equal(dock.classList.contains("open"), false, "the pointer never left");
  await leave();
  await openUp("chat:b");
  assert.ok(dock.classList.contains("open"));
  await leave();
  acts.length = 0;
});

test("the live line fades in the open bar and just changes in the closed one", async () => {
  show([chat("a")]);
  moved.length = 0;
  show([chat("a", { line: "Running npm test" })]);
  assert.deepEqual(linesOf("chat:a"), ["Running npm test"]);
  assert.equal(moved.length, 0);
  await openUp("chat:a");
  moved.length = 0;
  show([chat("a", { line: "Changing a.js" })]);
  assert.deepEqual(linesOf("chat:a"), ["Running npm test", "Changing a.js"]);
  await rest();
  assert.deepEqual(linesOf("chat:a"), ["Changing a.js"]);
  assert.deepEqual(moved.map(([, frames]) => frames.map((one) => one.opacity)), [[0, 1], [1, 0]]);
  await leave();
});

test("a chat that starts to wait travels to its new place and calls once, and one that finishes does not call", async () => {
  show([chat("a"), chat("b"), chat("c")]);
  await rest(20);
  moved.length = 0;
  show([chat("c", { state: "needs", line: "Now?" }), chat("a"), chat("b")]);
  const went = Object.fromEntries(moved.filter(([, frames]) => frames[0].translate).map(([key, frames]) => [key, frames[0].translate]));
  assert.deepEqual(went, { "chat:c": "0px 88px", "chat:a": "0px -44px", "chat:b": "0px -44px" });
  assert.equal(moved.filter(([, frames]) => frames.at(-1).transform === "scale(1.75)").length, 1);
  moved.length = 0;
  show([chat("c", { state: "answered", line: "Done." }), chat("a"), chat("b")]);
  assert.equal(moved.filter(([, frames]) => frames.at(-1).transform === "scale(1.75)").length, 0);
});

test("the chats off the screen are one line: a click opens them under it, another folds them, and closing the bar folds them too", async () => {
  show([chat("a"), chat("b")], { rest: [chat("x"), chat("y")] });
  assert.deepEqual(shown(), ["chat:a", "chat:b", "more"]);
  assert.equal(row("more").textContent, "+2off screen");
  assert.equal(row("more").getAttribute("aria-label"), "2 off screen");
  await openUp("more");
  await rest(480);
  assert.deepEqual(shown(), ["chat:a", "chat:b", "more"], "a pointer that rests there opens nothing");
  row("more").click();
  assert.deepEqual(shown(), ["chat:a", "chat:b", "more", "chat:x", "chat:y"]);
  assert.equal(row("more").getAttribute("aria-expanded"), "true");
  await rest(20);
  assert.equal(document.querySelector(".chats").style.height, `${4 * 44 + 30}px`);
  assert.equal(document.querySelector(".chats").classList.contains("long"), false);
  row("more").click();
  await rest(20);
  assert.deepEqual(shown(), ["chat:a", "chat:b", "more"]);
  assert.equal(document.querySelector(".chats").style.height, `${2 * 44 + 30}px`);
  row("more").click();
  await leave();
  assert.deepEqual(shown(), ["chat:a", "chat:b", "more"]);
});

test("more chats than the screen holds scroll, and the usage stays in sight", async () => {
  show(Array.from({ length: 5 }, (_, at) => chat(`m${at}`)), { rest: Array.from({ length: 40 }, (_, at) => chat(`r${at}`)) });
  await openUp("more");
  row("more").click();
  await rest(20);
  const list = document.querySelector(".chats");
  assert.equal(shown().length, 46);
  assert.ok(list.classList.contains("long"));
  assert.equal(Number.parseInt(dock.style.height, 10), 780);
  assert.equal(top(), "translateY(0px)");
  await leave();
});

test("an open ring says the plan, how much is used and when it renews, with the tightest limit always there", async () => {
  const until = (minutes) => new Date(Date.now() + minutes * 60_000 + 500).toISOString();
  const meter = (name, percent, resets) => ({ name, percent, hot: percent >= 80, resets });
  show([], { plans: [{ key: "claude", name: "Claude", account: "", color: "#fff", percent: 91, hot: true, brand: { box: "0 0 1 1", art: "" }, meters: [meter("Session", 20, until(51)), meter("Week", 40, until(200)), meter("Week · Opus", 91, until(200))] }] });
  await rest(20);
  assert.deepEqual([...document.querySelectorAll(".meter")].map((one) => one.textContent), ["Session 20%renews in 51 min", "Week · Opus 91%renews in 3 hr 20 min"]);
  row("plan:claude").click();
  assert.deepEqual(acts.at(-1), { do: "usage" });
});

test("a plan with many accounts says one line for each, with the free one on the ring and the spent one last", async () => {
  const until = (minutes) => new Date(Date.now() + minutes * 60_000 + 500).toISOString();
  const account = (name, percent, resets) => ({ name, percent, resets });
  const plan = { key: "claude", name: "Claude", color: "#fff", percent: 19, hot: false, brand: { box: "0 0 1 1", art: "" }, meters: [], accounts: [account("home", 19, until(160)), account("work", 61, ""), account("spent", 100, until(51))] };
  show([], { plans: [plan] });
  assert.equal(row("plan:claude").querySelector(".slot b").textContent, "19%");
  assert.deepEqual([...document.querySelectorAll(".meter")].map((one) => one.textContent), ["home19%renews in 2 hr 40 min", "work61%", "spent100%renews in 51 min"]);
  assert.equal(document.querySelectorAll(".hot").length, 0);
  assert.equal(row("plan:claude").querySelector(".top").hidden, true);
  assert.equal(row("plan:claude").style.height, "80px");
  show([], { plans: [{ ...plan, accounts: [...plan.accounts, account("more", 100, ""), account("last", 100, "")] }] });
  assert.equal(row("plan:claude").style.height, "96px");
});

test("with less motion nothing travels: the bar and its rows only fade", async () => {
  show([chat("a"), chat("b")], { calm: true });
  await rest(20);
  moved.length = 0;
  show([chat("b", { state: "needs", line: "Now?" }), chat("a")], { calm: true });
  await openUp("chat:a");
  assert.equal(cut(), "inset(25px 0 25px 0px)");
  assert.ok(moved.length > 0);
  assert.deepEqual(moved.filter(([, frames]) => frames.some((one) => one.transform || one.translate)), []);
  await leave();
});

test("on the left side the bar opens the other way", async () => {
  hear.place({ spot: "1", side: "left", share: 0.5, foot: 0 });
  await rest(20);
  assert.equal(cut(), "inset(25px 262px 25px 0)");
});

test("with the Hive in front of it the bar becomes a tongue, and it opens from there with a longer rest", async () => {
  hear.place({ spot: "1", side: "right", share: 0.5, foot: 0 });
  show([chat("a"), chat("b")]);
  await rest(20);
  const bar = hexes();
  hear.front({ x: -500, y: 0, width: 1640, height: 800 });
  await rest(20);
  assert.equal(hexes(), bar, "a window that does not touch it changes nothing");
  hear.front({ x: 0, y: 0, width: 1200, height: 800 });
  await rest(20);
  assert.ok(dock.classList.contains("tucked"));
  assert.match(hexes(), /^M8 0/);
  over(document.querySelector(".skin .bar"));
  await rest(130);
  assert.equal(dock.classList.contains("open"), false);
  await rest(150);
  assert.ok(dock.classList.contains("open"));
  assert.equal(dock.classList.contains("tucked"), false);
  assert.equal(cut(), "inset(25px 0 25px 0px)");
  await leave();
  assert.match(hexes(), /^M8 0/);
  hear.front(null);
  await rest(20);
  assert.equal(hexes(), bar);
});

test("a click on the tongue opens the list and chooses nothing", async () => {
  hear.front({ x: 0, y: 0, width: 1200, height: 800 });
  await rest(20);
  acts.length = 0;
  press(document.querySelector(".skin .bar"), 1198);
  assert.ok(dock.classList.contains("open"));
  assert.deepEqual(acts, []);
  over(row("chat:a"));
  await leave();
  hear.front(null);
  await rest(20);
});

test("on the top edge the bar lies down and opens into the same list, centered on it", async () => {
  hear.place({ spot: "1", side: "top", share: 0.5, foot: 0 });
  await rest(20);
  assert.equal(dock.style.width, "168px");
  assert.equal(top(), "translateX(516px)");
  assert.ok(dock.classList.contains("flying"));
  assert.match(row("chat:a").style.transform, /^translate\(/);
  await openUp("chat:b");
  assert.equal(dock.style.width, "370px");
  assert.equal(top(), "translateX(415px)");
  assert.equal(dock.classList.contains("flying"), false);
  assert.equal(document.querySelector(".drop").style.transform, "translate(370px, 25px)");
  assert.equal(row("chat:a").style.transform, "");
  assert.equal(cut(), "inset(0 0px 0px 0px)");
  await leave();
  assert.equal(dock.style.width, "168px");
});

test("lying down, a click takes the mark that was under the pointer, even while the marks travel to the list", async () => {
  acts.length = 0;
  press(row("chat:b"), 560);
  press(row("chat:a"), 610);
  press(row("chat:b"), 650);
  press(document.querySelector(".drop"), 610);
  assert.deepEqual(acts.splice(0), [{ do: "open", chat: "a" }, { do: "open", chat: "b" }, { do: "new" }]);
  over(null);
  over(row("chat:b"));
  show([chat("a"), chat("b")], { rest: [chat("x")] });
  await rest(20);
  row("more").click();
  assert.ok(dock.classList.contains("open"));
  press(row("chat:a"), 590);
  row("more").click();
  press(document.querySelector(".drop"), 590);
  assert.deepEqual(acts.splice(0), [{ do: "open", chat: "b" }, { do: "new" }]);
  await leave();
});

test("a wide bar opens under the pointer, never away from it", async () => {
  show(Array.from({ length: 16 }, (_, at) => chat(`w${at}`)));
  await rest(20);
  over(row("chat:w0"), 270);
  await rest(130);
  assert.ok(dock.classList.contains("open"));
  const start = Number(top().match(/([\d.]+)px/)[1]) + 25;
  assert.ok(start < 270 && start + 320 > 270, `the list starts at ${start}`);
  await leave();
});
