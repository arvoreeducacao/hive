import { test } from "node:test";
import assert from "node:assert/strict";
import { app, views } from "./dom.mjs";

await views();
const { takeWaiting } = await app("door-watch");

const cards = () => [...document.querySelectorAll("#cp-toasts .cp-toast")];
const clear = () => { for (const one of cards()) one.querySelector(".cp-toast-x").click(); };
const phone = { fingerprint: "SHA256:phone", name: "Ana's iPhone", check: "ABCD EFGH JKLM" };

test("a device at the door is told once, with its code, and again only when its keys change", () => {
  takeWaiting([phone]);
  assert.equal(cards().length, 1);
  assert.match(cards()[0].textContent, /Ana's iPhone/);
  assert.match(cards()[0].textContent, /ABCD EFGH JKLM/);
  takeWaiting([phone]);
  assert.equal(cards().length, 1, "the same device was told twice");
  takeWaiting([{ ...phone, check: "NPQR STUV WXYZ" }]);
  assert.equal(cards().length, 2, "a device that came back with other keys went unsaid");
  clear();
});

test("a device already told stays told when the window opens again, for a day", async () => {
  takeWaiting([{ ...phone, fingerprint: "SHA256:again" }]);
  clear();
  const kept = JSON.parse(localStorage.getItem("hive.doorTold"));
  const mark = kept.find(([key]) => key.startsWith("SHA256:again|"));
  assert.ok(mark && Date.now() - mark[1] < 60000, "what was told is written down with its time");
  localStorage.setItem("hive.doorTold", JSON.stringify([mark, ["SHA256:old|ABCD EFGH JKLM", Date.now() - 2 * 24 * 60 * 60 * 1000]]));
  const { takeWaiting: afterReload } = await import("../src/app/door-watch.js?reload");
  afterReload([{ ...phone, fingerprint: "SHA256:again" }]);
  assert.equal(cards().length, 0, "the sound came back for the same request");
  afterReload([{ ...phone, fingerprint: "SHA256:old" }]);
  assert.equal(cards().length, 1, "a request older than a day is told again");
  clear();
});

test("a request still waiting a day later is told again, even in a window that never closed", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const waiting = [{ ...phone, fingerprint: "SHA256:still" }];
  takeWaiting(waiting);
  clear();
  t.mock.timers.tick(23 * 60 * 60 * 1000);
  takeWaiting(waiting);
  assert.equal(cards().length, 0);
  t.mock.timers.tick(2 * 60 * 60 * 1000);
  takeWaiting(waiting);
  assert.equal(cards().length, 1);
  clear();
});

test("nobody at the door says nothing, and neither does an older hive that does not tell", () => {
  takeWaiting([]);
  takeWaiting(undefined);
  assert.equal(cards().length, 0);
});

test("the notice names the screen by what the look on calls it", () => {
  takeWaiting([{ ...phone, fingerprint: "SHA256:classic" }]);
  assert.match(cards()[0].textContent, /who gets in/);
  clear();
  document.body.classList.add("look-cell");
  takeWaiting([{ ...phone, fingerprint: "SHA256:cell" }]);
  assert.match(cards()[0].textContent, /Devices and people/);
  document.body.classList.remove("look-cell");
  clear();
});

test("a service at the door asks to open chats, not to read them", () => {
  takeWaiting([{ fingerprint: "SHA256:queue", name: "the queue", kind: "service", check: "ABCD EFGH JKLM" }]);
  assert.match(cards()[0].textContent, /the queue wants to open new chats for you/);
  assert.doesNotMatch(cards()[0].textContent, /read your chats|ABCD EFGH JKLM/);
  clear();
});

test("another computer that asks to open this hive says so, with its code", () => {
  takeWaiting([{ ...phone, fingerprint: "SHA256:laptop", name: "Ana's laptop", kind: "screen" }]);
  assert.match(cards()[0].textContent, /Ana's laptop wants to open this Hive/);
  assert.match(cards()[0].textContent, /ABCD EFGH JKLM/);
  clear();
});
