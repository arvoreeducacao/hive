import { phrase, st } from "./core.js";
import { limitLabel, limitsShown } from "./limit-chip.js";
import { resetOf, spanSaid } from "./limit-pace.js";
import { lucide } from "./lucide.js";
import { ago } from "./pod.js";
import { sentence } from "./sentence.js";
import { usageChatsModel } from "./usage-chats.js";
import { accountKey, accountRowModel, costViewModel, limitBlockModel, machineRowsModel, usageStatsModel, usageViewModel, weekLimitOf } from "./usage.js";

const MACHINE = { "m:chats": ["bars", "Heaviest chats"], "m:cost": ["dollar", "Cost and tokens"], "m:atOnce": ["messages", "Chats at once"], "m:hours": ["clock", "Hour of the day"], "m:days": ["calendar", "Day by day"] };

const several = (accounts, one) => accounts.filter((other) => (other.provider || "claude") === (one.provider || "claude")).length > 1;

const nameOf = (one, accounts) => {
  const name = one.label || sentence(one.provider || "claude");
  return several(accounts, one) || (one.account && one.account !== "default") ? `${name} · ${one.account}` : name;
};

function backIn(limit, now = Date.now()) {
  const at = limit ? resetOf(limit) : null;
  return at && at > now ? phrase("Renews in {time}", { time: spanSaid(at - now) }) : "";
}

function accountRow(one, accounts) {
  const row = accountRowModel(one);
  const reach = row.off ? (one.signedIn === false ? phrase("Not signed in") : phrase("Did not answer")) : "";
  return { key: row.key, name: nameOf(one, accounts), share: row.share, hot: row.hot, pct: row.share === null ? "" : row.pct, said: reach || backIn(weekLimitOf(one)) };
}

function machineRow(row) {
  const [icon, name] = MACHINE[row.key];
  return { key: row.key, name: phrase(name), icon: lucide(icon), share: null, said: row.spent || "" };
}

function meterOf(limit, at) {
  const base = limitBlockModel(limit, at);
  return { ...base, name: sentence(limitLabel(limit)), pct: `${limit.percent}%`, hot: !!base.heat, pace: sentence(base.pace) };
}

function accountPage(one, accounts) {
  const signedOut = one.signedIn === false;
  const shown = limitsShown(one);
  return {
    kind: "account", title: nameOf(one, accounts),
    facts: signedOut ? "" : phrase("The whole account, on every computer"),
    meters: signedOut ? [] : shown.map(meterOf),
    empty: signedOut ? { title: phrase("This account is not signed in"), said: phrase("Sign in to see how much of the plan is left."), go: phrase("Sign in") } : null,
    lost: !signedOut && !shown.length ? { title: phrase("The limits did not load"), said: sentence(one.error || ""), again: phrase("Try again") } : null,
    settingsSay: signedOut ? "" : phrase("Open in Settings"), provider: one.provider || "claude"
  };
}

function dayStat(tile) {
  const [, value, small = ""] = String(tile.value).match(/^(.*?)(?:\s*<small>(.*)<\/small>)?$/);
  return { key: tile.key, label: sentence(tile.label), value, small: tile.key === "background runs" ? `${small} ${phrase("tokens")}` : small };
}

function machinePage(key, model) {
  if (key === "m:chats") return usageChatsModel();
  const title = phrase(MACHINE[key][1]);
  if (key === "m:cost") {
    const cost = costViewModel(st.usage?.cost, st.usageCostPeriod);
    return {
      kind: "cost", title, facts: [phrase("The price of the API, not of your plan. Only this computer."), sentence(cost?.since || "")].filter(Boolean).join(" "),
      cost: cost && { ...cost, stats: cost.tiles.map((one) => ({ key: one.key, label: sentence(one.label), value: one.value, small: "" })), table: { ...cost.table, head: cost.table.head.map(sentence) } }
    };
  }
  if (!model.top) return { kind: "wait", title, facts: "" };
  if (!st.usage.concurrency.active_minutes) return { kind: "none", title, facts: "", empty: { title: phrase("No chat worked in the last {n} days", { n: st.usage.window.calendar_days }), said: "", go: "" } };
  if (key === "m:hours") return { kind: "bars", title, facts: phrase("Active minutes in each hour, in your time"), bars: model.hourly, stats: [], traits: null };
  if (key === "m:days") {
    return { kind: "days", title, facts: phrase("Active minutes in each day"), calendar: model.calendar, stats: model.tiles.map(dayStat) };
  }
  const { hero } = model;
  return {
    kind: "bars", title, facts: phrase("Minutes with that many chats working at the same time"),
    lead: `${hero.average} ${hero.mean} ${hero.active} ${hero.minutes} ${hero.tail}`,
    stats: usageStatsModel().map((one) => ({ ...one, label: sentence(one.label), small: one.small.trim() })),
    bars: model.atOnce,
    traits: model.insights && { title: phrase("What weighs on your limits"), when: phrase("Last {n} hours", { n: st.usage.limits_insights.window_hours }), rows: model.insights.rows.map((one) => ({ ...one, say: sentence(one.say) })).sort((a, b) => parseFloat(b.percent) - parseFloat(a.percent)) }
  };
}

function usagePageModel() {
  const accounts = st.limits.accounts || [];
  const keys = [...accounts.map(accountKey), ...Object.keys(MACHINE)];
  const waitingAccounts = !accounts.length && !st.limitsAt && !st.limitsFailed;
  const chosen = keys.includes(st.usagePick);
  if (!chosen && !waitingAccounts) st.usagePick = accounts.filter((one) => !accountRowModel(one).off).map(accountKey)[0] || "m:cost";
  const picked = accounts.find((one) => accountKey(one) === st.usagePick);
  const blank = !chosen && waitingAccounts;
  const page = blank ? { kind: "blank", title: "" } : picked ? accountPage(picked, accounts) : machinePage(st.usagePick, usageViewModel({}));
  const reading = !blank && !picked && !st.usage;
  const readAt = picked ? st.limitsAt && new Date(st.limitsAt).toISOString() : st.usage?.generated_at;
  const read = readAt ? phrase("read {when} ago", { when: ago(readAt) }) : "";
  const mark = (row) => ({ ...row, here: row.key === st.usagePick });
  return {
    cell: true, title: phrase("Usage"), waitingAccounts,
    noAccounts: !accounts.length && st.limitsFailed ? { say: phrase("The limits did not load"), go: phrase("Try again") } : null,
    icons: { again: lucide("refresh"), help: lucide("help"), more: lucide("chevronDown"), done: lucide("check") }, turning: !picked && st.usageReading, againSay: [phrase("Read again"), read].filter(Boolean).join(" · "),
    sections: [
      { key: "plan", say: phrase("Accounts"), rows: accounts.map((one) => mark(accountRow(one, accounts))) },
      { key: "machine", say: phrase("This computer"), rows: machineRowsModel().map((row) => mark(machineRow(row))) }
    ],
    page: {
      ...page, key: st.usagePick,
      waiting: reading && !st.usageFailed ? phrase("Reading your chats. The first time takes up to a minute.") : "",
      lost: reading && st.usageFailed ? { title: phrase("The usage did not load"), said: sentence(st.usageFailed), again: phrase("Try again") } : page.lost || null
    }
  };
}

export { usagePageModel };
