import { after, test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

const answered = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const realFetch = globalThis.fetch;
const asked = [];
globalThis.fetch = (url, init) => {
  const said = String(url);
  asked.push({ url: said, init });
  if (said.startsWith("/api/changes?")) return Promise.resolve(answered({ state: "ok", branch: "jonas/pr", files: [{ path: "src/a.ts", status: "M", added: 2, removed: 1 }, { path: "tests/a.test.ts", status: "M", added: 4, removed: 0 }] }));
  if (said.startsWith("/api/changes/diff?")) return Promise.resolve(answered({ state: "ok", hunks: [{ head: "@@ -1,2 +1,2 @@", context: "", lines: [{ kind: "del", old: 1, new: 0, text: "a  =  1" }, { kind: "add", old: 0, new: 1, text: "a = 1" }, { kind: "ctx", old: 2, new: 2, text: "b" }] }] }));
  if (said.startsWith("/api/checkpoints")) return Promise.resolve(answered({ turns: [] }));
  return Promise.resolve(answered({ sessions: [], ok: true }));
};
window.hiveLink = { open: () => ({ send() {}, close() {} }) };
after(() => { globalThis.fetch = realFetch; });

localStorage.setItem("hive.sidePanel", JSON.stringify({ solo: { open: "yes", tabs: "bad", active: 7 }, pr: { open: false, tabs: [1, "pr:pr438", "<x>", "pr:pr438"], active: "nope", closed: "no" }, junk: "nope" }));

const st = await state();
const { IS_MAC } = await app("core");
const { bootSolid } = await app("shared");
const { render } = await app("arrange");
await app("hold-numbers");
const panel = await app("side-panel");
const diff = await app("side-panel-diff");
await app("chat-bar");

bootSolid();

const seat = (name, title) => ({ name, where: "local", kind: "chat", structured: true, model: "Opus 5.5", state: "done", title, agent: "claude", cwd: `/tmp/${name}`, trees: [] });

function lay() {
  st.LIMIT = 4;
  st.data = { sessions: [seat("pr", "com PR"), seat("solo", "sem PR")], spawning: [], archived: [], pod: { up: false, name: "" } };
  st.blocks = [{ id: "b0", label: "", manual: true, keys: ["pr", "solo"] }];
  st.block = 0;
  st.focus = 0;
  st.open = "pr";
  st.seatsKnown = true;
  st.prs = [{ session: "pr", repo: "acme/acme-hub", number: 438, tag: "acme-hub#438", title: "chore(hub): apague cópias", ci: "passed", state: "open", url: "https://github.com/acme/acme-hub/pull/438", key: "pr438" }];
  render();
}

const settle = async () => {
  for (let n = 0; n < 6; n += 1) await new Promise((done) => setTimeout(done, 5));
  render();
  for (let n = 0; n < 4; n += 1) await new Promise((done) => setTimeout(done, 5));
};
const tile = (name = "pr") => document.querySelector(`.tile[data-name="${name}"]`);
const node = (name = "pr") => document.querySelector(`.art.sp[data-name="${name}"]`);
const tabs = (name = "pr") => [...(node(name)?.querySelectorAll(".sp-tab") || [])].map((one) => one.dataset.tab);
const press = (code, mods = {}, target = window) => {
  const ev = new KeyboardEvent("keydown", { key: code.startsWith("Key") ? code.slice(3).toLowerCase() : code, code, altKey: !!mods.alt, shiftKey: !!mods.shift, metaKey: !!mods.mod && IS_MAC, ctrlKey: !!mods.mod && !IS_MAC, bubbles: true, cancelable: true });
  target.dispatchEvent(ev);
  return ev;
};

lay();

test("a saved panel that was garbage comes back clean, with only tabs the panel knows", async () => {
  panel.toggleSidePanel("pr");
  await settle();
  assert.deepEqual(tabs(), ["pr:pr438"]);
  assert.equal(node().querySelector(".sp-body").dataset.kind, "", "no active tab means the launcher shows");
  assert.equal(node().querySelector(".sp-launch").hidden, false);
  panel.toggleSidePanel("pr");
  await settle();
});

test("the panel opens on the open chat beside the conversation and the launcher opens the diff with its letter", async () => {
  assert.equal(node()?.hidden ?? true, true);
  panel.toggleSidePanel("pr");
  await settle();
  assert.ok(tile().classList.contains("sp-on"));
  assert.ok(tile().classList.contains("arting"));
  const launcher = node().querySelector(".sp-launch");
  const letters = [...launcher.querySelectorAll(".sp-li")].map((one) => one.dataset.letter);
  assert.ok(letters.includes("d") && letters.includes("b") && letters.includes("p"));
  launcher.querySelector('.sp-li[data-letter="d"]').focus();
  press("KeyD", {}, launcher.querySelector('.sp-li[data-letter="d"]'));
  await settle();
  assert.ok(tabs().includes("diff"));
  assert.equal(node().querySelector(".sp-body").dataset.kind, "diff");
  assert.ok(node().querySelector(".dbar"), "the diff bar is painted");
});

test("the diff bar hides the test files, wraps the lines and drops a change that is only spaces", async () => {
  await settle();
  const names = () => [...node().querySelectorAll(".df")].map((one) => one.dataset.path);
  assert.deepEqual(names(), ["src/a.ts", "tests/a.test.ts"]);
  node().querySelector('[data-act="diff-look"][data-look="tests"]').click();
  await settle();
  assert.deepEqual(names(), ["src/a.ts"]);
  node().querySelector('[data-act="diff-look"][data-look="wrap"]').click();
  await settle();
  assert.ok(node().querySelector(".sp-diff.wrap"));
  assert.equal(node().querySelectorAll(".dl.del").length, 1);
  node().querySelector('[data-act="diff-look"][data-look="spaces"]').click();
  await settle();
  assert.equal(node().querySelectorAll(".dl.del").length, 0, "a line that only changed spaces reads as unchanged");
  for (const look of ["tests", "wrap", "spaces"]) node().querySelector(`[data-act="diff-look"][data-look="${look}"]`).click();
  await settle();
});

test("a pull request opens as a tab, and the tab menu closes the others, the ones to the right and all", async () => {
  panel.closeTabs("pr", "all", "diff");
  panel.openSurface("pr", "diff");
  panel.openPrTab("pr", "pr438");
  await settle();
  assert.deepEqual(tabs(), ["diff", "pr:pr438"]);
  assert.equal(node().querySelector(".sp-body").dataset.kind, "pr");
  panel.closeTabs("pr", "others", "diff");
  await settle();
  assert.deepEqual(tabs(), ["diff"]);
  panel.openPrTab("pr", "pr438");
  await settle();
  panel.closeTabs("pr", "right", "diff");
  await settle();
  assert.deepEqual(tabs(), ["diff"]);
  panel.closeTabs("pr", "all", "diff");
  await settle();
  assert.deepEqual(tabs(), []);
  assert.equal(node().querySelector(".sp-launch").hidden, false);
});

test("inside the panel ⌘W closes the tab, ⌘T opens a new one and ⇧⌘T brings the last one back", async () => {
  panel.openSurface("pr", "diff");
  await settle();
  node().querySelector(".sp-tab.on .sp-tb").focus();
  const closing = press("KeyW", { mod: true });
  await settle();
  assert.equal(closing.defaultPrevented, true);
  assert.deepEqual(tabs(), []);
  node().querySelector(".sp-launch").focus();
  press("KeyT", { mod: true, shift: true });
  await settle();
  assert.deepEqual(tabs(), ["diff"]);
  node().querySelector(".sp-tab.on .sp-tb").focus();
  press("KeyT", { mod: true });
  await settle();
  assert.equal(node().querySelector(".sp-body").dataset.kind, "", "the new tab is the launcher");
});

test("inside the panel, ⇧⌘T with no closed tab goes on to the chats, so it reopens the last closed one", async () => {
  panel.closeTabs("pr", "all", "diff");
  await settle();
  const last = () => press("KeyT", { mod: true, shift: true });
  node().querySelector(".sp-launch").focus();
  const heard = [];
  const listen = (event) => heard.push(event.code);
  document.addEventListener("keydown", listen, true);
  last();
  await settle();
  assert.deepEqual(heard, [], "a closed tab of the panel comes first");
  assert.equal(tabs().length, 1);
  document.removeEventListener("keydown", listen, true);
  assert.equal(panel.reopenTab("a chat with no panel"), false, "nothing to bring back is said as false, so the key travels on");
});

test("the middle click and the menu key on a tab close it, and Delete does too", async () => {
  panel.openSurface("pr", "diff");
  await settle();
  const tab = node().querySelector('.sp-tab[data-tab="diff"]');
  tab.dispatchEvent(new MouseEvent("auxclick", { button: 1, bubbles: true, cancelable: true }));
  await settle();
  assert.deepEqual(tabs(), []);
  panel.openSurface("pr", "diff");
  await settle();
  node().querySelector('.sp-tab[data-tab="diff"]').dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
  const menu = document.querySelector(".sp-menu");
  assert.ok(menu, "the tab menu opens");
  assert.deepEqual([...menu.querySelectorAll(".sp-mi")].map((one) => one.dataset.which), ["one", "others", "right", "all"]);
  menu.querySelector('[data-which="one"]').click();
  await settle();
  assert.equal(document.querySelector(".sp-menu"), null);
  assert.deepEqual(tabs(), []);
});

test("maximize makes the panel take the chat's place and the same button gives it back", async () => {
  panel.openSurface("pr", "diff");
  await settle();
  node().querySelector('[data-act="sp-max"]').click();
  await settle();
  assert.ok(tile().classList.contains("sp-max"));
  assert.equal(node().querySelector('[data-act="sp-max"]').getAttribute("aria-pressed"), "true");
  node().querySelector('[data-act="sp-max"]').click();
  await settle();
  assert.ok(!tile().classList.contains("sp-max"));
});

test("in the conversation look the panel is maximized only in the chat that asked, until it closes", async () => {
  document.body.classList.add("look-cell");
  try {
    panel.openSurface("pr", "diff");
    await settle();
    node().querySelector('[data-act="sp-max"]').click();
    await settle();
    assert.ok(tile().classList.contains("sp-max"));
    assert.equal(panel.sidePanelMaxed("pr"), true);
    assert.equal(panel.sidePanelMaxed("another"), false);
    panel.toggleSidePanel("pr");
    await settle();
    panel.toggleSidePanel("pr");
    await settle();
    assert.equal(node().hidden, false);
    assert.ok(!tile().classList.contains("sp-max"), "it opens beside the chat again");
  } finally {
    document.body.classList.remove("look-cell");
    if (panel.sidePanelMaxed()) panel.toggleMax("pr");
    await settle();
  }
});

test("the maximize key opens a closed panel already maximized, and the next press gives it its size back", async () => {
  assert.ok(!tile().classList.contains("sp-max"));
  panel.toggleSidePanel("pr");
  await settle();
  assert.equal(node().hidden, true, "the panel starts closed");
  const max = () => press("KeyB", { mod: true, alt: true, shift: true }, document);
  max();
  await settle();
  assert.equal(node().hidden, false, "a closed panel opens");
  assert.ok(tile().classList.contains("sp-max"), "and opens maximized");
  assert.equal(node().querySelector('[data-act="sp-max"]').getAttribute("aria-pressed"), "true");
  max();
  await settle();
  assert.equal(node().hidden, false);
  assert.ok(!tile().classList.contains("sp-max"), "the next press gives the panel its size back and keeps it open");
  panel.toggleSidePanel("pr");
  await settle();
  max();
  await settle();
  assert.ok(tile().classList.contains("sp-max"));
  max();
  await settle();
});

test("painting the chat again never takes the panel's column away, not even for an instant", async () => {
  await settle();
  assert.ok(tile().classList.contains("arting"));
  const seen = [];
  const watch = new MutationObserver((all) => seen.push(...all.map((one) => one.oldValue)));
  watch.observe(tile(), { attributes: true, attributeFilter: ["class"], attributeOldValue: true });
  render();
  render();
  await settle();
  watch.disconnect();
  assert.deepEqual(seen.filter((said) => !said.split(" ").includes("arting")), []);
  assert.ok(tile().classList.contains("arting"));
});

test("on a narrow window the panel is a sheet over the chat, Esc closes it and it does not take a column", async () => {
  const wide = window.innerWidth;
  window.happyDOM.setViewport({ width: 900, height: 800 });
  render();
  await settle();
  assert.ok(node().classList.contains("sp-sheet"));
  assert.equal(node().getAttribute("aria-modal"), "true");
  assert.ok(!tile().classList.contains("arting"), "a sheet floats instead of taking a grid column");
  assert.equal(document.querySelector(".sp-scrim").hidden, false);
  node().querySelector(".sp-tab.on .sp-tb").focus();
  press("Escape", {}, node().querySelector(".sp-tab.on .sp-tb"));
  await settle();
  assert.equal(node().hidden, true);
  assert.equal(st.open, "pr", "Esc closes the sheet, not the chat behind it");
  window.happyDOM.setViewport({ width: wide, height: 800 });
  render();
  await settle();
});

test("a window that changes width moves the panel whole, so a video in it goes on, and only a page of the browser is moved the old way", async () => {
  const wide = window.innerWidth;
  const proto = window.HTMLElement.prototype;
  const moved = [];
  proto.moveBefore = function (child, before) { moved.push(this === document.body ? "over" : "beside"); this.insertBefore(child, before); };
  const lay = async (width) => {
    window.happyDOM.setViewport({ width, height: 800 });
    render();
    await settle();
  };
  try {
    if (node().hidden) panel.toggleSidePanel("pr");
    await lay(wide);
    const film = document.createElement("video");
    const shown = [];
    film.setAttribute("controls", "");
    Object.defineProperty(film, "controls", { get: () => true, set: (on) => shown.push(on) });
    node().append(film);
    const active = node().querySelector(".sp-tab.on");
    let brought = 0;
    active.scrollIntoView = () => { brought += 1; };
    moved.length = 0;
    await lay(900);
    assert.ok(node().parentElement === document.body);
    assert.deepEqual(shown, [false, true], "Chromium hides the buttons of a video that was moved until its controls are set again");
    assert.equal(brought, 1, "the strip of tabs loses its place when the panel moves, so the open tab comes back into sight");
    await lay(wide);
    assert.ok(node().parentElement === tile());
    film.remove();
    assert.deepEqual(moved, ["over", "beside"], "taking the panel out of the page leaves the full screen and stops the video");
    const guest = document.createElement("webview");
    node().append(guest);
    moved.length = 0;
    await lay(900);
    await lay(wide);
    assert.deepEqual(moved, []);
    guest.remove();
  } finally {
    delete proto.moveBefore;
    panel.toggleSidePanel("pr");
    await lay(wide);
  }
});

test("the toggle chord opens and closes the panel of the open chat", async () => {
  const before = !!node() && !node().hidden;
  press("KeyB", { mod: true, alt: true }, document);
  await settle();
  assert.equal(!!node() && !node().hidden, !before);
  press("KeyB", { mod: true, alt: true }, document);
  await settle();
  assert.equal(!!node() && !node().hidden, before);
});

const tabButton = (id) => node().querySelector(`.sp-tab[data-tab="${id}"] .sp-tb`);
const picked = () => [...node().querySelectorAll(".sp-tab.picked")].map((one) => one.dataset.tab);
const active = () => node().querySelector(".sp-tab.on")?.dataset.tab || "";
const said = () => node().querySelector(".sp-picked").textContent;
const shiftClick = (id) => tabButton(id).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: true }));

