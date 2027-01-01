import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();

const { svConvFlushAll } = await app("conversation-model");
const { getStructured } = await app("chat-stretches");
const { svEvent } = await app("chat-and-panes");
const { IS_MAC } = await app("core");

document.body.classList.add("experience-raycast");

globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true }), text: async () => "{}" });

const MOD = IS_MAC ? { metaKey: true } : { ctrlKey: true };
const settled = () => new Promise((done) => setImmediate(done));

let seq = 0;

function seat({ busy = false } = {}) {
  const name = `ahead-${++seq}`;
  st.data = { ...(st.data || {}), sessions: [{ name, where: "local", state: busy ? "working" : "idle" }], drafts: st.data?.drafts || {}, spawning: [] };
  const e = getStructured({ name, where: "local" });
  document.body.appendChild(e.host);
  e.turnOpen = busy;
  const sent = [];
  const held = new Map();
  e.ws = { readyState: 1, send(raw) { const cmd = JSON.parse(raw); sent.push(cmd); held.set(cmd.cid, cmd); } };
  if (busy) svEvent(e, { type: "user", subtype: "say", cid: `ask-${seq}`, images: [], message: { role: "user", content: [{ type: "text", text: "close batch 812" }] } });
  const answer = (cmd, reply) => {
    held.delete(cmd.cid);
    e.pending.get(cmd.cid)?.(reply);
    return settled();
  };
  return { e, sent, held, answer, box: e.host.querySelector(".sv-composer textarea") };
}

const typed = (box, text) => {
  box.value = text;
  box.dispatchEvent(new window.Event("input", { bubbles: true }));
};
const press = (box, key, mods = {}) => box.dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...mods }));
const bubbles = (e) => (svConvFlushAll(), [...e.scroll.querySelectorAll(".sv-user")]);
const said = (e, text) => bubbles(e).filter((one) => one.textContent.includes(text));
const rows = (e) => [...e.host.querySelectorAll(".sv-queue .sv-qitem")];
const warnings = (e) => (svConvFlushAll(), [...e.scroll.querySelectorAll(".sv-meta.warn")].map((one) => one.textContent));
const echo = (e, cmd, at) => svEvent(e, { type: "user", subtype: "say", cid: cmd.cid, seq: at, uuid: `u-${cmd.cid}`, images: [], message: { role: "user", content: [{ type: "text", text: cmd.text }] } });

test("enter draws the bubble and empties the box before the driver has answered", async () => {
  const { e, sent, answer, box } = seat();
  typed(box, "open the batch PR");
  press(box, "Enter");
  assert.equal(box.value, "", "the box is free for the next message at once");
  const [bubble] = said(e, "open the batch PR");
  assert.ok(bubble, "the bubble is on screen while the driver is still silent");
  assert.ok(bubble.classList.contains("sv-pending"));
  assert.equal(bubble.dataset.cid, sent[0].cid, "the bubble carries the cid the say travels with");
  assert.equal(e.host.querySelector(".sv-send").getAttribute("aria-busy"), "false", "the send button does not spin while the message travels");
  await answer(sent[0], { ok: true, queued: false, uuid: "u-1" });
  const after = said(e, "open the batch PR");
  assert.equal(after.length, 1);
  assert.equal(after[0].classList.contains("sv-pending"), false, "the driver's answer settles the same bubble in place");
  assert.equal(after[0].dataset.uuid, "u-1");
});

test("the echo of the message in the event stream never draws a second bubble, before or after the answer", async () => {
  const first = seat();
  typed(first.box, "run the tests");
  press(first.box, "Enter");
  echo(first.e, first.sent[0], 40);
  assert.equal(said(first.e, "run the tests").length, 1);
  await first.answer(first.sent[0], { ok: true, queued: false, uuid: "u-2" });
  assert.equal(said(first.e, "run the tests").length, 1);
  const second = seat();
  typed(second.box, "and the lint");
  press(second.box, "Enter");
  await second.answer(second.sent[0], { ok: true, queued: false });
  echo(second.e, second.sent[0], 41);
  assert.equal(said(second.e, "and the lint").length, 1);
});

