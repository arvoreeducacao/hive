import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state } from "./dom.mjs";

const realFetch = globalThis.fetch;
window.hiveLink = { open: () => ({ send() {}, close() {} }) };

const st = await state();
const { $ } = await app("core");
const { bootSolid } = await app("shared");
const { paintThread, passToChat, sendToThread } = await app("thread");
const { structPool } = await app("structured-seats");
bootSolid();

const said = (ts, who, text, over = {}) => ({ ts: String(ts), at: new Date(ts * 1000).toISOString(), who, text, ...over });
const talk = [said(1766600000, "Marina", "The class is wrong."), said(1766600060, "Marina", "Since yesterday."), said(1766690000, "Renan", "I see it too.", { reactions: [{ name: "eyes", count: 2, mine: true }] })];
const thread = (over = {}) => ({ key: "C1:1", session: "a", link: "https://example.slack.com/archives/C1/p1", channel: "#product", names: {}, newest: "1766690000", newFrom: "1766690000", said: talk, can: { post: true, react: true, mark: true }, ...over });
const press = (el) => el.dispatchEvent(new dom.MouseEvent("click", { bubbles: true, cancelable: true }));
const settle = async () => { for (let i = 0; i < 8; i += 1) await new Promise((go) => setTimeout(go, 0)); };

const look = (on) => {
  document.body.classList.toggle("look-cell", on);
  document.dispatchEvent(new dom.CustomEvent("hive:look"));
};

function show(over) {
  st.threads = [thread(over)];
  paintThread();
}

before(() => look(true));

beforeEach(() => {
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: true, threads: st.threads }) });
  st.picking = null;
  st.threadChat = "a";
  $("thread").hidden = false;
});

after(() => {
  $("thread").hidden = true;
  st.threadChat = null;
  st.threads = [];
  structPool.delete("a");
  look(false);
  globalThis.fetch = realFetch;
});

test("the head names the channel, opens Slack and says how many messages are new", () => {
  show();
  assert.equal($("th-chan").textContent, "product");
  assert.equal($("th-chan").querySelector("a").getAttribute("href"), "https://example.slack.com/archives/C1/p1");
  assert.match($("th-meta").textContent, /1 new message/);
  assert.equal($("th-read").textContent, "Mark as read");
});

test("messages of one person in a row share one name", () => {
  show();
  const rows = [...$("th-msgs").querySelectorAll(".msg")];
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((row) => !!row.querySelector(".who")), [true, false, true]);
  assert.equal($("th-msgs").querySelector(".rx .mine").getAttribute("aria-pressed"), "true");
});

test("a thread that is not here yet shows its place", () => {
  show({ said: [], newFrom: "" });
  assert.ok($("th-msgs").querySelector('.kp-wait[aria-label="Reading the thread"]'));
});

test("a thread Slack did not open says so, without a code and without a reply box", () => {
  show({ said: [], error: "channel_not_found" });
  assert.match($("th-msgs").textContent, /Slack did not open this thread\./);
  assert.doesNotMatch($("th-msgs").textContent, /channel_not_found/);
  assert.equal($("th-say"), null);
});

test("a thread the Hive can only read says so where the box would be", () => {
  show({ can: { post: false, react: false } });
  assert.equal($("th-say"), null);
  assert.match($("th-foot").textContent, /it cannot reply in it/);
  assert.equal($("th-msgs").querySelector("[data-add]"), null);
});

test("send to the chat writes the message in the chat's box and keeps what was there", () => {
  const host = document.createElement("div");
  host.innerHTML = `<div class="sv-composer"><textarea></textarea></div>`;
  document.body.append(host);
  structPool.set("a", { host });
  const box = host.querySelector("textarea");
  box.value = "Look:";
  show();
  press($("th-msgs").querySelector("[data-pass]"));
  assert.equal(box.value, "Look:\nMarina in #product: The class is wrong.");
  structPool.delete("a");
  host.remove();
});

test("a reply Slack refused stays in the box", async () => {
  show();
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ error: "not allowed" }) });
  $("th-say").value = "On it";
  await sendToThread();
  await settle();
  assert.equal($("th-say").value, "On it");
  assert.match(document.body.textContent, /Slack did not accept it/);
});

test("the classic look keeps its own words, and the change of look repaints the pane", () => {
  show();
  look(false);
  assert.ok($("th-foot").querySelector(".to"));
  assert.equal($("th-chan").querySelector("a"), null);
  look(true);
  assert.equal($("th-foot").querySelector(".to"), null);
});

test("passing a message that is gone does nothing", () => {
  assert.equal(passToChat(thread(), "0"), undefined);
});
