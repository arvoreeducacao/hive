import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";

const st = await state();
await views();
const { paintProviders, providersViewModel, accountDisplayName } = await app("providers");
const { readKey, suggestedName, sureOf, tightestOf, useOf, whenSay } = await app("accounts-place");
await app("cell");
const { settingsGuest } = await app("settings-frame");

const HOUR = 3600000;
const now = new Date(2027, 0, 12, 10, 0).getTime();
const host = document.getElementById("providers");

const provider = (id, more = {}) => ({
  id, label: id, name: id, color: "#D97757", enabled: true, installed: false, version: "", home: `/Users/dev/.${id}`, canLogout: true, installCommand: `npm i -g ${id}`,
  accountsRoot: `/Users/dev/.hive/providers/${id}/accounts`, accounts: [], order: [], env: {}, args: [], ...more
});

const account = (name, more = {}) => ({ name, loggedIn: true, email: `${name}@example.dev`, tier: "max", ...more });

function paint(providers, more = {}) {
  Object.assign(st, { providersTrouble: "", providerMenu: "", providerDrawer: null, providerAddOpen: false, providerAddMode: "oauth", providerToast: "", providerLogin: null, accountsView: "", accountsMore: false, limits: { accounts: [] }, providers, providerOpen: providers[0]?.id || "", ...more });
  host.hidden = false;
  paintProviders();
  return providersViewModel().place;
}

const two = () => provider("claude", { name: "Claude", installed: true, order: ["default", "spare"], accounts: [account("default"), account("spare", { label: "Spare" })] });

before(() => { document.body.classList.add("look-cell"); });

after(() => { document.body.classList.remove("look-cell"); host.hidden = true; });

test("the classic look keeps its own model and its own name for the terminal account", () => {
  document.body.classList.remove("look-cell");
  st.providers = [two()];
  assert.equal(providersViewModel().place, undefined);
  assert.equal(accountDisplayName({ name: "default" }), "CLI login");
  document.body.classList.add("look-cell");
  assert.equal(accountDisplayName({ name: "default" }), "Terminal account");
});

test("every installed provider shows its accounts at once and says which one is in use", () => {
  const place = paint([two(), provider("codex", { installed: true, accounts: [account("default")] })]);
  assert.deepEqual(place.groups.map((one) => [one.id, one.rows.length]), [["claude", 2], ["codex", 1]]);
  assert.deepEqual(place.groups[0].rows.map((one) => one.inUse), ["In use", ""]);
  assert.equal(place.groups[1].rows[0].inUse, "", "one account alone needs no tag");
  assert.equal(host.querySelectorAll("[data-ac-row]").length, 3);
});

test("a provider that is not installed is one name inside a single folded line", () => {
  const place = paint([two(), provider("kimi"), provider("kiro"), provider("codex"), provider("gemini")]);
  assert.equal(place.groups.length, 1);
  assert.equal(place.others.open, false);
  assert.equal(place.others.names, "kimi, kiro, codex and 1 more");
  assert.equal(host.querySelectorAll(".ac-installs li").length, 0);
  host.querySelector(".ac-fold").click();
  assert.equal(host.querySelectorAll(".ac-installs li").length, 4);
});

test("a computer with nothing installed goes straight to what can be installed", () => {
  const place = paint([provider("claude"), provider("codex")]);
  assert.match(place.none, /Install one to start/);
  assert.equal(host.querySelector(".ac-fold"), null);
  assert.equal(host.querySelectorAll(".ac-installs li").length, 2);
});

test("waiting shows the shape of the accounts, and a failure says so with a way to try again", () => {
  paint([]);
  assert.ok(host.querySelector(".kp-wait .ac-row .kp-sk"));
  paint([], { providersTrouble: "fetch failed" });
  assert.equal(host.querySelector(".kp-wait"), null);
  assert.equal(host.querySelector("[role=alert]").textContent, "Could not read the accounts of this computer");
});