async function fourTabs() {
  panel.closeTabs("pr", "all", "diff");
  panel.openPrTab("pr", "pr438");
  panel.openPrTab("pr", "first");
  panel.openPrTab("pr", "second");
  panel.openSurface("pr", "diff");
  await settle();
  tabButton("pr:pr438").click();
  await settle();
}

test("shift-click picks the tabs from the active one to the clicked one, and a plain click lets them go", async () => {
  if (node().hidden) panel.toggleSidePanel("pr");
  await fourTabs();
  assert.deepEqual(tabs(), ["pr:pr438", "pr:first", "pr:second", "diff"]);
  tabButton("pr:second").focus();
  shiftClick("pr:second");
  await settle();
  assert.deepEqual(picked(), ["pr:pr438", "pr:first", "pr:second"]);
  assert.equal(active(), "pr:pr438", "picking does not change the tab on screen");
  assert.equal(said(), "3 tabs selected");
  assert.ok(document.activeElement === tabButton("pr:second"), "the clicked tab keeps the keyboard after the strip repaints");
  shiftClick("pr:pr438");
  await settle();
  assert.deepEqual(picked(), [], "shift-click on the active tab lets the others go");
  shiftClick("pr:first");
  await settle();
  assert.deepEqual(picked(), ["pr:pr438", "pr:first"]);
  tabButton("pr:first").click();
  await settle();
  assert.deepEqual(picked(), []);
  assert.equal(active(), "pr:first");
  assert.equal(said(), "");
});

