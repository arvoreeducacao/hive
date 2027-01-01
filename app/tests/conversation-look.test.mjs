import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";
import { cleanPatch, seatTuningEnv } from "../lib/config.mjs";
import { BUILTIN_THEMES } from "../assets/themes.mjs";

const st = await state();
await views();

const { phrase } = await app("core");
const { walkQueued } = await app("composer-queue");
const { emptyWallModel } = await app("tiles");
const { firstWordsOf } = await app("cell-opening");
const { keyboardIsFree, typesText } = await app("composer-focus");
const { shortSeatRows } = await app("cell-menus");
const { gistOf, plainStep } = await app("timeline-rows");
const { whenBack } = await app("when-back");

function worn(check) {
  document.body.classList.add("look-cell");
  try { return check(); } finally { document.body.classList.remove("look-cell"); }
}

test("the look setting takes the conversation look and refuses a name nobody made", () => {
  assert.equal(cleanPatch({ look: "cell" }).clean.look, "cell");
  assert.deepEqual(cleanPatch({ look: "bubbles" }).problems, ["patch: look should be classic, dimension, cell"]);
});

test("a chat is told to write as to a client only in the conversation look", () => {
  assert.deepEqual(seatTuningEnv({ look: "cell" }), { HIVE_TALK: "conversation" });
  assert.deepEqual(seatTuningEnv({ look: "classic" }), {});
});

test("a page hides the list of chats whatever opened it", async () => {
  await app("cell");
  const page = document.getElementById("worktrees");
  document.body.classList.add("look-cell");
  page.hidden = false;
  await new Promise((done) => setTimeout(done, 20));
  assert.equal(document.body.dataset.place, "worktrees");
  page.hidden = true;
  await new Promise((done) => setTimeout(done, 20));
  assert.equal(document.body.dataset.place, undefined);
  document.body.classList.remove("look-cell");
});

function queueOf(...texts) {
  const slots = texts.map((text) => ({ text, gone: false }));
  const sent = [];
  const write = (at, text) => {
    if (slots[at].gone) return { ok: false, gone: true, error: "gone" };
    slots[at].text = text;
    return { ok: true };
  };
  const leaves = (at) => { slots[at].gone = true; sent.push(slots[at].text); };
  return { write, leaves, sent, waiting: () => slots.filter((one) => !one.gone).map((one) => one.text) };
}

test("a message moves in the queue without losing the others", async () => {
  const up = queueOf("a", "b", "c");
  assert.deepEqual(await walkQueued(["a", "b", "c"], 2, 0, up.write), {});
  assert.deepEqual(up.waiting(), ["c", "a", "b"]);
  const down = queueOf("a", "b", "c");
  assert.deepEqual(await walkQueued(["a", "b", "c"], 0, 2, down.write), {});
  assert.deepEqual(down.waiting(), ["b", "c", "a"]);
});

test("a message that leaves while the queue is being reordered takes nothing with it", async () => {
  const one = queueOf("a", "b", "c");
  let steps = 0;
  const said = await walkQueued(["a", "b", "c"], 0, 2, (at, text) => {
    if (++steps === 2) one.leaves(1);
    return one.write(at, text);
  });
  assert.equal(said.refused.gone, true);
  assert.equal(said.lost, undefined);
  assert.deepEqual([...one.sent, ...one.waiting()].sort(), ["a", "b", "c"]);
});

test("when the whole queue leaves in the middle of a move, the moved message comes back to the box", async () => {
  const all = queueOf("a", "b");
  let steps = 0;
  const said = await walkQueued(["a", "b"], 0, 1, (at, text) => {
    if (++steps === 2) { all.leaves(0); all.leaves(1); }
    return all.write(at, text);
  });
  assert.equal(said.lost, "a");
});

test("the day a limit comes back is said only when it is not today", () => {
  const now = new Date(2026, 11, 25, 9, 0);
  assert.equal(whenBack(0, now), "");
  assert.equal(whenBack(new Date(2026, 11, 25, 14, 0), now), "14:00");
  const later = whenBack(new Date(2026, 11, 29, 14, 0), now);
  assert.match(later, /^14:00/);
  assert.match(later, /29/);
});

