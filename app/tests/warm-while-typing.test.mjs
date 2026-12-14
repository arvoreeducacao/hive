import test from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

await state();
await views();
const { WARM_EVERY_MS, noteDriverSleep, warmWhileTyping } = await app("chat-stretches");

function seat({ asleep = true } = {}) {
  const sent = [];
  const e = { name: "chat", tag: "t", cmdSeq: 0, pending: new Map(), ws: { readyState: 1, send: (line) => sent.push(JSON.parse(line)) } };
  if (asleep) noteDriverSleep(e, { type: "driver", subtype: "slept" });
  return { sent, e };
}

test("the first keystroke in a sleeping chat warms it, and typing on does not ask again for a minute", () => {
  const { e, sent } = seat();
  assert.equal(warmWhileTyping(e, "o", 1_000_000), true);
  assert.equal(warmWhileTyping(e, "oi", 1_000_000 + 500), false);
  assert.equal(warmWhileTyping(e, "oi, tudo", 1_000_000 + WARM_EVERY_MS - 1), false);
  assert.equal(warmWhileTyping(e, "oi, tudo bem", 1_000_000 + WARM_EVERY_MS), true);
  assert.deepEqual(sent.map((one) => one.type), ["warm", "warm"]);
});

test("an awake chat, a blank composer or a closed driver link warm nothing", () => {
  const awake = seat({ asleep: false });
  assert.equal(warmWhileTyping(awake.e, "oi", 1_000_000), false);
  assert.deepEqual(awake.sent, []);
  const { e, sent } = seat();
  assert.equal(warmWhileTyping(e, "   ", 1_000_000), false);
  e.ws.readyState = 3;
  assert.equal(warmWhileTyping(e, "oi", 1_000_000), false);
  assert.deepEqual(sent, [], "a closed socket must not throw or send");
  e.ws.readyState = 1;
  assert.equal(warmWhileTyping(e, "oi", 1_000_000 + 1000), true, "a keystroke while disconnected used up the minute, so the first one after the reconnect warmed nothing");
  assert.deepEqual(sent.map((one) => one.type), ["warm"]);
});

test("the diary tells the tile whether its chat sleeps", () => {
  const e = {};
  noteDriverSleep(e, { type: "driver", subtype: "started", asleep: true });
  assert.equal(e.asleep, true, "a driver reborn asleep says so when it starts");
  noteDriverSleep(e, { type: "driver", subtype: "woke" });
  assert.equal(e.asleep, false);
  noteDriverSleep(e, { type: "driver", subtype: "slept" });
  assert.equal(e.asleep, true);
  noteDriverSleep(e, { type: "driver", subtype: "started", asleep: false });
  assert.equal(e.asleep, false);
  noteDriverSleep(e, { type: "assistant" });
  assert.equal(e.asleep, false);
});
