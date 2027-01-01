import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";

const need = createRequire(import.meta.url);
const { createOtherMac, readKept } = need("../main/other-mac.js");
const { HOME_URL, doorPage } = need("../main/other-mac-door.js");
const { macIn, macPage, socketUrlFor } = need("../main/relay.js");

const MINI = "aaaaaaaaaaaa";
const TOWER = "bbbbbbbbbbbb";

function stage({ kept = "", macs = [] } = {}) {
  const it = { kept, macs, wins: [], outside: [], home: 0, handlers: new Map(), clock: 0 };
  const makeWindow = (options) => {
    const win = new EventEmitter();
    const contents = new EventEmitter();
    contents.setWindowOpenHandler = (handler) => { contents.opens = handler; };
    Object.assign(win, {
      options, webContents: contents, gone: false, focused: 0, url: "",
      isDestroyed: () => win.gone, isFullScreen: () => false, isMinimized: () => false, getNormalBounds: () => ({ x: 1, y: 2, width: 1200, height: 800 }),
      show() {}, focus() { win.focused += 1; }, loadURL(url) { win.url = url; },
      close() { win.emit("close"); win.destroy(); }, destroy() { win.gone = true; win.emit("closed"); }
    });
    it.wins.push(win);
    return win;
  };
  it.other = createOtherMac({
    read: () => it.kept, write: (text) => { it.kept = text; }, ask: async () => ({ macs: it.macs }), language: () => "pt-BR", makeWindow,
    sessionFor: (id) => ({ protocol: {
      isProtocolHandled: () => it.handlers.has(id),
      unhandle: () => it.handlers.delete(id),
      handle: (_scheme, handler) => {
        if (it.handlers.has(id)) throw new Error("Failed to register protocol: hive");
        it.handlers.set(id, handler);
      }
    } }),
    openExternal: (url) => it.outside.push(url), goHome: () => { it.home += 1; }, now: () => (it.clock += 5000)
  });
  return it;
}

const mini = (state = "up") => ({ id: MINI, name: "mini", state, check: "ABCD EFGH JKLM", socket: "/nowhere/mini.sock" });

test("the address of another computer is its own, and never the one of this computer", () => {
  assert.equal(macPage(MINI), `hive://mac-${MINI}/`);
  assert.equal(macIn(`hive://mac-${MINI}/api/x`), MINI);
  for (const other of ["hive://app/", `https://mac-${MINI}/`, "hive://mac-zz/", "nothing"]) assert.equal(macIn(other), "");
  assert.match(socketUrlFor("/tmp/x.sock", `ws://mac-${MINI}/ws?a=1`), /x\.sock/);
});

test("a computer that is not up answers with a page that says what to do, and nothing else", async () => {
  const it = stage({ macs: [mini("waiting")] });
  assert.deepEqual(await it.other.open(MINI), { ok: true });
  const page = await it.handlers.get(MINI)({ method: "GET", url: macPage(MINI) });
  const text = await page.text();
  assert.match(text, /Permita este computador no mini/);
  assert.match(text, /ABCD EFGH JKLM/);
  assert.equal((await it.handlers.get(MINI)({ method: "GET", url: `${macPage(MINI)}api/fleet` })).status, 503);
  assert.equal((await it.handlers.get(MINI)({ method: "GET", url: "hive://app/api/fleet" })).status, 403, "the window of the mini reached this computer");
});

test("the name of the other computer cannot write on the waiting page", () => {
  const page = doorPage({ name: "<script>alert(1)</script>", state: "away" });
  assert.equal(page.includes("<script>"), false);
});

test("the window goes nowhere else: a site opens outside and the way back comes home", async () => {
  const it = stage({ macs: [mini()] });
  await it.other.open(MINI);
  const { webContents } = it.wins[0];
  const goes = (url) => { const event = { url, stopped: false, preventDefault() { event.stopped = true; } }; webContents.emit("will-navigate", event); return !event.stopped; };
  assert.equal(goes(`${macPage(MINI)}?x=1`), true);
  assert.equal(goes("https://example.com/"), false);
  assert.equal(it.home, 0);
  assert.equal(goes(HOME_URL), false);
  assert.equal(it.home, 1);
  assert.deepEqual(webContents.opens({ url: "https://example.com/" }), { action: "deny" });
  webContents.opens({ url: "file:///etc/hosts" });
  assert.deepEqual(it.outside, ["https://example.com/"]);
});

test("the app opens again where the person left it, one computer at a time", async () => {
  const it = stage({ macs: [mini(), { id: TOWER, name: "tower", state: "up", socket: "/nowhere/tower.sock" }] });
  await it.other.open(MINI);
  await it.other.open(MINI);
  assert.equal(it.wins.length, 1, "the same computer opened twice");
  await it.other.open(TOWER);
  assert.equal(it.wins[0].gone, true);
  assert.equal(readKept(() => it.kept).open, TOWER);
  const again = stage({ kept: it.kept, macs: it.macs });
  assert.equal(again.other.remembered(), TOWER);
  assert.equal(await again.other.openAgain(), true);
  again.other.leave();
  assert.equal(again.other.remembered(), "");
  assert.equal(again.wins[0].gone, true);
});

test("a window that was closed opens again, and shows the computer as it is now", async () => {
  const it = stage({ macs: [mini("waiting")] });
  await it.other.open(MINI);
  it.other.leave();
  assert.equal(it.other.windowOf(), null);
  it.macs[0].name = "mini of the living room";
  assert.deepEqual(await it.other.open(MINI), { ok: true });
  assert.equal(it.wins.length, 2);
  assert.equal(it.wins[1].url, macPage(MINI));
  const page = await it.handlers.get(MINI)({ method: "GET", url: macPage(MINI) });
  assert.match(await page.text(), /mini of the living room/);
  it.wins[1].close();
  assert.equal(await it.other.openAgain(), true, "closing the window by its button left nothing to come back to");
  assert.equal(it.wins.length, 3);
});

test("a computer that was removed is not opened at the start", async () => {
  const it = stage({ kept: JSON.stringify({ open: MINI }), macs: [] });
  assert.equal(await it.other.openAgain(), false);
  assert.equal(it.other.remembered(), "");
  assert.deepEqual(readKept(() => { throw new Error("no file"); }), { open: "", bounds: null });
  assert.deepEqual(await it.other.open("../../x"), { error: "that computer is not here" });
});
