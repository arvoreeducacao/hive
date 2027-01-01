import { test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, views } from "./dom.mjs";

const st = await state();
await views();
let list = [];
let refuse = "";
let service = { supported: true, on: false };
const sent = [];
const reply = (said, status = 200) => ({ ok: status === 200, status, json: async () => said, text: async () => JSON.stringify(said) });
globalThis.fetch = async (path, init) => {
  const at = String(path);
  if (init?.method === "POST") {
    const body = JSON.parse(init.body);
    sent.push([at, body]);
    if (at === "/api/routines") return refuse ? reply({ error: refuse }, 400) : reply({ ok: true, routine: { ...body, id: body.id || "made" } });
    return reply(at === "/api/background-service" ? { on: body.on } : { ok: true });
  }
  if (at === "/api/background-service") return reply(service);
  if (at === "/api/routines") {
    if (list === "never") return new Promise(() => {});
    if (list === "down") throw new Error("down");
    return reply({ now: NOW, routines: list });
  }
  return reply({});
};
const { closeRoutines, openRoutines, routinesOnScreen } = await app("routines");
await app("cell");
await app("hold-numbers");

const NOW = Date.now();
const HOUR = 3600000;
const el = (sel) => document.querySelector(`#routines ${sel}`);
const all = (sel) => [...document.querySelectorAll(`#routines ${sel}`)];
const settle = () => new Promise((done) => setTimeout(done, 20));
const press = async (one) => { one.dispatchEvent(new dom.MouseEvent("click", { bubbles: true, cancelable: true })); await settle(); };
const key = async (name, more = {}) => { document.body.dispatchEvent(new dom.KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...more })); await settle(); };
const write = async (field, value, kind = "input") => {
  const at = el(`[data-rt="${field}"]`);
  at.value = value;
  at.dispatchEvent(new dom.Event(kind, { bubbles: true }));
  await settle();
};
const routine = (over) => ({ name: "Triage", prompt: "Read the requests", trigger: "weekdays", time: "09:00", weekday: 1, date: "", cron: "", where: "local", agent: "claude", repo: "", precheck: "", chat: "new", seat: "", enabled: true, nextAt: NOW + 3 * HOUR, runs: [], ...over });
const three = [
  routine({ id: "r1", chat: "continue", seat: "crm", runs: [{ at: NOW - HOUR, outcome: "ran", seat: "crm", kept: true }] }),
  routine({ id: "r2", name: "Numbers", trigger: "weekly", runs: [{ at: NOW - HOUR, outcome: "failed", why: "the chat did not take the message" }] }),
  routine({ id: "r3", name: "Form", trigger: "webhook", hookToken: "t", enabled: false, precheck: "true" })
];

function wear(look) {
  document.body.classList.toggle("look-cell", look === "cell");
  document.dispatchEvent(new dom.CustomEvent("hive:look", { detail: look }));
}

async function open(rows, check, more = {}) {
  list = rows;
  refuse = "";
  service = more.service || { supported: true, on: false };
  sent.length = 0;
  Object.assign(st, { routines: null, routineEdit: null, routineTrouble: "", routinePick: "", routineQuery: "", routineService: null });
  st.data = { ...(st.data || {}), hasServer: !!more.hasServer, sessions: [{ name: "crm", title: "The CRM", where: "local", structured: true }] };
  document.body.classList.add("experience-raycast");
  wear("cell");
  openRoutines();
  await settle();
  try { await check(); } finally {
    closeRoutines();
    wear("classic");
    await settle();
  }
}

test("the side lists the routines and the sheet reads the picked one", () => open(three, async () => {
  assert.deepEqual(all(".mm-row .mm-name").map((one) => one.textContent), ["Triage", "Numbers", "Form"]);
  assert.equal(el("h1").textContent, "Triage");
  assert.match(el(".kp-head p").textContent, /^Weekdays at 09:00 · Next in /);
  assert.equal(el("[data-rt-seat]").textContent, "The CRM");
  assert.equal(document.body.dataset.place, "routines", "the chat behind the page is out of the way");
  await key("ArrowDown");
  assert.equal(el("h1").textContent, "Numbers");
  assert.match(el(".rt-facts .worry").textContent, /^Failed: the chat did not take the message · /);
  assert.match(el('[data-routine="r2"] .mm-said').textContent, /^Failed · /);
}));

test("an off routine says so, and a webhook shows what to call", () => open(three, async () => {
  await press(el('[data-routine="r3"]'));
  assert.match(el(".kp-head p").textContent, /Turned off$/);
  assert.equal(el(".kp-switch").getAttribute("aria-checked"), "false");
  assert.deepEqual(all(".rt-facts code").map((one) => one.textContent.slice(0, 4)), ["true", "curl"]);
  await press(el(".kp-head .kp-switch"));
  assert.deepEqual(sent, [["/api/routines/toggle", { id: "r3", enabled: true }]]);
}));

