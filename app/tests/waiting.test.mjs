import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, until, views } from "./dom.mjs";

localStorage.setItem("hive.look", "cell");
document.body.classList.add("look-cell");

const st = await state();
const { phrase } = await app("core");
const lookAtBoot = st.look;
await views();
const { handWaitOver, waitHtml, wallHtml, wallShapeFrom, wallShapeOf } = await app("waiting");
const { WALL_KEY, rememberedWall } = await app("wall-memory");
const { emptyWallModel } = await app("tiles");
const { bootLook, setLook } = await app("preferences");
const { connectStructured, getStructured } = await app("chat-stretches");
const { closePeople, openPeople } = await app("people-place");

const drawn = (html) => {
  const box = document.createElement("div");
  box.innerHTML = html;
  return box.firstElementChild;
};

const delayOf = (el) => Number.parseInt(el.style.getPropertyValue("--wait-in"), 10);

const rest = (ms) => new Promise((done) => setTimeout(done, ms));

test("a wait says what it waits for to a screen reader and keeps the words off the page", () => {
  const el = drawn(waitHtml("rows", `the "log" of a<b & c`));
  assert.equal(el.getAttribute("role"), "status");
  assert.equal(el.getAttribute("aria-label"), `the "log" of a<b & c`);
  assert.equal(el.textContent, "");
});

test("a wait that just began stays hidden for 150 ms, so a quick answer never flashes", () => {
  assert.equal(delayOf(drawn(waitHtml("report"))), 150);
});

test("the same wait painted again goes on from where it was", async () => {
  const first = drawn(waitHtml("code"));
  document.body.append(first);
  await rest(60);
  const again = drawn(waitHtml("code"));
  assert.ok(delayOf(again) <= 100, `it began again: ${delayOf(again)} ms`);
  first.remove();
  assert.equal(delayOf(drawn(waitHtml("code"))), 150, "after it left the page, the next one is a new wait");
});

test("a wait on a page nobody sees does not make the next one show at once", async () => {
  const hidden = drawn(waitHtml("list"));
  hidden.checkVisibility = () => false;
  document.body.append(hidden);
  await rest(40);
  assert.equal(delayOf(drawn(waitHtml("list"))), 150);
  hidden.remove();
});

test("a wait handed over to another place goes on there", async () => {
  const wall = drawn(waitHtml("talk"));
  document.body.append(wall);
  await rest(60);
  handWaitOver("talk");
  wall.remove();
  assert.ok(delayOf(drawn(waitHtml("talk"))) <= 100);
});

test("the shape of the wall is kept as parts of the frame, without what is outside it", () => {
  const frame = { left: 100, top: 50, width: 1000, height: 500 };
  const tiles = [
    { left: 100, top: 50, width: 500, height: 500 },
    { left: 600, top: 50, width: 500, height: 250 },
    { left: 1200, top: 50, width: 500, height: 500 },
    { left: 100, top: 50, width: 10, height: 10 }
  ];
  assert.deepEqual(wallShapeOf(frame, tiles), [[0, 0, 50, 100], [50, 0, 50, 50]]);
  assert.deepEqual(wallShapeOf({ width: 0, height: 0 }, tiles), []);
});

test("a wall kept wrong on this machine is an empty wall, and never markup", () => {
  assert.deepEqual(wallShapeFrom(null), []);
  assert.deepEqual(wallShapeFrom("{"), []);
  assert.deepEqual(wallShapeFrom("{}"), []);
  assert.deepEqual(wallShapeFrom(`[["<b>",0,50,100],[0,0,50],[0,0,50,1e9],[0,0,50,100]]`), [[0, 0, 50, 100]]);
  assert.equal(wallShapeFrom(JSON.stringify(Array.from({ length: 40 }, () => [0, 0, 50, 100]))).length, 12);
});

