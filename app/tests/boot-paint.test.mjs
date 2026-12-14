import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, state, views } from "./dom.mjs";
import { RAIL_SNAPSHOT_KEY, RAIL_SNAPSHOT_ROWS, RAIL_SNAPSHOT_TITLE, railGhostsOf, railSnapshotOf, railSnapshotStore } from "../src/app/rail-snapshot.js";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const read = (rel) => readFileSync(join(HERE, rel), "utf8");
const core = read("src/app/core.js");
const focus = read("src/app/focus-navigation.js");
const page = read("app.html");
const server = read("server.mjs");

const cut = (text, from, to, where) => {
  const a = text.indexOf(from);
  const b = text.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a, `could not cut ${from} … ${to} out of ${where}`);
  return text.slice(a, b);
};

const fontsWaiting = [];
Object.defineProperty(document, "fonts", { value: { load: () => new Promise((done) => { fontsWaiting.push(done); }), check: () => true, ready: Promise.resolve() }, configurable: true });

const st = await state();
const evaluated = await Promise.race([app("core").then(() => true), new Promise((done) => setTimeout(() => done(false), 3000))]);
await views();
const mirror = await app("mirror");

test("the page code runs to the end while the terminal fonts are still on their way", () => {
  assert.equal(evaluated, true, "a font that never arrives held up every module, and the first paint with it");
  assert.doesNotMatch(core, /^await /m, "a top-level await in core.js holds every module that imports it");
  assert.ok(fontsWaiting.length >= 4, "the fonts were never asked for");
  for (const done of fontsWaiting) done([]);
});

