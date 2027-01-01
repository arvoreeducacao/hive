import test from "node:test";
import assert from "node:assert/strict";
import { answersOf, engines, groupChats, missionWith, seatLink, spawnBody } from "../src/shape.mjs";

test("chats are grouped the way the day reads them: waiting on you, working, quiet", () => {
  const sections = groupChats({
    sessions: [
      { name: "quiet-one", title: "Quiet one", state: "idle" },
      { name: "asks", title: "Asks", state: "idle", asks: [{ id: "q1", questions: [{ question: "Fix or warn?", options: [{ label: "Fix" }] }] }] },
      { name: "busy", title: "", state: "working", description: "Find the zeroed report" }
    ],
    spawning: [
      { id: "n1", name: "fresh", mission: "Look at the CI", step: "starting" },
      { id: "n2", name: "busy", step: "up" }
    ]
  });
  assert.deepEqual(sections.map((one) => [one.key, one.chats.map((chat) => chat.name)]), [
    ["waiting", ["asks"]],
    ["working", ["fresh", "busy"]],
    ["quiet", ["quiet-one"]]
  ]);
  assert.equal(sections[0].chats[0].questions[0].ask, "q1");
  assert.equal(sections[1].chats[1].title, "busy", "a chat with no title is named by its seat");
  assert.equal(sections[1].chats[0].state, "starting");
});

test("a chat opened by another chat stays at the end, unless it waits on the person", () => {
  const sections = groupChats({
    sessions: [
      { name: "lead", title: "The lead", state: "working" },
      { name: "helper", state: "working", by: "lead" },
      { name: "asking", state: "idle", by: "lead", asks: [{ id: "q1", questions: [{ question: "Which one?" }] }] },
      { name: "orphan", state: "idle", by: "gone" }
    ],
    spawning: [{ id: "n1", name: "newborn", mission: "Look", step: "starting", by: "lead" }]
  });
  assert.deepEqual(sections.map((one) => [one.key, one.chats.map((chat) => chat.name)]), [
    ["waiting", ["asking"]],
    ["working", ["lead"]],
    ["quiet", ["orphan"]],
    ["inside", ["newborn", "helper"]]
  ]);
  assert.equal(sections[3].chats[1].parent, "The lead");
});

test("an empty hive has no sections at all", () => {
  assert.deepEqual(groupChats({}), []);
  assert.deepEqual(groupChats(null), []);
});

test("links are the ones the Hive app opens", () => {
  assert.equal(seatLink("fix-the-report"), "hive://seat/fix-the-report");
});

test("the selected text travels quoted under the mission", () => {
  assert.equal(missionWith("Look at this", "line one\nline two"), "Look at this\n\n> line one\n> line two");
  assert.equal(missionWith("Only the mission", ""), "Only the mission");
  assert.equal(missionWith("", "just the text"), "> just the text");
});

test("answers are keyed by the question, written text wins over the picked option", () => {
  const questions = [{ question: "Fix or warn?" }, { question: "Which ones?", multiSelect: true }, { question: "Skipped?" }];
  assert.deepEqual(answersOf(questions, { "pick-0": "Fix", "other-0": "Warn the school", "pick-1": ["A"], "other-1": "C" }), {
    "Fix or warn?": "Warn the school",
    "Which ones?": ["A", "C"]
  });
  assert.deepEqual(answersOf(questions, { "pick-0": "Fix" }), { "Fix or warn?": "Fix" });
});

test("only engines that are installed, on and signed in are offered", () => {
  const list = engines([
    { id: "claude", label: "Claude", installed: true, enabled: true, accounts: [{ name: "default", loggedIn: true }, { name: "work", loggedIn: false }] },
    { id: "cursor", label: "Cursor", installed: true, enabled: true, accounts: [{ name: "default", loggedIn: false }] },
    { id: "codex", installed: false, enabled: true, accounts: [] }
  ]);
  assert.deepEqual(list, [{ id: "claude", title: "Claude", accounts: ["default"] }]);
});

test("the defaults travel as empty, the way the Hive screen sends them", () => {
  assert.deepEqual(spawnBody({ prompt: "go", agent: "claude", model: "default", effort: "", account: "default" }), {
    name: "", prompt: "go", where: "local", agent: "claude", structured: true, model: "", account: ""
  });
  assert.equal(spawnBody({ prompt: "go", model: "opus", effort: "high", account: "work" }).effort, "high");
});