test("the room of an account is its fullest limit, in words", () => {
  st.limits = { accounts: [{ provider: "claude", account: "a", limits: [{ kind: "session", percent: 12, resets_at: new Date(now + HOUR / 2).toISOString() }, { kind: "weekly_all", percent: 64, resets_at: new Date(now + 26 * HOUR).toISOString() }] }] };
  assert.equal(useOf("claude", account("a"), now).say, "64% of the week used, renews tomorrow");
  assert.equal(useOf("claude", account("a"), now).short, "64% of the week used");
  assert.equal(useOf("claude", account("nobody"), now), null);
  assert.equal(useOf("claude", account("a", { paused: true }), now).say, "Paused");
  const spent = useOf("claude", account("a", { spent: { until: now + HOUR / 2, why: "spent" } }), now);
  assert.deepEqual([spent.say, spent.tone, spent.pct], ["Full, back in 30 min", "full", 100]);
  const key = useOf("claude", account("a", { apiKey: true, spentUsd: 45, budgetUsd: 180 }), now);
  assert.deepEqual([key.pct, key.tone], [25, ""]);
  assert.equal(tightestOf([]), null);
  assert.equal(whenSay(now - 1, now), "");
});

test("the menu of an account holds what the row does not show", () => {
  paint([two()]);
  host.querySelector('[data-pv-menu="spare"]').click();
  const items = [...document.querySelectorAll(".md-ctx [role=menuitem]")].map((one) => one.textContent);
  assert.deepEqual(items, ["Use this one", "Rename", "Sign in again", "Pause", "Remove"]);
});

test("renaming opens in the row and leaves the others alone", () => {
  paint([two()], { providerDrawer: { provider: "claude", name: "spare", kind: "rename" } });
  assert.equal(host.querySelectorAll("[data-pv-rename-form]").length, 1);
  assert.equal(host.querySelector("[data-pv-rename-input]").value, "Spare");
});

test("a new account comes with a free name already written", () => {
  assert.equal(suggestedName([{ name: "default" }]), "account-2");
  assert.equal(suggestedName([{ name: "default" }, { name: "account-3" }]), "account-4");
});

test("the question before removing names the account as the person sees it", () => {
  assert.deepEqual(sureOf("remove", { name: "Spare" }).map(String), ["Remove Spare?", "The chats open on it keep working until you close them.", "Remove"]);
});

test("the page keeps the settings menu around it", () => {
  paint([two()]);
  assert.equal(settingsGuest(), "providers");
  document.body.classList.remove("look-cell");
  assert.equal(settingsGuest(), "");
  document.body.classList.add("look-cell");
});

test("the key field says whose key was pasted, and says nothing about anything else", async () => {
  paint([two()], { providerAddOpen: true, providerAddMode: "api" });
  const field = host.querySelector("#pv-key");
  const read = host.querySelector("#pv-key-read");
  assert.equal(read.textContent, "");
  for (const [typed, said] of [["vck_abc", "Vercel AI Gateway key"], ["sk-ant-abc", "Anthropic key"], ["hello", ""]]) {
    field.value = typed;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    assert.equal(read.textContent, said);
  }
  assert.equal(readKey("  vck_abc"), "Vercel AI Gateway key");
});

test("an account paid through the gateway says so, with the cents of what it spent", () => {
  const key = (apiVia) => account("credits", { email: "", tier: "api key", apiKey: true, apiVia, spentUsd: 38.4, budgetUsd: 300 });
  const said = (apiVia) => paint([provider("claude", { name: "Claude", installed: true, accounts: [account("default"), key(apiVia)] })]).groups[0].rows.find((one) => one.name === "credits");
  assert.equal(said("vercel").said, "Paid through the Vercel AI Gateway");
  assert.equal(said("anthropic").said, "Paid with an API key");
  assert.equal(said("vercel").use.short, "$38.40 of $300");
});
