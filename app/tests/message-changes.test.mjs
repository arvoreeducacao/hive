import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { app } from "./dom.mjs";

const hive = await app("conversation-model");
const { STAYS_FROM, openingOf } = await app("message-changes");

const seat = () => ({
  name: "rute", tag: "t", where: "local", at: Date.now(), atBottom: false,
  scroll: { scrollTop: 0, scrollHeight: 0 }, host: document.createElement("div"),
  tools: new Map(), subs: new Map(), conv: hive.svConvSeed(), convView: null, subsView: null
});
const said = (e) => e.conv.blocks.filter((one) => one.kind === "said").map((one) => `${one.raw}${one.takenBack ? " (gone)" : ""}`);
const step = (e) => hive.svConvTool(e, { id: `x${e.conv.seq}`, name: "Bash", input: { command: "ls" } }, true);
const asks = (e, text) => hive.svConvLine(e, "sv-user", text);
const ends = (e) => hive.svConvTurnEnded(e);

beforeEach(() => document.body.classList.add("look-cell"));
afterEach(() => document.body.classList.remove("look-cell"));

test("in one turn, the line written between steps gives its place to the next one", () => {
  const e = seat();
  asks(e, "fix the quote");
  const first = hive.svConvSaid(e, "looking");
  step(e);
  hive.svConvSaid(e, "found the cause");
  step(e);
  const last = hive.svConvSaid(e, "done, it is live");
  assert.deepEqual(said(e), ["done, it is live"]);
  assert.equal(last.key, first.key);
  assert.deepEqual(last.was.map((one) => one.parts.join("")), ["<p>looking</p>", "<p>found the cause</p>"]);
});

test("two texts with no step between them are one answer, and both stay", () => {
  const e = seat();
  asks(e, "hi");
  hive.svConvSaid(e, "one part");
  hive.svConvSaid(e, "another part");
  assert.deepEqual(said(e), ["one part", "another part"]);
});

test("what the person says closes the message before it", () => {
  const e = seat();
  asks(e, "hi");
  hive.svConvSaid(e, "looking");
  step(e);
  asks(e, "and the phone?");
  hive.svConvSaid(e, "that too", true);
  assert.deepEqual(said(e), ["looking", "that too"]);
});

test("a long text or one with a picture is not a line in passing", () => {
  const e = seat();
  asks(e, "hi");
  const long = "a".repeat(STAYS_FROM);
  hive.svConvSaid(e, long);
  step(e);
  hive.svConvSaid(e, "see /tmp/screen.png");
  step(e);
  hive.svConvSaid(e, "done");
  assert.deepEqual(said(e), [long, "see /tmp/screen.png", "done"]);
});

test("the end of a turn keeps its message, and only an edit takes its place", () => {
  const e = seat();
  asks(e, "ship it");
  hive.svConvSaid(e, "going up");
  ends(e);
  step(e);
  hive.svConvSaid(e, "other news");
  assert.deepEqual(said(e), ["going up", "other news"]);
  ends(e);
  step(e);
  hive.svConvSaid(e, "checking");
  step(e);
  const last = hive.svConvSaid(e, "all live", true);
  assert.deepEqual(said(e), ["going up", "all live"]);
  assert.equal(last.was.length, 2);
  step(e);
  hive.svConvSaid(e, "and checked", true);
  assert.deepEqual(said(e), ["going up", "and checked"], "one turn edits one message, however many times it says so");
});

test("a message from another chat is not a word from the person", () => {
  const e = seat();
  asks(e, "ship it");
  hive.svConvSaid(e, "going up");
  ends(e);
  hive.svConvLine(e, "sv-user peer", "finished");
  hive.svConvSaid(e, "live", true);
  assert.deepEqual(said(e), ["live"]);
});