test("until the chats are known the wall shows where they were, and never says there is none", () => {
  const was = st.seatsKnown;
  localStorage.setItem(WALL_KEY, "[[0,0,50,100],[50,0,50,100]]");
  st.seatsKnown = false;
  try {
    const model = emptyWallModel();
    assert.equal(model.head, phrase("Loading your chats"));
    assert.deepEqual(model.shape, rememberedWall());
    assert.deepEqual(model.rows, []);
    const wall = drawn(wallHtml(model.shape, model.head));
    assert.equal(wall.querySelectorAll(".wait-sheet").length, 2);
    st.seatsKnown = true;
    assert.equal(emptyWallModel().shape, undefined);
  } finally {
    st.seatsKnown = was;
    localStorage.removeItem(WALL_KEY);
  }
});

test("the look this machine used last is on before the settings answer, and a new choice replaces it", () => {
  assert.equal(lookAtBoot, "cell");
  let told = "";
  const hear = (ev) => { told = ev.detail; };
  document.addEventListener("hive:look", hear);
  bootLook();
  assert.equal(told, "cell");
  setLook("classic", true);
  assert.equal(localStorage.getItem("hive.look"), "classic");
  assert.equal(document.body.classList.contains("look-cell"), false);
  told = "";
  bootLook();
  assert.equal(told, "", "the classic look has nothing to put on at the start");
  setLook("cell", true);
  document.removeEventListener("hive:look", hear);
});

test("a chat waits in the shape of a talk until its first answer, even an empty one", async () => {
  let line = null;
  const linkWas = window.hiveLink;
  window.hiveLink = { open: (path, on) => { line = on; return { send() {}, close() {} }; } };
  const e = getStructured({ name: "wait-1", where: "local" });
  document.body.append(e.host);
  connectStructured(e);
  assert.equal(e.host.querySelector(".sv-wait .kp-wait").getAttribute("aria-label"), phrase("Loading the chat"));
  line.data("[]");
  await until(() => !e.host.querySelector(".sv-wait"), 2000);
  assert.equal(e.host.querySelector(".sv-wait"), null);
  e.host.remove();
  window.hiveLink = linkWas;
});

test("the classic look opens a chat as before, with no shape", () => {
  setLook("classic", true);
  const e = getStructured({ name: "wait-2", where: "local" });
  assert.equal(e.host.querySelector(".sv-wait"), null);
  setLook("cell", true);
});

test("People waits in the shape of people", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = () => new Promise(() => {});
  try {
    openPeople();
    assert.equal(document.querySelector("#people .kp-wait")?.dataset.wait, "people");
  } finally {
    closePeople();
    globalThis.fetch = real;
  }
});

test("the PRs page counts nothing until a list was read", async () => {
  const { openPrs, closePrs, paintPrChrome } = await app("thread");
  const real = globalThis.fetch;
  const was = { prs: st.prs, prsRead: st.prsRead, prsTrouble: st.prsTrouble };
  globalThis.fetch = () => new Promise(() => {});
  const every = () => document.querySelector("#pr-filter option").textContent;
  const wear = (on) => {
    document.body.classList.toggle("experience-raycast", on);
    document.dispatchEvent(new CustomEvent("hive:experience", { detail: { experience: on ? "raycast" : "current", was: on ? "current" : "raycast" } }));
  };
  wear(true);
  try {
    Object.assign(st, { prs: [], prsRead: false, prsTrouble: "" });
    openPrs();
    paintPrChrome();
    assert.deepEqual([document.getElementById("pr-count").textContent, every()], ["", phrase("All")]);
    Object.assign(st, { prsRead: true, prsTrouble: "GitHub is away" });
    paintPrChrome();
    assert.deepEqual([document.getElementById("pr-count").textContent, every()], ["", phrase("All")]);
    st.prsTrouble = "";
    paintPrChrome();
    assert.deepEqual([document.getElementById("pr-count").textContent, every()], [phrase("{n} open", { n: 0 }), `${phrase("All")} · 0`]);
  } finally {
    closePrs();
    wear(false);
    Object.assign(st, was);
    globalThis.fetch = real;
  }
});