test("the picked tabs close together from the menu, and the tab after them takes the panel", async () => {
  await fourTabs();
  shiftClick("pr:second");
  await settle();
  node().querySelector('.sp-tab[data-tab="pr:first"]').dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
  const menu = document.querySelector(".sp-menu");
  const first = menu.querySelector(".sp-mi");
  assert.equal(first.dataset.which, "picked");
  assert.equal(first.querySelector("span").textContent, "Close selected tabs");
  first.click();
  await settle();
  assert.deepEqual(tabs(), ["diff"]);
  assert.equal(active(), "diff");
  assert.ok(document.activeElement === tabButton("diff"), "the keyboard lands on the tab that is left");
  await fourTabs();
  node().querySelector('.sp-tab[data-tab="pr:second"]').dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }));
  assert.equal(document.querySelector(".sp-menu .sp-mi").dataset.which, "one", "a tab outside the pick closes alone");
  press("Escape", {}, document.activeElement);
  await settle();
  assert.equal(document.querySelector(".sp-menu"), null);
});

test("by keyboard: shift and the arrows pick, Esc lets go, ⌘W and Delete close the pick, ⌥ and the arrows move it", async () => {
  await fourTabs();
  const from = tabButton("pr:pr438");
  from.focus();
  press("ArrowRight", { shift: true }, from);
  await settle();
  assert.deepEqual(picked(), ["pr:pr438", "pr:first"]);
  assert.ok(document.activeElement === tabButton("pr:first"));
  press("ArrowRight", { shift: true }, document.activeElement);
  await settle();
  assert.deepEqual(picked(), ["pr:pr438", "pr:first", "pr:second"]);
  press("ArrowRight", { alt: true }, document.activeElement);
  await settle();
  assert.deepEqual(tabs(), ["diff", "pr:pr438", "pr:first", "pr:second"], "the pick moves as one, one place to the right");
  assert.deepEqual(picked(), ["pr:pr438", "pr:first", "pr:second"], "and stays picked");
  assert.ok(document.activeElement === tabButton("pr:second"));
  press("ArrowLeft", { alt: true }, document.activeElement);
  await settle();
  assert.deepEqual(tabs(), ["pr:pr438", "pr:first", "pr:second", "diff"]);
  press("Escape", {}, document.activeElement);
  await settle();
  assert.deepEqual(picked(), []);
  assert.equal(node().hidden, false, "Esc lets the pick go before it closes anything");
  tabButton("diff").focus();
  press("ArrowLeft", { alt: true }, tabButton("diff"));
  await settle();
  assert.deepEqual(tabs(), ["pr:pr438", "pr:first", "diff", "pr:second"], "a lone tab moves too");
  tabButton("pr:pr438").focus();
  press("End", { shift: true }, tabButton("pr:pr438"));
  await settle();
  assert.deepEqual(picked(), ["pr:pr438", "pr:first", "diff", "pr:second"]);
  press("ArrowLeft", { shift: true }, document.activeElement);
  await settle();
  assert.deepEqual(picked(), ["pr:pr438", "pr:first", "diff"]);
  const closing = press("KeyW", { mod: true }, document.activeElement);
  await settle();
  assert.equal(closing.defaultPrevented, true);
  assert.deepEqual(tabs(), ["pr:second"]);
  assert.ok(document.activeElement === tabButton("pr:second"));
  await fourTabs();
  tabButton("pr:pr438").focus();
  press("ArrowRight", { shift: true }, tabButton("pr:pr438"));
  await settle();
  press("Delete", {}, document.activeElement);
  await settle();
  assert.deepEqual(tabs(), ["pr:second", "diff"]);
  tabButton("diff").focus();
  press("F10", { shift: true }, tabButton("diff"));
  assert.ok(document.querySelector(".sp-menu"), "⇧F10 opens the tab menu");
  press("Escape", {}, document.activeElement);
  await settle();
});