test("a message taken back leaves nothing behind, and never the one the person already answered", () => {
  const e = seat();
  asks(e, "ship it");
  hive.svConvSaid(e, "it broke");
  ends(e);
  hive.svConvTakenBack(e);
  assert.deepEqual(said(e), ["it broke (gone)"]);
  assert.deepEqual(hive.svConvShown(e.conv).map((one) => one.kind), ["bubble"], "a message that is gone still had a line in the chat");
  assert.equal(hive.svConvTakenBack(e), null);
  hive.svConvSaid(e, "live");
  asks(e, "ok");
  assert.equal(hive.svConvTakenBack(e), null);
});

const tells = (e, id, text, more = {}) => hive.svConvTold(e, { seq: 1, told: { id, ...more }, message: { content: text ? [{ type: "text", text }] : [] } });

test("a message with a number stays where it was sent, whatever comes after it", () => {
  const e = seat();
  asks(e, "ship it");
  hive.svConvAside(e, "looking");
  tells(e, 1, "going up");
  step(e);
  tells(e, 2, "the phone is next");
  asks(e, "ok");
  const first = tells(e, 1, "it is live", { edits: true });
  assert.deepEqual(said(e), ["it is live", "the phone is next"]);
  assert.deepEqual(first.was.map((one) => one.parts.join("")), ["<p>going up</p>"]);
  tells(e, 2, "", { gone: true });
  assert.deepEqual(said(e), ["it is live", "the phone is next (gone)"]);
});

test("a note that left as the message is not kept twice", () => {
  const e = seat();
  asks(e, "did it go up?");
  hive.svConvAside(e, "It went up at ten.");
  tells(e, 1, "It went up at ten.");
  assert.deepEqual(e.conv.blocks.map((one) => one.kind), ["bubble", "said"]);
});

test("a stream that edits never shows its mark, and gives the place back if it is dropped", () => {
  const e = seat();
  asks(e, "ship it");
  hive.svConvSaid(e, "going up");
  ends(e);
  for (const piece of ["[ed", "it]", "\n", "live"]) hive.svConvStream(e, piece);
  assert.equal(e.draft.raw, "live");
  assert.deepEqual(e.conv.blocks.filter((one) => one.kind === "said").length, 1);
  hive.svConvDraftDrop(e);
  assert.deepEqual(said(e), ["going up"]);
});

test("the classic look keeps every text", () => {
  document.body.classList.remove("look-cell");
  const e = seat();
  asks(e, "hi");
  hive.svConvSaid(e, "looking");
  step(e);
  hive.svConvSaid(e, "done", true);
  assert.deepEqual(said(e), ["looking", "done"]);
});

test("a link that starts like a mark is a link", () => {
  assert.deepEqual(openingOf("[edit](https://x.dev) open"), { waits: false, edits: false, text: "[edit](https://x.dev) open" });
  assert.equal(openingOf("[edit]").waits, true);
  assert.deepEqual(openingOf("**[edit]** live"), { waits: false, edits: true, text: "live" });
  assert.equal(openingOf("[delete]").waits, true);
});

test("the marks a chat writes never reach the screen, even from a driver that does not read them", async () => {
  const { readMarks } = await app("message-changes");
  const event = (...texts) => ({ type: "assistant", message: { content: texts.map((text) => ({ type: "text", text })) } });
  const texts = (ev) => ev.message.content.map((one) => one.text);
  assert.deepEqual(texts(readMarks(event("[quiet]"))), []);
  assert.deepEqual(texts(readMarks(event("The agenda is live.\n\n[quiet]"))), ["The agenda is live."]);
  assert.deepEqual(texts(readMarks(event("The agenda is live. [quiet]"))), ["The agenda is live."]);
  const edited = readMarks(event("[edit] The agenda is live."));
  assert.deepEqual([texts(edited), edited.edits], [["The agenda is live."], true]);
  const gone = readMarks(event("[delete]"));
  assert.deepEqual([texts(gone), gone.unsays], [[], true]);
  const plain = event("I write [quiet] in the middle of a line.");
  assert.equal(readMarks(plain), plain);
});
