import { spokenNow } from "/assets/i18n.mjs";
import { saveConfig } from "./brand-face.js";
import { $, apiGet, phrase, raycastOn, solidMounts, st } from "./core.js";
import { cellOn } from "./cell-on.js";
import { evenPacePercent, paceOf, paceRemainingPercent, resetOf, spanSaid } from "./limit-pace.js";
import { openProviders } from "./providers.js";
import { openUsageAt, paintUsage, usageOnScreen } from "./usage.js";
import { clockOptions } from "./clock-format.js";

const LIMIT_BEAT = 120000;

st.limits = { accounts: [], tightest: "" };

st.limitsFoot = false;

st.hiveUnreachable = false;

const limitHeat = (percent) => (percent >= 95 ? "full" : percent >= 80 ? "hot" : "");

const limitsThatCount = (row) => (row?.limits || []).filter((one) => one.kind !== "weekly_scoped");

const limitsShown = (row) => row?.limits || [];

const insideTheWeek = (one) => one.kind === "weekly_scoped";

const accountsOnTheBar = () => (st.limits.accounts || []).filter((row) => row.signedIn !== false);

const providerOf = (row) => row?.provider || "claude";

const providerLabel = (row) => row?.label || providerOf(row);

const sharesProvider = (row, rows) => rows.filter((one) => providerOf(one) === providerOf(row)).length > 1;

function accountTag(row, rows) {
  const said = [];
  if (new Set(rows.map(providerOf)).size > 1) said.push(providerLabel(row));
  if (sharesProvider(row, rows) || !said.length) said.push(row.account);
  return said.join(" · ");
}

const dollars = (usd) => `$${(Number(usd) || 0).toFixed(2)}`;

const limitLabel = (one) =>
  one.budgetUsd ? phrase("API key this month · {spent} of {budget}", { spent: dollars(one.spentUsd), budget: dollars(one.budgetUsd) })
    : one.kind === "session" ? (one.model ? `${phrase("current session")} · ${one.model}` : phrase("current session"))
    : one.kind === "weekly_all" ? phrase("current week · all models")
    : one.kind === "monthly" ? (one.model ? phrase("current month · {model}", { model: one.model }) : phrase("current month · credits"))
    : phrase("current week · {model}", { model: one.model || "scoped" });

const windowWord = (one) => (one.kind === "session" ? "5h" : one.kind === "monthly" ? phrase("month") : phrase("week"));

const shortModelGroup = (model) => String(model || "").trim().replace(/\s+models$/i, "").replace(/\s+and\s+/i, "/");

const hasDuplicateKind = (windows, kind) => windows.filter((one) => one.kind === kind).length > 1;

const meterWindowLabel = (one, windows) =>
  one.model && hasDuplicateKind(windows, one.kind) ? `${shortModelGroup(one.model)} ${windowWord(one)}` : windowWord(one);

const momentOf = (ms) => (ms ? limitWhen(new Date(ms).toISOString()) : "");

function quietSaid(row) {
  const back = momentOf(row.until);
  return back ? phrase("the plan is not answering — back {n}", { n: back }) : phrase("the plan is not answering");
}

function accountSaid(row) {
  const windows = limitsThatCount(row);
  if (!windows.length) return quietSaid(row);
  const said = windows
    .map((one) => `${limitLabel(one)} ${one.percent}%${one.resets_at ? ` (${phrase("resets {n}", { n: limitWhen(one.resets_at) })})` : ""}`)
    .join(" · ");
  return row.stale ? `${said} — ${phrase("last answer {n}", { n: momentOf(row.stale) })}` : said;
}

