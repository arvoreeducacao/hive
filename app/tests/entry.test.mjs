import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { app, state, until, views } from "./dom.mjs";

const script = readFileSync(new URL("../assets/entry.js", import.meta.url), "utf8");
new Function(script)();
const { KEY, VERSION, draw, paint, stretched } = window.hiveEntry;
const st = await state();
localStorage.setItem("hive.look", "cell");
document.body.classList.add("look-cell");
await views();
const { waitHtml } = await app("waiting");
const { marksOf } = await app("entry-picture");
const { enter, planNow } = await app("entry");
const { born, flipStart } = await app("seat-layout");
const { getStructured, connectStructured } = await app("chat-stretches");
const { applyFonts, keepWorn, wearKept } = await app("shared");
const root = document.documentElement;

const mark = (x, y, w, h, more = {}) => ({ x, y, w, h, css: {}, ...more });

const planOf = (more = {}) => ({
  v: VERSION,
  w: 1000,
  h: 600,
  page: { style: "--bg: #FAFDFF;", data: { "data-appearance": "light" } },
  body: { style: "--k-rail: 60px;", classes: ["experience-raycast", "look-cell"] },
  css: "",
  marks: [mark(16, 60, 100, 20, { text: "Books" }), mark(16, 560, 20, 20, { foot: true, svg: ["svg", { viewBox: "0 0 8 8" }, [["path", { d: "M0 0h8" }, []]]] })],
  sheets: [
    { x: 300, y: 10, w: 400, h: 580, css: { "background-color": "rgb(255, 255, 255)" }, wait: { x: 300, y: 50, w: 400, h: 440, pad: 18 }, marks: [mark(320, 20, 80, 16, { text: "Site" }), mark(660, 20, 16, 16), mark(312, 530, 376, 50)] },
    { x: 710, y: 10, w: 280, h: 580, css: {}, wait: null, marks: [] }
  ],
  ...more
});

const keep = (plan) => {
  localStorage.setItem("hive.look", "cell");
  localStorage.setItem(KEY, JSON.stringify(plan));
};

const clean = () => {
  document.getElementById("entry")?.remove();
  document.getElementById("entry-theme")?.remove();
  delete root.dataset.entering;
};

test("the entry draws the last screen before anything loads", () => {
  keep(planOf({ css: ".x { color: red; }" }));
  paint();
  const cover = document.getElementById("entry");
  assert.equal(root.dataset.entering, "");
  assert.equal(root.dataset.appearance, "light");
  assert.equal(root.style.getPropertyValue("--bg"), "#FAFDFF");
  assert.ok(document.body.classList.contains("look-cell"));
  assert.equal(document.getElementById("entry-theme").textContent, ".x { color: red; }");
  assert.equal(cover.querySelectorAll(".entry-sheet").length, 2);
  assert.equal(cover.querySelector(":scope > .entry-mark.says").textContent, "Books");
  assert.ok(cover.querySelector(":scope > .entry-mark svg path"));
  clean();
});

test("the light of the side stays behind the chats of the entry, and the app comes in front of them", () => {
  const css = (name) => readFileSync(new URL(`../assets/${name}.css`, import.meta.url), "utf8");
  const layer = (rule) => Number(/z-index: (-?\d+)/.exec(rule)?.[1] ?? 0);
  const light = css("cell").split("\n").find((line) => /^body\.look-cell::after[ ,]/.test(line));
  const cover = css("entry").split("\n").find((line) => line.startsWith("#entry {"));
  assert.ok(light && cover);
  assert.ok(layer(cover) > layer(light));
  keep(planOf());
  paint();
  assert.equal(document.body.firstElementChild.id, "entry");
  clean();
});

test("with no saved screen, another look, one chat alone or a broken save, the page opens as before", () => {
  localStorage.removeItem(KEY);
  paint();
  keep(planOf());
  localStorage.setItem("hive.look", "classic");
  paint();
  keep(planOf({ v: VERSION + 1 }));
  paint();
  localStorage.setItem(KEY, "{");
  paint();
  assert.equal(document.getElementById("entry"), null);
  assert.equal(root.hasAttribute("data-entering"), false);
});

test("a saved screen can neither fetch nor run anything", () => {
  const cover = draw(planOf({
    marks: [
      mark(0, 0, 9, 9, { css: { "background-image": "url(https://example.com/a.png)" } }),
      mark(0, 0, 9, 9, { css: { "mask-image": "url(\"data:image/svg+xml,x\")", color: "red" } }),
      mark(0, 0, 9, 9, { text: "<img src=x>" }),
      mark(0, 0, 9, 9, { svg: ["svg", { onload: "x()" }, [["script", {}, []], ["use", { href: "https://example.com/#a" }, []], ["use", { href: "#i-pen" }, []]]] })
    ],
    sheets: []
  }), 1000, 600);
  const [far, near, words, shape] = cover.children;
  assert.equal(far.style.getPropertyValue("background-image"), "");
  assert.match(near.style.getPropertyValue("mask-image"), /data:/);
  assert.equal(words.childElementCount, 0);
  assert.equal(shape.querySelector("script"), null);
  assert.equal(shape.firstElementChild.hasAttribute("onload"), false);
  assert.deepEqual([...shape.querySelectorAll("use")].map((one) => one.getAttribute("href")), [null, "#i-pen"]);
});

