import { test } from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, views } from "./dom.mjs";
import { speak } from "../assets/i18n.mjs";

const st = await state();
await views();
const { $ } = await app("core");
const { costViewModel, dollars, machineRowsModel, paintUsage, usageListModel } = await app("usage");

const inPortuguese = (run) => { speak("pt-BR"); try { return run(); } finally { speak("en"); } };

const spend = (usd, more = {}) => ({ input: 0, output: 0, cache_read: 0, cache_write: 0, usd, saved_usd: 0, ...more });

function dateBack(days) {
  const d = new Date("2026-11-30T12:00:00");
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function costFixture() {
  const days = Array.from({ length: 90 }, (_, at) => ({ date: dateBack(89 - at), models: {} }));
  days[89].models = {
    "Opus 5.5": spend(10, { input: 100, output: 50, cache_read: 800, cache_write: 50, saved_usd: 3 }),
    "Sonnet 4.6": spend(4, { input: 100 }),
    "Opus 4.5": spend(3, { input: 100 }),
    "Haiku 4.5": spend(2, { input: 100 }),
    "gpt-5.1-codex": spend(1, { input: 100 })
  };
  days[69].models = { "Sonnet 4.6": spend(5, { input: 1000 }) };
  days[29].models = { "Opus 4.5": spend(20, { input: 1000 }) };
  const hours = Array.from({ length: 24 }, (_, at) => ({ at: new Date(Date.UTC(2026, 10, 30, at)).toISOString(), models: {} }));
  hours[23].models = { "Opus 5.5": spend(1.5, { input: 10, cache_read: 30 }) };
  return {
    periods: [
      { key: "24h", hours: 24, conversations: 1 },
      { key: "7d", days: 7, conversations: 4 },
      { key: "30d", days: 30, conversations: 9 },
      { key: "90d", days: 90, conversations: 12 }
    ],
    days,
    hours,
    since: dateBack(60),
    unpriced: [{ name: "kimi-code/k3", as: "Sonnet 5.5" }]
  };
}

function usageFixture(cost) {
  return {
    person: "me", machine: "box",
    window: { from: "2026-11-01", to: "2026-11-30", calendar_days: 30 },
    totals: { sessions_with_activity: 3, active_hours: 2, active_days: 2, current_streak_days: 1, longest_streak_days: 2, top_model: "claude-opus-5-5", tokens: { total: 10 }, subagents_spawned: 0, prs_touched: 0, interruptions: 0, automation: { runs: 0, tokens: { total: 0 } } },
    concurrency: { peak: 2, at: "2026-11-30T12:00:00Z", mean_when_active: 1.2, minutes_with_2_plus: 5, active_minutes: 60, distribution: { 1: 55, 2: 5 } },
    hour_of_day: Array.from({ length: 24 }, (_, hour) => ({ hour_utc: hour, active_minutes: hour === 12 ? 60 : 0, mean_concurrency: hour === 12 ? 1.2 : 0 })),
    heatmap: [{ date: "2026-11-30", active_minutes: 60, sessions: 3, peak_concurrency: 2, mean_concurrency: 1.2, estimated_tokens: 10 }],
    limits_insights: null,
    cost
  };
}

const tileOf = (model, key) => model.tiles.find((one) => one.key === key);

test("the period switch changes every total: cost, tokens, savings and conversations", () => {
  const cost = costFixture();
  const week = costViewModel(cost, "7d");
  assert.equal(tileOf(week, "usd").value, dollars(20));
  assert.equal(tileOf(week, "chats").value, "4");
  assert.equal(tileOf(week, "saved").value, dollars(3));
  assert.equal(tileOf(week, "tokens").sub, "57% read from cache");
  assert.equal(week.chart.title, "Cost per day");
  assert.equal(week.chart.cols.length, 7);
  const month = costViewModel(cost, "30d");
  assert.equal(tileOf(month, "usd").value, dollars(25));
  assert.equal(tileOf(month, "chats").value, "9");
  assert.equal(month.chart.cols.length, 30);
  const quarter = costViewModel(cost, "90d");
  assert.equal(tileOf(quarter, "usd").value, dollars(45));
  assert.equal(quarter.chart.dense, true);
  const day = costViewModel(cost, "24h");
  assert.equal(tileOf(day, "usd").value, dollars(1.5));
  assert.equal(day.chart.title, "Cost per hour");
  assert.equal(day.chart.cols.length, 24);
  assert.deepEqual(day.periods.map((one) => [one.say, one.on]), [["24 h", true], ["7 days", false], ["30 days", false], ["90 days", false]]);
  assert.equal(costViewModel(cost, "nonsense").periods.find((one) => one.on).key, "30d", "an unknown period falls back to 30 days");
});

test("the chart colors the top four models of the kept window, and the rest is summed as other", () => {
  const model = costViewModel(costFixture(), "7d");
  const today = model.chart.cols.at(-1);
  assert.deepEqual(today.segments.map((one) => one.slot), [0, 1, 2, 3, 4]);
  assert.deepEqual(today.segments.map((one) => one.grow), [3, 10, 4, 2, 1], "Opus 4.5 leads the 90 days, Opus 5.5 is second, and the codex model falls into other");
  assert.equal(today.height, 100);
  assert.equal(today.top, dollars(20));
  assert.deepEqual(model.chart.legend.map((one) => one.name), ["Opus 4.5", "Opus 5.5", "Sonnet 4.6", "Haiku 4.5", "other"]);
  assert.deepEqual(model.table.rows.map((one) => [one.name, one.slot, one.share]), [
    ["Opus 5.5", 1, "50%"], ["Sonnet 4.6", 2, "20%"], ["Opus 4.5", 0, "15%"], ["Haiku 4.5", 3, "10%"], ["gpt-5.1-codex", 4, "5%"]
  ]);
  assert.equal(model.table.rows[0].cache, "80%");
  assert.match(today.hint, /Opus 5\.5 US\$ 10/);
  assert.equal(model.note, "", "an unpriced model that did not run in the period is not mentioned");
});

test("a period with nothing spent says so instead of drawing an empty chart", () => {
  const cost = costFixture();
  for (const one of cost.hours) one.models = {};
  assert.equal(costViewModel(cost, "24h").empty, "Nothing spent in this period.");
  assert.equal(costViewModel(cost, "7d").empty, "");
});

test("cost and tokens is the first row of this machine, with what the picked period cost", () => {
  st.usage = usageFixture(costFixture());
  st.usageCostPeriod = "30d";
  const [first] = machineRowsModel();
  assert.equal(first.key, "m:cost");
  assert.equal(first.name, "Cost and tokens");
  assert.equal(first.sub, `${dollars(25)} in 30 days`);
  assert.equal(inPortuguese(() => machineRowsModel()[0].sub), `${dollars(25)} em 30 dias`);
  st.usageCostPeriod = "24h";
  assert.equal(machineRowsModel()[0].sub, `${dollars(1.5)} in 24 h`);
  st.usageCostPeriod = "30d";
  st.usage = null;
  assert.equal(machineRowsModel()[0].sub, "", "no number before the transcripts are read");
});

test("in the window, the cost detail paints its tiles, bars and table, and a period tab switches them", async () => {
  document.body.classList.add("experience-raycast");
  document.dispatchEvent(new dom.CustomEvent("hive:experience", { detail: { experience: "raycast", was: "current" } }));
  try {
    st.limits = { accounts: [], tightest: "" };
    st.usage = usageFixture(costFixture());
    st.usageQuery = "";
    st.usagePick = "m:cost";
    st.usageCostPeriod = "30d";
    const machine = usageListModel().find((one) => one.key === "machine");
    assert.equal(machine.rows[0].key, "m:cost");
    $("usage").hidden = false;
    paintUsage({});
    const panel = $("usage");
    assert.equal(panel.querySelectorAll(".us-stat").length, 4);
    assert.equal(panel.querySelectorAll(".us-cost .col").length, 30);
    assert.equal(panel.querySelectorAll(".us-table tbody tr").length, 5);
    const week = [...panel.querySelectorAll(".pw-tab")].find((one) => one.textContent === "7 days");
    week.click();
    assert.equal(st.usageCostPeriod, "7d");
    assert.equal(panel.querySelectorAll(".us-cost .col").length, 7);
    assert.equal(panel.querySelector('.pw-tab[aria-selected="true"]').textContent, "7 days");
    $("usage").hidden = true;
  } finally {
    document.body.classList.remove("experience-raycast");
    document.dispatchEvent(new dom.CustomEvent("hive:experience", { detail: { experience: "current", was: "raycast" } }));
    st.usage = null;
    st.usagePick = "";
    st.usageCostPeriod = "30d";
  }
});
