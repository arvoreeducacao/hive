import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import "./dom.mjs";

const { NAMES, PLAIN, curesOf, doctorCell, plainTitle } = await import("/assets/doctor-cell.mjs");
const { PT_BR } = await import("/assets/i18n.mjs");

const finding = (id, over = {}) => ({ ids: [id], id, title: `${id} says no`, state: "warn", detail: `${id} detail`, fix: null, fixId: id, ...over });
const context = (open, over = {}) => ({
  items: over.items || open.map((one) => ({ id: one.ids[0], title: one.title, state: one.state })),
  open,
  settled: [],
  busy: new Set(),
  fixingAll: false,
  checking: false,
  still: false,
  failed: false,
  openId: "",
  seeAll: false,
  copied: "",
  canIgnore: true,
  resultOf: () => null,
  isMuted: () => false,
  ...over
});
const draw = (ctx) => {
  const box = document.createElement("div");
  box.innerHTML = doctorCell(ctx);
  return box;
};
const acts = (box) => [...box.querySelectorAll("[data-doctor]")].map((one) => one.dataset.doctor);

test("every check the doctor runs has plain words, and those words exist in portuguese", () => {
  const source = readFileSync(new URL("../doctor/doctor-runner.mjs", import.meta.url), "utf8");
  const ids = [...new Set([...source.matchAll(/\bid: "([a-z-]+)"/g)].map((one) => one[1]))];
  assert.ok(ids.length > 10, "could not read the ids of the checks");
  for (const id of ids) {
    assert.ok(PLAIN[id], `${id} still shows the words of a log`);
    assert.ok(NAMES[id], `${id} has no name in the list of checks`);
  }
  for (const said of [...Object.values(PLAIN).flat(), ...Object.values(NAMES)]) assert.ok(PT_BR[said], `"${said}" has no portuguese`);
});

test("nothing wrong is one line and two quiet links", () => {
  const box = draw(context([], { items: [{ id: "clock", title: "clock", state: "ok" }] }));
  assert.equal(box.querySelector("h3").textContent, "Everything is working");
  assert.equal(box.querySelectorAll(".dc-row, .dc-checks li").length, 0);
  assert.deepEqual(acts(box), ["see-ok", "reload"]);
});

test("a check the person ignored is never called working", () => {
  const box = draw(context([], { items: [{ id: "disk", title: "disk", state: "fail" }], isMuted: () => true }));
  assert.equal(box.querySelector("h3").textContent, "Nothing to fix");
  assert.match(box.querySelector(".dc-note").textContent, /ignored one check/);
});

test("one problem is one row with one main button", () => {
  const box = draw(context([finding("leftovers", { fix: { kind: "fix", command: "kill 1" } })]));
  assert.deepEqual([...box.querySelectorAll("h3")].map((one) => one.textContent), ["Closed chats left programs running"], "the card opens with what is wrong, not with a count of one");
  assert.deepEqual([...box.querySelectorAll(".cell-bt.main")].map((one) => one.dataset.doctor), ["fix"]);
  assert.doesNotMatch(box.textContent, /leftovers detail/, "the technical words wait behind the details");
});

test("several problems say how many they are and leave the weight to one button at the foot", () => {
  const box = draw(context([finding("leftovers", { fix: { kind: "fix", command: "kill 1" } }), finding("gh", { fix: { kind: "chat", command: "gh auth login" } })]));
  assert.equal(box.querySelector("h3").textContent, "2 things to fix");
  assert.deepEqual([...box.querySelectorAll(".cell-bt.main")].map((one) => one.dataset.doctor), ["solve-all"]);
  assert.deepEqual([...box.querySelectorAll(".dc-row .cell-bt")].map((one) => one.dataset.doctor), ["fix", "chat-these"]);
});

test("checks that one command fixes are one row", () => {
  const same = { kind: "chat", command: "setup.sh ana" };
  const cures = curesOf([finding("config", { fix: same }), finding("key", { fix: same, state: "fail" }), finding("gh")]);
  assert.deepEqual(cures.map((one) => one.ids), [["config", "key"], ["gh"]]);
  assert.equal(cures[0].worst, "fail");
});

test("a fix that failed says so and offers a chat", () => {
  const box = draw(context([finding("leftovers", { fix: { kind: "fix", command: "kill 1" } })], { resultOf: () => ({ ok: false, text: "not permitted" }) }));
  assert.match(box.querySelector(".worry").textContent, /did not work on its own/);
  assert.equal(box.querySelector(".dc-row .cell-bt").dataset.doctor, "chat-these");
});

test("a problem a chat took leads to that chat", () => {
  const box = draw(context([finding("gh")], { resultOf: () => ({ kind: "chat", ok: true, name: "fix-gh" }) }));
  const button = box.querySelector(".dc-row .cell-bt");
  assert.deepEqual([button.dataset.doctor, button.dataset.name], ["go-chat", "fix-gh"]);
  assert.equal(box.querySelector("[data-doctor='solve-all']"), null);
});

test("what a check says cannot become markup", () => {
  const box = draw(context([finding("strange", { title: "<img src=x>", detail: "<script>1</script>", fix: { command: "echo '<b>'" } })], { openId: "strange" }));
  assert.equal(box.querySelector("img, script, .dc-more pre b"), null);
  assert.equal(plainTitle({ ids: ["strange"], title: "Odd" }), "Odd");
});

test("waiting and failing each have their own face", () => {
  assert.ok(draw(context([], { items: [], checking: true })).querySelector(".kp-wait .kp-sk"));
  const failed = draw(context([], { items: [], failed: true }));
  assert.equal(failed.querySelector("h3").textContent, "Could not check this computer");
  assert.deepEqual(acts(failed), ["reload"]);
});