test("a message that went straight into the turn the driver had already started settles once", async () => {
  const { e, sent, answer, box } = seat();
  typed(box, "go on");
  press(box, "Enter");
  echo(e, sent[0], 50);
  svEvent(e, { type: "driver", subtype: "dispatched", cid: sent[0].cid, seq: 51 });
  await answer(sent[0], { ok: true, queued: true });
  assert.equal(said(e, "go on").length, 1);
  assert.equal(rows(e).length, 0, "a message already in the turn is not put in line");
});

test("a message the driver refused stays in the chat marked failed, and its words go back to the empty box", async () => {
  const { e, sent, answer, box } = seat();
  typed(box, "ship the deploy");
  press(box, "Enter");
  assert.equal(box.value, "");
  await answer(sent[0], { ok: false, error: "this chat is changing providers; send the message when it finishes" });
  const [bubble] = said(e, "ship the deploy");
  assert.ok(bubble.classList.contains("sv-failed"), "the bubble stays where it was, marked as not sent");
  assert.equal(box.value, "ship the deploy");
  assert.deepEqual(warnings(e), ["this chat is changing providers; send the message when it finishes"]);
});

test("a failed message never overwrites what the person typed since, and its words come back after it", async () => {
  const { e, sent, answer, box } = seat();
  typed(box, "first one");
  press(box, "Enter");
  typed(box, "second one, still typing");
  await answer(sent[0], { ok: false });
  assert.ok(box.value.startsWith("second one, still typing"), "what the person typed since was overwritten");
  assert.ok(box.value.includes("first one"), "the failed words exist only in the bubble");
  assert.ok(said(e, "first one")[0].classList.contains("sv-failed"));
  assert.deepEqual(warnings(e), ["The message did not reach the chat. It is still in the field"]);
});

test("a message that fails from the line during a turn comes back to the box, even with new words in it", async () => {
  const { e, sent, answer, box } = seat({ busy: true });
  typed(box, "queue this one");
  press(box, "Enter");
  assert.equal(rows(e).length, 1);
  typed(box, "typing the next");
  await answer(sent[0], { ok: false, error: "the driver went away" });
  assert.equal(rows(e).length, 0);
  assert.ok(box.value.startsWith("typing the next"));
  assert.ok(box.value.includes("queue this one"), "a queued message that failed was lost");
});

test("a socket that throws on send fails the bubble at once instead of leaving it pending", async () => {
  const { e, box } = seat();
  e.ws.send = () => { throw new Error("the link broke"); };
  typed(box, "thrown away");
  press(box, "Enter");
  await settled();
  assert.ok(said(e, "thrown away")[0].classList.contains("sv-failed"), "the bubble stayed pending forever");
  assert.equal(box.value, "thrown away");
  assert.equal(e.pending.size, 0);
});

test("a driver that never answers leaves the bubble failed after the wait, with the words back in the box", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const { e, box } = seat();
    typed(box, "anyone there?");
    press(box, "Enter");
    mock.timers.tick(35000);
    await settled();
    assert.ok(said(e, "anyone there?")[0].classList.contains("sv-failed"));
    assert.equal(box.value, "anyone there?");
    assert.deepEqual(warnings(e), ["the driver did not answer"]);
  } finally {
    mock.timers.reset();
  }
});

test("a socket that is down fails the bubble on the spot and keeps the words", async () => {
  const { e, box } = seat();
  e.ws.readyState = 3;
  typed(box, "no network");
  press(box, "Enter");
  await settled();
  assert.ok(said(e, "no network")[0].classList.contains("sv-failed"));
  assert.equal(box.value, "no network");
});

