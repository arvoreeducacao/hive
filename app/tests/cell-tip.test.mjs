import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { app } from "./dom.mjs";

const { hideTip, tipParts, withoutTheSeen } = await app("cell-tip");

const wear = (on) => document.body.classList.toggle("look-cell", on);
const rest = (ms) => new Promise((go) => setTimeout(go, ms));
const tip = () => document.querySelector("#cell-tip");
const shown = () => !!tip()?.classList.contains("on");

function point(el) {
  const ev = new Event("pointerover", { bubbles: true });
  Object.assign(ev, { pointerType: "mouse", buttons: 0 });
  el.dispatchEvent(ev);
}

function button(title, text = "") {
  const el = document.createElement("button");
  el.title = title;
  el.textContent = text;
  document.body.append(el);
  return el;
}

afterEach(() => {
  hideTip();
  wear(false);
  for (const el of document.querySelectorAll("button, #cell-tip")) el.remove();
});

test("a title is read as a name, its shortcut and what comes after the dash", () => {
  assert.deepEqual(tipParts("New chat (⌘N) — shift-click starts in this project"), { head: "New chat", key: "⌘N", more: "shift-click starts in this project" });
  assert.deepEqual(tipParts("History"), { head: "History", key: "", more: "" });
  assert.deepEqual(tipParts("Usage (this week)"), { head: "Usage (this week)", key: "", more: "" });
  assert.deepEqual(tipParts("  "), { head: "", key: "", more: "" });
});

test("what the element already says in full is not said again", () => {
  const el = button("", "New site");
  assert.deepEqual(withoutTheSeen({ head: "New site", key: "", more: "Ready" }, el), { head: "Ready", key: "", more: "" });
  assert.deepEqual(withoutTheSeen({ head: "Close", key: "", more: "" }, el), { head: "Close", key: "", more: "" });
});

test("the look draws its own tooltip, and the browser gives its title back", async () => {
  wear(true);
  const el = button("Close (⌘W)");
  point(el);
  assert.equal(el.hasAttribute("title"), false, "the grey box of the system never shows");
  await rest(520);
  assert.equal(shown(), true);
  assert.equal(tip().querySelector("b").textContent, "Close");
  assert.equal(tip().querySelector("kbd").textContent, "⌘W");
  point(document.body);
  assert.equal(shown(), false);
  assert.equal(el.title, "Close (⌘W)");
});

test("a press puts the tooltip away until the pointer leaves the button", async () => {
  wear(true);
  const el = button("Account");
  point(el);
  await rest(520);
  el.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  assert.equal(shown(), false);
  point(el);
  await rest(40);
  assert.equal(shown(), false, "the menu it opened is not covered");
  point(document.body);
  point(el);
  await rest(520);
  assert.equal(shown(), true);
});

test("the other looks keep the title of the system", async () => {
  const el = button("Close");
  point(el);
  await rest(520);
  assert.equal(el.title, "Close");
  assert.equal(shown(), false);
});
