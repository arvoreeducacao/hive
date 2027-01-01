import test from "node:test";
import assert from "node:assert/strict";
import { onlyTheChatSpeaks } from "../engine/claude-options.mjs";
import { NOTE_STAYED, NOTHING_SENT, asConversation, asTheyStand, makeMessages } from "../engine/messages.mjs";

const text = (words) => ({ type: "text", text: words });
const call = (name, input = {}, id = "t1") => ({ type: "tool_use", id, name, input });
const model = (...content) => ({ type: "assistant", message: { role: "assistant", model: "claude", content }, parent_tool_use_id: null });
const trouble = (words, stop_reason) => ({ type: "assistant", error: "server_error", is_api_error_message: true, message: { role: "assistant", model: "<synthetic>", stop_reason, content: [text(words)] }, parent_tool_use_id: null });
const ended = (more = {}) => ({ type: "result", subtype: "success", is_error: false, result: "the last text", ...more });
const LONG = "a finding with everything the next step needs to know. ".repeat(8);

function bench(more = {}) {
  const sent = [];
  const kept = [];
  let on = true;
  const messages = makeMessages({ emit: (event) => sent.push(event), keep: (book) => kept.push(structuredClone(book)), now: () => 1000, on: () => on, ...more });
  return { messages, sent, kept, turnOff: () => { on = false; } };
}

const shown = (events) => events.map((event) => [event.told.id, event.told.edits ? "edit" : event.told.gone ? "gone" : "new", event.message.content[0]?.text ?? ""]);

test("what the model writes is a note, and only what it sends is a message", () => {
  const { messages, sent } = bench();
  messages.heard("did it go up?");
  const read = messages.rewrite(model({ type: "thinking", thinking: "hm" }, text("Looking at the release."), call("Bash")));
  assert.deepEqual(read.message.content.map((one) => one.type), ["thinking", "aside", "tool_use"]);
  assert.equal(messages.tell({ text: "It is live." }).text, "Message 1 is with them.");
  assert.deepEqual(messages.rewrite(model(text("Told them."), call("mcp__hive__say", { text: "It is live." }))).message.content, [{ type: "aside", text: "Told them." }]);
  assert.deepEqual(shown(sent), [[1, "new", "It is live."]]);
  assert.equal(messages.rewrite(ended()).result, "It is live.");
  assert.equal(sent.length, 1, "a turn that sent something sends nothing by itself");
});

test("a message is rewritten or taken back by its number, and a wrong number names the last ones", () => {
  const { messages, sent } = bench();
  messages.tell({ text: "Going up." });
  messages.tell({ text: "The phone is next." });
  assert.match(messages.tell({ edit: 1, text: "It is live." }).text, /Message 1 now says that/);
  assert.match(messages.tell({ delete: 2 }).text, /Message 2 is gone/);
  assert.deepEqual(shown(sent).slice(2), [[1, "edit", "It is live."], [2, "gone", ""]]);
  const missed = messages.tell({ edit: 2, text: "again" });
  assert.equal(missed.ok, false);
  assert.match(missed.error, /no message 2.*1 "It is live\."/);
  assert.equal(messages.tell({ text: "  " }).ok, false);
});

test("messages that pile up while the person is away are pointed out, and stop when they write", () => {
  const { messages } = bench();
  messages.tell({ text: "One." });
  assert.match(messages.tell({ text: "Two." }).text, /2 messages wait for them/);
  messages.heard("ok");
  assert.equal(messages.tell({ text: "Three." }).text, "Message 3 is with them.");
  assert.match(messages.tell({ edit: 1, text: "One, again." }).text, /They wrote after it/);
  assert.equal(messages.tell({ text: "One, again." }).ok, true, "the same words answer what they wrote after");
});