function limitWhen(iso) {
  const at = iso ? new Date(iso) : null;
  return at && !Number.isNaN(at.getTime())
    ? at.toLocaleString(undefined, clockOptions({ weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))
    : "";
}

function limitChipTitle(rows) {
  const lines = rows.map((row) => (rows.length > 1 ? `${accountTag(row, rows)} — ${accountSaid(row)}` : accountSaid(row)));
  return [...lines, phrase("click for the whole picture")].join("\n");
}

function hotWindowSaid(row, rows, one) {
  const who = rows.length > 1 ? `${accountTag(row, rows)} — ` : "";
  const back = one.resets_at ? ` (${phrase("resets {n}", { n: limitWhen(one.resets_at) })})` : "";
  return `${who}${limitLabel(one)} ${one.percent}%${back}`;
}

function limitsAlertModel(rows = accountsOnTheBar()) {
  const hot = rows.flatMap((row) => limitsThatCount(row).filter((one) => limitHeat(one.percent)).map((one) => ({ row, one })));
  if (st.limitsFoot || !hot.length) return { hidden: true, heat: "", title: "" };
  const heat = hot.some(({ one }) => limitHeat(one.percent) === "full") ? "full" : "hot";
  const lines = hot.map(({ row, one }) => hotWindowSaid(row, rows, one));
  return { hidden: false, heat, title: [...lines, phrase("click for the whole picture")].join("\n") };
}

function paintLimitsAlert() {
  const button = $("btn-lim-alert");
  if (!button) return;
  const alert = limitsAlertModel();
  button.hidden = alert.hidden;
  button.classList.toggle("hot", alert.heat === "hot");
  button.classList.toggle("full", alert.heat === "full");
  button.title = alert.title;
}

function paintLimitChip() {
  const model = limitChipViewModel();
  const shown = st.limitsFoot ? model : { ...model, hidden: true };
  if (raycastOn()) paintRaycastFoot(shown);
  else $("foot").hidden = shown.hidden;
  limitChipSolid.show(shown);
  paintLimitsAlert();
  if (limPopOpen()) paintLimPop();
}

let limitChipSolid = null;

let limitResetsSolid = null;

let limitResetsMount = null;

function paintRaycastFoot(model) {
  $("foot").hidden = !st.limitsFoot && !st.hiveUnreachable;
  const again = $("lim-again");
  again.hidden = model.hidden;
  const age = $("lim-age");
  if (age) age.textContent = model.age;
  const host = $("lim-resets");
  if (!host || !limitResetsMount) return;
  limitResetsSolid ||= limitResetsMount(host);
  limitResetsSolid.show({ key: "limresets", resets: model.hidden ? [] : model.resets });
}

const SOON = 20 * 60 * 60 * 1000;

const weekdayOf = (at) => at.toLocaleDateString(spokenNow(), { weekday: "short" }).replace(/\.$/, "");

const clockOf = (at) => at.toLocaleTimeString(spokenNow(), clockOptions({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));

function renewsAt(iso, now = Date.now()) {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.getTime())) return "";
  if (at.getTime() - now < SOON) return clockOf(at);
  return `${weekdayOf(at)} ${clockOf(at)}`;
}

function limitAge(seen, now = Date.now()) {
  if (!seen) return "";
  const mins = Math.floor((now - seen) / 60000);
  if (mins < 1) return phrase("just now");
  if (mins < 60) return phrase("{n} min ago", { n: mins });
  return phrase("{n} h ago", { n: Math.floor(mins / 60) });
}

function limitResets(rows) {
  const row = rows.find((one) => one.account === st.limits.tightest) || rows[0];
  const windows = limitsThatCount(row);
  return windows
    .filter((one) => renewsAt(one.resets_at) && limitHeat(one.percent) !== "full")
    .map((one) => ({ key: one.model ? `${one.kind}/${one.model}` : one.kind, text: phrase("{window} renews {n}", { window: meterWindowLabel(one, windows), n: renewsAt(one.resets_at) }) }));
}

const trackWidth = (percent) => `${Math.max(0, Math.min(100, percent))}%`;

const PACE_SAID = { ahead: "Ahead of pace", on: "On pace", under: "Under pace" };

const PACE_SHORT = { ahead: "Ahead", on: "On pace", under: "Under" };

const PROVIDER_COLORS = {
  claude: "#D97757",
  codex: "#10A37F",
  kimi: "#2E6FEF",
  kiro: "#8B5CF6",
  cursor: "#14B8A6",
  gemini: "#4285F4",
  antigravity: "#3D7BF7",
  opencode: "#E8A33D"
};

function compactDollars(usd) {
  const num = Number(usd) || 0;
  return num % 1 === 0 ? `$${num}` : dollars(num);
}