test("the form shows only the fields the choice needs and sends the whole routine", () => open(three, async () => {
  await press(el("[data-rt-new]"));
  assert.equal(all(".mm-row[aria-selected=true]").length, 0);
  assert.deepEqual(all("[data-rt]").map((one) => one.dataset.rt), ["name", "prompt", "trigger", "time", "chat", "agent", "precheck"]);
  await write("name", "Night");
  await write("prompt", "Sum up the day");
  await write("trigger", "weekly", "change");
  await write("weekday", "5", "change");
  await press(el('[data-rt=chat] [data-key="same"]'));
  await press(el('[data-rt=context] [data-key="fresh"]'));
  await write("seat", "crm", "change");
  assert.equal(el("[data-rt=name]").value, "Night");
  await press(el("[data-rt-save]"));
  const [path, body] = sent[0];
  assert.equal(path, "/api/routines");
  assert.deepEqual([body.name, body.prompt, body.trigger, body.weekday, body.time, body.chat, body.seat, body.where], ["Night", "Sum up the day", "weekly", 5, "09:00", "fresh", "crm", "local"]);
  assert.equal(el("[data-rt-form]"), null);
}));

test("the server is a choice only where there is one, and it always opens a new chat", () => open(three, async () => {
  await press(el("[data-rt-edit]"));
  await press(el('[data-rt=where] [data-key="cloud"]'));
  assert.ok(el("[data-rt=repo]"));
  assert.equal(el("[data-rt=chat]"), null);
  await press(el("[data-rt-save]"));
  assert.deepEqual([sent[0][1].id, sent[0][1].where, sent[0][1].chat], ["r1", "cloud", "new"]);
}, { hasServer: true }));

test("a refused save keeps what was written and says what is missing", () => open(three, async () => {
  refuse = "write what the chat should do when it opens";
  await press(el("[data-rt-new]"));
  await write("name", "Night");
  await press(el("[data-rt-save]"));
  assert.equal(el(".mm-foot [role=alert]").textContent, "Write what the chat should do.");
  assert.equal(el("[data-rt=name]").value, "Night");
  await key("Escape");
  assert.equal(el("[data-rt-form]"), null);
  assert.ok(routinesOnScreen(), "the first Escape leaves the form, not the page");
  await key("Escape");
  assert.equal(routinesOnScreen(), false);
}));

test("removing asks by name, in the window's own dialog", () => open(three, async () => {
  await press(el("[data-rt-remove]"));
  assert.equal(document.getElementById("c-title").textContent, "Remove Triage?");
  document.getElementById("c-yes").click();
  await settle();
  assert.deepEqual(sent, [["/api/routines/remove", { id: "r1" }]]);
}));

test("empty, waiting, failing and nothing found each say their own thing", async () => {
  await open([], async () => {
    assert.ok(el(".kp-empty .cell-bt.main"));
    assert.equal(el("[data-rt-new]"), null);
    await press(el(".kp-empty .cell-bt.main"));
    assert.ok(el("[data-rt-form=new]"));
  });
  await open("never", () => assert.equal(all(".kp-wait").length, 2));
  await open("down", async () => {
    assert.ok(el(".mm-sheet [role=alert]"));
    list = three;
    await press(el("[data-page-again]"));
    assert.equal(el("h1").textContent, "Triage");
  });
  await open(three, async () => {
    const search = el("[data-rt-search]");
    search.value = "zz";
    search.dispatchEvent(new dom.Event("input", { bubbles: true }));
    await settle();
    assert.equal(el(".mm-none").textContent, "No routine by that name.");
  });
});

test("running with the Hive closed is one switch, and where it cannot be the page says so", async () => {
  await open(three, async () => {
    await press(el(".rt-service .kp-switch"));
    assert.deepEqual(sent, [["/api/background-service", { on: true }]]);
    assert.equal(el(".rt-service .kp-switch").getAttribute("aria-checked"), "true");
  });
  await open(three, () => {
    assert.equal(el(".rt-service"), null);
    assert.match(el(".rt-closed").textContent, /only while the Hive is open/);
  }, { service: { supported: false } });
});

test("the classic look keeps its window", () => open(three, async () => {
  wear("classic");
  await settle();
  assert.equal(el(".mm-side"), null);
  assert.ok(el(".pw-list"));
  assert.ok(document.getElementById("routines").classList.contains("pw"));
}));
