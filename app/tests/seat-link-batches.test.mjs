import { test } from "node:test";
import assert from "node:assert/strict";

import { BATCH_MS, attachSeat } from "../lib/seat-link.mjs";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const BATCH_LANDS = BATCH_MS * 3;

function bench({ history = () => ({ ok: true, body: { events: [], seq: 0 } }), post = async () => ({ ok: true, body: { ok: true } }) } = {}) {
  const frames = [];
  let listener = null;
  const asked = [];
  const client = {
    get: async (path) => { asked.push(path); return history(path); },
    post
  };
  const stream = { follow: (name, onEnvelope) => { listener = onEnvelope; return { stop() { listener = null; } }; } };
  const hear = (...events) => { for (const event of events) listener?.({ kind: "event", body: { session: "my-seat", event } }); };
  const seat = attachSeat({ client, stream, name: "my-seat", window: "turns", turns: 5, send: (line) => frames.push(JSON.parse(line)) });
  return { frames, hear, seat, asked };
}

const settled = async (frames, count) => {
  for (let round = 0; round < 50 && frames.length < count; round += 1) await wait(5);
};

test("the window travels as one frame, in order, and an empty window still says it arrived", async () => {
  const full = bench({ history: () => ({ ok: true, body: { events: [{ seq: 1, type: "system" }, { seq: 2, type: "user" }, { seq: 3, type: "assistant" }, { seq: 4, type: "result" }], seq: 4 } }) });
  await settled(full.frames, 1);
  assert.deepEqual(full.frames, [[{ seq: 1, type: "system" }, { seq: 2, type: "user" }, { seq: 3, type: "assistant" }, { seq: 4, type: "result" }]]);
  full.seat.stop();

  const empty = bench();
  await settled(empty.frames, 1);
  assert.deepEqual(empty.frames, [[]], "a chat with nothing to show must still tell the pane its window landed");
  empty.seat.stop();
});

test("live events heard together go out together, in order, with what was already sent left out", async () => {
  const it = bench({ history: () => ({ ok: true, body: { events: [{ seq: 1, type: "user" }, { seq: 2, type: "assistant" }], seq: 2 } }) });
  await settled(it.frames, 1);

  it.hear({ seq: 2, type: "assistant" }, { seq: 3, type: "stream_event" }, { seq: 4, type: "assistant" }, { seq: 3, type: "stream_event" }, { seq: 5, type: "result" });
  assert.equal(it.frames.length, 1, "a live event went out alone instead of waiting for the batch");
  await wait(BATCH_LANDS);
  assert.deepEqual(it.frames[1].map((event) => event.seq), [3, 4, 5]);

  it.hear({ seq: 6, type: "user" });
  await wait(BATCH_LANDS);
  assert.deepEqual(it.frames.map((frame) => frame.map((event) => event.seq)), [[1, 2], [3, 4, 5], [6]]);
  it.seat.stop();
});

test("events heard while the history is on its way wait behind it, and none comes twice", async () => {
  let answer = null;
  const it = bench({ history: () => new Promise((done) => { answer = done; }) });
  await wait(5);
  it.hear({ seq: 3, type: "assistant" }, { seq: 4, type: "result" });
  await wait(BATCH_LANDS);
  assert.deepEqual(it.frames, [], "a live event jumped ahead of the window and would have hidden it as already seen");

  answer({ ok: true, body: { events: [{ seq: 1, type: "user" }, { seq: 2, type: "assistant" }, { seq: 3, type: "assistant" }], seq: 3 } });
  await settled(it.frames, 1);
  assert.deepEqual(it.frames.map((frame) => frame.map((event) => event.seq)), [[1, 2, 3, 4]]);
  it.seat.stop();
});

test("an answer to a command never overtakes the events heard before it", async () => {
  const it = bench({ history: () => ({ ok: true, body: { events: [{ seq: 1, type: "user" }], seq: 1 } }) });
  await settled(it.frames, 1);
  it.hear({ seq: 2, type: "assistant" });
  await it.seat.command(JSON.stringify({ type: "state", cid: "c1" }));
  assert.deepEqual(it.frames.slice(1), [[{ seq: 2, type: "assistant" }], { bridge_reply: { ok: true }, cid: "c1" }]);
  await wait(BATCH_LANDS);
  assert.equal(it.frames.length, 3, "the event that went out with the answer went out again");
  it.seat.stop();
});

test("a pane that leaves drops what was still waiting to go out", async () => {
  const it = bench({ history: () => ({ ok: true, body: { events: [], seq: 0 } }) });
  await settled(it.frames, 1);
  it.hear({ seq: 1, type: "assistant" });
  it.seat.stop();
  await wait(BATCH_LANDS);
  assert.deepEqual(it.frames, [[]]);
});