function miniWindowWord(one) {
  if (one.kind === "session") return "5h";
  if (one.kind === "weekly_all") return "7d";
  if (one.kind === "monthly") return phrase("mo");
  return one.model || "7d";
}

function inlineMeterModel(one, now = Date.now()) {
  return {
    key: `${one.kind}/${one.model || ""}`,
    k: one.budgetUsd ? "" : miniWindowWord(one),
    usd: one.budgetUsd ? `${dollars(one.spentUsd)}/${compactDollars(one.budgetUsd)}` : "",
    pct: `${one.percent}%`,
    width: trackWidth(one.percent),
    tick: limitPace(one, now).tick,
    heat: limitHeat(one.percent),
    wide: !!one.budgetUsd || one.kind === "monthly"
  };
}

function compactRowSubLine(row, now = Date.now()) {
  const primary = limitsThatCount(row);
  let focus = null;
  for (const one of primary) {
    const reset = resetOf(one);
    if (reset === null || reset <= now) continue;
    const heat = limitHeat(one.percent);
    const pace = paceOf(one, now);
    if (heat || pace === "ahead") {
      if (!focus || one.percent > focus.percent) focus = one;
    }
  }
  if (focus) {
    const reset = resetOf(focus);
    const pace = paceOf(focus, now) || "ahead";
    return phrase("{pace} · {window} resets in {duration} ({time})", {
      pace: phrase(PACE_SHORT[pace] || "Ahead"),
      window: miniWindowWord(focus),
      duration: spanSaid(reset - now),
      time: renewsAt(focus.resets_at, now)
    });
  }
  const scoped = limitsShown(row).filter(insideTheWeek);
  if (scoped.length) {
    return scoped.map((one) => `${one.model || "scoped"} ${one.percent}%`).join(" · ");
  }
  if (row.stale) return phrase("last answer {n}", { n: momentOf(row.stale) });
  return "";
}

function otherSignedProviders(meteredIds, now = Date.now()) {
  const out = [];
  for (const one of st.providers || []) {
    if (!one?.installed || one.enabled === false || meteredIds.has(one.id)) continue;
    const signedIn = (one.accounts || []).filter((acc) => acc.loggedIn === true);
    if (!signedIn.length) continue;
    const cooling = signedIn.every((acc) => acc.spent?.until && acc.spent.until > now);
    const label = one.name || one.label || one.id;
    let untilText = "";
    if (cooling) {
      const soonest = Math.min(...signedIn.map((acc) => acc.spent.until));
      untilText = renewsAt(new Date(soonest).toISOString(), now);
    }
    const state = cooling ? "cool" : "ready";
    out.push({
      key: one.id,
      provider: one.id,
      icon: `i-${one.id}`,
      label,
      color: one.color || PROVIDER_COLORS[one.id] || "",
      state,
      untilText,
      title: cooling
        ? phrase("{label} · cooling down until {when}", { label, when: untilText })
        : phrase("{label} · ready (no usage API — failover active)", { label }),
      logins: signedIn.length
    });
  }
  return out;
}

function providerGroupSummary(groupRows, now = Date.now()) {
  const hasAny = groupRows.some((row) => limitsShown(row).length);
  if (!hasAny) {
    return { summary: phrase("not answering"), summaryHeat: "err", summaryBar: null };
  }
  if (groupRows.length === 1) {
    const primary = limitsThatCount(groupRows[0]);
    const pool = primary.length ? primary : limitsShown(groupRows[0]);
    const tight = pool.reduce((best, one) => (!best || one.percent > best.percent ? one : best), null);
    return {
      summary: "",
      summaryHeat: tight ? limitHeat(tight.percent) : "",
      summaryBar: tight ? inlineMeterModel(tight, now) : null
    };
  }
  const peaks = [];
  for (const row of groupRows) {
    const primary = limitsThatCount(row);
    const pool = primary.length ? primary : limitsShown(row);
    if (!pool.length) continue;
    peaks.push(Math.max(...pool.map((one) => Number(one.percent) || 0)));
  }
  if (!peaks.length) return { summary: phrase("not answering"), summaryHeat: "err", summaryBar: null };
  const min = Math.min(...peaks);
  const max = Math.max(...peaks);
  return {
    summary: min === max ? `${max}%` : `${min}% – ${max}%`,
    summaryHeat: limitHeat(max),
    summaryBar: null
  };
}

