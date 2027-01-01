import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";
import { providerReadiness } from "../lib/providers.mjs";

const st = await state();
await views();
const {
  accountDisplayName,
  loginForNewChat,
  paintProviders,
  providersViewModel,
  toggleAddPanel,
} = await app("providers");

const renewsAt = new Date(2027, 0, 1).getTime();

function sampleClaude(overrides = {}) {
  return {
    id: "claude",
    label: "Claude",
    name: "Claude",
    color: "#D97757",
    version: "2.1.336",
    enabled: true,
    installed: true,
    ready: true,
    why: "",
    home: "/Users/dev/.claude",
    canLogout: true,
    order: ["rute-oficial", "default", "jzin", "acme-api", "gina"],
    accounts: [
      { name: "default", label: "rute-pro", loggedIn: true, email: "rute@example.dev", tier: "pro" },
      { name: "rute-oficial", loggedIn: true, email: "rute@example.dev", tier: "ultra" },
      { name: "jzin", loggedIn: true, email: "jonas@example.dev", tier: "team", spent: { until: Date.now() + 3600000, why: "spent" } },
      { name: "acme-api", loggedIn: true, apiKey: true, tier: "api key", email: "", spentUsd: 25.89, budgetUsd: 180, renewsOn: 1, renewsAt },
      { name: "gina", loggedIn: true, email: "gina@example.dev", tier: "pro" },
    ],
    ...overrides,
  };
}

function paintClaude(overrides = {}) {
  st.providersTrouble = "";
  st.providerMenu = "";
  st.providerDrawer = null;
  st.providerAddOpen = false;
  st.providerAddMode = "oauth";
  st.providerToast = "";
  st.limits = {
    accounts: [
      { provider: "claude", account: "rute-oficial", limits: [{ kind: "session", percent: 28 }, { kind: "weekly_all", percent: 14 }] },
      { provider: "claude", account: "default", limits: [{ kind: "session", percent: 12 }, { kind: "weekly_all", percent: 8 }] },
    ],
    tightest: "",
  };
  st.providers = [sampleClaude(overrides)];
  st.providerOpen = "claude";
  st.providerTab = "accounts";
  document.getElementById("providers").hidden = false;
  paintProviders();
  return providersViewModel();
}

test("multi-account header summarizes the active pool and ordered default instead of default CLI account", () => {
  const vm = paintClaude();
  assert.equal(vm.detail.who, "5 accounts · 4 available · default: rute-oficial (ultra)");
  assert.equal(vm.detail.tone, "ok");
  assert.equal(vm.rows[0].status, "5 logins · ultra");
});

test("CLI account shows custom label or CLI login fallback with CLI badge and home path, plus switch and sign-out actions", () => {
  assert.equal(accountDisplayName({ name: "default", label: "" }), "CLI login");
  assert.equal(accountDisplayName({ name: "default", label: "rute-pro" }), "rute-pro");

  const vm = paintClaude();
  const cliRow = vm.detail.accounts.rows.find((r) => r.name === "default");
  assert.equal(cliRow.displayName, "rute-pro");
  assert.equal(cliRow.rank, 2);
  assert.equal(cliRow.cliBadgeSay, "CLI");
  assert.match(cliRow.meta, /~\/\.claude/);
  assert.equal(cliRow.canSwitch, true);
  assert.equal(cliRow.canSignOut, true);
  assert.equal(cliRow.canRemove, false);

  const rowEl = document.querySelector('#providers .pv-acc[data-pv-account="default"]');
  assert.ok(rowEl.querySelector('[data-pv-switch="default"]'), "CLI row offers Switch account");
  assert.match(rowEl.querySelector(".wt-badge.cli").textContent, /^CLI$/);
});

test("plan accounts display live usage meters and API keys expose inline Edit limit action", () => {
  const vm = paintClaude();
  const firstRow = vm.detail.accounts.rows[0];
  assert.equal(firstRow.isPrimary, true);
  assert.equal(firstRow.meter.kind, "plan");
  assert.equal(firstRow.meter.pct, 28);
  assert.equal(firstRow.meter.text, "Session 28% · week 14%");

  const apiRowEl = document.querySelector('#providers .pv-acc[data-pv-account="acme-api"]');
  assert.ok(apiRowEl.querySelector('[data-pv-edit-api="acme-api"]'), "API key row offers inline Edit limit");

  apiRowEl.querySelector('[data-pv-edit-api="acme-api"]').click();
  assert.ok(document.querySelector('[data-pv-api-form="acme-api"]'), "Edit limit opens inline form inside the row");
});

test("paused accounts are skipped by client selection and readiness reports when every account is paused", () => {
  paintClaude({
    order: ["default", "rute-oficial"],
    accounts: [
      { name: "default", label: "cli-main", loggedIn: true, paused: true, email: "a@example.dev", tier: "pro" },
      { name: "rute-oficial", loggedIn: true, email: "b@example.dev", tier: "ultra" },
    ],
  });
  assert.equal(loginForNewChat("claude"), "rute-oficial");

  const allPaused = providerReadiness({
    enabled: true,
    installed: true,
    label: "Claude",
    accounts: [{ name: "default", loggedIn: true, paused: true }],
  });
  assert.equal(allPaused.ready, false);
  assert.match(allPaused.why, /paused/);
});

test("add account panel stays collapsed by default and opens with OAuth and API key tabs on demand", () => {
  paintClaude();
  const box = document.querySelector("#pv-add .pv-add-box");
  assert.equal(box.hidden, true);

  toggleAddPanel(true, "api");
  const openBox = document.querySelector("#pv-add .pv-add-box");
  assert.equal(openBox.hidden, false);
  assert.equal(document.getElementById("pv-api-pane").hidden, false);
  assert.equal(document.getElementById("pv-oauth-pane").hidden, true);
});
