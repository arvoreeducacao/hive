import { CHATS_VIEW, chatsLoginsViewModel } from "./chats-logins.js";
import { clockOptions } from "./clock-format.js";
import { spokenNow } from "/assets/i18n.mjs";
import { phrase, st } from "./core.js";
import { limitsThatCount } from "./limit-chip.js";
import { lucide } from "./lucide.js";

const MINUTE = 60000;

const HOUR = 60 * MINUTE;

const FULL_AT = 95;

const NAMED_BEFORE_COUNTING = 3;

st.accountsView = "";

st.accountsMore = false;

const dayAfter = (now) => {
  const next = new Date(now);
  next.setDate(next.getDate() + 1);
  return next.toDateString();
};

function whenSay(ms, now = Date.now()) {
  if (!ms || ms <= now) return "";
  const at = new Date(ms);
  if (ms - now < HOUR) return phrase("in {n} min", { n: Math.max(1, Math.round((ms - now) / MINUTE)) });
  if (at.toDateString() === new Date(now).toDateString()) return phrase("at {time}", { time: at.toLocaleTimeString(spokenNow(), clockOptions({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" })) });
  if (at.toDateString() === dayAfter(now)) return phrase("tomorrow");
  return phrase("on {day}", { day: at.toLocaleDateString(spokenNow(), { day: "numeric", month: "short" }).replace(/\.$/, "") });
}

const money = (usd) => new Intl.NumberFormat(spokenNow(), { style: "currency", currency: "USD", minimumFractionDigits: Number.isInteger(Number(usd) || 0) ? 0 : 2, maximumFractionDigits: 2 }).format(Number(usd) || 0);

const WINDOW_SAY = {
  session: "{n}% used",
  weekly_all: "{n}% of the week used",
  monthly: "{n}% of the month used"
};

const joinRenewal = (said, when) => (when ? phrase("{said}, renews {when}", { said, when }) : said);

function tightestOf(windows) {
  return windows.reduce((most, one) => (!most || (Number(one.percent) || 0) > (Number(most.percent) || 0) ? one : most), null);
}

function useOf(providerId, account, now = Date.now()) {
  if (!account.loggedIn) return null;
  if (account.paused) return { say: phrase("Paused"), short: phrase("Paused"), pct: 0, tone: "off", bar: false };
  if (account.apiKey) {
    const budget = Math.max(1, Number(account.budgetUsd) || 1);
    const pct = Math.min(100, Math.round(((Number(account.spentUsd) || 0) / budget) * 100));
    const short = phrase("{spent} of {budget}", { spent: money(account.spentUsd), budget: money(account.budgetUsd) });
    return { say: joinRenewal(short, whenSay(account.renewsAt, now)), short, pct, tone: pct >= 100 || account.dry ? "full" : "", bar: true };
  }
  const row = (st.limits?.accounts || []).find((one) => (one.provider || "claude") === providerId && one.account === account.name);
  const tight = tightestOf(limitsThatCount(row));
  const until = account.spent?.until > now ? account.spent.until : 0;
  if (until) return { say: phrase("Full, back {when}", { when: whenSay(until, now) }), short: phrase("No room"), pct: 100, tone: "full", bar: true };
  if (!tight) return null;
  const pct = Math.max(0, Math.min(100, Math.round(Number(tight.percent) || 0)));
  const say = phrase(WINDOW_SAY[tight.kind] || WINDOW_SAY.session, { n: pct });
  return { short: say, say: joinRenewal(say, whenSay(tight.resets_at ? new Date(tight.resets_at).getTime() : 0, now)), pct, tone: pct >= FULL_AT ? "full" : "", bar: true };
}

function troubleOf(account) {
  if (account.loggedIn) return "";
  return account.blind ? phrase("Could not check this account") : phrase("The sign-in did not finish");
}

const planSay = (tier) => {
  const plan = String(tier || "").trim();
  return plan ? plan[0].toUpperCase() + plan.slice(1) : "";
};

const KEY_MAKERS = [["anthropic", /^sk-ant-/], ["vercel", /^vck_/]];

const makerOfKey = (key) => KEY_MAKERS.find(([, shape]) => shape.test(String(key || "").trim()))?.[0] || "";

const KEY_READ = { anthropic: "Anthropic key", vercel: "Vercel AI Gateway key" };

const readKey = (key) => (makerOfKey(key) ? phrase(KEY_READ[makerOfKey(key)]) : "");

const paidSay = (account) => phrase(account.apiVia === "vercel" ? "Paid through the Vercel AI Gateway" : "Paid with an API key");

function accountLine(provider, row, account, many) {
  const said = [account.email, account.apiKey ? paidSay(account) : planSay(account.tier)].filter(Boolean).join(" · ");
  return {
    key: row.name,
    name: row.name,
    provider: provider.id,
    title: row.displayName,
    titleHint: row.isDefault && row.homeShort ? phrase("The same sign-in your terminal uses, in {path}", { path: row.homeShort }) : "",
    said: troubleOf(account) || said,
    trouble: !account.loggedIn,
    chats: row.chats ? phrase(row.chats === 1 ? "1 chat" : "{n} chats", { n: row.chats }) : "",
    inUse: many && row.isPrimary ? phrase("In use") : "",
    inUseHint: phrase("New chats open on this account"),
    use: useOf(provider.id, account),
    canMove: many,
    moveSay: phrase("Move {name}", { name: row.displayName }),
    moveHint: phrase("Drag to change the order"),
    finish: row.canSignIn ? phrase("Sign in") : "",
    take: row.canMakePrimary ? phrase("Use this one") : "",
    moreSay: phrase("More actions for {name}", { name: row.displayName }),
    drawer: row.drawer,
    label: account.label || "",
    labelSay: phrase("Name"),
    saveSay: phrase("Save"),
    cancelSay: phrase("Cancel"),
    budgetUsd: row.budgetUsd,
    budgetSay: phrase("Limit per month, in dollars"),
    renewsOn: row.renewsOn,
    renewsSay: phrase("Renews on day")
  };
}

function newsOf(provider, update) {
  if (update?.busy) return { say: phrase("Updating {name}", { name: provider.name }), go: "", busy: true };
  if (provider.compat) return { say: phrase("This version of {name} has a known problem", { name: provider.name }), go: provider.canUpdate ? phrase("Update") : "", worry: true };
  if (provider.behind) return { say: phrase("Version {version} is out", { version: provider.latest }), go: provider.canUpdate ? phrase("Update") : "", hint: provider.canUpdate ? "" : provider.updateCommand };
  return null;
}

function suggestedName(accounts) {
  const taken = new Set(accounts.map((one) => one.name));
  const base = phrase("account");
  for (let n = accounts.length + 1; ; n += 1) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

function groupOf(provider, ctx) {
  const rows = ctx.accountRows(provider);
  const signed = provider.accounts.some((one) => one.loggedIn);
  const many = rows.length > 1;
  const here = st.providerOpen === provider.id;
  const signingIn = here && st.providerLogin?.provider === provider.id;
  const adding = here && st.providerAddOpen && !signingIn;
  const alone = !signed && rows.length < 2;
  return {
    key: provider.id,
    id: provider.id,
    name: provider.name,
    color: provider.color,
    on: provider.enabled,
    offSay: phrase("Turned off"),
    turnOn: phrase("Turn on"),
    news: provider.enabled ? newsOf(provider, ctx.updateShape(provider)) : null,
    canAdd: provider.enabled && signed && !provider.oneLogin && !adding && !signingIn,
    addSay: phrase("Add account"),
    moreSay: phrase("More actions for {name}", { name: provider.name }),
    empty: provider.enabled && alone && !signingIn ? phrase("No account on this computer") : "",
    enter: phrase("Sign in"),
    rows: provider.enabled && !alone ? rows.map((row) => accountLine(provider, row, provider.accounts.find((one) => one.name === row.name), many)) : [],
    signingIn,
    adding: adding ? {
      key: `${provider.id}-${st.providerAddMode}`,
      byKey: provider.id === "claude" && st.providerAddMode === "api",
      canKey: provider.id === "claude",
      nameSay: phrase("Name"),
      suggested: suggestedName(provider.accounts),
      goSay: phrase("Sign in"),
      cancelSay: phrase("Cancel"),
      keySay: phrase("Key"),
      keyHint: phrase("sk-ant-… or vck_…"),
      readKey,
      budgetSay: phrase("Limit per month, in dollars"),
      renewsSay: phrase("Renews on day"),
      saveSay: phrase("Save"),
      otherWay: st.providerAddMode === "api" ? phrase("Use an account instead") : phrase("Use an API key instead")
    } : null,
    toast: here ? st.providerToast || st.providersTrouble || "" : ""
  };
}

function othersOf(missing, alone) {
  if (!missing.length) return null;
  const first = missing.slice(0, NAMED_BEFORE_COUNTING).map((one) => one.name);
  const left = missing.length - first.length;
  const names = left ? phrase("{names} and {n} more", { names: first.join(", "), n: left }) : first.join(", ");
  return {
    alone,
    open: alone || st.accountsMore,
    say: phrase("Install another"),
    names,
    rows: missing.map((one) => ({
      key: one.id, id: one.id, name: one.name, color: one.color,
      busy: !!one.updating,
      busySay: phrase("Installing"),
      said: st.agentUpdateSaid?.[one.id] || (one.installCommand ? "" : phrase("Install it from its own site")),
      go: one.installCommand ? phrase("Install") : ""
    }))
  };
}

const icons = () => ({ grip: lucide("grip"), more: lucide("ellipsis"), back: lucide("arrowLeft"), next: lucide("chevron"), down: lucide("chevronDown") });

function pickLabel(ctx, provider, option) {
  const account = provider?.accounts.find((one) => one.name === option.value);
  if (!account) return option.label;
  return [ctx.chats.displayName(account), useOf(provider.id, account)?.short].filter(Boolean).join(" · ");
}

function chatsPage(ctx) {
  const held = chatsLoginsViewModel(ctx.chats);
  return {
    title: phrase("Account of each chat"),
    query: held.query,
    queryHint: phrase("Search a chat"),
    none: held.none,
    rows: held.rows.map((row) => ({ ...row, options: row.options.map((one) => ({ ...one, label: pickLabel(ctx, ctx.chats.providerOf(row.agent), one) })) }))
  };
}

function modelsPage(provider, ctx) {
  const held = ctx.modelGroups(provider.id);
  return { title: phrase("Models of {name}", { name: provider.name }), waiting: ctx.askingModels(provider.id), ...held };
}

function accountsPlaceModel(ctx) {
  const held = st.providers || [];
  const installed = held.filter((one) => one.installed);
  const missing = held.filter((one) => !one.installed);
  const open = held.find((one) => one.id === st.providerOpen);
  const base = { icons: icons(), title: phrase("Accounts"), backSay: phrase("Accounts"), view: "list", waiting: false, trouble: "", groups: [], others: null, chats: null, setup: null, models: null, chatsLink: "" };
  if (!held.length) return { ...base, waiting: !st.providersTrouble, trouble: st.providersTrouble ? phrase("Could not read the accounts of this computer") : "", againSay: phrase("Try again") };
  if (st.providerOpen === CHATS_VIEW || st.accountsView === "chats") return { ...base, view: "chats", chats: chatsPage(ctx) };
  if (open && st.accountsView === "setup") return { ...base, view: "setup", setup: { title: phrase("How {name} runs", { name: open.name }), version: open.version ? phrase("Version {version}", { version: open.version }) : "" } };
  if (open && st.accountsView === "models") return { ...base, view: "models", models: modelsPage(open, ctx) };
  return {
    ...base,
    groups: installed.map((one) => groupOf(one, ctx)),
    none: installed.length ? "" : phrase("Install one to start. The Hive opens its chats with it."),
    others: othersOf(missing, !installed.length),
    chatsLink: installed.some((one) => one.enabled && one.accounts.filter((a) => a.loggedIn).length > 1) ? phrase("Choose the account of each chat") : ""
  };
}

function groupMenu(provider, act) {
  return [
    provider.enabled ? { label: phrase("Models"), run: act.models } : null,
    { label: phrase("How it runs"), run: act.setup },
    { label: phrase("Check again"), run: act.check },
    provider.enabled && provider.canUpdate && !provider.behind ? { label: phrase("Look for an update"), run: act.update } : null,
    { separator: true },
    { label: phrase(provider.enabled ? "Turn off {name}" : "Turn on {name}", { name: provider.name }), run: act.toggle }
  ].filter(Boolean);
}

function accountMenu(row, act) {
  const top = [
    row.canMakePrimary ? { label: phrase("Use this one"), run: act.makePrimary } : null,
    { label: phrase("Rename"), run: act.rename },
    row.canSwitch ? { label: phrase("Switch account"), run: act.switchAccount } : null,
    row.canReauth ? { label: phrase("Sign in again"), run: act.switchAccount } : null,
    row.canEditApi ? { label: phrase("Change the limit"), run: act.editApi } : null,
    row.canPause ? { label: phrase(row.paused ? "Resume" : "Pause"), run: act.togglePause } : null
  ].filter(Boolean);
  const last = [
    row.canSignOut ? { label: phrase("Sign out"), run: act.signOut } : null,
    row.canRemove ? { label: phrase("Remove"), run: act.remove } : null
  ].filter(Boolean);
  return last.length ? [...top, { separator: true }, ...last] : top;
}

const SURE = {
  remove: (names) => [phrase("Remove {name}?", names), phrase("The chats open on it keep working until you close them."), phrase("Remove")],
  signOut: (names) => [phrase("Sign out of {provider}?", names), phrase("Your terminal signs out too. Settings, skills and plugins stay."), phrase("Sign out")],
  switch: (names) => [phrase("Switch the {provider} account?", names), phrase("Your terminal changes to the new account too."), phrase("Switch account")],
  leave: (names) => [phrase("Stop signing in?"), phrase("The sign-in of {name} has not finished yet.", names), phrase("Stop")]
};

const sureOf = (what, names) => SURE[what](names);

export { accountMenu, accountsPlaceModel, groupMenu, makerOfKey, readKey, suggestedName, sureOf, tightestOf, useOf, whenSay };
