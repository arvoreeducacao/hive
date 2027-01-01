import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { getStructured } = await app("chat-stretches");
const { svEvent } = await app("chat-and-panes");
const { svConvFlushAll } = await app("conversation-model");
const { troubleAct, troubleHtml } = await app("cell-trouble");

const OVERLOADED = 'API Error: 529 {"type":"error","error":{"type":"overloaded_error"}}';

afterEach(() => document.body.classList.remove("look-cell"));

function seat({ cell = true } = {}) {
  if (cell) document.body.classList.add("look-cell");
  const name = `stopped-${Math.random().toString(36).slice(2, 7)}`;
  st.data = { sessions: [{ name, where: "local", state: "idle" }], spawning: [] };
  const e = getStructured({ name, where: "local" });
  document.body.append(e.host);
  return e;
}

const said = (e, text) => svEvent(e, { type: "assistant", message: { content: [{ type: "text", text }] } });
const ended = (e, result, more = {}) => svEvent(e, { type: "result", is_error: true, result, ...more });
const asked = (e, text) => svEvent(e, { type: "user", subtype: "say", message: { content: [{ type: "text", text }] } });
const shown = (e) => (svConvFlushAll(), [...e.scroll.querySelectorAll(".cell-trouble")]);
const prose = (e) => (svConvFlushAll(), [...e.scroll.querySelectorAll(".sv-msg")].map((el) => el.textContent.trim()));

function worked(e, id) {
  svEvent(e, { type: "assistant", message: { content: [{ type: "tool_use", id, name: "Read", input: { file_path: "/menu.md" } }] } });
  svEvent(e, { type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content: "eggs" }] } });
}

let tools = 0;

function broke(e, error = OVERLOADED) {
  asked(e, "plan the week");
  said(e, "Monday is done.");
  worked(e, `read-${++tools}`);
  said(e, error);
  ended(e, error);
}

test("an answer that stopped says why in common words, once, and offers to go on", () => {
  const e = seat();
  broke(e);
  const [block] = shown(e);
  assert.equal(block.querySelector(".trb-title").textContent, "The answer stopped midway");
  assert.equal(block.querySelector(".trb-why").textContent, "The model has too many requests now.");
  assert.deepEqual(prose(e), ["Monday is done."], "the raw error is behind the button, not in the conversation");
  const sent = [];
  e.type = (text) => sent.push(text);
  block.querySelector(".cell-bt.main").click();
  assert.deepEqual(sent, ["Go on from where you stopped"]);
  const see = block.querySelector(".trb-see");
  assert.equal(block.querySelector(".trb-raw"), null);
  see.click();
  assert.equal(see.getAttribute("aria-expanded"), "true");
  assert.equal(block.querySelector(".trb-raw pre").textContent, OVERLOADED);
});

test("only the last stop can go on, and the earlier ones stay as a line", () => {
  const e = seat();
  broke(e);
  broke(e, "exited with code 3");
  const blocks = shown(e);
  assert.deepEqual(blocks.map((one) => one.classList.contains("past")), [true, false]);
  assert.deepEqual(blocks.map((one) => !!one.querySelector(".cell-bt.main")), [false, true]);
  assert.equal(blocks[1].querySelector(".trb-why").textContent, "Something went wrong on the way.");
});

test("a turn another account or a fresh login takes over did not stop", () => {
  for (const subtype of ["account_took_over", "login_reread", "every_account_spent"]) {
    const e = seat();
    broke(e, "API Error: 401 authentication_error");
    assert.equal(shown(e).length, 1);
    svEvent(e, { type: "driver", subtype, account: "work", from: "home", why: "login" });
    assert.equal(shown(e).length, 0, subtype);
  }
});

test("a limit and a stop the person asked for are not a stop midway", () => {
  const e = seat();
  broke(e, "You've hit your session limit · resets 3pm");
  asked(e, "again");
  ended(e, "", {});
  asked(e, "once more");
  svEvent(e, { type: "result", subtype: "interrupted", is_error: false, result: "stopped" });
  assert.equal(shown(e).length, 0);
});

test("the other looks keep the words of the error in the conversation", () => {
  const e = seat({ cell: false });
  broke(e);
  assert.equal(shown(e).length, 0);
  assert.ok(prose(e).some((text) => text.includes("529")));
});

test("the error of a chat that did not open unfolds in place, and its text is never markup", () => {
  const box = document.createElement("div");
  box.innerHTML = troubleHtml({ title: "The chat did not open", text: "Kept.", raw: "<b>no room</b>", acts: [["again", "Try again", true], ["edit", "Edit"]] });
  document.body.append(box);
  const heard = [];
  box.addEventListener("click", (ev) => heard.push(troubleAct(ev)));
  const see = box.querySelector('[data-trouble="see"]');
  const raw = box.querySelector(".trb-raw");
  assert.equal(raw.hidden, true);
  see.click();
  assert.deepEqual([raw.hidden, see.getAttribute("aria-expanded"), see.textContent.trim(), raw.querySelector("pre").textContent], [false, "true", "Hide the error", "<b>no room</b>"]);
  box.querySelector('[data-trouble="again"]').click();
  box.querySelector('[data-trouble="edit"]').click();
  assert.deepEqual(heard, ["", "again", "edit"]);
  assert.doesNotMatch(troubleHtml({ title: "a", text: "b" }), /data-trouble="see"/, "with nothing more to tell there is no button for it");
  box.remove();
});
