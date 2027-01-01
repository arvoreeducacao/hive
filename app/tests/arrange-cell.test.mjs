import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, views } from "./dom.mjs";

const st = await state();
await views();
const arrange = await app("arrange");
const { $ } = await app("core");
const host = $("arrange");
const card = (i) => host.querySelector(`.a-card[data-i="${i}"]`);
const text = (el) => el.textContent.trim();

function fresh() {
  arrange.closeArrange();
  Object.assign(st, { LIMIT: 2, focus: 0, block: 0, calmOn: false, mirrorDev: "", seatsKnown: true, arrangeHeld: null });
  st.data = { sessions: ["a1", "a2", "b1"].map((name) => ({ name, title: `title ${name}`, state: "idle" })), spawning: [], archived: [], pod: { up: false, name: "" } };
  st.blocks = [["a1", "a2"], ["b1"]].map((keys, i) => ({ id: `b${i}`, label: "", manual: true, keys }));
  arrange.openArrange();
}

const look = (on) => {
  document.body.classList.toggle("look-cell", on);
  document.dispatchEvent(new dom.CustomEvent("hive:look"));
};

before(() => look(true));
after(() => { arrange.closeArrange(); look(false); });

test("the page has a title and says each block in plain words", () => {
  fresh();
  assert.equal(text(host.querySelector(".fl-head h2")), "Blocks");
  assert.equal(text(card(0).querySelector(".a-top em")), "2 of 2");
  assert.equal(text(card(0).querySelector(".a-note")), "The block on the screen");
  assert.equal(text(card(1).querySelector(".a-note")), "");
  assert.equal(text(host.querySelector(".a-new .t")), "New block");
  assert.equal(text(host.querySelector(".fl-foot .say")), "Drag a chat to another block.");
});

test("with a chat in the hand a full block says what a drop does, and a free place takes it", () => {
  fresh();
  host.querySelector('.a-chip[data-key="b1"]').click();
  assert.equal(text(host.querySelector(".fl-foot .say")), "Moving title b1");
  assert.equal(text(card(0).querySelector(".a-note")), "No room left. Drop it on the chat that leaves.");
  assert.equal(text(card(1).querySelector(".a-note")), "");
  host.querySelector('.a-chip[data-key="b1"]').click();
  host.querySelector('.a-chip[data-key="a1"]').click();
  assert.equal(text(card(1).querySelector(".a-slot.hot")), "Drop here");
  card(1).querySelector(".a-slot.hot").click();
  assert.deepEqual(st.blocks.map((b) => [...b.keys]), [["a2"], ["b1", "a1"]]);
});

test("the arrows walk over the chats, and over one free place while a chat is in the hand", () => {
  fresh();
  const press = (key) => arrange.arrangeKeys({ key, preventDefault() {} });
  const at = () => host.querySelector(".at").dataset;
  press("ArrowRight");
  press("ArrowDown");
  assert.equal(at().key, "b1");
  host.querySelector('.a-chip[data-key="a1"]').click();
  press("ArrowRight");
  press("ArrowDown");
  assert.deepEqual([at().i, at().j], ["1", "1"]);
  assert.ok(host.querySelector(".a-slot.at.hot"));
});

test("a change of look repaints the open page, and the classic one has no title", () => {
  fresh();
  look(false);
  assert.equal(host.querySelector(".fl-head"), null);
  assert.equal(text(card(0).querySelector(".a-top em")), "2/2");
  look(true);
  assert.ok(host.querySelector(".fl-head"));
});
