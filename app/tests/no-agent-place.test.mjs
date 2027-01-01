import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { app, state, views } from "./dom.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const st = await state();
await views();
const core = await app("core");
const { render } = await app("arrange");
const routines = await app("routines");

test("the app keeps no door, shortcut or place for the Hive Agent", () => {
  for (const keys of [core.MAC_KEYS, core.CTRL_KEYS]) assert.equal("agent" in keys, false, "the agent still has a shortcut");
  assert.equal(core.ACTION_GROUPS.some(([, , actions]) => actions.includes("agent")), false, "the agent is still listed among the panels");
  assert.ok(core.RETIRED_ACTIONS.includes("agent"), "a key saved for the agent is skipped, not reported");
  st.data = { pod: { up: true, name: "pod" }, sessions: [], archived: [], spawning: [] };
  render();
  assert.equal(document.getElementById("agent-door"), null);
  assert.equal(document.getElementById("agent-room"), null);
  assert.equal(read("app.html").includes("hive-agent.css"), false);
  for (const gone of ["src/app/hive-agent.js", "src/app/agent-panel.js", "src/app/agent-space.js", "src/app/agent-topics.js", "src/panels/hive-agent.jsx", "assets/hive-agent.css"]) {
    assert.equal(existsSync(new URL(`../${gone}`, import.meta.url)), false, `${gone} is back`);
  }
});

test("the Routines window does not know the agent either", () => {
  const win = routines.routinesWindowModel();
  for (const key of ["agent", "agentRow", "rules"]) assert.equal(key in win, false, `${key} left in the Routines window`);
});
