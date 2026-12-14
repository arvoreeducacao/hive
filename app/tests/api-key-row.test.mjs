import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { apiKeySay, apiKeyRoomSay, paintProviders } = await app("providers");

const renewsAt = new Date(2027, 0, 1).getTime();

function paint(id, accounts) {
  st.providersTrouble = "";
  st.providers = [{ id, label: id, name: id, color: "#D97757", version: "2.0", enabled: true, installed: true, ready: true, why: "", order: [], accounts }];
  st.providerOpen = id;
  st.providerTab = "accounts";
  document.getElementById("providers").hidden = false;
  paintProviders();
}

test("a key says what it spent this month against its limit and when it renews", () => {
  const said = apiKeySay({ spentUsd: 12.3, budgetUsd: 180, renewsAt });
  assert.match(said, /API key · \$12\.30 of \$180\.00 this month · renews /);
  assert.equal(apiKeyRoomSay({ spentUsd: 12.3, budgetUsd: 180, renewsAt }), "");
  assert.match(apiKeyRoomSay({ spentUsd: 180, budgetUsd: 180, renewsAt }), /monthly limit reached, back on /);
  assert.match(apiKeyRoomSay({ spentUsd: 179, budgetUsd: 180, renewsAt, dry: true }), /monthly limit reached, back on /);
});

test("the key's row shows its spend in place of who is signed in", () => {
  paint("claude", [{ name: "default", loggedIn: true, email: "ada@example.dev", tier: "ultra" }, { name: "credits", loggedIn: true, apiKey: true, tier: "api key", email: "", spentUsd: 180, budgetUsd: 180, renewsAt }]);
  const row = document.querySelector('#providers .pv-acc[data-pv-account="credits"]');
  assert.match(row.textContent, /\$180\.00 of \$180\.00/);
  assert.match(row.querySelector("small.out").textContent, /monthly limit reached/);
});

test("only Claude offers a field for an API key", async () => {
  paint("claude", [{ name: "default", loggedIn: true }]);
  await new Promise((done) => setTimeout(done, 0));
  assert.ok(document.getElementById("pv-key"), "Claude takes a key");
  assert.equal(document.getElementById("pv-key").type, "password");
  paint("codex", [{ name: "default", loggedIn: true }]);
  await new Promise((done) => setTimeout(done, 0));
  assert.equal(document.getElementById("pv-key"), null);
});