function footSummaryText(providers, logins) {
  if (!providers) return "";
  if (providers === 1 && logins === 1) return phrase("1 provider · 1 login");
  if (providers === 1) return phrase("1 provider · {logins} logins", { logins });
  if (logins === 1) return phrase("{providers} providers · 1 login", { providers });
  return phrase("{providers} providers · {logins} logins", { providers, logins });
}

function limitPace(one, now = Date.now()) {
  const pace = paceOf(one, now);
  const reset = resetOf(one);
  return {
    tick: pace ? `${evenPacePercent(one, now)}%` : "",
    pace: pace ? `${phrase(PACE_SAID[pace])} · ${phrase("{n}% of the window left", { n: paceRemainingPercent(one, now) })}` : "",
    resets: reset !== null && reset > now ? phrase("Resets in {duration} · {time}", { duration: spanSaid(reset - now), time: renewsAt(one.resets_at, now) }) : ""
  };
}

function accountMeterModel(row, rows) {
  const windows = limitsThatCount(row);
  return {
    key: `${providerOf(row)}/${row.account}`,
    icon: `i-${providerOf(row)}`,
    color: row.color || "",
    who: sharesProvider(row, rows) ? row.account : "",
    quiet: !windows.length || !!row.stale,
    parts: windows.length
      ? windows.map((one) => ({
        key: one.model ? `${one.kind}/${one.model}` : one.kind,
        k: meterWindowLabel(one, windows),
        heat: limitHeat(one.percent),
        pct: `${one.percent}%`,
        width: trackWidth(one.percent),
        tick: limitPace(one).tick
      }))
      : [{ key: "quiet", k: "", heat: "", pct: "—", width: "0%" }]
  };
}

function limitChipViewModel() {
  if (raycastOn()) return raycastChip();
  const rows = accountsOnTheBar();
  if (!rows.length) return { key: "lim", hidden: true, title: "", accounts: [] };
  return { key: "lim", hidden: false, title: limitChipTitle(rows), accounts: rows.map((row) => accountMeterModel(row, rows)) };
}

function raycastMeter(row, rows) {
  const meter = accountMeterModel(row, rows);
  const windows = limitsThatCount(row);
  if (!windows.length) return meter;
  return {
    ...meter,
    parts: meter.parts.map((part, at) => {
      const one = windows[at];
      return limitHeat(one.percent) === "full" && renewsAt(one.resets_at) ? { ...part, k: phrase("back {n}", { n: renewsAt(one.resets_at) }) } : part;
    })
  };
}

function raycastChip() {
  const rows = accountsOnTheBar();
  if (!rows.length) return { key: "lim", rc: true, hidden: true, title: "", accounts: [], resets: [], age: "" };
  return {
    key: "lim", rc: true, hidden: false, title: limitChipTitle(rows), accounts: rows.map((row) => raycastMeter(row, rows)),
    resets: limitResets(rows), age: limitAge(st.limits.seen)
  };
}

const limPopOpen = () => !$("limpop").hidden;

const limPopAnchor = () => (st.limitsFoot ? $("btn-lim") : $("btn-lim-alert"));

function placeLimPop() {
  const pop = $("limpop");
  const host = pop.offsetParent;
  if (!host) return;
  const seat = limPopAnchor().getBoundingClientRect();
  const edge = Math.max(6, Math.min(seat.left, innerWidth - pop.offsetWidth - 6));
  pop.style.left = `${Math.round(edge - host.getBoundingClientRect().left)}px`;
}

function paintLimPop() {
  const model = limPopViewModel();
  const age = $("lp-age");
  if (age) age.textContent = model.age || "";
  const count = $("lp-count");
  if (count) count.textContent = model.footSummary || "";
  limPopSolid.show(model);
}

let limPopSolid = null;

const limPopOpenGroups = new Map();

