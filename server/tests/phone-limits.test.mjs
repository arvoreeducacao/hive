import test from "node:test";
import assert from "node:assert/strict";
import { LIMIT_LATE_MS, LIMIT_SETTLES_MS, isLimitNote, isSpent, leftSays, limitFace, limitLine, limitOf, limitShare, limitWords, nextLimit, tookOver } from "../phone/limits.mjs";

const NOW = new Date(2026, 11, 23, 12, 0, 0).getTime();
const HOUR = 3600000;
const spent = { type: "assistant", text: "You've hit your 5-hour limit · resets 2pm", spent: true };
const ended = { type: "result", error: "You've hit your 5-hour limit · resets 2pm", spent: true };
const note = (state, until = 0) => ({ type: "note", subtype: "limit", text: "limit", state, until });
const moved = { type: "note", subtype: "account_changed", account: "work", passed: true };
const rows = (at, ...values) => values.map((value) => ({ at, value }));
const seen = (list, now = NOW) => limitOf(list, { at: (row) => row.at, now });
const say = (text, vars) => text.replace(/\{(\w+)\}/g, (whole, key) => vars[key] ?? whole);
const words = (shape) => limitWords(shape, { say, locale: "en-GB", now: NOW });
const line = (shape) => limitLine(shape, { say, locale: "en-GB", now: NOW });
const face = (shape, now = NOW) => limitFace(shape, { say, locale: "en-GB", now });

test("a limit is told by its mark, and by its words when an older computer sent it", () => {
  assert.ok(isSpent(spent) && isSpent(ended));
  assert.ok(isSpent({ type: "assistant", text: "You've hit your weekly limit · resets Mon" }));
  assert.ok(isSpent({ type: "result", error: "You've hit your 5-hour limit" }));
  assert.ok(!isSpent({ type: "assistant", text: "You've hit your 5-hour limit twice this week.\nHere is how to avoid it." }), "an answer that talks about limits is an answer");
  assert.ok(!isSpent({ type: "user", text: "You've hit your 5-hour limit" }) && !isSpent(null));
  assert.ok(isLimitNote(note("out")) && !isLimitNote(moved));
  assert.ok(tookOver(moved) && !tookOver({ ...moved, passed: undefined }), "an account the person chose by hand is not a rescue");
});

test("a limit that another account took over leaves nothing behind", () => {
  assert.equal(seen(rows(NOW - HOUR, spent, ended, moved)), null);
  assert.equal(seen(rows(NOW - HOUR, spent, ended, { type: "assistant", text: "going on" })), null);
  assert.equal(seen(rows(NOW - HOUR, spent, ended, note("out", NOW + HOUR), note("back"))), null);
  assert.equal(seen(rows(NOW - HOUR, spent, ended, { type: "user", text: "try now" })), null);
});

test("a limit waits a moment before it shows, because the next account usually takes over", () => {
  assert.equal(seen(rows(NOW, spent, ended)), null);
  assert.deepEqual(seen(rows(NOW - LIMIT_SETTLES_MS, spent, ended)), { from: NOW - LIMIT_SETTLES_MS, back: 0, goesOn: false, late: false });
  assert.ok(seen(rows(NOW, spent, ended, note("out", NOW + HOUR))), "no account left is final, so it shows at once");
});

test("the card says when the chat goes on, and whether it needs a message", () => {
  const out = seen(rows(NOW, spent, ended, note("out", NOW + 2 * HOUR)));
  assert.deepEqual(words(out), { title: "No account has room left", text: "It comes back at 14:00. Send a message then and the chat goes on" });
  assert.deepEqual(line(out), { lit: "Back at 14:00", text: "Back at 14:00 and waits for your message" });
  const planned = seen(rows(NOW, spent, ended, note("out", NOW + 2 * HOUR), note("planned", NOW + 3 * HOUR)));
  assert.equal(words(planned).text, "The chat goes on by itself at 15:00");
  assert.deepEqual(line(planned), { lit: "Back at 15:00", text: "Back at 15:00 and goes on by itself" });
  const cancelled = seen(rows(NOW, spent, ended, note("out", NOW + 2 * HOUR), note("planned", NOW + 3 * HOUR), note("cancelled")));
  assert.equal(words(cancelled).text, "It comes back at 14:00. Send a message then and the chat goes on");
  assert.equal(words(seen(rows(NOW, ended, note("out", NOW + 24 * HOUR)))).text, "It comes back tomorrow at 12:00. Send a message then and the chat goes on");
  assert.equal(words(seen(rows(NOW, ended, note("out", NOW + 72 * HOUR)))).text, "It comes back Saturday at 12:00. Send a message then and the chat goes on");
  const unknown = seen(rows(NOW, ended, note("out")));
  assert.equal(words(unknown).text, "The chat waits for an account to have room again");
  assert.deepEqual(line(unknown), { lit: "", text: "No account has room left" });
  const late = seen(rows(NOW - HOUR, ended, note("out", NOW - LIMIT_LATE_MS - 1000)));
  assert.match(words(late).text, /^The limit was due back at 11:57\. Send a message and the chat goes on$/);
  assert.deepEqual(line(late), { lit: "", text: words(late).text });
});

test("the card leads with the hour, counts down to it, and says what the person has to do", () => {
  const planned = seen(rows(NOW - HOUR, spent, ended, note("out", NOW + 2 * HOUR), note("planned", NOW + 72 * 60000)));
  assert.deepEqual(face(planned), { title: "Back at 13:12", left: "in 1 h 12 min", text: "No account has room left." });
  const waits = seen(rows(NOW - HOUR, spent, ended, note("out", NOW + 9 * 60000)));
  assert.deepEqual(face(waits), { title: "Back at 12:09", left: "in 9 min", text: "No account has room left. After that, send a message." });
  assert.equal(face(waits, NOW + 9 * 60000 + 1000).left, "any moment now");
  assert.deepEqual(face(waits, NOW + 9 * 60000 + LIMIT_LATE_MS + 1000), { title: "Due back at 12:09", left: "", text: "Send a message and the chat goes on." });
  assert.deepEqual(face(seen(rows(NOW, ended, note("out")))), { title: "No account has room left", left: "", text: "The chat waits for an account to have room again." });
});

test("the countdown gets coarser the further the hour is", () => {
  const minute = 60000;
  assert.deepEqual([20000, 59 * minute, HOUR, 90 * minute, 26 * HOUR + minute, 72 * HOUR].map((ms) => leftSays(ms, say)), ["in 1 min", "in 59 min", "in 1 h", "in 1 h 30 min", "in 26 h", "in 3 days"]);
});

test("the bar fills from when the chat hit the limit, and there is no bar without both ends", () => {
  const held = seen(rows(NOW - HOUR, spent, ended, note("out", NOW + 3 * HOUR)));
  assert.equal(limitShare(held, NOW), 0.25);
  assert.equal(limitShare(held, NOW + 3 * HOUR + 1000), 1);
  assert.equal(limitShare(held, NOW + 3 * HOUR + LIMIT_LATE_MS + 1000), null);
  assert.equal(limitShare(seen(rows(NOW, ended, note("out"))), NOW), null, "no known hour, no bar");
  assert.equal(limitShare({ from: 0, back: NOW + HOUR }, NOW), null, "no known start, no bar");
});

test("a locked row is skipped and a second limit keeps the hour of the first", () => {
  assert.equal(limitOf([{ at: NOW - HOUR, locked: true, value: ended }], { at: (row) => row.at, now: NOW }), null);
  const twice = nextLimit(nextLimit(null, spent, 10), ended, 20);
  assert.equal(twice.at, 10);
});
