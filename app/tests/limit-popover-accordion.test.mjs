import { test } from "node:test";
import assert from "node:assert/strict";
import { app, state, views } from "./dom.mjs";
import { speak } from "../assets/i18n.mjs";

const st = await state();
await views();
const { $ } = await app("core");
const {
  closeLimPop,
  limPopOpen,
  limPopOpenGroups,
  limPopViewModel,
  openLimPop,
  otherSignedProviders,
  paintLimitChip,
  toggleLimPopGroup
} = await app("limit-chip");
const { closeProviders, providersOnScreen } = await app("providers");

const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.parse("2026-12-03T15:00:00Z");
const at = (ms) => new Date(ms).toISOString();
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise((done) => setTimeout(done, 5)); };
const inPortuguese = (run) => { speak("pt-BR"); try { return run(); } finally { speak("en"); } };

let fetchedUrls = [];
globalThis.fetch = async (url) => {
  fetchedUrls.push(String(url));
  return { ok: true, status: 200, json: async () => ({ accounts: st.limits.accounts, tightest: st.limits.tightest, providers: st.providers }) };
};

function sampleLimits(now = Date.now()) {
  return [
    {
      account: "default",
      provider: "claude",
      signedIn: true,
      label: "Claude",
      color: "#D97757",
      limits: [
        { kind: "session", percent: 86, resets_at: at(now + 2 * HOUR + 41 * MINUTE) },
        { kind: "weekly_all", percent: 8, resets_at: at(now + 4 * DAY + 3 * HOUR) }
      ]
    },
    {
      account: "work-api",
      provider: "claude",
      signedIn: true,
      apiKey: true,
      label: "Claude",
      color: "#D97757",
      limits: [
        { kind: "monthly", percent: 12, resets_at: at(now + 28 * DAY), spentUsd: 21.58, budgetUsd: 180 }
      ]
    },
    {
      account: "personal",
      provider: "claude",
      signedIn: true,
      label: "Claude",
      color: "#D97757",
      limits: [
        { kind: "session", percent: 86, resets_at: at(now + 2 * HOUR + 41 * MINUTE) },
        { kind: "weekly_all", percent: 8, resets_at: at(now + 4 * DAY + 3 * HOUR) }
      ]
    },
    {
      account: "team-api",
      provider: "claude",
      signedIn: true,
      apiKey: true,
      label: "Claude",
      color: "#D97757",
      limits: [
        { kind: "monthly", percent: 21, resets_at: at(now + 28 * DAY), spentUsd: 38.19, budgetUsd: 180 }
      ]
    },
    {
      account: "spare",
      provider: "claude",
      signedIn: true,
      label: "Claude",
      color: "#D97757",
      limits: [
        { kind: "session", percent: 5, resets_at: at(now + 4 * HOUR + 41 * MINUTE) },
        { kind: "weekly_all", percent: 24, resets_at: at(now + 3 * DAY + HOUR) },
        { kind: "weekly_scoped", percent: 0, model: "Fable", resets_at: at(now + 3 * DAY + HOUR) }
      ]
    },
    {
      account: "default",
      provider: "codex",
      signedIn: true,
      label: "Codex",
      color: "#10A37F",
      limits: []
    },
    {
      account: "default",
      provider: "kimi",
      signedIn: true,
      label: "Kimi",
      color: "#2E6FEF",
      limits: [
        { kind: "session", percent: 34, resets_at: at(now + 3 * HOUR) },
        { kind: "weekly_all", percent: 19, resets_at: at(now + 4 * DAY) }
      ]
    },
    {
      account: "default",
      provider: "kiro",
      signedIn: true,
      label: "Kiro",
      color: "#8B5CF6",
      limits: [
        { kind: "monthly", percent: 18, resets_at: at(now + 27 * DAY) }
      ]
    }
  ];
}