function toggleLimPopGroup(provider) {
  const current = limPopViewModel().groups.find((g) => g.provider === provider);
  const wasOpen = limPopOpenGroups.has(provider) ? limPopOpenGroups.get(provider) : !!current?.open;
  limPopOpenGroups.set(provider, !wasOpen);
  paintLimPop();
  if (limPopOpen()) placeLimPop();
}

function openProviderFromPop(provider) {
  closeLimPop();
  openProviders(provider);
}

function limPopViewModel(now = Date.now()) {
  const rows = accountsOnTheBar();
  const opensSay = phrase("Open usage");
  const retrySay = phrase("retry");
  const openProviderSay = phrase("Open provider");
  const othersHead = phrase("Signed in · no usage API");
  const othersMeta = phrase("failover active");

  const accounts = rows.map((row) => ({
    key: `${providerOf(row)}/${row.account}`, account: row.account, named: rows.length > 1,
    note: limitsShown(row).length
      ? (row.stale ? phrase("last answer {n}", { n: momentOf(row.stale) }) : "")
      : quietSaid(row),
    limits: limitsShown(row).map((one) => ({
      key: `${one.kind}/${one.model || ""}`, label: limitLabel(one), heat: limitHeat(one.percent),
      sub: insideTheWeek(one),
      pct: phrase("{percent}% used", { percent: one.percent }),
      width: `${Math.min(100, one.percent)}%`,
      ...limitPace(one, now)
    }))
  }));

  const grouped = new Map();
  for (const row of rows) {
    const provider = providerOf(row);
    if (!grouped.has(provider)) grouped.set(provider, []);
    grouped.get(provider).push(row);
  }

  const groupEntries = [...grouped.entries()];
  const groups = groupEntries.map(([provider, groupRows], groupIndex) => {
    const first = groupRows[0];
    const fromProviders = (st.providers || []).find((p) => p.id === provider);
    const color = groupRows.find((r) => r.color)?.color || fromProviders?.color || PROVIDER_COLORS[provider] || "";
    const label = first?.label || fromProviders?.name || fromProviders?.label || provider;
    const open = limPopOpenGroups.has(provider)
      ? limPopOpenGroups.get(provider)
      : (groupEntries.length === 1 || groupIndex === 0);
    const { summary, summaryHeat, summaryBar } = providerGroupSummary(groupRows, now);
    const compact = groupRows.length > 1;

    return {
      key: provider,
      provider,
      label,
      icon: `i-${provider}`,
      color,
      count: compact ? phrase("{n} logins", { n: groupRows.length }) : "",
      open,
      summary,
      summaryHeat,
      summaryBar,
      rows: groupRows.map((row) => {
        const mappedLimits = limitsShown(row).map((one) => ({
          key: `${one.kind}/${one.model || ""}`, label: limitLabel(one), heat: limitHeat(one.percent),
          sub: insideTheWeek(one),
          pct: phrase("{percent}% used", { percent: one.percent }),
          width: `${Math.min(100, one.percent)}%`,
          ...limitPace(one, now)
        }));
        return {
          key: `${provider}/${row.account}`,
          account: row.account,
          apiKey: !!row.apiKey || limitsShown(row).some((one) => one.budgetUsd),
          note: limitsShown(row).length
            ? (row.stale ? phrase("last answer {n}", { n: momentOf(row.stale) }) : "")
            : quietSaid(row),
          compact,
          inlineMeters: limitsThatCount(row).map((one) => inlineMeterModel(one, now)),
          subLine: compact ? compactRowSubLine(row, now) : "",
          limits: mappedLimits
        };
      })
    };
  });

  const others = otherSignedProviders(new Set(grouped.keys()), now);
  const empty = !rows.length && !others.length ? phrase("no login is signed in on this machine") : "";
  const age = limitAge(st.limits.seen, now);
  const totalProviders = groups.length + others.length;
  const totalLogins = rows.length + others.reduce((sum, one) => sum + one.logins, 0);

  return {
    key: "limpop",
    empty,
    opensSay,
    openProviderSay,
    retrySay,
    othersHead,
    othersMeta,
    age,
    footSummary: footSummaryText(totalProviders, totalLogins),
    accounts,
    groups,
    others
  };
}

