import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, until } from "./dom.mjs";

const realFetch = globalThis.fetch;
const st = await state();
const { $ } = await app("core");
const { faceOf, hidePeek, statusSaid } = await app("chat-peek");

const now = Date.now();
const seat = (over = {}) => ({ name: "flights", title: "January flights", where: "local", state: "done", ...over });
const said = [{ by: "person", text: "Only the ones before 9", pictures: 0, at: now - 600000 }, { by: "chat", text: "Found three.", at: now - 300000 }];
const texts = (face, what) => [...face.querySelectorAll(what)].map((one) => one.textContent);

function row(name) {
  const el = document.createElement("div");
  el.className = "item";
  el.dataset.name = name;
  $("rail-sessions").append(el);
  return el;
}

const rest = (el) => el.dispatchEvent(Object.assign(new dom.Event("pointerover", { bubbles: true }), { pointerType: "mouse", buttons: 0 }));

before(() => document.body.classList.add("look-cell"));

afterEach(() => {
  hidePeek();
  globalThis.fetch = realFetch;
  for (const el of document.querySelectorAll("#rail-sessions .item")) el.remove();
});

after(() => document.body.classList.remove("look-cell"));

test("the line on top says how the chat stands and since when", () => {
  assert.equal(statusSaid(seat({ state: "needs" }), said, now), "Waiting for you · 5m");
  assert.equal(statusSaid(seat({ state: "answered" }), said, now), "New reply · 5m");
  assert.equal(statusSaid(seat(), [], now), "Nothing here yet");
  assert.match(statusSaid(seat({ parked: { until: now + 60000, task: "Call" } }), said, now), /^Parked until /);
});

test("the face shows both sides, and pictures with no words are counted", () => {
  const face = faceOf(seat(), said, { now });
  assert.equal(face.querySelector("h4").textContent, "January flights");
  assert.deepEqual([texts(face, ".cp-me"), texts(face, ".cp-it")], [["Only the ones before 9"], ["Found three."]]);
  assert.deepEqual(texts(faceOf(seat(), [{ by: "person", text: "", pictures: 2, at: now }], { now }), ".cp-me"), ["2 images"]);
  assert.ok(faceOf(seat({ state: "working" }), said, { now }).querySelector(".cp-typing"));
});

test("a parked chat shows what it will do, and the chat already on the screen only its name", () => {
  const parked = faceOf(seat({ parked: { until: now + 60000, task: "Call the clinic" } }), said, { now });
  assert.deepEqual(texts(parked, "p"), ["Call the clinic"]);
  const waits = faceOf(seat({ parked: { until: now + 60000, task: "Book it", reply: ["Clara", "#fair"] } }), said, { now });
  assert.equal(waits.querySelector(".cp-is").textContent, "Waiting for Clara, #fair");
  assert.match(waits.querySelector(".cp-plan small").textContent, /^If nobody answers, it comes back /);
  assert.deepEqual(texts(faceOf(seat(), said, { brief: true, now }), "p"), []);
});

test("resting on a chat opens the peek, and a key puts it away", async () => {
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    return { ok: true, status: 200, json: async () => ({ said }), text: async () => JSON.stringify({ said }) };
  };
  st.data = { ...st.data, sessions: [seat()] };
  const el = row("flights");
  rest(el);
  const peek = () => $("chat-peek");
  await until(() => peek()?.classList.contains("open") && peek().querySelector(".cp-it:not(.cp-wait)"));
  assert.deepEqual(texts(peek(), ".cp-face.on .cp-it"), ["Found three."]);
  assert.equal(el.getAttribute("aria-describedby"), "chat-peek");
  assert.ok(asked.some((url) => url.includes("/api/seat/glance?name=flights&where=local")));
  document.dispatchEvent(new dom.KeyboardEvent("keydown", { key: "a", bubbles: true }));
  assert.equal(peek().classList.contains("open"), false);
  assert.equal(el.hasAttribute("aria-describedby"), false);
});