test("a window of another size stretches the chats and keeps the rail", () => {
  const { marks, sheets } = stretched(planOf(), 1200, 700);
  assert.deepEqual([marks[0].x, marks[0].y], [16, 60]);
  assert.equal(marks[1].y, 660);
  assert.equal(sheets[0].x, 300);
  assert.equal(Math.round(sheets[1].x + sheets[1].w), 1190);
  assert.equal(Math.round(sheets[0].h), 680);
  const wider = sheets[0].w - 400;
  const [name, button, composer] = sheets[0].marks;
  assert.deepEqual([name.x, name.w], [20, 80]);
  assert.equal(Math.round(button.x), Math.round(360 + wider));
  assert.deepEqual([composer.x, Math.round(composer.w), Math.round(composer.y)], [12, Math.round(376 + wider), 620]);
  assert.equal(Math.round(sheets[0].wait.w), Math.round(400 + wider));
});

test("the chat on its way has the same shape in the entry and in the app, and the app goes on from it", () => {
  keep(planOf());
  paint();
  const first = document.querySelector("#entry .kp-wait");
  const box = document.createElement("div");
  box.innerHTML = waitHtml("talk");
  assert.equal(box.firstElementChild.innerHTML.replaceAll(";\"", "\"").replace(/\s/g, ""), first.innerHTML.replaceAll(";\"", "\"").replace(/\s/g, ""));
  assert.ok(Number.parseInt(box.firstElementChild.style.getPropertyValue("--wait-in"), 10) <= -240);
  clean();
});

test("a chat that was already on the screen does not animate again while the app enters", () => {
  const tile = document.createElement("section");
  root.dataset.entering = "";
  born(tile);
  assert.equal(tile.classList.contains("born"), false);
  assert.equal(flipStart(), null);
  delete root.dataset.entering;
});

test("the entry leaves once the chats are known, even when something fails", async () => {
  keep(planOf());
  paint();
  st.seatsKnown = false;
  const done = enter().catch(() => {});
  await new Promise((go) => setTimeout(go, 60));
  assert.ok(document.getElementById("entry"));
  st.seatsKnown = true;
  await done;
  assert.equal(document.getElementById("entry"), null);
  assert.equal(root.hasAttribute("data-entering"), false);
});

test("the saved screen carries the colours and never the state of an entry", () => {
  root.dataset.entering = "";
  root.style.setProperty("--bg", "#FAFDFF");
  const plan = planNow();
  delete root.dataset.entering;
  assert.equal(plan.v, VERSION);
  assert.match(plan.page.style, /--bg: ?#FAFDFF/);
  assert.equal("data-entering" in plan.page.data, false);
  assert.ok(plan.body.classes.includes("look-cell"));
});

test("what a person typed is not saved with the screen", () => {
  const box = document.createElement("div");
  box.innerHTML = "<textarea placeholder=\"Ask\"></textarea>";
  const area = box.firstElementChild;
  document.body.append(box);
  area.getBoundingClientRect = box.getBoundingClientRect = () => ({ left: 10, top: 10, right: 210, bottom: 60, width: 200, height: 50 });
  const page = { left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600 };
  assert.deepEqual(marksOf(box, page).map((one) => one.text).filter(Boolean), ["Ask"]);
  area.value = "a secret";
  assert.deepEqual(marksOf(box, page).map((one) => one.text).filter(Boolean), []);
  box.remove();
});

test("the theme of the last session is worn before the settings arrive", () => {
  const font = { sans: "A", mono: "B", terminal: "", terminalSize: 13, chatLineHeight: 1.5, chatSpacing: 8 };
  st.fontDefaults = font;
  applyFonts(font);
  st.themeName = "Bonsai Light";
  st.contrast = 12;
  keepWorn();
  st.themeName = "Hive";
  st.contrast = 0;
  wearKept();
  assert.equal(st.themeName, "Bonsai Light");
  assert.equal(st.contrast, 12);
  document.body.classList.remove("look-cell");
  st.themeName = "Hive";
  wearKept();
  assert.equal(st.themeName, "Hive", "the classic look opens as before");
  document.body.classList.add("look-cell");
});

test("a chat shows up once, when it fills its height, and not five turns at a time", async () => {
  const linkWas = window.hiveLink;
  const real = globalThis.fetch;
  let line = null;
  let tall = 300;
  let pages = 0;
  window.hiveLink = { open: (path, on) => { if (path.startsWith("/events")) line = on; return { send() {}, close() {} }; } };
  globalThis.fetch = async (url) => ({
    json: async () => {
      if (!String(url).startsWith("/api/seat/earlier")) return {};
      pages += 1;
      tall += 300;
      return { events: [{ seq: 100 - pages * 10, type: "user", message: { role: "user", content: `turn ${pages}` } }], earlier: true };
    }
  });
  try {
    const e = getStructured({ name: "entry-fill", where: "local" });
    document.body.append(e.host);
    Object.defineProperty(e.scroll, "clientHeight", { get: () => 700 });
    Object.defineProperty(e.scroll, "scrollHeight", { get: () => tall });
    connectStructured(e);
    line.data(JSON.stringify([{ type: "driver", subtype: "windowed", turns: 5, turnsTotal: 40 }, { seq: 100, type: "user", message: { role: "user", content: "last" } }]));
    assert.ok(e.host.classList.contains("filling"));
    assert.ok(e.host.querySelector(".sv-wait"));
    await until(() => e.host.classList.contains("filled"), 2000);
    assert.equal(pages, 2);
    assert.equal(e.host.classList.contains("filling"), false);
    await until(() => !e.host.querySelector(".sv-wait"), 2000);
    assert.equal(e.host.classList.contains("filled"), false);
    e.host.remove();
  } finally {
    globalThis.fetch = real;
    window.hiveLink = linkWas;
  }
});
