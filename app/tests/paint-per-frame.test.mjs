import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { svConvDraftPaint, svConvFlushAll, svConvLine, svConvSaid, svConvSeed, svConvShowNow, svConvStream } = await app("conversation-model");
const { getStructured } = await app("chat-stretches");
const { svEvent } = await app("chat-and-panes");
const { onComposerMode } = await app("composer-modes");

let seq = 0;

function seat() {
  const painted = [];
  return {
    name: `frame-${++seq}`, tag: `frame-${seq}`, conv: svConvSeed(), atBottom: true,
    scroll: document.createElement("div"),
    convView: { show: (next) => painted.push(next) },
    painted
  };
}

function streamingSeat() {
  const made = seat();
  made.rowsPut = [];
  made.convView.showRow = (at, row) => made.rowsPut.push({ at, row });
  return made;
}

function liveSeat() {
  const name = `frame-live-${++seq}`;
  st.data = { ...(st.data || {}), sessions: [{ name, where: "local", state: "working" }], drafts: {}, spawning: [] };
  const e = getStructured({ name, where: "local" });
  document.body.appendChild(e.host);
  e.ws = { readyState: 1, send() {} };
  svEvent(e, { type: "user", subtype: "say", cid: `ask-${seq}`, seq: 1, message: { role: "user", content: [{ type: "text", text: "explain the batch" }] } });
  svEvent(e, { type: "driver", subtype: "turn_started", seq: 2 });
  return e;
}

const delta = (e, at, text) => svEvent(e, { type: "stream_event", seq: at, event: { type: "content_block_delta", delta: { type: "text_delta", text } } });

const nextFrame = () => new Promise((done) => requestAnimationFrame(done));

test("a burst of events paints the chat once, with every one of them in it", () => {
  const e = seat();
  for (let i = 0; i < 50; i++) svConvSaid(e, `resposta ${i}`);
  assert.equal(e.painted.length, 0, "an event painted the whole chat on its own");
  svConvFlushAll();
  assert.equal(e.painted.length, 1);
  assert.equal(e.painted[0].rows.length, 50);
});

test("the next frame paints what is due without anyone asking", async () => {
  const e = seat();
  svConvSaid(e, "oi");
  await nextFrame();
  assert.equal(e.painted.length, 1);
  await nextFrame();
  assert.equal(e.painted.length, 1, "a frame with nothing new painted again");
});

test("painting now takes the pending frame with it, so the chat is not painted twice", async () => {
  const e = seat();
  svConvSaid(e, "oi");
  svConvShowNow(e);
  assert.equal(e.painted.length, 1);
  await nextFrame();
  assert.equal(e.painted.length, 1);
});

test("while an answer streams, a frame repaints only the row of that answer", () => {
  const e = streamingSeat();
  svConvLine(e, "sv-user", "explain");
  svConvStream(e, "first ");
  svConvDraftPaint(e);
  assert.equal(e.painted.length, 1, "the answer's first frame lays the whole chat out once");
  for (const chunk of ["part, ", "second ", "part."]) {
    svConvStream(e, chunk);
    svConvDraftPaint(e);
  }
  assert.equal(e.painted.length, 1, "the next frames do not derive the whole chat again");
  assert.equal(e.rowsPut.length, 3);
  const last = e.rowsPut.at(-1);
  assert.equal(e.painted[0].rows[last.at].key, e.draft.block.key, "the row put is the streaming answer's own");
  assert.deepEqual(last.row.block.parts, e.draft.block.parts);
});

test("a frame where something besides the streaming answer changed lays the whole chat out again", () => {
  const e = streamingSeat();
  svConvLine(e, "sv-user", "explain");
  svConvStream(e, "one ");
  svConvDraftPaint(e);
  svConvSaid(e, "another line");
  svConvStream(e, "two");
  svConvDraftPaint(e);
  assert.equal(e.painted.length, 2);
  assert.equal(e.rowsPut.length, 0);
});

test("the streamed answer draws the very page a whole repaint draws", async () => {
  const e = liveSeat();
  svConvFlushAll();
  let whole = 0;
  const show = e.convView.show;
  e.convView.show = (model) => { whole++; show(model); };
  let at = 10;
  for (let frame = 0; frame < 4; frame++) {
    for (let k = 0; k < 5; k++) delta(e, ++at, `word ${frame}.${k} **bold** `);
    await nextFrame();
  }
  delta(e, ++at, "\n\n- one\n- two\n");
  await nextFrame();
  assert.equal(whole, 1, "only the answer's first frame laid the chat out");
  const streamed = e.scroll.innerHTML;
  assert.match(streamed, /word 3\.4/);
  svConvShowNow(e);
  assert.equal(e.scroll.innerHTML, streamed);
});

test("a burst of deltas paints the activity strip and the composer at most once per frame", async () => {
  const e = liveSeat();
  let paints = 0;
  onComposerMode({ before: (seen) => { if (seen === e) paints++; } });
  await nextFrame();
  paints = 0;
  let at = 10;
  for (let k = 0; k < 30; k++) delta(e, ++at, "word ");
  assert.equal(paints, 0, "no delta paints on its own");
  await nextFrame();
  assert.equal(paints, 1, "the frame paints the change from working to writing once");
  assert.equal(e.host.querySelector(".sv-activity .verb").textContent, "writing");
  paints = 0;
  for (let k = 0; k < 30; k++) delta(e, ++at, "word ");
  await nextFrame();
  assert.equal(paints, 0, "deltas that change nothing on the strip paint nothing");
  paints = 0;
  svEvent(e, { type: "result", seq: ++at });
  await nextFrame();
  assert.equal(paints, 1);
  assert.equal(e.host.querySelector(".sv-composer").classList.contains("running"), false);
});