solidMounts.push((hive) => {
  limitChipSolid = hive.mountLimitChip($("btn-lim"));
  limitResetsMount = hive.mountLimitResets;
  limPopSolid = hive.mountLimPop($("limpop"), {
    actions: {
      open: openUsageFromPop,
      toggle: toggleLimPopGroup,
      retry: () => pullLimits(true),
      openProvider: openProviderFromPop
    }
  });
});

function seatLimPop() {
  const pop = $("limpop");
  const home = st.limitsFoot ? $("foot") : $("top");
  if (pop.parentNode !== home) home.append(pop);
}

function openLimPop() {
  seatLimPop();
  paintLimPop();
  $("limpop").hidden = false;
  placeLimPop();
  limPopAnchor().setAttribute("aria-expanded", "true");
  pullLimits();
}

document.addEventListener("hive:screen", () => closeLimPop());
document.addEventListener("hive:providers", () => { if (limPopOpen()) paintLimPop(); });

function openUsageFromPop(key) {
  closeLimPop();
  openUsageAt(key);
}

function closeLimPop() {
  const pop = $("limpop");
  const held = pop.contains(document.activeElement);
  const anchor = limPopAnchor();
  pop.hidden = true;
  pop.style.left = "";
  for (const id of ["btn-lim", "btn-lim-alert"]) $(id)?.setAttribute("aria-expanded", "false");
  if (pop.parentNode !== $("foot")) $("foot").append(pop);
  if (held) (anchor && !anchor.hidden ? anchor : $("btn-pal"))?.focus();
}

function paintLimitsFootChoice() {
  const flip = $("t-limits-foot");
  if (!flip) return;
  const on = !!st.limitsFoot;
  flip.textContent = on ? "on" : "off";
  flip.classList.toggle("on", on);
  flip.setAttribute("aria-pressed", on ? "true" : "false");
  $("s-limits-foot-say").textContent = on ? phrase("every plan stays in the footer") : phrase("an icon at the top when a plan passes 80%");
}

function adoptLimitsFoot(r) {
  const on = !!r.config?.limitsFoot;
  const changed = on !== st.limitsFoot;
  st.limitsFoot = on;
  paintLimitsFootChoice();
  if (!changed) return;
  if (limPopOpen()) closeLimPop();
  paintLimitChip();
}

function setLimitsFoot(on) {
  adoptLimitsFoot({ config: { limitsFoot: on } });
  saveConfig({ limitsFoot: on }).then((r) => adoptLimitsFoot(r)).catch(() => {});
}

function markHiveReach(reached) {
  if (st.hiveUnreachable === !reached) return;
  st.hiveUnreachable = !reached;
  $("clock").classList.toggle("lost", !reached);
  if (limitChipSolid) paintLimitChip();
}

function toggleLimPop() {
  if (limPopOpen()) return closeLimPop();
  openLimPop();
}

async function pullLimits(force) {
  try {
    const said = await apiGet(`/api/limits${force ? "?force=1" : ""}`);
    st.limits = { accounts: said?.accounts || [], tightest: said?.tightest || "", seen: Date.now() };
    st.limitsAt = Date.now();
    st.limitsFailed = false;
  } catch {
    st.limitsFailed = true;
    if (usageOnScreen() && cellOn()) paintUsage({});
    return;
  }
  paintLimitChip();
  if (usageOnScreen() && (st.usage || cellOn())) paintUsage({});
  document.dispatchEvent(new CustomEvent("hive:limits"));
}

export { LIMIT_BEAT, PROVIDER_COLORS, SOON, accountMeterModel, accountSaid, accountTag, accountsOnTheBar, closeLimPop, insideTheWeek, limPopOpen, limPopOpenGroups, limPopSolid, limPopViewModel, limitChipSolid, limitAge, limitChipTitle, limitChipViewModel, limitHeat, limitLabel, limitPace, limitResets, limitWhen, limitsShown, limitsThatCount, openLimPop, openProviderFromPop, openUsageFromPop, otherSignedProviders, paintLimPop, paintLimitChip, placeLimPop, pullLimits, renewsAt, toggleLimPop, toggleLimPopGroup, windowWord, adoptLimitsFoot, limPopAnchor, limitsAlertModel, markHiveReach, paintLimitsFootChoice, setLimitsFoot };