test("dragging a picked tab carries the whole pick, and the drop is not read as a click", async () => {
  await fourTabs();
  shiftClick("pr:first");
  await settle();
  const strip = node().querySelector(".sp-tabs");
  for (const one of strip.children) {
    one.getBoundingClientRect = () => {
      const at = [...strip.children].indexOf(one);
      return { left: at * 100, right: at * 100 + 90, top: 0, bottom: 26, width: 90, height: 26, x: at * 100, y: 0 };
    };
  }
  const grabbed = tabButton("pr:pr438");
  grabbed.focus();
  grabbed.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 20, clientY: 10 }));
  window.dispatchEvent(new PointerEvent("pointermove", { clientX: 23, clientY: 10 }));
  assert.ok(!strip.classList.contains("sp-dragging"), "a small slip is still a click");
  window.dispatchEvent(new PointerEvent("pointermove", { clientX: 340, clientY: 10 }));
  assert.ok(strip.classList.contains("sp-dragging"));
  assert.deepEqual([...strip.children].map((one) => one.dataset.tab), ["pr:second", "diff", "pr:pr438", "pr:first"], "the pick follows the pointer as one block");
  window.dispatchEvent(new PointerEvent("pointerup", { clientX: 340, clientY: 10 }));
  grabbed.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  await settle();
  assert.deepEqual(tabs(), ["pr:second", "diff", "pr:pr438", "pr:first"]);
  assert.deepEqual(picked(), ["pr:pr438", "pr:first"], "the pick survives the move");
  assert.equal(active(), "pr:pr438");
  assert.ok(document.activeElement === tabButton("pr:pr438"), "the dragged tab keeps the keyboard after the strip repaints");
  const lone = tabButton("pr:second");
  for (const one of node().querySelector(".sp-tabs").children) {
    one.getBoundingClientRect = () => {
      const at = [...one.parentElement.children].indexOf(one);
      return { left: at * 100, right: at * 100 + 90, top: 0, bottom: 26, width: 90, height: 26, x: at * 100, y: 0 };
    };
  }
  lone.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 20, clientY: 10 }));
  window.dispatchEvent(new PointerEvent("pointermove", { clientX: 140, clientY: 10 }));
  press("Escape", {}, document.body);
  await settle();
  assert.deepEqual(tabs(), ["pr:second", "diff", "pr:pr438", "pr:first"], "Esc in the middle of a drag puts every tab back");
  window.dispatchEvent(new PointerEvent("pointerup", { clientX: 140, clientY: 10 }));
  await settle();
  assert.deepEqual(tabs(), ["pr:second", "diff", "pr:pr438", "pr:first"]);
});

