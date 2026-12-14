import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { translate as kimiTranslate, newSessionContext as kimiContext } from "../engine/kimi-acp.mjs";
import { translate as kiroTranslate, newSessionContext as kiroContext } from "../engine/kiro-acp.mjs";
import { stateOfSeat } from "../sessions.mjs";
import { slim } from "../sync/runner.mjs";

const HERE = new URL("..", import.meta.url).pathname;
const update = (sessionUpdate, rest = {}) => ({ method: "session/update", params: { update: { sessionUpdate, ...rest } } });
const CHECKLIST = { entries: [{ content: "ler o pedido", status: "completed" }, { content: "abrir o PR", status: "pending" }] };

test("the checklist of an acp seat is a todo", () => {
  for (const [label, translate, context] of [["kimi", kimiTranslate, kimiContext], ["kiro", kiroTranslate, kiroContext]]) {
    const out = translate(update("plan", CHECKLIST), context());
    assert.deepEqual(out, [{ type: "driver", subtype: "todo", text: "✓ ler o pedido\n· abrir o PR" }], `${label} sends its checklist as a todo`);
  }
});

test("a seat ticking off its checklist is working", () => {
  assert.equal(stateOfSeat({ alive: true, lastEvent: { type: "driver", subtype: "todo", text: "✓ ler o pedido" } }), "working", "a seat ticking off its list is working, not waiting on the person");
});

test("the phone carries the checklist as a note, with the checklist in it", () => {
  const [note] = slim({ seq: 7, type: "driver", subtype: "todo", text: "✓ ler o pedido\n· abrir o PR" });
  assert.equal(note.type, "note");
  assert.equal(note.subtype, "todo");
  assert.equal(note.text, "✓ ler o pedido\n· abrir o PR");
});

test("the pane draws the checklist as a quiet line", () => {
  const pane = readFileSync(join(HERE, "../app/src/app/chat-and-panes.js"), "utf8");
  assert.match(pane, /ev\.subtype === "todo".*svLine\(e, "sv-meta"/, "the checklist is a line in the chat, not a card that asks for something");
});
