import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";

const { AROUND, HIGH, WIDE, boundsOn, cleanSaid, createQuickChat } = createRequire(import.meta.url)("../main/quick-chat.js");

const KEY = { code: "Space", ctrl: true, shift: true };
const FACE = { language: "pt-BR" };
const DISPLAY = { workArea: { x: 0, y: 30, width: 1600, height: 1000 } };

function bench({ owner = () => "", awake = () => true, zoom = 1, refuses = false } = {}) {
  const wins = [];
  const said = [];
  const held = new Map();
  const does = [];
  const links = [];
  let page = "hive://app/assets/quick-chat.html";
  let clock = 0;
  let later = [];
  class BrowserWindow extends EventEmitter {
    constructor(options) {
      super();
      Object.assign(this, { options, gone: false, visible: false, focused: 0 });
      this.webContents = Object.assign(new EventEmitter(), {
        send: (channel, more) => said.push(more === undefined ? [channel] : [channel, more]),
        setWindowOpenHandler: () => {},
        getZoomFactor: () => zoom
      });
      wins.push(this);
    }
    isDestroyed() { return this.gone; }
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    setBounds(bounds) { this.bounds = bounds; }
    async loadURL(url) { this.url = url; }
    show() { this.visible = true; }
    focus() { this.focused += 1; }
    hide() {
      this.visible = false;
      this.emit("blur");
    }
    destroy() {
      this.gone = true;
      this.emit("closed");
    }
  }
  const wait = (run, ms, ...args) => {
    const one = { at: clock + ms, run: () => run(...args) };
    later.push(one);
    return one;
  };
  const pass = (ms) => {
    clock += ms;
    const due = later.filter((one) => one.at <= clock && !one.off);
    later = later.filter((one) => one.at > clock);
    for (const one of due) one.run();
  };
  const quick = createQuickChat({
    BrowserWindow,
    screen: { getPrimaryDisplay: () => DISPLAY, getDisplayNearestPoint: () => DISPLAY, getCursorScreenPoint: () => ({ x: 5, y: 5 }) },
    globalShortcut: { register: (key, run) => (refuses ? false : !!held.set(key, run)), unregister: (key) => held.delete(key) },
    page: () => page,
    preload: "/quick-chat-preload.js",
    ownerOf: (binding) => {
      does.push(["asked", held.size]);
      return owner(binding);
    },
    awake,
    openHive: () => does.push("openHive"),
    offer: async (asked) => links.push(asked) > 0,
    wait,
    now: () => clock
  });
  const heard = (what, more) => quick.said(wins.at(-1).webContents, what, more);
  const ready = () => {
    quick.wear({ key: KEY, face: FACE });
    pass(1500);
    heard("ready");
    return wins.at(-1);
  };
  return { quick, wins, said, held, does, links, pass, heard, ready, press: () => held.get("Control+Shift+Space")(), moveTo: (url) => { page = url; } };
}

const settle = () => new Promise((done) => setImmediate(done));

test("the field stands in the middle of the display, in its upper part, and grows with the zoom", () => {
  const at = boundsOn(DISPLAY);
  assert.deepEqual(at, { x: (1600 - WIDE) / 2, y: 30 + 240 - AROUND, width: WIDE, height: HIGH });
  const zoomed = boundsOn(DISPLAY, 1.5);
  assert.equal(zoomed.width, WIDE * 1.5);
  assert.equal(zoomed.x + zoomed.width / 2, 800);
  const small = boundsOn({ workArea: { x: 0, y: 0, width: 600, height: 500 } });
  assert.equal(small.width, 600);
  assert.ok(small.y + small.height <= 500);
});

test("what the field says is cleaned before it goes anywhere", () => {
  assert.deepEqual(cleanSaid({ text: 7, behind: 1, extra: "x", files: [{ path: "/a.png", name: "a.png", kind: "image", type: "image/png", size: "12", more: 1 }, { path: 3 }, null, { path: "/b", kind: "odd" }] }), {
    text: "7",
    behind: true,
    files: [{ path: "/a.png", name: "a.png", type: "image/png", size: 12, kind: "image" }, { path: "/b", name: "", type: "", size: 0, kind: "file" }]
  });
  assert.deepEqual(cleanSaid(null), { text: "", files: [], behind: false });
});