test("the order of the pick and of a move is worked out on the list alone", async () => {
  const { movedTabs, pickedRange, steppedTabs } = await app("side-panel-picks");
  const four = ["a", "b", "c", "d"];
  assert.deepEqual(pickedRange(four, "c", "a"), ["a", "b", "c"]);
  assert.deepEqual(pickedRange(four, "b", "b"), []);
  assert.deepEqual(pickedRange(four, "b", "z"), []);
  assert.deepEqual(movedTabs(four, ["a", "b"], "d"), ["c", "d", "a", "b"]);
  assert.deepEqual(movedTabs(four, ["c", "d"], "a"), ["c", "d", "a", "b"]);
  assert.ok(movedTabs(four, ["a", "b"], "b") === four, "dropping on the pick itself changes nothing");
  assert.deepEqual(steppedTabs(four, ["b", "c"], 1), ["a", "d", "b", "c"]);
  assert.deepEqual(steppedTabs(four, ["b", "c"], -1), ["b", "c", "a", "d"]);
  assert.ok(steppedTabs(four, ["a"], -1) === four, "the first tab has nowhere further left to go");
});

test("a space-only change is read as unchanged lines, and a real change stays", () => {
  const lines = [
    { kind: "del", old: 1, new: 0, text: "if (a){" },
    { kind: "add", old: 0, new: 1, text: "if (a) {" },
    { kind: "del", old: 2, new: 0, text: "x" },
    { kind: "add", old: 0, new: 2, text: "y" }
  ];
  const out = diff.withoutSpaceChanges(lines);
  assert.deepEqual(out.map((one) => one.kind), ["ctx", "del", "add"]);
  assert.equal(out[0].text, "if (a) {");
});