test("a turn they opened asks once for the answer, and then the last note goes out as it", () => {
  const { messages, sent } = bench();
  messages.heard("did it go up?");
  messages.rewrite(model(text("It went up at ten.")));
  assert.equal(messages.stopping({ last_assistant_message: "It went up at ten." }), NOTHING_SENT);
  assert.equal(messages.rewrite({ type: "user", message: { content: [text(`Stop hook feedback:\n${NOTHING_SENT}`)] } }), null, "the reminder is not something the person said");
  messages.rewrite(model(text("Nothing to add.")));
  assert.equal(messages.stopping({ last_assistant_message: "Nothing to add." }), "");
  assert.equal(messages.rewrite(ended()).result, "It went up at ten.");
  assert.deepEqual(shown(sent), [[1, "new", "It went up at ten."]]);
});

test("work done after the message asks whether it is still true", () => {
  const { messages } = bench();
  messages.heard("fix it");
  messages.tell({ text: "Starting." });
  messages.rewrite(model(call("mcp__hive__say")));
  assert.equal(messages.stopping({}), "");
  messages.rewrite(model(call("Edit")));
  assert.match(messages.stopping({}), /number 1: "Starting\."/);
  assert.equal(messages.stopping({}), "", "it asks once");
});

test("a turn the hive opened may end with nothing sent, and a long note is asked about", () => {
  const { messages, sent } = bench();
  messages.heard("[hive] message from seat agenda. It is ready");
  messages.rewrite(model(text("Noted.")));
  assert.equal(messages.stopping({ last_assistant_message: "Noted." }), "");
  const quiet = messages.rewrite(ended());
  assert.deepEqual([quiet.result, quiet.quiet], ["", true]);
  messages.rewrite(model(text(LONG)));
  assert.equal(messages.stopping({ last_assistant_message: LONG }), NOTE_STAYED);
  assert.equal(messages.rewrite(ended()).quiet, true);
  assert.equal(sent.length, 0);
});

test("a chat opened by another chat still hands over its last text", () => {
  const { messages, sent } = bench({ toAChat: true });
  messages.rewrite(model(text(LONG)));
  assert.equal(messages.stopping({ last_assistant_message: LONG }), "");
  assert.equal(messages.rewrite(ended()).result, LONG.trim());
  assert.equal(sent.length, 1);
});

test("a question on the screen is already an answer, and what they pick opens the turn again", () => {
  const { messages } = bench();
  messages.heard("which one?");
  messages.asked();
  assert.equal(messages.stopping({}), "");
  messages.heard("answered");
  assert.equal(messages.stopping({}), NOTHING_SENT);
});

test("a turn that failed, a command and a subagent are left as they came", () => {
  const { messages, sent } = bench();
  messages.heard("/compact");
  assert.equal(messages.stopping({}), "");
  messages.heard("go");
  messages.rewrite(model(text("Going.")));
  const failed = ended({ is_error: true, result: "no credit" });
  assert.equal(messages.rewrite(failed), failed);
  assert.equal(sent.length, 0);
  const inside = { ...model(text("inside")), parent_tool_use_id: "toolu_1" };
  assert.equal(messages.rewrite(inside), inside);
});

test("a connection that drops while the turn goes on is a note, and the answer they wait for still goes out", () => {
  const { messages, sent } = bench();
  messages.heard("did it go up?");
  messages.rewrite(model(text("It went up at ten."), call("Bash")));
  const dropped = messages.rewrite(trouble("API Error: Connection lost mid-response.", "tool_use"));
  assert.deepEqual(dropped.message.content, [{ type: "aside", text: "API Error: Connection lost mid-response." }]);
  assert.equal(messages.rewrite(ended()).result, "It went up at ten.");
  assert.deepEqual(shown(sent), [[1, "new", "It went up at ten."]]);
});

test("an error that ends the turn is left as it came", () => {
  const { messages, sent } = bench();
  messages.heard("go");
  messages.rewrite(model(text("Going.")));
  const last = trouble("API Error: 529 overloaded", "stop_sequence");
  assert.equal(messages.rewrite(last), last);
  const failed = ended({ is_error: true, result: "API Error: 529 overloaded" });
  assert.equal(messages.rewrite(failed), failed);
  assert.equal(sent.length, 0);
});

