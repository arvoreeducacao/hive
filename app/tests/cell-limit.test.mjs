import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { getStructured } = await app("chat-stretches");
const { svEvent } = await app("chat-and-panes");
const { fillLimitCard, goesOutSays, leftSays, limitCardHtml, limitFace } = await app("cell-limit");
const { limitBanner } = await app("composer-limit");

const HOUR = 3_600_000;
const NOON = new Date(2026, 11, 29, 12, 0, 0).getTime();

afterEach(() => {
  document.body.classList.remove("look-cell");
  st.providers = [];
});

function cardOf(face, more) {
  const box = document.createElement("div");
  box.innerHTML = limitCardHtml(face, more);
  return box.firstElementChild;
}

const textOf = (card, name) => card.querySelector(name).textContent;

test("the drawer leads with the hour and counts down to it", () => {
  const face = limitFace({ back: NOON + 72 * 60_000, from: NOON - HOUR, armed: true }, NOON);
  assert.deepEqual([face.title, face.left, face.why, face.armed], ["Back at 13:12", "in 1 h 12 min", "No account has room left.", true]);
  assert.equal(limitFace({ back: NOON + 21 * HOUR }, NOON).title, "Back tomorrow at 09:00");
  assert.equal(limitFace({ back: NOON + HOUR }, NOON).why, "No account has room left. After that, send a message.");
  assert.deepEqual([20_000, 59 * 60_000, HOUR, 26 * HOUR, 72 * HOUR, 0].map(leftSays), ["in 1 min", "in 59 min", "in 1 h", "in 26 h", "in 3 days", "any moment now"]);
  assert.equal(goesOutSays(NOON + 2 * HOUR, NOON), "Your message goes out at 14:00");
});

test("the bar fills from when the chat hit the limit, and is not there without that start", () => {
  assert.equal(limitFace({ back: NOON + 3 * HOUR, from: NOON - HOUR }, NOON).full, "25.0%");
  assert.equal(limitFace({ back: NOON + HOUR }, NOON).full, "");
  assert.equal(cardOf(limitFace({ back: NOON + HOUR }, NOON)).querySelector(".cp-limit-bar").hidden, true);
});

test("each account says its own hour, and only the ones out of room are there", () => {
  const spent = (until, why = "spent") => ({ until, why });
  const accounts = [
    { name: "acc-2", label: "Work", loggedIn: true, spent: spent(NOON + 4.5 * HOUR) },
    { name: "acc-1", label: "Personal", loggedIn: true, spent: spent(NOON + 2 * HOUR) },
    { name: "acc-3", label: "Spare", loggedIn: true, spent: spent(NOON + 21 * HOUR) },
    { name: "acc-4", label: "Gone", loggedIn: false, spent: spent(NOON + HOUR) },
    { name: "acc-5", label: "Resting", loggedIn: true, paused: true, spent: spent(NOON + HOUR) },
    { name: "acc-6", label: "Signed out", loggedIn: true, spent: spent(NOON + HOUR, "login") }
  ];
  assert.deepEqual(limitFace({ back: NOON + 2 * HOUR, accounts }, NOON).accounts, [{ name: "Personal", when: "14:00" }, { name: "Work", when: "16:30" }, { name: "Spare", when: "tomorrow, 09:00" }]);
  assert.deepEqual(limitFace({ back: NOON + 2 * HOUR, accounts: accounts.slice(1, 2) }, NOON).accounts, [], "one account only says again what the title says");
});

test("the minute moves inside the same card, so the switch keeps the keyboard", () => {
  const at = (now, armed = true) => limitFace({ back: NOON + HOUR, from: NOON - HOUR, armed }, now);
  const card = cardOf(at(NOON));
  document.body.append(card);
  const turn = card.querySelector(".cp-limit-turn");
  turn.focus();
  fillLimitCard(card, at(NOON + 30 * 60_000, false));
  assert.equal(document.activeElement, turn);
  assert.equal(turn.getAttribute("aria-checked"), "false");
  assert.equal(textOf(card, ".cp-limit-left"), "in 30 min");
  assert.match(textOf(card, ".cp-limit-why"), /After that, send a message/);
  assert.equal(card.querySelector(".cp-limit-bar").style.getPropertyValue("--full"), "75.0%");
  card.remove();
});

function seat(where = "local") {
  const name = `drawer-${Math.random().toString(36).slice(2, 7)}`;
  st.data = { sessions: [{ name, where, state: "idle" }], spawning: [] };
  const e = getStructured({ name, where });
  document.body.append(e.host);
  return e;
}

test("the start of the bar is the hour of the event, and the same limit told twice keeps it", () => {
  document.body.classList.add("look-cell");
  const e = seat();
  const until = new Date(Date.now() + HOUR).toISOString();
  const first = Date.now() - HOUR;
  const spent = (ts, more = {}) => svEvent(e, { type: "driver", subtype: "every_account_spent", why: "spent", until, ts: new Date(ts).toISOString(), ...more });
  spent(first);
  assert.equal(e.limitFrom, first);
  spent(first + 60_000);
  assert.equal(e.limitFrom, first);
  spent(first + 120_000, { until: new Date(Date.now() + 2 * HOUR).toISOString() });
  assert.equal(e.limitFrom, first + 120_000);
  assert.match(limitBanner(e), /cp-limit-bar/);
});

test("a chat that runs somewhere else offers nothing that only works here", () => {
  document.body.classList.add("look-cell");
  const e = seat("cloud");
  svEvent(e, { type: "driver", subtype: "every_account_spent", why: "spent", until: new Date(Date.now() + HOUR).toISOString() });
  const box = document.createElement("div");
  box.innerHTML = limitBanner(e);
  assert.ok(box.querySelector(".cp-limit-turn"));
  assert.equal(box.querySelector('[data-act="limit-snooze"]'), null);
});