test("the first look at the seats still waits for the terminal fonts, so no terminal measures a fallback face", () => {
  assert.match(core, /const fontsLoaded = Promise\.all\(/);
  assert.match(core, /document\.fonts\.load\(face\)\.catch\(\(\) => \{\}\)/, "a face that fails to load must not stop the seats from showing");
  const pull = cut(focus, "async function pull()", "\n}\n", "focus-navigation.js");
  assert.match(pull, /await Promise\.all\(\[apiGet\("\/api\/hive"\), fontsLoaded\]\)/, "the fonts load alongside the first poll, not before it");
  assert.ok(pull.indexOf("fontsLoaded") < pull.indexOf("st.seatsKnown = true"), "a tile and its terminal open only after seatsKnown");
});

test("every face the code waits for starts loading from the head of the page", () => {
  const faces = [...core.matchAll(/'(?:400|700) 12px "Geist Mono"'|"(?:italic )?(?:400|700) 12px Hack"/g)].map((hit) => hit[0]);
  assert.equal(faces.length, 6, "this test lost its subject");
  const head = page.slice(0, page.indexOf("</head>"));
  const preloads = [...head.matchAll(/<link rel="preload" href="(\/assets\/fonts\/[^"]+\.woff2)" as="font" type="font\/woff2" crossorigin \/>/g)].map((hit) => hit[1]);
  for (const file of ["hack-regular", "hack-bold", "hack-italic", "hack-bolditalic", "geistmono-normal-latin"]) {
    assert.ok(preloads.includes(`/assets/fonts/${file}.woff2`), `${file} is waited for but not preloaded`);
  }
  for (const href of preloads) {
    assert.ok(server.includes(`"${href}":`), `${href} is preloaded but STATIC does not serve it`);
    assert.ok(page.includes(`url("${href}")`), `${href} is preloaded but no @font-face uses it, so it is fetched for nothing`);
  }
  assert.ok(head.indexOf('rel="preload"') < head.indexOf("<style>"), "the preloads come before the sheet that names the faces");
});

test("the snapshot keeps only the titles of the rows the rail showed, trimmed and capped", () => {
  const groups = [
    { items: [{ key: "a", title: "  Fix   the\nlogin  ", hint: "secret hint", meta: "3m" }, { key: "b", title: "" }] },
    { items: Array.from({ length: RAIL_SNAPSHOT_ROWS + 5 }, (_, n) => ({ key: `s${n}`, title: `${"x".repeat(RAIL_SNAPSHOT_TITLE + 20)}${n}` })) }
  ];
  const kept = railSnapshotOf(groups);
  assert.equal(kept[0], "Fix the login");
  assert.equal(kept.length, RAIL_SNAPSHOT_ROWS);
  assert.ok(kept.every((title) => typeof title === "string" && title.length <= RAIL_SNAPSHOT_TITLE));
  assert.deepEqual(railSnapshotOf([{ items: [{ key: "a", title: "One", kids: { items: [{ key: "k", title: "A subchat" }] } }] }]), ["One"], "subchats stay out");
  assert.deepEqual(railSnapshotOf(undefined), []);
});

test("a snapshot that is broken, too big or the wrong shape paints nothing it should not", () => {
  assert.deepEqual(railGhostsOf(null), []);
  assert.deepEqual(railGhostsOf("not json"), []);
  assert.deepEqual(railGhostsOf('{"a":1}'), []);
  assert.deepEqual(railGhostsOf('["One", 2, null, "", {"x":1}, "Two"]'), ["One", "Two"]);
  const huge = JSON.stringify(Array.from({ length: 500 }, (_, n) => `${"y".repeat(400)}${n}`));
  const ghosts = railGhostsOf(huge);
  assert.equal(ghosts.length, RAIL_SNAPSHOT_ROWS);
  assert.ok(ghosts.every((title) => title.length <= RAIL_SNAPSHOT_TITLE));
});

test("the snapshot is written only when the rail changed, and a full storage never breaks the paint", () => {
  const writes = [];
  const store = railSnapshotStore({ setItem: (key, value) => writes.push([key, value]), getItem: () => '["Kept"]' });
  store.keep([{ items: [{ title: "One" }] }]);
  store.keep([{ items: [{ title: "One" }] }]);
  store.keep([{ items: [{ title: "Two" }] }]);
  assert.deepEqual(writes, [[RAIL_SNAPSHOT_KEY, '["One"]'], [RAIL_SNAPSHOT_KEY, '["Two"]']]);
  assert.deepEqual(store.ghosts(), ["Kept"]);
  const full = railSnapshotStore({ setItem: () => { throw new Error("QuotaExceededError"); }, getItem: () => { throw new Error("denied"); } });
  assert.doesNotThrow(() => full.keep([{ items: [{ title: "One" }] }]));
  assert.deepEqual(full.ghosts(), []);
});

const seat = (name, over = {}) => ({ name, where: "local", state: "idle", ...over });

const world = ({ sessions, known, query = "" }) => {
  st.seatsKnown = false;
  st.railShows = "all";
  st.railQuery = query;
  st.railSearching = !!query;
  st.block = 0;
  st.space = "w0";
  st.open = null;
  st.blocks = [{ id: "b1", ws: "w0", keys: sessions.map((s) => s.name) }];
  st.data = { pod: { up: false, name: "" }, sessions, archived: [], spawning: [] };
  st.seatsKnown = known;
};

test("before the first poll the rail paints the chats it showed last time, inert, and the live rail takes their place", () => {
  document.body.classList.add("experience-raycast");
  localStorage.removeItem(RAIL_SNAPSHOT_KEY);
  world({ sessions: [seat("a", { title: "Fix the login" }), seat("b", { title: "Ship the export" })], known: true });
  mirror.paintRail();
  const saved = JSON.parse(localStorage.getItem(RAIL_SNAPSHOT_KEY));
  assert.deepEqual([...saved].sort(), ["Fix the login", "Ship the export"]);

  world({ sessions: [seat("a", { title: "Fix the login" })], known: true, query: "fix" });
  mirror.paintRail();
  assert.deepEqual(JSON.parse(localStorage.getItem(RAIL_SNAPSHOT_KEY)), saved, "a filtered rail is not what the next launch should show");

  world({ sessions: [], known: false });
  const loading = mirror.railViewModel();
  assert.equal(loading.loading, "block 1 · loading…", "the rows are still marked as loading");
  assert.deepEqual(loading.ghosts, saved);
  assert.deepEqual(loading.groups, [], "a remembered title is never a row the keyboard or a click can reach");
  mirror.paintRail();
  const host = document.getElementById("rail-sessions");
  const ghosts = [...host.querySelectorAll(".rail-ghost")];
  assert.deepEqual(ghosts.map((row) => row.textContent), saved);
  assert.ok(ghosts.every((row) => row.getAttribute("aria-hidden") === "true" && !row.closest(".item") && !row.dataset.name));
  assert.equal(JSON.parse(localStorage.getItem(RAIL_SNAPSHOT_KEY)).length, 2, "a loading rail never overwrites the snapshot");

  world({ sessions: [seat("c", { title: "A new one" })], known: true });
  mirror.paintRail();
  assert.equal(host.querySelectorAll(".rail-ghost").length, 0);
  assert.ok(host.querySelector(".item[data-name='c']"));
  assert.deepEqual(JSON.parse(localStorage.getItem(RAIL_SNAPSHOT_KEY)), ["A new one"]);
});

test("with nothing remembered the loading rail keeps its plain skeleton", () => {
  document.body.classList.add("experience-raycast");
  localStorage.removeItem(RAIL_SNAPSHOT_KEY);
  world({ sessions: [], known: false });
  assert.deepEqual(mirror.railViewModel().ghosts, []);
  mirror.paintRail();
  const host = document.getElementById("rail-sessions");
  assert.equal(host.querySelectorAll(".rail-ghost").length, 0);
  assert.equal(host.querySelectorAll(".rail-skel").length, 3);
});
