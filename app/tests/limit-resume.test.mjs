import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";
import { cleanThreads } from "../assets/thread-rules.mjs";

const st = await state();
await views();

const { getStructured } = await app("chat-stretches");
const { svEvent } = await app("chat-and-panes");
const { limitBanner } = await app("composer-limit");
const { resumeTag } = await app("mirror");

const clock = (at) => new Date(at).toTimeString().slice(0, 5);
let born = 0;

function seat() {
  const name = `limit-${++born}`;
  st.data = { sessions: [{ name, where: "local", state: "idle" }], spawning: [] };
  const e = getStructured({ name, where: "local" });
  document.body.appendChild(e.host);
  return e;
}

test("a chat out of usage says when it comes back, and the banner offers cancel and snooze", () => {
  const e = seat();
  const until = Date.now() + 2 * 3600000;
  const at = until + 30000;
  svEvent(e, { type: "driver", subtype: "every_account_spent", account: "work", until: new Date(until).toISOString(), why: "spent" });
  svEvent(e, { type: "driver", subtype: "resume_planned", at: new Date(at).toISOString() });
  const box = document.createElement("div");
  box.innerHTML = limitBanner(e);
  assert.match(box.textContent, /Usage limit reached/);
  assert.match(box.querySelector(".cp-limit-on").textContent, new RegExp(`Goes on by itself at ${clock(at)}`));
  assert.ok(box.querySelector('[data-act="limit-cancel"]'));
  assert.ok(box.querySelector('[data-act="limit-snooze"]'));

  svEvent(e, { type: "driver", subtype: "resume_cancelled" });
  box.innerHTML = limitBanner(e);
  assert.equal(box.querySelector('[data-act="limit-cancel"]'), null, "cancelled, it offers to resume again");
  assert.match(box.querySelector('[data-act="limit-resume"]').textContent, /Go on by itself at/);

  svEvent(e, { type: "driver", subtype: "resumed_after_limit", account: "work" });
  assert.equal(limitBanner(e), "", "the banner leaves once the turn runs again");
});

test("an expired login is not a usage limit, and a limit that already passed shows nothing", () => {
  const e = seat();
  svEvent(e, { type: "driver", subtype: "every_account_spent", account: "work", until: null, why: "login" });
  assert.equal(limitBanner(e), "");
  svEvent(e, { type: "driver", subtype: "every_account_spent", account: "work", until: new Date(Date.now() - 60000).toISOString(), why: "spent" });
  assert.equal(limitBanner(e), "");
});

test("the row of a chat waiting on its reset shows the time it comes back, and a working chat does not", () => {
  const now = Date.now();
  const at = now + 3600000;
  assert.deepEqual(resumeTag({ name: "a", state: "idle", resumeAt: at }, now)?.say, clock(at));
  assert.equal(resumeTag({ name: "a", state: "working", resumeAt: at }, now), null);
  assert.equal(resumeTag({ name: "a", state: "idle", resumeAt: now - 1000 }, now), null);
  assert.equal(resumeTag({ name: "a", state: "idle" }, now), null);
});

test("what a chat does at the limit is a list rule: resume in the list by default, or leave it until the reset", () => {
  assert.equal(cleanThreads({}).limitReached, "resume");
  assert.equal(cleanThreads({ limitReached: "snooze" }).limitReached, "snooze");
  const problems = [];
  assert.equal(cleanThreads({ limitReached: "later" }, "config", problems).limitReached, "resume");
  assert.match(problems[0], /limitReached should be resume or snooze/);
});
