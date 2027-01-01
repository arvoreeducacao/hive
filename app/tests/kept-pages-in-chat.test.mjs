import test, { after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { app, state } from "./dom.mjs";

Object.defineProperty(navigator, "userAgent", { value: `${navigator.userAgent} Electron/30.0.0`, configurable: true });

const st = await state();
const { bootSolid } = await app("shared");
const { render } = await app("arrange");
const { artFileOf } = await app("subagents-dock");
const { openKeptPage, webOfSeat, webStateOf } = await app("chat-and-panes");
const { tilePagesModel } = await app("seat-menu");

const HERE = fileURLToPath(new URL("..", import.meta.url));
const server = readFileSync(join(HERE, "server.mjs"), "utf8");

function cut(text, from, to, what) {
  const a = text.indexOf(from);
  const b = text.indexOf(to, a + 1);
  assert.ok(a >= 0 && b > a, `could not cut ${from} … ${to} out of ${what}`);
  return text.slice(a, b);
}

const KEPT = [
  { key: "aaaaaaaaaaaa", session: "orquestrador", path: "/tmp/a/rfc-orquestrador.html", url: "https://claude.ai/code/artifact/aaaa", title: "Chat Orquestrador", label: "em-revisao", n: 2, at: 30 },
  { key: "bbbbbbbbbbbb", session: "orquestrador", path: "/tmp/a/telas-orquestrador.html", url: "https://claude.ai/code/artifact/bbbb", title: "Telas do chat", label: "rascunho", n: 1, at: 20 },
  { key: "cccccccccccc", session: "outro-assento", path: "/tmp/a/outra.html", url: "https://claude.ai/code/artifact/cccc", title: "Outra", label: "entregue", n: 5, at: 10 }
];

const answered = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const realFetch = globalThis.fetch;
globalThis.fetch = (where) => Promise.resolve(answered(String(where).startsWith("/api/artifacts") ? { pages: st.published } : {}));
after(() => { globalThis.fetch = realFetch; });

bootSolid();

const seat = (name) => ({ name, title: name, where: "local", state: "idle", kind: "chat" });

function hive({ seats = ["orquestrador"], published = KEPT, open = null } = {}) {
  st.LIMIT = 4;
  st.data = { sessions: seats.map(seat), spawning: [], archived: [], pod: { up: false, name: "" } };
  st.blocks = [{ id: "b0", label: "", manual: true, keys: [...seats] }];
  st.block = 0;
  st.focus = 0;
  st.open = open;
  st.seatsKnown = true;
  st.published = published;
  st.webChat = null;
  st.cockChat = null;
  st.deviceChat = null;
  st.threadChat = null;
  st.reviewChat = null;
  for (const name of [...webOfSeat.keys()]) webOfSeat.delete(name);
  localStorage.removeItem("hive.web.tabs");
  render();
}

test("a kept page says which file it came from", () => {
  assert.equal(artFileOf({ key: "a1b2c3".repeat(2), path: "/tmp/rfc/telas-orquestrador.html" }), "telas-orquestrador.html");
});

test("a chat shows the pages its own seat published, and nobody else's", () => {
  hive({ open: "orquestrador" });
  assert.deepEqual(tilePagesModel({ name: "orquestrador" }).cards.map((one) => one.key), ["aaaaaaaaaaaa", "bbbbbbbbbbbb"]);
  assert.deepEqual(tilePagesModel({ name: "assento-sem-pagina" }).cards, []);
});

test("the card says the file, the version and the state, carries the title and is marked while its page is on screen", () => {
  hive({ open: "orquestrador" });
  const [card] = tilePagesModel({ name: "orquestrador" }).cards;
  assert.equal(card.name, "rfc-orquestrador.html");
  assert.equal(card.version, "v2 · em-revisao");
  assert.equal(card.subject, "Chat Orquestrador");
  assert.equal(card.here, false);

  openKeptPage("orquestrador", KEPT[0]);
  assert.equal(tilePagesModel({ name: "orquestrador" }).cards[0].here, true);
});

test("a closed tile shows the newest page and says how many are behind it", () => {
  hive();
  const shut = tilePagesModel({ name: "orquestrador" });
  assert.deepEqual(shut.cards.map((one) => one.name), ["rfc-orquestrador.html"]);
  assert.match(shut.more, /1 more page/);

  hive({ open: "orquestrador" });
  const wide = tilePagesModel({ name: "orquestrador" });
  assert.deepEqual(wide.cards.map((one) => one.name), ["rfc-orquestrador.html", "telas-orquestrador.html"]);
  assert.equal(wide.more, "");
});

test("a seat with no page paints nothing at all", () => {
  hive({ published: [] });
  const bare = tilePagesModel({ name: "orquestrador" });
  assert.deepEqual(bare.cards, []);
  assert.equal(bare.more, "");
});

test("two publications of the same address are one card", () => {
  hive({ open: "orquestrador", published: [KEPT[0], { ...KEPT[1], url: KEPT[0].url }] });
  assert.deepEqual(tilePagesModel({ name: "orquestrador" }).cards.map((one) => one.key), ["aaaaaaaaaaaa"]);
});

test("clicking a card opens its page in the chat's browser, and clicking it again closes it", () => {
  hive({ open: "orquestrador" });
  openKeptPage("orquestrador", KEPT[0]);
  const web = webStateOf("orquestrador");
  assert.equal(web.tabs[web.active].url, KEPT[0].url);
  assert.equal(web.tabs[web.active].kind, "web");
  assert.equal(st.webChat, "orquestrador");

  openKeptPage("orquestrador", KEPT[0]);
  assert.equal(st.webChat, null, "the page already on screen closes instead of opening twice");
});

const kept = (indexes) => new Function("readdirSync", "artifactIndex", "ARTIFACT_HOME",
  cut(server, "function keptArtifacts() {", "\nasync function readArtifactPage(", "server.mjs")
  + "return keptArtifacts;"
)(
  () => Object.keys(indexes),
  (key) => indexes[key] || null,
  "/tmp/hive-artifacts-test"
);

test("the pages of this hive come back newest first, with the head version on the face", () => {
  const list = kept({
    old: { key: "old", session: "um", path: "/tmp/a.html", slug: "a", title: "A", versions: [{ n: 1, label: "rascunho", at: 10 }] },
    fresh: { key: "fresh", session: "dois", path: "/tmp/b.html", slug: "b", title: "B", versions: [{ n: 1, at: 20 }, { n: 4, label: "entregue", at: 40 }] },
    empty: { key: "empty", session: "tres", versions: [] }
  })();
  assert.deepEqual(list.map((one) => one.key), ["fresh", "old"], "a page with no version kept is not a page");
  assert.equal(list[0].n, 4);
  assert.equal(list[0].label, "entregue");
  assert.equal(list[0].at, 40);
  assert.equal(list[1].label, "rascunho");
});

test("a home with no artifacts at all answers with an empty list, not a crash", () => {
  const blind = new Function("readdirSync", "artifactIndex", "ARTIFACT_HOME",
    cut(server, "function keptArtifacts() {", "\nasync function readArtifactPage(", "server.mjs")
    + "return keptArtifacts;"
  )(() => { throw new Error("no such directory"); }, () => null, "/tmp/nowhere");
  assert.deepEqual(blind(), []);
});
