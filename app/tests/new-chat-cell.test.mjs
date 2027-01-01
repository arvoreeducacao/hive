import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state } from "./dom.mjs";

const st = await state();
const { askNewChat, drafts, discardDraft } = await app("draft-seat");
await app("cell-beside");

const wear = (on) => document.body.classList.toggle("look-cell", on);

const fresh = () => {
  for (const d of [...drafts.values()]) discardDraft(d);
  askNewChat();
  return [...drafts.values()].at(-1);
};

test("the server button of a new chat takes the click", () => {
  wear(true);
  st.data = { sessions: [], hosts: [], hasServer: true };
  const d = fresh();
  document.body.append(d.e.host);
  const server = d.e.host.querySelector('[data-pick="where"] [data-v="cloud"]');
  assert.equal(server.closest("[data-cell]"), null, "nothing else claims the click");
  server.click();
  assert.equal(d.where, "cloud");
  assert.equal(server.getAttribute("aria-checked"), "true");
  assert.ok(d.e.host.classList.contains("one-server"), "with one server there is nothing left to pick");
  wear(false);
});

test("a new chat in the conversation look opens as a conversation and hides the place", () => {
  wear(true);
  localStorage.setItem("hive.draft", JSON.stringify({ kind: "terminal", where: "local" }));
  const d = fresh();
  assert.equal(d.kind, "structured");
  assert.equal(d.e.host.querySelector(".sv-place").hidden, true);
  wear(false);
  const old = fresh();
  assert.equal(old.kind, "terminal");
  assert.equal(old.e.host.querySelector(".sv-place").hidden, false);
  localStorage.removeItem("hive.draft");
});
