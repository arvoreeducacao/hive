import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { app, state } from "./dom.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const read = (...at) => readFileSync(join(here, "..", ...at), "utf8");
const css = read("assets", "page-hand.css");
const panes = read("src", "app", "chat-and-panes.js");
const server = read("server.mjs");

await state();
const hand = await app("page-hand");

const cut = (text, from, to) => {
  const a = text.indexOf(from);
  assert.ok(a >= 0, `missing ${from}`);
  return text.slice(a, text.indexOf(to, a));
};

test("the hand leaves where it was and stops on the thing it is about to press", () => {
  for (const [from, to] of [[{ x: 10, y: 20 }, { x: 600, y: 340 }], [{ x: 600, y: 340 }, { x: 12, y: 8 }], [{ x: 5, y: 5 }, { x: 5, y: 5 }]]) {
    const path = hand.pathBetween(from, to);
    assert.deepEqual(path[0], from);
    assert.ok(Math.hypot(path.at(-1).x - to.x, path.at(-1).y - to.y) < .001);
    assert.ok(path.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
  }
});

test("a longer way takes longer, and no way makes the work wait more than half a second", () => {
  const near = hand.travelTime({ x: 0, y: 0 }, { x: 60, y: 0 });
  const far = hand.travelTime({ x: 0, y: 0 }, { x: 500, y: 0 });
  assert.ok(near < far);
  assert.ok(hand.travelTime({ x: 0, y: 0 }, { x: 9000, y: 9000 }) <= 500);
  assert.ok(hand.travelTime({ x: 4, y: 4 }, { x: 4, y: 4 }) < near);
});

test("the pieces typed put the whole text back together, accents and faces included", () => {
  const long = "Feira de ciências do 6º ano, com maçã e pão. ".repeat(40);
  for (const text of ["a", "Feira de ciências do 6º ano", "família \u{1F9EA}\u{1F469}\u{1F3FD} e fim", long]) {
    const pieces = hand.typingPieces(text);
    assert.equal(pieces.map((one) => one.text).join(""), text);
    assert.ok(pieces.length <= 40);
    assert.ok(pieces.reduce((all, one) => all + one.pause, 0) <= 1100, "a long text must not hold the work");
  }
  assert.deepEqual(hand.typingPieces(""), []);
});

test("with nobody looking at the page, the hand asks for no time and breaks nothing", async () => {
  await hand.handTo(null, { x: 1, y: 2 }, "Clicking");
  await hand.handSays(null, "Reading the page");
  hand.handPresses(null);
  hand.handKeys(null, "Enter");
  hand.handReads(null, [[0, 0, 10, 10]]);
  hand.handShoots(null, "data:image/png;base64,");
  hand.handLetsGo(null);
  hand.handTypes(null, "Typing")();
  hand.handOpens(null, "Opening the page")();
  hand.handFollows("nobody", { seen: true, running: true });
  assert.equal(hand.handIsOut("nobody"), false);
});

test("the tag names what is being pressed, and a long name is cut", () => {
  assert.match(hand.sayClick("Save event"), /Save event/);
  assert.equal(hand.sayClick("  "), "Clicking");
  assert.ok(hand.inShort("word ".repeat(30)).length <= 30);
  assert.match(hand.sayOpen("https://www.example.com/a/b"), /example\.com$/);
  assert.equal(hand.sayOpen("not an address"), "Opening the page");
});

test("the hand only shows on the page the person is looking at, in the conversation look", () => {
  const stage = cut(panes, "function handStage(name) {", "\n}\n");
  assert.match(stage, /!cellOn\(\)/);
  assert.match(stage, /classList\.contains\("onstage"\)/);
  assert.match(stage, /!seatActsWhereThePersonLooks\(name\)/);
  assert.match(css, /^\.hand-layer, .*pointer-events: none; \}/m, "the hand must never take a click from the person");
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(server, /"\/assets\/page-hand\.css": \["assets\/page-hand\.css"/);
});

test("the working line leads to the page the AI is using, and the panel gets its tab without taking the person there", () => {
  const beside = read("src", "app", "cell-beside.js");
  const live = cut(beside, "function paintLive(el, s) {", "\n}\n");
  assert.match(live, /droveSince\(s\.name, since\) && !pageInView\(s\.name\)/, "it says nothing once the page is on screen");
  assert.match(live, /esc\(place\)/);
  assert.match(beside, /if \(act === "page"\) \{ st\.pagesToSee\.delete\(name\); return showDrivenPage\(name\); \}/);
  const offer = cut(read("src", "app", "side-panel.js"), "function offerTab(name) {", "\n}\n");
  assert.match(offer, /!s\?\.open \|\| s\.tabs\.includes\(WEB_ID\)/);
  assert.ok(!offer.includes("active"), "the tab the person is reading stays");
});
