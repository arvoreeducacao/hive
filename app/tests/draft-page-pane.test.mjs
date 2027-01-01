import { test, after } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

Object.defineProperty(navigator, "userAgent", { value: `${navigator.userAgent} Electron/30.0.0`, configurable: true });
window.hiveLink = window.hiveLink || { open: () => ({ send() {}, close() {} }) };

const st = await state();
const { bootSolid } = await app("shared");
const { render } = await app("arrange");
const { paintYards, webOfSeat } = await app("chat-and-panes");
const { openPageInASeat } = await app("page-in-a-seat");
const { discardDraft, drafts } = await app("draft-seat");
const { movePanel, openPrTab, sidePanelOpenFor } = await app("side-panel");

const SHELF = {
  repo: "https://github.com/acme/artifacts",
  me: "ari",
  pages: [{
    slug: "guarda-roupa-do-avatar-do-hive", title: "Guarda-roupa do avatar do Hive", label: "in-review", owner: "ari", at: 20,
    tabs: { documento: { versions: [{ n: 1, label: "in-review", at: 20 }] } }
  }]
};

const seat = (name) => ({ name, title: name, where: "local", state: "idle", kind: "chat", raw: "idle" });
const answered = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const realFetch = globalThis.fetch;
globalThis.fetch = (where) => {
  const path = String(where);
  if (path.startsWith("/api/hive")) return Promise.resolve(answered({ sessions: [seat("atendimento-leitura")], spawning: [], archived: [], pod: { up: false, name: "" } }));
  if (path.startsWith("/api/shelf")) return Promise.resolve(answered(SHELF));
  return Promise.resolve(answered({}));
};
after(() => { globalThis.fetch = realFetch; });
window.hiveOpenShelf = () => {};

if (!document.getElementById("webyard")) {
  const yard = document.createElement("div");
  yard.id = "webyard";
  document.body.appendChild(yard);
}

bootSolid();

function hive() {
  st.LIMIT = 6;
  st.data = { sessions: [seat("atendimento-leitura")], spawning: [], archived: [], pod: { up: false, name: "" } };
  st.blocks = [{ id: "b0", label: "", manual: true, keys: ["atendimento-leitura"] }];
  st.block = 0;
  st.focus = 0;
  st.open = null;
  st.seatsKnown = true;
  st.shelf = SHELF;
  st.published = [];
  st.shelfOpen = null;
  st.webChat = null;
  for (const name of [...webOfSeat.keys()]) webOfSeat.delete(name);
  localStorage.removeItem("hive.web.tabs");
  for (const one of [...drafts.values()]) { one.e.host.remove(); drafts.delete(one.id); }
  document.getElementById("webyard").innerHTML = "";
  render();
}

test("the empty chat a page opens in is dressed like an open seat, so the pane has a place on the grid", async () => {
  hive();
  await openPageInASeat({ slug: "guarda-roupa-do-avatar-do-hive", tab: "documento", version: 0 });
  const key = st.webChat;
  assert.ok(String(key).startsWith("draft:"));
  assert.equal(st.open, key, "the chat did not take the screen, so nothing would show the pane");
  const tile = document.querySelector(`.tile.draft[data-name="${key}"]`);
  assert.ok(tile, "the yard finds the tile by data-name, and the draft tile had none");
  assert.ok(tile.classList.contains("open"), "without .open the .arting grid never places the pane");
  assert.ok(tile.classList.contains("arting"));
  assert.ok(tile.querySelector(".art.sp .art.web .art-stage"), "the page was never painted into the side panel");
  assert.equal(tile.querySelector(":scope > .art.web"), null, "a new chat draws no pane outside the side panel");
  assert.ok(tile.querySelector('.sp-tab[data-tab="browser"]'), "the page has its tab in the panel's bar");
});

test("the panel of a new chat offers only the browser, and is never written down", async () => {
  hive();
  await openPageInASeat({ slug: "guarda-roupa-do-avatar-do-hive", tab: "documento", version: 0 });
  const key = st.webChat;
  const tile = () => document.querySelector(`.tile.draft[data-name="${key}"]`);
  tile().querySelector('[data-act="sp-new"]').click();
  assert.deepEqual([...tile().querySelectorAll("button.sp-li[data-surface]")].map((one) => one.dataset.surface), ["browser"]);
  assert.doesNotMatch(localStorage.getItem("hive.sidePanel") || "", /draft:/);
  assert.equal(openPrTab(key, "org/repo#1"), false, "a chat that does not exist yet has no pull request to show");
});

test("a new chat hands its panel to the chat it becomes, and a discarded one leaves nothing behind", async () => {
  hive();
  await openPageInASeat({ slug: "guarda-roupa-do-avatar-do-hive", tab: "documento", version: 0 });
  const key = st.webChat;
  movePanel(key, "atendimento-leitura");
  assert.equal(sidePanelOpenFor(key), false);
  assert.equal(sidePanelOpenFor("atendimento-leitura"), true);
  assert.match(localStorage.getItem("hive.sidePanel"), /atendimento-leitura/);

  hive();
  await openPageInASeat({ slug: "guarda-roupa-do-avatar-do-hive", tab: "documento", version: 0 });
  const gone = st.webChat;
  discardDraft(drafts.get(gone.slice(6)));
  assert.equal(st.webChat, null);
  assert.equal(sidePanelOpenFor(gone), false);
  assert.equal(document.querySelector(`.art.sp[data-name="${gone}"]`), null);
});

test("the page gets a frame of its own even though the chat is not a seat yet", async () => {
  hive();
  await openPageInASeat({ slug: "guarda-roupa-do-avatar-do-hive", tab: "documento", version: 0 });
  const key = st.webChat;
  paintYards();
  const yard = document.querySelector(`#webyard .yard[data-name="${key}"]`);
  assert.ok(yard, "the yard only knows seats the server lists, and an empty chat is not one of them yet");
  const frame = yard.querySelector("webview");
  assert.ok(frame, "no webview was born for the page");
  assert.match(String(frame.dataset.here), /guarda-roupa-do-avatar-do-hive/, "the frame is not pointed at the page");
  assert.ok(webOfSeat.has(key), "the tab was swept away as belonging to a dead seat");
});

test("a chat that was discarded loses its frame like any seat that left", async () => {
  hive();
  await openPageInASeat({ slug: "guarda-roupa-do-avatar-do-hive", tab: "documento", version: 0 });
  const key = st.webChat;
  paintYards();
  assert.ok(document.querySelector(`#webyard .yard[data-name="${key}"]`));
  st.blocks[0].keys = st.blocks[0].keys.filter((k) => k !== key);
  paintYards();
  assert.equal(document.querySelector(`#webyard .yard[data-name="${key}"]`), null, "the frame outlived the chat");
});
