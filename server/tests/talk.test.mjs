import test from "node:test";
import assert from "node:assert/strict";
import { CONVERSATION_TALK, TALK_ENV } from "../engine/protocol.mjs";
import { CALL_NOTE, onThePhone, QUIET_NOTE, TALK_NOTE, TALK_VERSION, talkOnTheWay } from "../engine/talk.mjs";

test("a chat that was open before the look gets the instruction once, with the next message", () => {
  const kept = [];
  const talk = talkOnTheWay({ env: {}, keep: (told) => kept.push(told) });
  assert.equal(talk.note(), "");
  talk.heard(CONVERSATION_TALK);
  assert.equal(talk.note(), TALK_NOTE);
  assert.equal(talk.note(), "");
  assert.deepEqual(kept, [TALK_VERSION]);
});

test("a chat born with the look already carries the instruction", () => {
  const talk = talkOnTheWay({ env: { [TALK_ENV]: CONVERSATION_TALK } });
  talk.heard(CONVERSATION_TALK);
  assert.equal(talk.note(), "");
});

test("a chat is told once, with each thing they say on the phone, that the call is open", () => {
  const phone = onThePhone();
  phone.heard(undefined);
  assert.equal(phone.note(), "");
  phone.heard("a1b2c3d4");
  assert.equal(phone.note(), CALL_NOTE);
  assert.equal(phone.note(), "");
});

test("a message from a window that does not say its look changes nothing", () => {
  const talk = talkOnTheWay({ env: {} });
  talk.heard(undefined);
  assert.equal(talk.note(), "");
  talk.heard(CONVERSATION_TALK);
  talk.heard(undefined);
  assert.equal(talk.note(), TALK_NOTE);
});

test("the instruction is said again after a compaction, only if the look is still on", () => {
  const talk = talkOnTheWay({ env: {}, told: TALK_VERSION });
  talk.heard(CONVERSATION_TALK);
  assert.equal(talk.note(), "");
  talk.forgotten();
  talk.heard(undefined);
  assert.equal(talk.note(), "");
  talk.heard(CONVERSATION_TALK);
  assert.equal(talk.note(), TALK_NOTE);
});

test("the note opens like the words the hub looks for", () => {
  assert.match(TALK_NOTE, /The person reads this chat as a conversation/);
});

test("the instruction and the reminder say how to send, and how to change a message instead of sending one more", () => {
  for (const said of [TALK_NOTE, QUIET_NOTE]) {
    assert.match(said, /\bsay\b/);
    assert.match(said, /edit/);
    assert.doesNotMatch(said, /\[(?:edit|delete|quiet)\]/);
  }
});

test("a chat sends by the tool from the moment it was told to, and stops in a window without the look", () => {
  const talk = talkOnTheWay({ env: {} });
  assert.equal(talk.says, false);
  talk.heard(CONVERSATION_TALK);
  assert.equal(talk.says, false, "it was not told yet");
  talk.note("oi");
  assert.equal(talk.says, true);
  assert.equal(talk.owes(), "");
  talk.forgotten();
  assert.equal(talk.owes(), TALK_NOTE, "a summary in the middle of the turn took the instruction away");
  talk.forgotten();
  talk.heard(undefined);
  assert.equal(talk.says, false);
  assert.equal(talk.owes(), "");
  assert.equal(talkOnTheWay({ env: { [TALK_ENV]: CONVERSATION_TALK } }).says, true);
});

test("a chat told by an older version hears the new one, once", () => {
  const kept = [];
  const talk = talkOnTheWay({ env: {}, told: true, keep: (told) => kept.push(told) });
  talk.heard(CONVERSATION_TALK);
  assert.equal(talk.note("oi"), TALK_NOTE);
  assert.equal(talk.note("oi"), "");
  assert.deepEqual(kept, [TALK_VERSION]);
});

test("a turn the person did not open is reminded that it may end in silence", () => {
  const talk = talkOnTheWay({ env: { [TALK_ENV]: CONVERSATION_TALK } });
  assert.equal(talk.note("[hive] message from seat agenda. Answer it by name"), QUIET_NOTE);
  assert.equal(talk.note("<task-notification>\n<task-id>x</task-id>"), QUIET_NOTE);
  assert.equal(talk.note("(the hive, for agenda: it finished the turn you were waiting on)"), QUIET_NOTE);
  assert.equal(talk.note("e aí, como ficou?"), "");
  assert.equal(talkOnTheWay({ env: {} }).note("[hive] message from seat agenda"), "");
});