test("a chat with no title yet is spelled in words, not with the hyphens of its name", () => {
  assert.equal(firstWordsOf({ name: "book-search" }), "", "the classic look keeps the name as it is");
  worn(() => {
    assert.equal(firstWordsOf({ name: "book-search" }), "Book search");
    assert.equal(firstWordsOf({ name: "book-search", naming: true }), "");
    assert.equal(firstWordsOf({ name: "book-search", title: "The search of books" }), "");
  });
});

test("typing goes to the opened chat, and a shortcut or a search does not", () => {
  const key = (init) => ({ defaultPrevented: false, isComposing: false, metaKey: false, ctrlKey: false, altKey: false, key: "a", ...init });
  assert.equal(typesText(key()), true);
  for (const no of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }, { key: "Enter" }, { key: "/" }, { key: " " }, { defaultPrevented: true }, { isComposing: true }]) {
    assert.equal(typesText(key(no)), false, JSON.stringify(no));
  }
  document.body.dataset.place = "usage";
  try { assert.equal(keyboardIsFree(), false, "a place that is open keeps the keyboard"); } finally { delete document.body.dataset.place; }
});

test("the empty wall says chat, not seat, in the conversation look", () => {
  const was = st.data;
  const known = st.seatsKnown;
  st.data = { ...(was || {}), sessions: [], archived: [], pod: { up: false } };
  st.seatsKnown = true;
  try {
    assert.equal(emptyWallModel().head, phrase("No seat open"));
    worn(() => {
      const cell = emptyWallModel();
      assert.equal(cell.head, phrase("No chat open"));
      assert.equal(cell.server, "");
      assert.ok(cell.rows.filter((row) => row.key !== "linear").every((row) => row.say === ""));
    });
  } finally {
    st.data = was;
    st.seatsKnown = known;
  }
});

test("the chat menu starts with what a person does most and folds the rest", () => {
  const row = (id) => ({ id, label: id });
  const rows = ["close", "cockpit", "pin", "copy", "finish", "beside"].map(row);
  assert.equal(shortSeatRows(rows), rows, "the classic look keeps the whole menu");
  worn(() => {
    const short = shortSeatRows(rows);
    assert.deepEqual(short.filter((one) => one.id).map((one) => one.id), ["finish", "pin", "beside", "close"]);
    assert.deepEqual(short.find((one) => one.sub).sub.map((one) => one.id), ["copy"]);
  });
});

test("there is a light Hive theme", () => {
  assert.ok(BUILTIN_THEMES.some((one) => one.name === "Hive Light"));
});

test("the short line of a side chat is what it said, not the wrapper the hive puts around it", () => {
  assert.equal(gistOf("(the hive, for agenda: it finished and sent you nothing itself, so here is its last reply)\n\nThe screen is ready."), "The screen is ready.");
  assert.equal(gistOf("(the hive, for agenda: it ended without a written reply)"), "(the hive, for agenda: it ended without a written reply)");
  assert.equal(gistOf("> quoted\nrest"), "quoted");
});

test("a step of the work is named in plain words, and a pull request step keeps its sentence", () => {
  assert.equal(plainStep({ kind: "tool", tool: "Bash", face: "run", name: "Bash" }), "Command");
  assert.equal(plainStep({ kind: "tool", tool: "TodoWrite", face: "plan", name: "TodoWrite" }), "Plan");
  assert.equal(plainStep({ kind: "tool", tool: "Read", face: "read", name: "Read" }), "File");
  assert.equal(plainStep({ kind: "tool", tool: "mcp__crm__list_deals", face: "mcp", name: "list_deals", server: "crm" }), "List deals");
  assert.equal(plainStep({ kind: "tool", tool: "mcp__hive__pull_request_read", face: "mcp", name: "Read PR #12", server: "hive", prInput: {} }), "Read PR #12");
});
