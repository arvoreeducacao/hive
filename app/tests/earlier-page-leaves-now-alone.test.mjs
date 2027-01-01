import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { getStructured, svLoadEarlier } = await app("chat-stretches");
const { svEvent } = await app("chat-and-panes");
const { svConvFlushAll } = await app("conversation-model");
const { subagentRuns } = await app("subagent-runs");
await new Promise((later) => setTimeout(later, 0));

const NOW = 1000;

let made = 0;

const question = (id, text) => ({ type: "driver", subtype: "question", id, questions: [{ question: text, header: "Color", options: [{ label: "Blue" }, { label: "Green" }] }] });

const say = (text) => ({ type: "user", subtype: "say", message: { content: [{ type: "text", text }] } });

const said = (text) => ({ type: "assistant", message: { content: [{ type: "text", text }] } });

const agent = (id) => ({ type: "assistant", message: { content: [{ type: "tool_use", id, name: "Agent", input: { description: id, prompt: id } }] } });

const numbered = (events, from) => events.map((ev, at) => ({ ...ev, seq: from + at, ts: new Date(Date.now() - 3600000 + at * 1000).toISOString() }));

const PAST = numbered([
  { type: "system", subtype: "init", agent: "claude", model: "claude-sonnet-5-6", effort: "low", slash_commands: ["old-command"] },
  say("paint the door"),
  agent("old-helper"),
  question("old-question", "Which color for the door?"),
  { type: "driver", subtype: "question_answered", id: "old-question", answers: { "Which color for the door?": "Green" } },
  { type: "driver", subtype: "effort_changed", level: "medium" },
  said("The door is green."),
  { type: "driver", subtype: "slept" },
  { type: "result" },
  { type: "prompt_suggestion", suggestion: "paint the window too" }
], 1);

function seat(events) {
  st.promptSuggestions = true;
  const e = getStructured({ name: `past-${++made}`, where: "local" });
  document.body.appendChild(e.host);
  e.ws = { readyState: 1, send() {} };
  st.data = { sessions: [{ name: e.name, where: "local", agent: "claude" }] };
  svEvent(e, { type: "driver", subtype: "windowed", turns: 1, turnsTotal: 2 });
  for (const ev of numbered([{ type: "system", subtype: "init", agent: "claude", model: "claude-opus-5-6", effort: "high", slash_commands: ["new-command"] }, ...events], NOW)) svEvent(e, ev);
  svConvFlushAll();
  return e;
}

async function readUp(e) {
  const fetchWas = globalThis.fetch;
  globalThis.fetch = async () => ({ json: async () => ({ events: PAST, earlier: false }) });
  try {
    assert.equal(await svLoadEarlier(e), true, "the page of earlier turns did not load");
  } finally {
    globalThis.fetch = fetchWas;
  }
}

const rest = (ms) => new Promise((later) => setTimeout(later, ms));

const box = (e) => e.host.querySelector(".sv-composer textarea");

test("a question answered long ago never opens over the composer when its page loads", async () => {
  const e = seat([say("and the wall?"), said("The wall is white."), { type: "result" }]);
  await rest(50);
  const drawn = [];
  const watch = new MutationObserver((seen) => drawn.push(...seen));
  for (const part of [".sv-drawer", ".sv-composer"]) watch.observe(e.host.querySelector(part), { childList: true, subtree: true, characterData: true, attributes: true });
  await readUp(e);
  await rest(0);
  watch.disconnect();
  assert.equal(drawn.length, 0, "reading the past redrew the composer of the present");
  assert.ok(!e.ask, "an old question is open over the composer");
  assert.equal(e.asked.size, 0, "an old question left the chat waiting for an answer");
  assert.ok(e.conv.blocks.some((one) => one.raw === "The door is green."), "the earlier turn is not in the conversation");
});

test("the suggestion, the model and the commands stay the ones of now", async () => {
  const e = seat([say("and the wall?"), said("The wall is white."), { type: "result" }, { type: "prompt_suggestion", suggestion: "paint the ceiling" }]);
  assert.equal(box(e).placeholder, "paint the ceiling");
  await readUp(e);
  assert.equal(e.nextPrompt.text, "paint the ceiling");
  assert.equal(box(e).placeholder, "paint the ceiling");
  assert.equal(e.model, "claude-opus-5-6");
  assert.equal(e.effort, "high");
  assert.deepEqual(e.slash, ["new-command"]);
  assert.notEqual(e.asleep, true, "an old nap put the chat to sleep");
});

test("the question that waits now keeps waiting, with what was typed in it", async () => {
  const e = seat([say("and the wall?"), question("new-question", "Which color for the wall?")]);
  assert.equal(e.ask?.id, "new-question");
  box(e).value = "white, like the old one";
  box(e).dispatchEvent(new Event("input", { bubbles: true }));
  const asked = e.ask;
  await readUp(e);
  assert.equal(e.ask, asked, "reading the past closed the question of the present");
  assert.deepEqual([...e.asked.keys()], ["new-question"]);
  assert.equal(box(e).value, "white, like the old one");
  assert.match(e.host.querySelector(".sv-drawer").textContent, /Which color for the wall\?/);
});

test("what the page tells about the past joins what is known, before it", async () => {
  const e = seat([
    say("and the wall?"),
    agent("new-helper"),
    question("new-question", "Which color for the wall?"),
    { type: "driver", subtype: "question_answered", id: "new-question", answers: { "Which color for the wall?": "Blue" } }
  ]);
  assert.equal(subagentRuns(e).find((one) => one.id === "new-helper")?.state, "running");
  await readUp(e);
  assert.deepEqual(e.decided.map((one) => one.answer), ["Green", "Blue"]);
  assert.deepEqual(subagentRuns(e).map((one) => [one.id, one.state]), [["old-helper", "stopped"], ["new-helper", "running"]], "an old nap stopped the helper that is working now");
});