test("the shortcut is held once, let go when it changes, and the window is warm before the first press", () => {
  const { quick, wins, held, pass, said, heard } = bench();
  assert.deepEqual(quick.wear({ key: KEY, face: FACE }), { taken: "" });
  assert.deepEqual([...held.keys()], ["Control+Shift+Space"]);
  assert.equal(wins.length, 0);
  pass(1500);
  assert.equal(wins.length, 1);
  assert.equal(wins[0].options.show, false);
  heard("ready");
  assert.deepEqual(said, [["quick-chat:face", FACE]]);
  quick.wear({ key: { code: "KeyJ", alt: true }, face: FACE });
  assert.deepEqual([...held.keys()], ["Alt+J"]);
  quick.wear({ key: null, face: FACE });
  assert.equal(held.size, 0);
});

test("a shortcut that belongs to someone else is never held, and is asked again until it is free", () => {
  let owner = "app";
  const { quick, held, does } = bench({ owner: () => owner });
  assert.deepEqual(quick.wear({ key: KEY }), { taken: "app" });
  owner = "system";
  assert.deepEqual(quick.wear({ key: KEY }), { taken: "system" });
  assert.equal(held.size, 0);
  owner = "";
  assert.deepEqual(quick.wear({ key: KEY }), { taken: "" });
  assert.equal(held.size, 1);
  quick.wear({ key: KEY });
  assert.deepEqual(does, [["asked", 0], ["asked", 0], ["asked", 0]], "it asks with its own key let go, and stops asking once it holds it");
  assert.deepEqual(bench({ refuses: true }).quick.wear({ key: KEY }), { taken: "app" });
  assert.deepEqual(bench().quick.wear({ key: { code: "Lang1", alt: true } }), { taken: "unfit" });
});

test("the same press opens and closes, and a late goodbye does not hide the field that came back", () => {
  const { press, ready, said, heard, pass } = bench();
  const win = ready();
  press();
  assert.equal(win.visible, true);
  assert.equal(win.focused, 1);
  assert.deepEqual(said.at(-1), ["quick-chat:enter", 1]);
  press();
  assert.deepEqual(said.at(-1), ["quick-chat:leave"]);
  assert.equal(win.visible, true, "it waits for the page to finish leaving");
  press();
  assert.deepEqual(said.at(-1), ["quick-chat:enter", 2]);
  heard("gone", 1);
  assert.equal(win.visible, true);
  heard("leave");
  heard("gone", 2);
  assert.equal(win.visible, false);
  press();
  press();
  pass(320);
  assert.equal(win.visible, false, "a page that does not answer is hidden anyway");
});

test("a press before the page is ready opens the field as soon as it is", () => {
  const { quick, press, wins, heard } = bench();
  quick.wear({ key: KEY, face: FACE });
  press();
  assert.equal(wins[0].visible, false);
  heard("ready");
  assert.equal(wins[0].visible, true);
});

test("clicking elsewhere and the keys that close a window only put the field away", () => {
  const { press, ready, said, heard, pass, wins } = bench();
  const win = ready();
  const away = () => said.filter(([channel]) => channel === "quick-chat:leave").length;
  press();
  pass(1000);
  heard("picking", true);
  win.emit("blur");
  assert.equal(away(), 0, "the file picker does not close the field");
  heard("picking", false);
  win.emit("blur");
  assert.equal(away(), 1);
  heard("gone", 1);
  press();
  let kept = false;
  win.webContents.emit("before-input-event", { preventDefault: () => { kept = true; } }, { type: "keyDown", meta: true, code: "KeyQ" });
  assert.equal(kept, true);
  assert.equal(away(), 2);
  assert.equal(wins.length, 1);
});

