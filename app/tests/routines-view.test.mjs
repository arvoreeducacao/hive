import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { inSay, lastRunModel, routineFormHtml, routineRowModel, routinesViewModel } = await app("routines");

const at = (h, m = 0) => new Date(2026, 8, 1, h, m).getTime();

const NIGHTLY = {
  id: "r1", name: "Nightly status", prompt: "summarize", trigger: "daily", time: "18:00", weekday: 0, cron: "", where: "cloud", agent: "claude",
  repo: "hive", precheck: "gh pr list -q .[0]", enabled: true, nextAt: at(18), runs: [{ at: at(9), outcome: "skipped", why: "no PRs open" }]
};

test("the clock ahead reads in minutes, hours or days", () => {
  assert.equal(inSay(-5), "now");
  assert.equal(inSay(12 * 60000), "in 12 min");
  assert.equal(inSay(125 * 60000), "in 2h 05");
  assert.equal(inSay(72 * 3600000), "in 3 days");
});

test("a row says when it runs, what runs first, and how the last round went", () => {
  const row = routineRowModel(NIGHTLY, at(10));
  assert.equal(row.schedule, "every day at 18:00");
  assert.equal(row.next, "next in 8h 00");
  assert.equal(row.where, "remote");
  assert.equal(row.precheck, "gh pr list -q .[0]");
  assert.match(row.last.say, /skipped — no PRs open/);
  assert.equal(row.last.cls, "skipped");
  assert.equal(row.toggleSay, "turn off");

  const off = routineRowModel({ ...NIGHTLY, enabled: false }, at(10));
  assert.equal(off.next, "", "a routine turned off has no next run to show");
  assert.equal(off.toggleSay, "turn on");

  const ran = lastRunModel({ runs: [{ at: at(9), outcome: "ran", seat: "nightly-status-0900" }] });
  assert.equal(ran.seat, "nightly-status-0900");
  assert.equal(ran.cls, "ran");
  assert.equal(lastRunModel({ runs: [] }), null);
  assert.equal(routineRowModel({ ...NIGHTLY, trigger: "weekly", weekday: 5, time: "08:00" }, at(10)).schedule, "every friday at 08:00");
  assert.equal(routineRowModel({ ...NIGHTLY, trigger: "cron", cron: "0 18 * * 1-5" }, at(10)).schedule, "cron 0 18 * * 1-5");
});

test("the panel is empty with a reason, then lists what it has", () => {
  st.routines = null;
  st.routineTrouble = "";
  assert.match(routinesViewModel().none, /reading the routines/);
  st.routines = [];
  assert.match(routinesViewModel().none, /No routine yet/);
  st.routines = [NIGHTLY, { ...NIGHTLY, id: "r2", name: "Hourly ping", trigger: "hourly", time: "" }];
  st.routinesNow = at(10);
  const model = routinesViewModel();
  assert.equal(model.rows.length, 2);
  assert.equal(model.top.read, "2 routines");
  assert.equal(model.rows[1].schedule, "every hour, on the hour");
  st.routineTrouble = "could not reach the server";
  assert.equal(routinesViewModel().trouble, true);
  st.routineTrouble = "";
});

test("the editor disables the fields the trigger does not use, and keeps what was typed", () => {
  const box = document.createElement("div");
  box.innerHTML = routineFormHtml({ id: "", error: "", draft: { ...NIGHTLY, trigger: "hourly" } });
  assert.equal(box.querySelector("#rt-time").disabled, true);
  assert.equal(box.querySelector("#rt-cron").disabled, true);
  assert.equal(box.querySelector("#rt-weekday").disabled, true);
  assert.equal(box.querySelector("#rt-repo").disabled, false, "a cloud routine names its repo");
  assert.equal(box.querySelector("#rt-name").value, "Nightly status");
  assert.equal(box.querySelector("#rt-save").textContent, "create the routine");

  box.innerHTML = routineFormHtml({ id: "r1", error: "the time reads HH:MM, like 09:00", draft: { ...NIGHTLY, trigger: "cron", where: "local" } });
  assert.equal(box.querySelector("#rt-cron").disabled, false);
  assert.equal(box.querySelector("#rt-repo").disabled, true);
  assert.equal(box.querySelector("#rt-save").textContent, "save the routine");
  assert.match(box.querySelector("#rt-error").textContent, /HH:MM/);
  assert.ok(box.querySelector("#rt-error").classList.contains("armed"));
});