function sampleProviders(now = Date.now()) {
  return [
    { id: "claude", label: "Claude", name: "Claude", color: "#D97757", installed: true, enabled: true, accounts: [{ name: "default", loggedIn: true }] },
    { id: "codex", label: "Codex", name: "Codex", color: "#10A37F", installed: true, enabled: true, accounts: [{ name: "default", loggedIn: true }] },
    { id: "kimi", label: "Kimi", name: "Kimi", color: "#2E6FEF", installed: true, enabled: true, accounts: [{ name: "default", loggedIn: true }] },
    { id: "kiro", label: "Kiro", name: "Kiro", color: "#8B5CF6", installed: true, enabled: true, accounts: [{ name: "default", loggedIn: true }] },
    { id: "antigravity", label: "Antigravity", name: "Antigravity", color: "#3D7BF7", installed: true, enabled: true, accounts: [{ name: "default", loggedIn: true }] },
    { id: "gemini", label: "Gemini", name: "Gemini", color: "#4285F4", installed: true, enabled: true, accounts: [{ name: "default", loggedIn: true }] },
    { id: "cursor", label: "Cursor", name: "Cursor", color: "#14B8A6", installed: true, enabled: true, accounts: [{ name: "default", loggedIn: true, spent: { until: now + 2 * HOUR } }] },
    { id: "opencode", label: "OpenCode", name: "OpenCode", color: "#E8A33D", installed: true, enabled: true, accounts: [{ name: "default", loggedIn: true }] }
  ];
}

function resetFixture(now = Date.now()) {
  limPopOpenGroups.clear();
  st.data = { sessions: [], spawning: [], archived: [], pod: { up: false, name: "" } };
  st.limits = { accounts: sampleLimits(now), tightest: "default", seen: now - 2 * MINUTE };
  st.providers = sampleProviders(now);
}

test("multi-provider limits group by provider, keep only the first open by default, and compute compact summaries", () => {
  resetFixture(NOW);
  const pop = limPopViewModel(NOW);
  assert.equal(pop.empty, "");
  assert.equal(pop.age, "2 min ago");
  assert.equal(pop.footSummary, "8 providers · 12 logins");
  assert.deepEqual(pop.groups.map((g) => g.provider), ["claude", "codex", "kimi", "kiro"]);
  assert.deepEqual(pop.groups.map((g) => g.open), [true, false, false, false]);

  const claude = pop.groups[0];
  assert.equal(claude.count, "5 logins");
  assert.equal(claude.summary, "12% – 86%");
  assert.equal(claude.summaryHeat, "hot");
  assert.equal(claude.summaryBar, null);
  assert.equal(claude.rows[0].compact, true);
  assert.match(claude.rows[0].subLine, /^Ahead · 5h resets in 2h 41m/);
  assert.equal(claude.rows[1].apiKey, true);
  assert.equal(claude.rows[1].inlineMeters[0].usd, "$21.58/$180");
  assert.equal(claude.rows[4].subLine, "Fable 0%");

  const codex = pop.groups[1];
  assert.equal(codex.summary, "not answering");
  assert.equal(codex.summaryHeat, "err");
  assert.equal(codex.summaryBar, null);

  const kimi = pop.groups[2];
  assert.equal(kimi.summary, "");
  assert.equal(kimi.summaryBar.k, "5h");
  assert.equal(kimi.summaryBar.pct, "34%");

  const kiro = pop.groups[3];
  assert.equal(kiro.summary, "");
  assert.equal(kiro.summaryBar.k, "mo");
  assert.equal(kiro.summaryBar.pct, "18%");
});

test("otherSignedProviders lists only enabled signed-in providers without usage APIs and tracks cooldown state", () => {
  const providers = sampleProviders(NOW);
  providers.push({
    id: "disabled-one",
    label: "Disabled",
    installed: true,
    enabled: false,
    accounts: [{ name: "default", loggedIn: true }]
  });
  providers.push({
    id: "signed-out-one",
    label: "SignedOut",
    installed: true,
    enabled: true,
    accounts: [{ name: "default", loggedIn: false }]
  });
  st.providers = providers;

  const others = otherSignedProviders(new Set(["claude", "codex", "kimi", "kiro"]), NOW);
  assert.deepEqual(others.map((o) => [o.provider, o.state]), [
    ["antigravity", "ready"],
    ["gemini", "ready"],
    ["cursor", "cool"],
    ["opencode", "ready"]
  ]);
  assert.match(others[2].title, /^Cursor · cooling down until /);
  assert.equal(others[0].title, "Antigravity · ready (no usage API — failover active)");
});

