import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { boardDesk, makeBoard, openedByAnotherChat } from "../engine/board.mjs";
import { sayGate } from "../engine/protocol.mjs";
import { keepsBoard, toolsFor } from "../peer/peer-tools.mjs";
import { missionForSlack } from "../slack/slack-note.mjs";

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

function open(more = {}) {
  const world = { stored: null, events: [], at: 1000 };
  world.board = makeBoard({ on: true, keep: (kept) => { world.stored = JSON.parse(JSON.stringify(kept)); }, emit: (event) => world.events.push(event), now: () => (world.at += 1), ...more });
  return world;
}

const states = (board) => board.view().items.map((one) => [one.id, one.title, one.state]);

test("each message of the person is on the board before the model reads it", () => {
  const { board, events, stored } = open();
  board.heard({ text: "fix the search and the button", cid: "c1" });
  const [item] = board.view().items;
  assert.equal(item.words, "fix the search and the button");
  assert.equal(item.raw, true);
  assert.deepEqual(events.at(-1), { type: "driver", subtype: "board", rev: 1 });
  assert.equal(stored, null);
  assert.match(board.note(), /as #1\. .*call the board tool/s);
  assert.equal(board.note(), "");
});

test("a request that came from slack is on the board in the words of who asked", () => {
  const { board } = open();
  board.heard({ text: missionForSlack({ text: "the *report* is empty", channelName: "support", person: "Marina" }), cid: "c1" });
  assert.equal(board.view().items[0].words, "the **report** is empty");
});

test("commands and notes of the hive are not requests", () => {
  const { board } = open();
  for (const text of ["/compact", "  ", "[hive] message from seat a", "<task-notification>done", "!ls"]) board.heard({ text });
  assert.deepEqual(board.view().items, []);
});

test("one message splits in as many requests as it brings", () => {
  const { board } = open();
  board.heard({ text: "fix the search, and the button too", cid: "c1" });
  board.fromModel([{ from: 1, title: "Search", state: "doing" }, { from: 1, title: "Button" }]);
  assert.deepEqual(states(board), [[2, "Search", "doing"], [3, "Button", "queued"]]);
  assert.ok(board.view().items.every((one) => one.cid === "c1" && one.words === "fix the search, and the button too"));
});

test("the message itself can be one of the requests", () => {
  const { board } = open();
  board.heard({ text: "fix the search, and the button too" });
  board.fromModel([{ from: 1, title: "Button" }, { id: 1, title: "Search", state: "doing" }]);
  assert.deepEqual(states(board), [[1, "Search", "doing"], [2, "Button", "queued"]]);
});

test("a message that asks for nothing leaves the board", () => {
  const { board } = open();
  board.heard({ text: "great work" });
  board.fromModel([{ id: 1, state: "none" }]);
  assert.deepEqual(board.view().items, []);
});

test("done needs a proof, waiting a question and refused a reason", () => {
  const { board } = open();
  board.heard({ text: "fix the search" });
  assert.match(board.fromModel([{ id: 1, title: "Search", state: "done" }]).text, /done needs a proof/);
  assert.match(board.fromModel([{ id: 1, title: "Search", state: "waiting" }]).text, /waiting needs a note/);
  assert.match(board.fromModel([{ id: 1, title: "Search", state: "refused" }]).text, /refused needs a note/);
  assert.match(board.fromModel([{ id: 9, state: "doing" }]).text, /no request #9/);
  assert.equal(board.view().items[0].raw, true);
  board.fromModel([{ id: 1, title: "Search", state: "done", proof: "https://example.com/pull/1" }]);
  const [item] = board.view().items;
  assert.equal(item.state, "done");
  assert.equal(item.proof, "https://example.com/pull/1");
});

test("an answer puts the request back to work, and is not a request of its own", () => {
  const { board } = open();
  board.heard({ text: "fix the search" });
  board.fromModel([{ id: 1, title: "Search", state: "waiting", note: "Warn or block?", options: ["Warn", "Block"] }]);
  assert.deepEqual(board.view().items[0].options, ["Warn", "Block"]);
  board.heard({ text: "Search: Block", about: 1 });
  assert.deepEqual(states(board), [[1, "Search", "doing"]]);
  assert.equal(board.view().items[0].note, "");
});

test("the whole board comes back once after the conversation is summarized", () => {
  const world = open();
  const { board } = world;
  board.heard({ text: "fix the search in the old catalog" });
  board.note();
  board.fromModel([{ id: 1, title: "Search", state: "doing" }]);
  assert.equal(board.owes(), "");
  board.forgotten();
  const reborn = makeBoard({ stored: world.stored, on: true });
  assert.match(reborn.owes(), /Trust it over your memory.*#1 doing: Search.*they wrote: "fix the search in the old catalog"/s);
  assert.equal(reborn.owes(), "");
});

function withQueue(held = false) {
  const gate = sayGate();
  const entered = [];
  gate.push({ text: "the turn under way", cid: "c0" });
  const enter = (target) => {
    const item = held ? null : gate.take(target);
    if (item) entered.push(item.text);
    return !!item;
  };
  const world = open({ waits: (target) => gate.waits(target), enter });
  const say = boardDesk({ board: world.board, next: (cmd, reply) => {
    const uuid = `u-${cmd.text}`;
    reply({ ok: true, queued: !gate.push({ text: cmd.text, images: cmd.images || [], cid: cmd.cid || null, uuid }), uuid });
  } });
  return { ...world, gate, entered, write: (text, cid) => say({ type: "say", text, cid }, () => {}) };
}

test("a queued message the board shows to the agent enters the turn, and the queue does not deliver it again", () => {
  const { board, gate, entered, write } = withQueue();
  board.heard({ text: "fix the search", cid: "c0" });
  board.note();
  write("and the button", "c1");
  const { text } = board.fromModel([{ id: 1, title: "Search", state: "doing" }]);
  assert.match(text, /#2 new: "and the button"\. The whole message enters this turn now: answer it once\./);
  assert.deepEqual(entered, ["and the button"]);
  assert.equal(gate.turnEnded(), null);
  assert.equal(board.fromModel([]).text.includes("enters this turn"), false);
  assert.deepEqual(entered, ["and the button"]);
});

test("after the conversation is summarized, what waits in the queue enters with the board", () => {
  const { board, gate, entered, write } = withQueue();
  write("fix the search", "c1");
  write("from the phone", undefined);
  board.forgotten();
  assert.match(board.owes(), /#1 new: "fix the search".*#2 new: "from the phone"/s);
  assert.deepEqual(entered, ["fix the search", "from the phone"]);
  assert.equal(gate.queued, 0);
  assert.equal(board.note(), "");
});

test("the window reading the board leaves the queue alone", () => {
  const { board, gate, entered, write } = withQueue();
  write("fix the search", "c1");
  assert.match(board.text(), /#1 new: "fix the search"$/);
  assert.deepEqual(entered, []);
  assert.equal(gate.queued, 1);
});

test("a message that opens a turn is not told with the ones behind it in the queue", () => {
  const { board, gate, write } = withQueue();
  write("fix the search", "c1");
  write("and the button", "c2");
  gate.turnEnded();
  const first = board.note();
  assert.match(first, /as #1\. /);
  assert.equal(first.includes("#2"), false);
  gate.turnEnded();
  assert.match(board.note(), /as #2\./);
});

test("while the queue is paused the agent is not shown what waits in it", () => {
  const { board, gate, entered, write } = withQueue(true);
  write("fix the search", "c1");
  assert.equal(board.fromModel([]).text, "nothing open.");
  board.forgotten();
  assert.equal(board.owes().includes("fix the search"), false);
  assert.deepEqual(entered, []);
  assert.equal(gate.queued, 1);
});

test("the person drops a request, takes it back and moves it to another chat", () => {
  const { board } = open();
  board.heard({ text: "fix the search" });
  board.fromPerson({ act: "drop", id: 1 });
  assert.deepEqual(states(board), [[1, "fix the search", "dropped"]]);
  board.fromPerson({ act: "back", id: 1 });
  board.fromPerson({ act: "move", id: 1, chat: "catalog" });
  assert.equal(board.view().items[0].chat, "catalog");
  assert.ok(board.fromPerson({ act: "drop", id: 7 }).error);
  assert.ok(board.fromPerson({ act: "sing", id: 1 }).error);
});

test("a board that is off keeps nothing", () => {
  const { board } = open({ on: false });
  board.heard({ text: "fix the search" });
  assert.deepEqual(board.view().items, []);
  assert.equal(board.note(), "");
  assert.ok(board.fromModel([]).error);
});

test("closed requests do not pile up for ever", () => {
  const { board } = open();
  for (let at = 1; at <= 60; at++) {
    board.heard({ text: `ask ${at}` });
    board.fromModel([{ id: at, title: `Ask ${at}`, state: "done", proof: "seen" }]);
  }
  const { items } = board.view();
  assert.equal(items.length, 40);
  assert.equal(items.at(-1).title, "Ask 60");
});

function desk(state = {}) {
  const world = open();
  const now = { ok: true, working: false, queued: 0, tasks: 0, ...state };
  const nudges = [];
  const passed = [];
  const handle = boardDesk({
    board: world.board,
    everyMs: 5,
    undoMs: 20,
    nudge: (text) => nudges.push(text),
    next: (cmd, reply) => {
      passed.push(cmd.type);
      reply(cmd.type === "state" ? now : now.refuses ? { ok: false } : { ok: true, uuid: "u1", queued: false });
    },
  });
  return { ...world, now, nudges, passed, ask: (cmd) => new Promise((done) => handle(cmd, done)) };
}

test("a request nobody took is charged from the model, twice at most, and then it asks for the person", async () => {
  const world = desk();
  await world.ask({ type: "say", text: "fix the search", cid: "c1" });
  await pause(120);
  assert.equal(world.nudges.length, 2);
  assert.match(world.nudges[0], /with nobody on it:\n#1 new: "fix the search"/);
  assert.equal(world.board.view().items[0].alone, true);
  assert.equal(world.board.view().items[0].uuid, "u1");
});

test("nothing is charged while the chat works, or for a request that says what it waits for", async () => {
  const busy = desk({ working: true });
  await busy.ask({ type: "say", text: "fix the search", cid: "c1" });
  await pause(50);
  assert.deepEqual(busy.nudges, []);
  const waits = desk();
  await waits.ask({ type: "say", text: "tell the team when it is live", cid: "c1" });
  await waits.ask({ type: "board", items: [{ id: 1, title: "Tell the team", state: "queued", note: "waits for the release" }] });
  await pause(50);
  assert.deepEqual(waits.nudges, []);
});

test("a message the chat refused or took back is not on the board", async () => {
  const world = desk({ refuses: true });
  await world.ask({ type: "say", text: "fix the search", cid: "c1" });
  assert.deepEqual(world.board.view().items, []);
  world.now.refuses = false;
  await world.ask({ type: "say", text: "fix the button", cid: "c2" });
  await world.ask({ type: "unsay", target: "c2" });
  assert.deepEqual(world.board.view().items, []);
});

test("a message of another chat is not a request of the person", async () => {
  const world = desk();
  await world.ask({ type: "say", text: "the search is fixed", from: "catalog" });
  assert.deepEqual(world.board.view().items, []);
});

test("the window reads the board with the state, and moving a request tells the model", async () => {
  const world = desk();
  await world.ask({ type: "say", text: "fix the search", cid: "c1" });
  const state = await world.ask({ type: "state" });
  assert.equal(state.board.items.length, 1);
  await world.ask({ type: "board", items: [{ id: 1, title: "Search", state: "queued", note: "waits for the catalog" }] });
  await world.ask({ type: "board", act: "move", id: 1, chat: "catalog" });
  assert.deepEqual(world.nudges, []);
  await pause(60);
  assert.match(world.nudges.at(-1), /moved #1 \(Search\) to the chat catalog/);
});

test("a move the person undid never reaches the model", async () => {
  const world = desk();
  await world.ask({ type: "say", text: "fix the search", cid: "c1" });
  await world.ask({ type: "board", items: [{ id: 1, title: "Search", state: "queued", note: "waits for the catalog" }] });
  await world.ask({ type: "board", act: "move", id: 1, chat: "catalog" });
  await world.ask({ type: "board", act: "move", id: 1, chat: "" });
  await pause(60);
  assert.deepEqual(world.nudges, []);
});

test("the first message of a chat opened by another chat is not the person's", async () => {
  const home = await mkdtemp(join(tmpdir(), "hive-board-"));
  try {
    await writeFile(join(home, "errands.json"), JSON.stringify({ catalog: { by: "books" }, books: { errand: "x" } }));
    assert.equal(openedByAnotherChat(home, "catalog"), true);
    assert.equal(openedByAnotherChat(home, "books"), false);
    assert.equal(openedByAnotherChat(join(home, "nowhere"), "books"), false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

test("only a chat that can keep the board gets its tool", () => {
  const names = (env) => toolsFor("full", env).map((tool) => tool.name);
  assert.equal(keepsBoard({ HIVE_SEAT: "books", HIVE_STATE_DIR: "/nowhere" }), true);
  for (const tool of ["board", "say"]) {
    assert.ok(names({ HIVE_SEAT: "books", HIVE_STATE_DIR: "/nowhere", PATH: "" }).includes(tool));
    assert.ok(!names({ HIVE_CLIENT: "editor", HIVE_STATE_DIR: "/nowhere", PATH: "" }).includes(tool));
  }
});