test("the routines window shows the background server switch in place of the note, and a round run with the Hive closed says so", async () => {
  const { routinesWindowModel } = await app("routines");
  st.routines = [{ ...NIGHTLY, runs: [{ at: at(9), outcome: "ran", seat: "nightly-0900", closed: true }] }];
  st.routineService = { supported: true, on: true, here: true };
  const model = routinesWindowModel();
  assert.equal(model.service.on, true);
  assert.equal(model.foot, "");
  assert.match(model.labels.local, /also with the Hive closed/);
  assert.match(lastRunModel(st.routines[0]).closed, /with the Hive closed/);
  st.routineService = { supported: false };
  assert.equal(routinesWindowModel().service, null);
  assert.notEqual(routinesWindowModel().foot, "", "where there is no service, the note stays");
  st.routines = null;
  st.routineService = null;
});

test("a one-time routine reads its day, and the editor swaps the weekday for a date", () => {
  const once = { ...NIGHTLY, where: "local", trigger: "once", date: "2026-12-05", time: "14:00" };
  assert.equal(routineRowModel(once, at(10)).schedule, "once · sat 05/12 at 14:00");
  const box = document.createElement("div");
  box.innerHTML = routineFormHtml({ id: "r1", error: "", draft: once });
  assert.equal(box.querySelector("#rt-weekday"), null);
  assert.equal(box.querySelector("#rt-date").value, "2026-12-05");
  assert.equal(box.querySelector("#rt-time").disabled, false);
  assert.equal(box.querySelector("#rt-trigger option").value, "once", "one time leads the list");
});

test("the conversation block picks a new chat or the same one, and a remote routine cannot keep one", () => {
  st.data = { sessions: [{ name: "deploy", title: "Deploy check", where: "local", structured: true }, { name: "far", where: "cloud", structured: true }] };
  const box = document.createElement("div");
  box.innerHTML = routineFormHtml({ id: "r1", error: "", draft: { ...NIGHTLY, where: "local", chat: "fresh", seat: "deploy" } });
  assert.equal(box.querySelector('input[name="rt-chat"]:checked').value, "same");
  assert.equal(box.querySelector('input[name="rt-context"]:checked').value, "fresh");
  assert.equal(box.querySelector("#rt-seat").value, "deploy");
  assert.deepEqual([...box.querySelectorAll("#rt-seat option")].map((o) => o.value), ["", "deploy"], "only chats on this machine");
  assert.equal(box.querySelector(".rt-seg").hidden, false);

  box.innerHTML = routineFormHtml({ id: "r1", error: "", draft: { ...NIGHTLY, chat: "continue", seat: "deploy" } });
  assert.equal(box.querySelector('input[name="rt-chat"]:checked').value, "new", "a remote routine opens a new chat");
  assert.equal(box.querySelector('input[name="rt-chat"][value="same"]').disabled, true);
  assert.equal(box.querySelector(".rt-seg").hidden, true);

  const row = routineRowModel({ ...NIGHTLY, chat: "continue", seat: "deploy", runs: [{ at: at(9), outcome: "ran", seat: "deploy", kept: true }] }, at(10));
  assert.equal(row.conversation, "always the same chat, with the earlier rounds");
  assert.equal(row.chatSeat, "deploy");
  assert.match(row.last.say, /sent to$/);
  st.data = null;
});