test("the live text of a note is not written as a message being typed", () => {
  const { messages } = bench();
  const stream = (event) => messages.rewrite({ type: "stream_event", event });
  stream({ type: "message_start" });
  assert.equal(stream({ type: "content_block_start", index: 0, content_block: { type: "text" } }), null);
  assert.equal(stream({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "a" } }), null);
  assert.ok(stream({ type: "content_block_start", index: 1, content_block: { type: "tool_use", name: "mcp__hive__say" } }));
  stream({ type: "message_start" });
  assert.ok(stream({ type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "b" } }));
});

test("a chat without the look keeps writing as it did", () => {
  const { messages, turnOff } = bench();
  turnOff();
  const event = model(text("hello"));
  assert.equal(messages.rewrite(event), event);
  assert.equal(messages.tell({ text: "hello" }).ok, false);
  assert.equal(messages.stopping({}), "");
});

test("the numbers go on after the chat is opened again", () => {
  const first = bench();
  first.messages.tell({ text: "One." });
  const again = bench({ stored: first.kept.at(-1) });
  assert.match(again.messages.tell({ edit: 1, text: "One, up to date." }).text, /Message 1 now/);
  assert.match(again.messages.tell({ text: "Two." }).text, /^Message 2 /);
});

const transcript = [
  { type: "user", message: { content: "before" } },
  model(text("An answer from before.")),
  { type: "user", message: { content: "did it go up?" } },
  model(text("Looking."), call("mcp__hive__say", { text: "Going up." }, "s1")),
  { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "s1", content: "Message 4 is with them." }] } },
  model(call("mcp__hive__say", { text: "It is live.", edit: 4 }, "s2")),
  { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "s2", content: [text("Message 4 now says that.")] }] } },
  { type: "user", message: { content: "thanks" } },
  model(text("You are welcome."))
];

test("a transcript read again shows the messages, and an answer that was never sent", () => {
  const read = asTheyStand(asConversation(transcript));
  const said = read.filter((one) => one.type === "assistant").map((one) => one.message.content.filter((block) => block.type === "text").map((block) => block.text).join("")).filter(Boolean);
  assert.deepEqual(said, ["An answer from before.", "It is live.", "You are welcome."]);
  const untouched = transcript.slice(0, 2);
  assert.equal(asConversation(untouched), untouched);
});

test("the tail of a chat that already talks by messages keeps the notes before the first of them as notes", () => {
  const tail = [
    model(text("Still looking.")),
    { type: "user", message: { content: "is it up?" } },
    model(text("Almost."), call("mcp__hive__say", { text: "It is up." }, "s7")),
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "s7", content: "Message 7 is with them." }] } }
  ];
  const said = (entries) => asTheyStand(asConversation(entries)).filter((one) => one.type === "assistant").map((one) => one.message.content.filter((block) => block.type === "text").map((block) => block.text).join("")).filter(Boolean);
  assert.deepEqual(said(tail), ["It is up."]);
  tail[3].message.content[0].content = "Message 1 is with them.";
  assert.deepEqual(said(tail), ["Still looking.", "It is up."]);
});

test("a transcript read again keeps a dropped connection as a note, not as the answer", () => {
  const read = asConversation([
    { type: "user", message: { content: "ship it" } },
    model(text("On it."), call("mcp__hive__say", { text: "Shipping." }, "s1")),
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "s1", content: "Message 1 is with them." }] } },
    { type: "user", message: { content: "is it up?" } },
    model(text("It is up."), call("Bash", {}, "b1")),
    trouble("API Error: Connection lost mid-response.", "tool_use"),
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "b1", content: "ok" }] } }
  ]);
  const written = (type) => read.flatMap((one) => (one.type === "assistant" ? one.message.content.filter((block) => block.type === type).map((block) => block.text) : []));
  assert.deepEqual(written("text"), ["Shipping.", "It is up."]);
  assert.deepEqual(written("aside"), ["On it.", "It is up.", "API Error: Connection lost mid-response."]);
});

test("a subagent does not write to the person in the name of the chat", async () => {
  assert.deepEqual(await onlyTheChatSpeaks({ tool_name: "mcp__hive__say" }), {});
  assert.equal((await onlyTheChatSpeaks({ tool_name: "mcp__hive__say", agent_id: "a1" })).hookSpecificOutput.permissionDecision, "deny");
});