test("accordion headers toggle groups in the DOM and state survives a repaint", async () => {
  resetFixture();
  paintLimitChip();
  openLimPop();
  await settle();

  const headers = [...$("limpop").querySelectorAll(".lp-ghead")];
  assert.equal(headers.length, 4);
  assert.deepEqual(headers.map((h) => h.getAttribute("aria-expanded")), ["true", "false", "false", "false"]);
  assert.equal($("lp-count").textContent, "8 providers · 12 logins");
  assert.equal($("lp-age").textContent, "2 min ago");

  headers[1].click();
  await settle();
  assert.equal(limPopOpenGroups.get("codex"), true);
  assert.equal($("limpop").querySelectorAll(".lp-ghead")[1].getAttribute("aria-expanded"), "true");
  assert.ok($("limpop").querySelector(".lp-status"), "opening Codex reveals the not-answering status box");

  paintLimitChip();
  await settle();
  assert.equal($("limpop").querySelectorAll(".lp-ghead")[1].getAttribute("aria-expanded"), "true");

  fetchedUrls = [];
  $("limpop").querySelector(".lp-retry").click();
  await settle();
  assert.ok(fetchedUrls.includes("/api/limits?force=1"));

  toggleLimPopGroup("claude");
  await settle();
  assert.equal($("limpop").querySelectorAll(".lp-ghead")[0].getAttribute("aria-expanded"), "false");

  closeLimPop();
});

test("non-metered provider pills open the Providers panel on that provider and close the popover", async () => {
  resetFixture();
  paintLimitChip();
  openLimPop();
  await settle();

  const pills = [...$("limpop").querySelectorAll(".lp-opill")];
  assert.equal(pills.length, 4);
  const cursorPill = pills.find((el) => el.textContent.includes("Cursor"));
  assert.ok(cursorPill);
  assert.ok(cursorPill.querySelector(".lp-odot.cool"));

  cursorPill.click();
  await settle();
  assert.equal(limPopOpen(), false);
  assert.equal(providersOnScreen(), true);
  assert.equal(st.providerOpen, "cursor");

  await closeProviders();
});

test("empty popover still hides only when neither metered nor non-metered logins are signed in", () => {
  limPopOpenGroups.clear();
  st.limits = { accounts: [], tightest: "" };
  st.providers = [
    { id: "gemini", label: "Gemini", installed: true, enabled: true, accounts: [{ name: "default", loggedIn: true }] }
  ];
  const withOtherOnly = limPopViewModel(NOW);
  assert.equal(withOtherOnly.empty, "");
  assert.equal(withOtherOnly.groups.length, 0);
  assert.equal(withOtherOnly.others.length, 1);
  assert.equal(withOtherOnly.footSummary, "1 provider · 1 login");

  st.providers = [];
  const trulyEmpty = limPopViewModel(NOW);
  assert.equal(trulyEmpty.empty, "no login is signed in on this machine");
  assert.equal(trulyEmpty.footSummary, "");
});

test("accordion labels translate cleanly to portuguese", () => {
  resetFixture(NOW);
  const pop = inPortuguese(() => limPopViewModel(NOW));
  assert.equal(pop.footSummary, "8 provedores · 12 contas");
  assert.equal(pop.retrySay, "tentar");
  assert.equal(pop.othersHead, "Conectado · sem API de uso");
  assert.equal(pop.othersMeta, "failover ativo");
  assert.equal(pop.groups[0].count, "5 contas");
  assert.match(pop.groups[0].rows[0].subLine, /^Acima · 5h renova em 2h 41m/);
  assert.equal(pop.groups[1].summary, "sem resposta");
  assert.equal(pop.groups[3].summaryBar.k, "mês");
  assert.match(pop.others[2].title, /^Cursor · em pausa até /);
  assert.equal(pop.others[0].title, "Antigravity · pronto (sem API de uso — failover ativo)");
});