test("another app that answers the same press loses the keyboard back to the field, and the settings hear about it", () => {
  const { quick, press, ready, said, pass, heard } = bench();
  const win = ready();
  press();
  pass(50);
  win.emit("blur");
  assert.equal(win.focused, 1);
  pass(60);
  assert.equal(win.focused, 2);
  assert.ok(!said.some(([channel]) => channel === "quick-chat:leave"));
  assert.deepEqual(quick.wear({ key: KEY, face: FACE }), { taken: "shared" });
  win.emit("blur");
  assert.deepEqual(said.at(-1), ["quick-chat:leave"], "it takes the keyboard back only once");
  heard("gone", 1);
  assert.deepEqual(quick.wear({ key: { code: "KeyJ", alt: true }, face: FACE }), { taken: "" });
});

test("closing right after opening is not taken for another app", () => {
  const { quick, press, ready, heard } = bench();
  ready();
  press();
  heard("leave");
  heard("gone", 1);
  assert.deepEqual(quick.wear({ key: KEY, face: FACE }), { taken: "" });
});

test("Enter hands the text to the Hive in front, and the background one leaves the Hive where it is", async () => {
  const { quick, ready, press, heard, does, links } = bench();
  ready();
  press();
  assert.deepEqual(await heard("send", { text: "  " }), { ok: false });
  const first = heard("send", { text: "Look at the plan" });
  await settle();
  assert.ok(does.includes("openHive"));
  quick.answer(links[0].id, { ok: true });
  assert.deepEqual(await first, { ok: true, kept: false, error: "" });
  does.length = 0;
  const second = heard("send", { text: "And this one", behind: true });
  await settle();
  assert.deepEqual(does, []);
  quick.answer(links[1].id, { ok: false, error: "no room" });
  assert.deepEqual(await second, { ok: false, kept: false, error: "no room" });
  assert.deepEqual(links.map(({ text, behind }) => [text, behind]), [["Look at the plan", false], ["And this one", true]]);
});

test("a chat that did not open gives the field back, unless the window of the Hive kept the text", async () => {
  const { quick, ready, press, heard, links } = bench();
  const win = ready();
  const failed = async (visit, kept) => {
    press();
    const asked = heard("send", { text: "one" });
    heard("leave");
    heard("gone", visit);
    assert.equal(win.visible, false);
    await settle();
    quick.answer(links.at(-1).id, { ok: false, kept, error: "no room" });
    assert.deepEqual(await asked, { ok: false, kept, error: "no room" });
    return win.visible;
  };
  assert.equal(await failed(1, true), false);
  assert.equal(await failed(2, false), true);
});

test("with no window of the Hive open, the background one opens it, and a Hive that never answers gives the field back", async () => {
  const { ready, press, heard, does, links, pass } = bench({ awake: () => false });
  const win = ready();
  press();
  const behind = heard("send", { text: "one", behind: true });
  await settle();
  assert.ok(does.includes("openHive"));
  const asked = heard("send", { text: "two" });
  heard("leave");
  heard("gone", 1);
  assert.equal(win.visible, false);
  await settle();
  assert.equal(links.length, 2);
  pass(45000);
  assert.deepEqual(await asked, { ok: false, unheard: true });
  assert.equal(win.visible, true);
  assert.equal((await behind).unheard, true);
});

test("only the field itself is heard, and a new version of the page makes a new window", () => {
  const { quick, ready, wins, moveTo, pass } = bench();
  const win = ready();
  assert.equal(quick.said({}, "send", { text: "x" }), undefined);
  assert.equal(quick.said(win.webContents, "constructor"), undefined);
  assert.equal(quick.owns(win), true);
  assert.equal(quick.owns(null), false);
  moveTo("hive://app/assets/quick-chat.html?v=2");
  quick.wear({ key: KEY, face: FACE });
  pass(1500);
  assert.equal(win.gone, true);
  assert.equal(wins.length, 2);
  assert.match(wins[1].url, /v=2$/);
  quick.stop();
  assert.equal(wins[1].gone, true);
});
