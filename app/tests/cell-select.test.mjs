import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";

const source = readFileSync(new URL("../src/app/cell-select.js", import.meta.url), "utf8")
  .replace(/^import .*$/gm, "")
  .replace(/^export .*$/m, "return { DOCUMENTS, PLACES, keepToOnePlace, letGo, selectOnlyWhatIsRead };");
const css = readFileSync(new URL("../assets/cell.css", import.meta.url), "utf8");

let cell, picked, places, page;
const build = (mac = true) => new Function("cellOn", "IS_MAC", "document", "getComputedStyle", "window", source)(
  () => cell, mac,
  { getSelection: () => picked, querySelectorAll: () => places, addEventListener() {} },
  (el) => ({ userSelect: el.still ? "none" : "text" }), { addEventListener() {} }
);

function el(name, up = null, still = false) {
  const names = new Set([name]);
  const one = {
    nodeType: 1, isConnected: true, parentElement: up, still,
    classList: { add: (c) => names.add(c), remove: (c) => names.delete(c), contains: (c) => names.has(c), toggle: (c, on) => (on ? names.add(c) : names.delete(c)) },
    matches: (list) => list.split(", ").some((part) => names.has(part.replace(/^\./, ""))),
    contains: (other) => { for (let at = other; at; at = at.parentElement) if (at === one) return true; return false; },
    closest: (list) => { for (let at = one; at; at = at.parentElement) if (at.matches(list)) return at; return null; }
  };
  return one;
}

const key = (target, more = {}) => ({ code: "KeyA", metaKey: true, target, prevented: false, preventDefault() { this.prevented = true; }, ...more });

beforeEach(() => {
  cell = true;
  page = null;
  picked = { isCollapsed: false, removeAllRanges() { this.isCollapsed = true; }, selectAllChildren: (node) => { page = node; } };
  places = [el("sv-scroll"), el("sv-scroll"), el("sp-pane")];
});

test("a selection that starts in one chat leaves the others out, and the next one can start in any of them", () => {
  const { keepToOnePlace, letGo } = build();
  keepToOnePlace({ target: el("sv-msg", places[0]) });
  assert.deepEqual(places.map((one) => one.classList.contains("pick-elsewhere")), [false, true, true]);
  letGo({ button: 0, target: el("sv-msg", places[1]) });
  assert.equal(places[1].classList.contains("pick-elsewhere"), false);
  keepToOnePlace({ target: el("sv-msg", places[1]) });
  assert.deepEqual(places.map((one) => one.classList.contains("pick-elsewhere")), [true, false, true]);
});

test("a press outside the text lets the selection go, a press on a button or in a field keeps it", () => {
  const { letGo } = build();
  letGo({ button: 0, target: el("button", null, true) });
  letGo({ button: 0, target: el("textarea") });
  letGo({ button: 2, target: el("rail", null, true) });
  assert.equal(picked.isCollapsed, false);
  letGo({ button: 0, target: el("rail", null, true) });
  assert.equal(picked.isCollapsed, true);
});

test("select all outside a field takes nothing, or only the file that was pressed", () => {
  const { selectOnlyWhatIsRead, letGo } = build();
  const loose = key(el("body"));
  selectOnlyWhatIsRead(loose);
  assert.equal(loose.prevented, true);
  assert.equal(page, null);
  const file = el("fx-body", places[2]);
  letGo({ button: 0, target: el("line", file) });
  selectOnlyWhatIsRead(key(el("body")));
  assert.equal(page, file);
});

test("select all in a field, with another key held, or in the classic look stays as it was", () => {
  const { selectOnlyWhatIsRead } = build();
  for (const ev of [key(el("textarea")), key(el("body"), { shiftKey: true }), key(el("body"), { metaKey: false, ctrlKey: true })]) {
    selectOnlyWhatIsRead(ev);
    assert.equal(ev.prevented, false);
  }
  cell = false;
  const classic = key(el("body"));
  selectOnlyWhatIsRead(classic);
  assert.equal(classic.prevented, false);
});

test("Ctrl+A is the one that counts outside a Mac", () => {
  const { selectOnlyWhatIsRead } = build(false);
  const ev = key(el("body"), { metaKey: false, ctrlKey: true });
  selectOnlyWhatIsRead(ev);
  assert.equal(ev.prevented, true);
});

test("the window is not text, and what a person reads or writes is", () => {
  assert.match(css, /body\.look-cell \{ -webkit-user-select: none; user-select: none; \}/);
  const readable = css.split("\n").find((line) => line.startsWith("body.look-cell :where(.sv-msg") && line.endsWith("user-select: text; }"));
  for (const part of [".sv-msg", ".sv-user", ".md", "pre", "code", '[role="alert"]', "input", "textarea"]) assert.ok(readable.includes(part), part);
});
