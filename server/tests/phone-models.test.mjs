import { test } from "node:test";
import assert from "node:assert/strict";

import { catalogIn, isAsleep, modelRow, modelsFrom } from "../phone/models.mjs";
import { answerWhileAsleep } from "../engine/seat-memory.mjs";

const MODELS = [
  { value: "default", resolved: "claude-opus-5", isDefault: true },
  { value: "opus", resolved: "claude-opus-5", isDefault: false },
  { value: "haiku", resolved: "claude-haiku-4-5", isDefault: false }
];

test("the model a chat says it runs finds its row by the name of the row or by the model behind it", () => {
  assert.equal(modelRow(MODELS, "haiku").value, "haiku");
  assert.equal(modelRow(MODELS, "claude-haiku-4-5").value, "haiku");
  assert.equal(modelRow(MODELS, "claude-opus-5").value, "opus", "the row with a name of its own comes before the default of the account");
  assert.equal(modelRow([MODELS[0]], "claude-opus-5").value, "default");
  assert.equal(modelRow(MODELS, "").value, "default");
  const wide = [MODELS[0], { value: "opus[1m]", resolved: "claude-opus-5[1m]", isDefault: false }, { value: "gpt-6[fast]", isDefault: false }];
  assert.equal(modelRow(wide, "claude-opus-5[1m]").value, "opus[1m]");
  assert.equal(modelRow([wide[1]], "claude-opus-5").value, "opus[1m]", "a session may leave the variant of the model out");
  assert.equal(modelRow(wide, "gpt-6").value, "gpt-6[fast]");
  assert.equal(modelRow(MODELS, "gone"), null);
  assert.equal(modelRow([], ""), null);
});

test("the phone knows the answer of a chat that sleeps from any other refusal", () => {
  const said = answerWhileAsleep({ type: "control", op: "catalog" }, new Map());
  assert.equal(isAsleep(new Error(said.error)), true);
  assert.equal(isAsleep(new Error("the chat did not answer in time")), false);
});

test("the list opens whether the computer already takes the answer of the chat out of its wrapper or not", () => {
  const current = { model: "claude-haiku-4-5", effort: "low" };
  const fresh = { models: [{ value: "haiku", label: "Haiku", efforts: ["low"] }], current, agent: "claude" };
  const wrapped = { data: { models: [{ value: "haiku", label: "Haiku", efforts: [{ value: "low", label: "low" }] }, { value: "next", label: "Next", needsVersion: "9.0.0" }], current, agent: "claude" } };
  assert.deepEqual(catalogIn(fresh), fresh);
  assert.deepEqual(catalogIn(wrapped), fresh);
  assert.deepEqual(catalogIn({ error: "the reply was too big to carry" }), { models: [], current: {}, agent: "" });
});

test("the list of the computer serves the chat, by the agent the chat runs", () => {
  const said = { defaultAgent: "claude", models: { claude: MODELS, codex: [{ value: "gpt-6", efforts: [{ value: "low" }] }], grok: [] } };
  assert.deepEqual(modelsFrom(said).models.map((one) => one.value), ["default", "opus", "haiku"]);
  assert.deepEqual(modelsFrom(said, "codex"), { models: [{ value: "gpt-6", efforts: ["low"] }], current: {}, agent: "codex" });
  assert.equal(modelsFrom(said, "grok"), null, "with nothing to show, the chat is asked");
  assert.equal(modelsFrom(null), null);
});