test("during a turn enter puts the message in line at once, and the line keeps it once the driver answers", async () => {
  const { e, sent, answer, box } = seat({ busy: true });
  typed(box, "after that, review it");
  press(box, "Enter");
  assert.equal(box.value, "");
  assert.equal(rows(e).length, 1, "the queued row is there before the driver answers");
  assert.equal(rows(e)[0].dataset.cid, sent[0].cid);
  assert.equal(said(e, "after that").length, 0, "a queued message is not a bubble in the chat");
  await answer(sent[0], { ok: true, queued: true, uuid: "u-q" });
  assert.equal(rows(e).length, 1);
  assert.equal(rows(e)[0].dataset.uuid, "u-q");
  assert.equal(said(e, "after that").length, 0);
});

test("a message drawn as a bubble moves to the line when the driver says a turn was already running", async () => {
  const { e, sent, answer, box } = seat();
  typed(box, "race");
  press(box, "Enter");
  assert.equal(said(e, "race").length, 1);
  await answer(sent[0], { ok: true, queued: true, uuid: "u-r" });
  assert.equal(said(e, "race").length, 0);
  assert.equal(rows(e).length, 1);
  assert.equal(rows(e)[0].dataset.cid, sent[0].cid);
});

test("a queued row whose turn ended before the answer becomes the bubble, once", async () => {
  const { e, sent, answer, box } = seat({ busy: true });
  typed(box, "still in time");
  press(box, "Enter");
  e.turnOpen = false;
  await answer(sent[0], { ok: true, queued: false, uuid: "u-s" });
  assert.equal(rows(e).length, 0);
  assert.equal(said(e, "still in time").length, 1);
  assert.equal(said(e, "still in time")[0].dataset.uuid, "u-s");
});

test("mod+enter during a turn shows the steer at once, and a refused steer still waits in line", async () => {
  const { e, sent, answer, box } = seat({ busy: true });
  typed(box, "check the test too");
  press(box, "Enter", MOD);
  const [bubble] = said(e, "check the test too");
  assert.ok(bubble, "the steer is on screen before the driver answers");
  assert.ok(bubble.querySelector(".tl-steer-mark"), "and it already reads as a steer, inside the running turn");
  assert.equal(rows(e).length, 0);
  await answer(sent[0], { ok: true, queued: true });
  assert.deepEqual(sent.map((one) => one.type), ["say", "saynow"]);
  await answer(sent[1], { ok: false, error: "runs one process per turn" });
  assert.equal(said(e, "check the test too").length, 0, "the refused steer left the chat");
  assert.equal(rows(e).length, 1, "and waits in line instead");
  assert.equal(e.steerRefused, true);
});

test("a steer the driver takes settles its bubble without drawing another", async () => {
  const { e, sent, answer, box } = seat({ busy: true });
  typed(box, "rename it");
  press(box, "Enter", MOD);
  await answer(sent[0], { ok: true, queued: true, uuid: "u-t" });
  svEvent(e, { type: "driver", subtype: "said_now", cid: sent[0].cid });
  await answer(sent[1], { ok: true });
  const all = said(e, "rename it");
  assert.equal(all.length, 1);
  assert.equal(all[0].classList.contains("sv-pending"), false);
  assert.match(all[0].querySelector(".tl-steer-mark")?.textContent || "", /Steer · waiting to be read/);
});

test("a message that fails during a turn stays inside that turn instead of opening one of its own", async () => {
  const { e, sent, answer, box } = seat({ busy: true });
  typed(box, "and the changelog");
  press(box, "Enter");
  await answer(sent[0], { ok: false, error: "The chat did not take the message" });
  svConvFlushAll();
  const keys = e.convRows.map((row) => row.key);
  const ask = e.convRows.findIndex((row) => row.block?.text === "close batch 812");
  const failed = e.convRows.findIndex((row) => row.block?.dataset?.cid === sent[0].cid);
  assert.equal(keys[ask + 1], "tl:working", "the running turn still belongs to the message that started it");
  assert.ok(failed > ask);
  assert.equal(e.convRows[failed].steer, false, "and it does not pass for a steer");
  assert.equal(rows(e).length, 0);
});