test("a patch is read into files with their hunks, even with a rename", () => {
  const patch = ["diff --git a/a.txt b/b.txt", "rename from a.txt", "rename to b.txt", "--- a/a.txt", "+++ b/b.txt", "@@ -1 +1 @@", "-one", "+two"].join("\n");
  const [file] = diff.filesOfPatch(patch);
  assert.equal(file.path, "b.txt");
  assert.equal(file.added, 1);
  assert.equal(file.removed, 1);
});

test("a tab of the panel gets the plain keys pressed inside it, and what it takes goes no further", async () => {
  const heard = [];
  panel.registerSurface({ id: "probe", label: "Probe", icon: "box", launcher: false, ready: () => true, paint: (pane) => { if (!pane.querySelector(".probe")) pane.innerHTML = '<button class="probe">probe</button>'; }, keys: (ev) => { heard.push(ev.key); return ev.key === "Escape"; } });
  panel.openSurface("pr", "probe");
  await settle();
  const inside = node().querySelector(".probe");
  inside.focus();
  assert.equal(press("Escape", {}, inside).defaultPrevented, true);
  assert.equal(press("ArrowUp", {}, inside).defaultPrevented, false);
  assert.deepEqual(heard, ["Escape", "ArrowUp"]);
  panel.closeTab("pr", "probe");
  await settle();
});
