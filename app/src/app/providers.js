import { openOutside, paintPills } from "./chat-and-panes.js";
import { $, esc, every, phrase, solidMounts, st, stopBeat, Terminal, FitAddon, WebLinksAddon, THEME, RAYCAST_FONT, RAYCAST_TERMINAL, raycastOn } from "./core.js";
import { openSocket } from "./terminal-history.js";
import { accountMenu, accountsPlaceModel, groupMenu, sureOf } from "./accounts-place.js";
import { cellOn } from "./cell-on.js";
import { closeContextMenu, contextMenuOpen, openContextMenu } from "./chat-context-menu.js";
import { dragRow } from "./row-drag.js";
import { CHATS_VIEW, chatsLoginsItem, chatsLoginsViewModel, moveChatLogin, setChatsAlong, undoChatLogin } from "./chats-logins.js";
import { pull, releaseKeyboard } from "./focus-navigation.js";
import { ask, closePortaria, portariaOnScreen } from "./pod.js";
import { structPool } from "./structured-seats.js";
import { whenBack } from "./when-back.js";
import { closePrs, prsOnScreen } from "./thread.js";
import { closeUsage, usageOnScreen } from "./usage.js";
import { closeWorktrees, worktreesOnScreen } from "./worktrees.js";

const PV_BEAT = 30000;
const PV_LOGIN_BEAT = 2000;
const PV_MODELS = new Map();

st.providers = [];

st.providersAsked = false;

st.providersTrouble = "";

st.providerOpen = "";

st.providerTab = "accounts";

st.providerLogin = null;

st.providersCheckedAt = 0;

st.providerModelsAsked = "";

st.providerMenu = "";

st.providerDrawer = null;

st.providerAddOpen = false;

st.providerAddMode = "oauth";

st.providerToast = "";

st.accounts = [];

st.accountsAsked = false;

let providersSolid = null;

function providersOnScreen() {
  return !$("providers").hidden;
}

function providerOf(id) {
  return (st.providers || []).find((one) => one.id === id) || null;
}

function providerAccounts(id) {
  const one = providerOf(id);
  const accounts = one?.accounts || [];
  if (!one?.order?.length) return accounts;
  const rank = (name) => {
    const at = one.order.indexOf(name);
    return at < 0 ? one.order.length : at;
  };
  return accounts.slice().sort((a, b) => rank(a.name) - rank(b.name));
}

function loginHasRoom(a, now = Date.now()) {
  if (!a?.loggedIn || a.paused) return false;
  if (a.apiKey && (a.dry || Number(a.spentUsd) >= Number(a.budgetUsd))) return false;
  if (!a.spent) return true;
  return !!a.spent.until && a.spent.until <= now;
}

function loginForNewChat(id, now = Date.now()) {
  const held = providerAccounts(id);
  const first = held.find((a) => loginHasRoom(a, now)) || held.find((a) => !a.paused) || held[0];
  return !first || first.name === "default" ? "" : first.name;
}

function accountDisplayName(a) {
  if (!a) return "";
  if (a.label) return a.label;
  if (a.name === "default") return cellOn() ? phrase("Terminal account") : phrase("CLI login");
  return a.name;
}

function tildeHome(path) {
  const raw = String(path || "").trim();
  if (!raw) return "";
  return raw.replace(/^(?:\/Users\/[^/]+|\/home\/[^/]+|[A-Za-z]:\\Users\\[^\\]+)/, "~");
}

/* the pickers ask one thing: may a chat open on this agent right now. Before the
   list arrives the answer is yes, so a hive that cannot reach its server keeps
   opening chats the way it always did. */
function providerReady(id) {
  const one = providerOf(id);
  return one ? one.ready : true;
}

function providerWhyNot(id) {
  return providerOf(id)?.why || "";
}

function readyAgents(keep = "") {
  const all = (st.providers || []).length ? st.providers.map((one) => one.id) : ["claude", "codex", "kimi", "kiro", "cursor", "gemini", "antigravity", "opencode"];
  return all.filter((id) => id === keep || providerReady(id));
}

function providerName(id) {
  return providerOf(id)?.name || id;
}

function newerVersion(a, b) {
  const parts = (v) => String(v || "").split(".").map((n) => Number.parseInt(n, 10) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let at = 0; at < 3; at += 1) if ((x[at] || 0) !== (y[at] || 0)) return (x[at] || 0) > (y[at] || 0) ? a : b;
  return a;
}

function updateNoticeSay(rows, id) {
  const pending = (rows || []).filter((row) => row?.needsVersion);
  if (!pending.length) return "";
  const said = pending.length === 1
    ? "{models} needs {agent} {version} or newer. Update it in Providers."
    : "{models} need {agent} {version} or newer. Update it in Providers.";
  return phrase(said, {
    models: pending.map((row) => row.label || row.value).join(", "),
    agent: providerName(id),
    version: pending.map((row) => row.needsVersion).reduce(newerVersion),
  });
}

function providerColor(id) {
  return providerOf(id)?.color || "";
}

async function pullProviders(force = false) {
  st.providersAsked = true;
  let d;
  try {
    d = await (await fetch(`/api/providers${force ? "?force=1" : ""}`)).json();
  } catch {
    st.providersTrouble = phrase("the app could not read which providers this machine holds");
    return false;
  }
  st.providersTrouble = d.error || "";
  st.providers = Array.isArray(d.providers) ? d.providers : [];
  st.providersCheckedAt = Date.now();
  st.accounts = providerAccounts("claude");
  st.accountsAsked = true;
  if (st.providerOpen !== CHATS_VIEW && (!st.providerOpen || !providerOf(st.providerOpen))) st.providerOpen = st.providers[0]?.id || "";
  for (const seat of structPool.values()) paintPills(seat);
  if (providersOnScreen()) paintProviders();
  document.dispatchEvent(new CustomEvent("hive:providers"));
  return true;
}

function pullAccounts() {
  return pullProviders();
}

function accountSaid(a) {
  return a.blind ? phrase("could not ask this login who it is") : phrase("signed out — the login never finished");
}

function accountRoomSay(one) {
  const spent = one.spent;
  if (!spent) return "";
  if (spent.why === "login") return one.loggedIn ? "" : phrase("signed out mid-answer — sign in again for chats to come back to it");
  if (!spent.until || spent.until <= Date.now()) return "";
  return phrase("out of room until {when}", { when: whenBack(spent.until) });
}

const dollars = (usd) => `$${(Number(usd) || 0).toFixed(2)}`;

const dayOf = (ms) => new Date(ms).toLocaleDateString([], { day: "numeric", month: "short" });

function apiKeySay(a) {
  return phrase("API key · {spent} of {budget} this month · renews {when}", { spent: dollars(a.spentUsd), budget: dollars(a.budgetUsd), when: dayOf(a.renewsAt) });
}

function apiKeyRoomSay(a) {
  if (!a.dry && Number(a.spentUsd) < Number(a.budgetUsd)) return "";
  return phrase("monthly limit reached, back on {when}", { when: dayOf(a.renewsAt) });
}

function whoSay(a) {
  if (!a?.loggedIn) return "";
  return [a.email, a.tier].filter(Boolean).join(" · ") || phrase("signed in");
}

function statusOf(one) {
  if (!one.installed) return { status: phrase("not installed"), tone: "dim" };
  if (!one.enabled) return { status: phrase("turned off"), tone: "dim" };
  const signed = one.accounts.filter((a) => a.loggedIn);
  if (!signed.length) return { status: phrase("signed out"), tone: "warn" };
  const active = signed.filter((a) => !a.paused);
  if (!active.length) return { status: phrase("all paused"), tone: "warn" };
  const order = one.order?.length ? one.order : one.accounts.map((a) => a.name);
  const rank = (name) => {
    const at = order.indexOf(name);
    return at < 0 ? order.length : at;
  };
  const sorted = active.slice().sort((a, b) => rank(a.name) - rank(b.name));
  const first = sorted.find((a) => loginHasRoom(a)) || sorted[0];
  const tier = first.tier ? ` · ${first.tier}` : "";
  return { status: signed.length > 1 ? phrase("{n} logins{tier}", { n: signed.length, tier }) : `${phrase("authenticated")}${tier}`, tone: "ok" };
}

/* the switch can only offer what the machine holds: with no binary on the PATH
   there is nothing to turn on, so it reads off and refuses the click. */
function toggleShape(one) {
  if (!one.installed) {
    return {
      toggleOn: false,
      canToggle: false,
      toggleSay: phrase("{name} is not installed on this machine", { name: one.name }),
      toggleTitle: phrase("install it and this switch comes alive — until then it has nothing to run")
    };
  }
  return {
    toggleOn: one.enabled,
    canToggle: true,
    toggleSay: one.enabled ? phrase("turn {name} off", { name: one.name }) : phrase("turn {name} on", { name: one.name }),
    toggleTitle: one.enabled ? phrase("off: its models leave every picker, chats already open keep running") : phrase("on: its models come back to the pickers")
  };
}

function seatsOnAccount(id, name) {
  let n = 0;
  for (const seat of structPool.values()) {
    if ((seat.agent || "claude") !== id) continue;
    if ((seat.account || "") === (name === "default" ? "" : name)) n += 1;
  }
  return n;
}

function accountMeter(providerId, a, room) {
  if (a.paused) {
    return {
      kind: "paused",
      pct: 0,
      tone: "paused",
      text: a.name === "default"
        ? phrase("CLI stays signed in · skipped by new chats and failover")
        : phrase("skipped by new chats and failover"),
    };
  }
  if (a.apiKey) {
    const budget = Math.max(1, Number(a.budgetUsd) || 1);
    const pct = Math.min(100, Math.round(((Number(a.spentUsd) || 0) / budget) * 100));
    const full = !!a.dry || Number(a.spentUsd) >= Number(a.budgetUsd);
    return { kind: "api", pct, tone: full ? "full" : "api", text: phrase("{spent} of {budget} this month · renews {when}", { spent: dollars(a.spentUsd), budget: dollars(a.budgetUsd), when: dayOf(a.renewsAt) }) };
  }
  if (room) return { kind: "out", pct: 100, tone: "full", text: "" };
  const rows = st.limits?.accounts || [];
  const row = rows.find((one) => (one.provider || "claude") === providerId && one.account === a.name);
  const windows = row?.limits || [];
  if (!windows.length) return null;
  const session = windows.find((one) => one.kind === "session");
  const week = windows.find((one) => one.kind === "weekly_all");
  const month = windows.find((one) => one.kind === "monthly");
  const main = session || month || week || windows[0];
  if (!main) return null;
  const pct = Math.max(0, Math.min(100, Math.round(Number(main.percent) || 0)));
  const tone = pct >= 95 ? "full" : pct >= 80 ? "warm" : "ok";
  const parts = [];
  if (session) parts.push(phrase("Session {n}%", { n: Math.round(Number(session.percent) || 0) }));
  if (week) parts.push(phrase("week {n}%", { n: Math.round(Number(week.percent) || 0) }));
  if (!session && month) parts.push(phrase("Month {n}%", { n: Math.round(Number(month.percent) || 0) }));
  if (!parts.length) parts.push(`${pct}%`);
  return { kind: "plan", pct, tone, text: parts.join(" · ") };
}

function accountRows(one) {
  const order = one.order?.length ? one.order : one.accounts.map((a) => a.name);
  const rank = (name) => {
    const at = order.indexOf(name);
    return at < 0 ? order.length : at;
  };
  const sorted = one.accounts.slice().sort((a, b) => rank(a.name) - rank(b.name));
  const primaryTarget = sorted.find((a) => loginHasRoom(a)) || sorted.find((a) => a.loggedIn && !a.paused) || null;
  const homeShort = tildeHome(one.home);
  const drawer = st.providerDrawer && st.providerDrawer.provider === one.id ? st.providerDrawer : null;
  return sorted.map((a, i) => {
    const isDefault = a.name === "default";
    const chats = seatsOnAccount(one.id, a.name);
    const room = a.apiKey ? apiKeyRoomSay(a) : accountRoomSay(a);
    const isPrimary = !!primaryTarget && primaryTarget.name === a.name && sorted.length > 1 && !a.paused;
    const displayName = accountDisplayName(a);
    const meta = !a.loggedIn
      ? accountSaid(a)
      : a.apiKey
        ? phrase("used when plan accounts above run out")
        : [a.email, isDefault && homeShort ? phrase("shared with {path}", { path: homeShort }) : ""].filter(Boolean).join(" · ") || phrase("signed in");
    return {
      key: a.name,
      name: a.name,
      displayName,
      label: a.label || "",
      email: a.email || "",
      tier: a.tier || "",
      loggedIn: !!a.loggedIn,
      isDefault,
      apiKey: !!a.apiKey,
      paused: !!a.paused,
      budgetUsd: Number(a.budgetUsd) || 180,
      renewsOn: Number(a.renewsOn) || 1,
      homeShort,
      rank: i + 1,
      said: a.apiKey ? apiKeySay(a) : a.loggedIn ? whoSay(a) : accountSaid(a),
      meta,
      room,
      meter: accountMeter(one.id, a, room),
      first: i === 0 && sorted.length > 1,
      isPrimary,
      firstSay: phrase("Default"),
      inUse: chats > 0,
      inUseSay: phrase("in use"),
      chats,
      chatsSay: chats === 1 ? phrase("1 chat") : chats > 1 ? phrase("{n} chats", { n: chats }) : "",
      canUp: i > 0,
      canDown: i < sorted.length - 1,
      upSay: phrase("try this login sooner"),
      downSay: phrase("try this login later"),
      canSignIn: !a.loggedIn && !a.blind,
      signInSay: isDefault ? phrase("sign in") : phrase("finish the sign-in"),
      canSwitch: isDefault && !!a.loggedIn && !!one.installed,
      switchSay: phrase("Switch account"),
      canEditApi: !!a.apiKey,
      editApiSay: phrase("Edit limit"),
      canMakePrimary: i > 0 && sorted.length > 1 && !!a.loggedIn && !a.paused && !a.apiKey && !isDefault && !room,
      canMakePrimaryInMenu: i > 0 && sorted.length > 1,
      makePrimarySay: phrase("Set as default"),
      makePrimaryMenuSay: phrase("Set as default (#1)"),
      renameSay: phrase("Rename label"),
      canPause: sorted.length > 1 || !!a.paused,
      pauseSay: a.paused ? phrase("Resume in Hive") : phrase("Pause in Hive"),
      pausedBadgeSay: phrase("Paused in Hive"),
      canSignOut: isDefault && !!a.loggedIn && one.canLogout !== false,
      signOutSay: phrase("Sign out of CLI"),
      reauthSay: phrase("Re-authenticate"),
      canReauth: !isDefault && !a.apiKey && !!a.loggedIn && !!one.installed,
      canRemove: !isDefault,
      removeSay: a.apiKey ? phrase("Remove key") : phrase("Remove account"),
      defaultSay: phrase("the CLI's own login"),
      cliBadgeSay: "CLI",
      moreSay: phrase("More actions"),
      menuOpen: st.providerMenu === a.name,
      menuUp: sorted.length > 2 && i >= sorted.length - 2,
      drawer: drawer && drawer.name === a.name ? drawer.kind : "",
      saveLabelSay: phrase("Save label"),
      saveLimitSay: phrase("Save limit"),
      cancelSay: phrase("cancel"),
      labelFieldSay: phrase("Display label"),
      labelHintSay: isDefault
        ? phrase("Only changes the label shown in the hive. The session stays in {path}.", { path: homeShort || "the CLI home" })
        : phrase("Label shown in the queue, account picker and footer."),
      budgetFieldSay: phrase("limit per month, in dollars"),
      renewsFieldSay: phrase("renews on day"),
      limitHintSay: phrase("Updates this key directly without re-entering the key."),
    };
  });
}

function modelGroups(id) {
  const held = PV_MODELS.get(id);
  const one = providerOf(id);
  if (!held) return { groups: [], hint: one && !one.ready ? one.why : "" };
  if (held.error) return { groups: [], hint: held.error };
  const groups = new Map();
  const runnable = (held.models || []).filter((m) => !m.needsVersion);
  for (const m of [...runnable.filter((m) => !m.legacy), ...runnable.filter((m) => m.legacy)]) {
    const key = m.group || "";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({
      key: m.value, label: m.label || m.value, value: m.value, description: m.description || "", context: m.context || "",
      isDefault: !!m.isDefault, defaultSay: phrase("default"),
      isNew: (m.badges || []).includes("new"), newSay: phrase("new"),
      legacy: !!m.legacy, legacySay: phrase("older"),
    });
  }
  return {
    groups: [...groups].map(([name, rows]) => ({ key: name || "_", name, rows })),
    hint: runnable.length ? "" : phrase("{agent} has no model to offer on this machine", { agent: providerName(id) }),
    update: updateNoticeSay(held.models, id),
  };
}

function checkedSay() {
  const ago = Date.now() - (st.providersCheckedAt || 0);
  if (!st.providersCheckedAt) return phrase("not checked yet");
  if (ago < 15000) return phrase("checked just now");
  if (ago < 120000) return phrase("checked {n}s ago", { n: Math.round(ago / 1000) });
  return phrase("checked {n} min ago", { n: Math.round(ago / 60000) });
}

st.agentUpdateSaid = {};

function versionSay(one) {
  return one.behind ? `${one.version} → ${one.latest}` : one.version;
}

function agentsBehind() {
  return (st.providers || []).filter((one) => one.installed && one.enabled && one.behind);
}

function agentsAtRisk() {
  return (st.providers || []).filter((one) => one.installed && one.enabled && one.compat);
}

function compatSay(one) {
  if (!one?.compat) return "";
  const wanted = String(one.compat.recommended || "");
  const recommended = wanted.startsWith(">=") ? phrase("{version} or newer", { version: wanted.slice(2) }) : wanted;
  const known = phrase("{name} {version} has a known problem with the hive. Use {recommended}.", { name: one.name || one.label || one.id, version: one.compat.version, recommended });
  return one.compat.latestFixes ? `${known} ${phrase("Updating fixes it.")}` : known;
}

function installShape(one) {
  const done = st.agentUpdateSaid[one.id] || "";
  const by = one.installCommand ? phrase("or in a terminal: {command}", { command: one.installCommand }) : "";
  const said = [done, by].filter(Boolean).join("\n");
  if (one.updating) return { say: phrase("installing {name}…", { name: one.name }), go: "", busy: true, install: true, said: "" };
  if (!one.installCommand) return { say: phrase("the hive cannot install {name} on this system — install it from its own site, then check again", { name: one.name }), go: "", busy: false, install: true, said: done };
  return { say: "", go: phrase("install {name}", { name: one.name }), busy: false, install: true, said };
}

function updateShape(one) {
  if (!one.installed) return installShape(one);
  const done = st.agentUpdateSaid[one.id] || "";
  const behindTheHive = one.seatsRun ? phrase("chats use the claude that came with the hive ({version}) until this one is at least as new", { version: one.seatsRun }) : "";
  const said = [compatSay(one), behindTheHive, done].filter(Boolean).join("\n");
  if (one.updating) return { say: phrase("updating {name}…", { name: one.name }), go: "", busy: true, said };
  if (one.bundled) return { say: phrase("this claude came with the hive — install claude on this machine and the hive uses it, and keeps it up to date"), go: one.installCommand ? phrase("install {name}", { name: one.name }) : "", busy: false, install: true, said };
  if (one.behind && one.canUpdate) return { say: phrase("{version} is out", { version: one.latest }), go: phrase("update"), busy: false, said };
  if (one.behind) return { say: phrase("{version} is out — the hive cannot run this one for you, so in a terminal: {command}", { version: one.latest, command: one.updateCommand }), go: "", busy: false, said };
  if (one.canUpdate && !one.latest) return { say: "", go: phrase("look for an update"), busy: false, said };
  return said ? { say: "", go: "", busy: false, said } : null;
}

async function updateAgentNow(id) {
  const one = providerOf(id);
  if (!one || one.updating) return;
  one.updating = true;
  st.agentUpdateSaid[id] = "";
  if (providersOnScreen()) paintProviders();
  document.dispatchEvent(new CustomEvent("hive:providers"));
  const d = await tellProvider("update", { provider: id }).catch(() => ({ error: phrase("the app lost the server while it was updating") }));
  st.agentUpdateSaid[id] = d.error ? d.error
    : d.moved ? phrase("updated from {before} to {after}", { before: d.before, after: d.after })
    : phrase("already on the newest version");
  PV_MODELS.delete(id);
  await pullProviders(true);
  return d;
}

async function installAgentNow(id) {
  const one = providerOf(id);
  if (!one || one.updating) return;
  one.updating = true;
  st.agentUpdateSaid[id] = "";
  if (providersOnScreen()) paintProviders();
  const d = await tellProvider("install", { provider: id }).catch(() => ({ error: phrase("the app lost the server while it was installing") }));
  st.agentUpdateSaid[id] = d.error ? d.error
    : d.reopen ? phrase("{name} {version} is installed — quit the hive and open it again so new chats find it", { name: one.name, version: d.after || "" })
    : phrase("{name} {version} is installed — sign in below", { name: one.name, version: d.after || "" });
  PV_MODELS.delete(id);
  await pullProviders(true);
  document.dispatchEvent(new CustomEvent("hive:providers"));
  return d;
}

function detailOf(one) {
  const { status, tone } = statusOf(one);
  const order = one.order?.length ? one.order : one.accounts.map((a) => a.name);
  const rank = (name) => {
    const at = order.indexOf(name);
    return at < 0 ? order.length : at;
  };
  const ordered = one.accounts.slice().sort((a, b) => rank(a.name) - rank(b.name));
  const signed = ordered.filter((a) => a.loggedIn);
  const unpaused = signed.filter((a) => !a.paused);
  const available = signed.filter((a) => loginHasRoom(a));
  const primary = available[0] || unpaused[0] || signed[0] || null;
  let who;
  let detailTone = status ? tone : "";
  if (!one.installed) {
    who = phrase("{name} is not installed on this machine", { name: one.name });
  } else if (!one.enabled) {
    who = phrase("turned off — its models stay out of every picker until it is on again");
  } else if (!signed.length) {
    who = phrase("nobody is signed in — sign in below, and its models appear in the pickers");
  } else if (!unpaused.length) {
    who = phrase("all accounts are paused in the hive");
    detailTone = "warn";
  } else if (signed.length > 1) {
    const plan = primary?.tier ? ` (${primary.tier})` : "";
    who = phrase("{total} accounts · {available} available · default: {name}{plan}", {
      total: one.accounts.length,
      available: available.length,
      name: accountDisplayName(primary),
      plan,
    });
    detailTone = available.length > 0 ? "ok" : "warn";
  } else {
    who = primary.email
      ? phrase("authenticated as {email}", { email: primary.email }) + (primary.tier ? ` · ${primary.tier}` : "")
      : `${phrase("authenticated")}${primary.tier ? ` · ${primary.tier}` : ""}`;
  }
  const held = PV_MODELS.get(one.id);
  const tabs = [
    { key: "accounts", label: phrase("Accounts"), count: String(one.accounts.length), on: st.providerTab === "accounts" },
    { key: "configuration", label: phrase("Configuration"), count: "", on: st.providerTab === "configuration" },
    { key: "models", label: phrase("Models"), count: held?.models ? String(held.models.filter((m) => !m.needsVersion).length) : "", on: st.providerTab === "models" },
  ];
  return {
    id: one.id, name: one.name, color: one.color, version: versionSay(one), behind: !!one.behind, update: updateShape(one), enabled: one.enabled, who, tone: detailTone,
    checked: checkedSay(), checkedTitle: phrase("when the binaries, versions and logins were last read"),
    checkSay: phrase("check again"), checkTitle: phrase("read the binaries, versions and logins again"),
    ...toggleShape(one),
    tabs, tab: st.providerTab,
    accounts: {
      title: one.oneLogin ? phrase("Account") : phrase("Usage and failover order"),
      sub: one.oneLogin
        ? phrase("One login for {name} on this machine, with the limit that comes with it.", { name: one.name })
        : phrase("New chats open on the first available account. When one runs out of room, chats fall back down the queue."),
      canAdd: !one.oneLogin && !!one.installed,
      addOpen: !!st.providerAddOpen,
      addSay: st.providerAddOpen ? phrase("Close") : phrase("+ Add account"),
      toast: st.providerToast || "",
      rows: accountRows(one)
    },
    configuration: { sub: phrase("How this hive runs {name}. Saved in your config file.", { name: one.name }) },
    models: { sub: phrase("What {name} can run here, as it answered the hive.", { name: one.name }), ...modelGroups(one.id) }
  };
}

const placeContext = () => ({ accountRows, updateShape, modelGroups, chats: chatsLoginsContext(), askingModels: (id) => st.providerModelsAsked === id });

function providersViewModel() {
  if (cellOn()) return { trouble: "", title: "", sub: "", foot: "", none: "", rows: [], detail: null, chatsItem: null, chats: null, place: accountsPlaceModel(placeContext()) };
  if (st.providersTrouble && !(st.providers || []).length) return { trouble: st.providersTrouble, title: phrase("Providers"), sub: "", foot: "", none: "", rows: [], detail: null };
  const rows = (st.providers || []).map((one) => {
    const { status, tone } = statusOf(one);
    return {
      key: one.id, id: one.id, name: one.name, color: one.color, version: versionSay(one), behind: !!one.behind, enabled: one.enabled, installed: one.installed, ready: one.ready,
      status, tone, here: one.id === st.providerOpen,
      ...toggleShape(one)
    };
  });
  const open = providerOf(st.providerOpen);
  const chatsHere = st.providerOpen === CHATS_VIEW;
  return {
    trouble: "",
    chatsItem: chatsLoginsItem(),
    chats: chatsHere ? chatsLoginsViewModel(chatsLoginsContext()) : null,
    title: phrase("Providers"),
    sub: phrase("the agents this hive can seat, and their logins"),
    foot: phrase("A model shows in the pickers only while its provider is on, installed and signed in. Every provider hands a chat to its next login when one runs out of room; with no login left, the message fails and says so."),
    none: phrase("pick a provider on the left"),
    rows,
    detail: !chatsHere && open ? detailOf(open) : null
  };
}

function chatsLoginsContext() {
  return { providerOf, providerName, providerColor, displayName: accountDisplayName, accountRoom: accountRoomSay, apiKeyRoom: apiKeyRoomSay };
}

const chatsLoginsHooks = { refresh: () => pull(), repaint: () => { if (providersOnScreen()) paintProviders(); } };

function chatsLoginsBusy() {
  const here = document.activeElement;
  return !!here && here.tagName === "SELECT" && !!here.closest("#providers");
}

const chatsShown = () => st.providerOpen === CHATS_VIEW || (cellOn() && st.accountsView === "chats");

function repaintChatsLogins() {
  if (chatsShown() && providersOnScreen() && !chatsLoginsBusy()) paintProviders();
}

function moveChatsLogin(name, account) {
  const one = (st.data?.sessions || []).find((s) => s.name === name);
  const held = providerAccounts(one?.agent || "claude").find((a) => a.name === account);
  return moveChatLogin(name, account, accountDisplayName(held || { name: account }), chatsLoginsHooks);
}

function paintProviders() {
  if (!providersSolid) return;
  providersSolid.show(providersViewModel());
  paintProviderHosts();
}

let hostsPainted = "";

const HOST_OF_TAB = { accounts: "pv-add", configuration: "pv-form" };

function paintProviderHosts(force = false, tries = 0) {
  const one = providerOf(st.providerOpen);
  if (!one) return;
  if (cellOn()) return paintPlaceHosts(one);
  const stamp = `${one.id}:${st.providerTab}:${st.providerLogin ? "login" : "no"}:${st.providerAddOpen ? "open" : "closed"}:${st.providerAddMode}`;
  if (!force && stamp === hostsPainted) return fitLogin();
  const hostId = HOST_OF_TAB[st.providerTab];
  const host = hostId ? $(hostId) : null;
  if (hostId && !host) {
    if (tries === 0) queueMicrotask(() => paintProviderHosts(force, 1));
    else if (tries === 1) setTimeout(() => paintProviderHosts(force, 2), 0);
    return;
  }
  hostsPainted = stamp;
  if (st.providerTab === "accounts") {
    host.innerHTML = addAccountHtml(one);
    paintLoginBox(one);
  }
  if (st.providerTab === "configuration") host.innerHTML = configFormHtml(one);
}

function paintPlaceHosts(one) {
  const stamp = `place:${one.id}:${st.accountsView}:${st.providerLogin?.provider === one.id ? "login" : "no"}`;
  if (stamp === hostsPainted) return fitLogin();
  const form = $("pv-form");
  const login = $("pv-login");
  if (st.accountsView === "setup" ? !form : !login && st.providerLogin?.provider === one.id) return;
  hostsPainted = stamp;
  if (form) form.innerHTML = setupFormHtml(one);
  else if (!st.accountsView) paintLoginBox(one);
}

const NICKNAME_OK = /^[a-z0-9][a-z0-9-]{0,30}$/;

const LOOKS_LIKE_EMAIL = /@|\.(com|com\.br|br|net|org|io|dev)$/;

function nicknameTrouble(name, id = st.providerOpen) {
  if (!name) return phrase("give it a nickname — a short label like work or personal");
  if (LOOKS_LIKE_EMAIL.test(name)) return phrase("that looks like an email — the nickname is just a label; you pick the account in the browser sign-in");
  if (name === "default") return phrase("“default” is the account you already use — pick another word");
  if (!NICKNAME_OK.test(name)) return phrase("lowercase letters, numbers and dashes only, starting with a letter or a number");
  if (providerAccounts(id).some((a) => a.name === name)) return phrase("there is already an account called {name}", { name: name });
  return "";
}

function addAccountHtml(one) {
  if (one.oneLogin) return `<p class="hint">${esc(one.oneLogin)}</p>`;
  const hasApi = one.id === "claude";
  const mode = hasApi && st.providerAddMode === "api" ? "api" : "oauth";
  const hiddenAttr = st.providerAddOpen ? "" : " hidden";
  const tabs = hasApi
    ? `<div class="pv-add-head">
        <div class="pv-seg" role="tablist">
          <button type="button" role="tab" class="pv-seg-btn" data-pv-add-mode="oauth" aria-selected="${mode === "oauth"}">${phrase("{name} account", { name: esc(one.name) })}</button>
          <button type="button" role="tab" class="pv-seg-btn" data-pv-add-mode="api" aria-selected="${mode === "api"}">${phrase("API key")}</button>
        </div>
        <button type="button" class="nbtn" id="pv-add-close">${phrase("Close")}</button>
      </div>`
    : `<div class="pv-add-head">
        <b>${phrase("Add a {name} account", { name: esc(one.name) })}</b>
        <button type="button" class="nbtn" id="pv-add-close">${phrase("Close")}</button>
      </div>`;
  const apiFields = hasApi
    ? `<div class="pv-add-pane" id="pv-api-pane"${mode === "api" ? "" : " hidden"}>
        <div class="pv-add-grid">
          <div class="pv-acc-field">
            <label for="pv-api-name">${phrase("Nickname")}</label>
            <input id="pv-api-name" autocomplete="off" spellcheck="false" placeholder="${phrase("work-api")}" aria-describedby="pv-api-name-err" />
            <p class="field-err" id="pv-api-name-err" hidden></p>
          </div>
          <div class="pv-acc-field">
            <label for="pv-key">${phrase("API key, from Anthropic or the Vercel AI Gateway")}</label>
            <input id="pv-key" type="password" autocomplete="off" spellcheck="false" placeholder="${phrase("sk-ant-… or vck_…")}" aria-describedby="pv-key-err" />
            <p class="field-err" id="pv-key-err" hidden></p>
          </div>
          <div class="pv-acc-field">
            <label for="pv-budget">${phrase("limit per month, in dollars")}</label>
            <input id="pv-budget" type="number" min="1" step="1" value="180" />
          </div>
          <div class="pv-acc-field">
            <label for="pv-renews">${phrase("renews on day")}</label>
            <input id="pv-renews" type="number" min="1" max="28" step="1" value="1" />
          </div>
        </div>
        <div class="pv-add-foot">
          <p class="hint">${phrase("Joins the end of the queue and stops at its monthly limit until renewal.")}</p>
          <div class="pv-add-acts">
            <button type="button" class="nbtn" data-pv-add-cancel="1">${phrase("cancel")}</button>
            <button type="button" class="btn" id="pv-apikey" ${one.installed ? "" : "disabled"}>${phrase("save the API key")}</button>
          </div>
        </div>
      </div>`
    : "";
  return `<div class="pv-add-box"${hiddenAttr}>
    ${tabs}
    <div class="pv-add-pane" id="pv-oauth-pane"${mode === "oauth" ? "" : " hidden"}>
      <div class="pv-acc-field">
        <label for="pv-name">${phrase("Account nickname")}</label>
        <input id="pv-name" autocomplete="off" spellcheck="false" placeholder="${phrase("work")}" aria-describedby="pv-name-err" />
        <p class="field-err" id="pv-name-err" hidden></p>
        <p class="hint">${phrase("Local label in the hive. You pick the real account in the browser; your terminal CLI login does not change.")}</p>
      </div>
      <div class="pv-add-foot">
        <div class="pv-add-acts">
          <button type="button" class="nbtn" data-pv-add-cancel="1">${phrase("cancel")}</button>
          <button type="button" class="btn" id="pv-signin" ${one.installed ? "" : "disabled"}>${phrase("Sign in to {name}", { name: esc(one.name) })}</button>
        </div>
      </div>
    </div>
    ${apiFields}
  </div>`;
}

function paintLoginBox(one) {
  const box = $("pv-login");
  if (!box) return;
  const login = st.providerLogin;
  if (!login || login.provider !== one.id) { box.innerHTML = ""; teardownLoginTerminal(); return; }
  const homeShort = tildeHome(one.home);
  const cliNotice = login.name === "default" && login.replace
    ? `<div class="pv-cli-notice">${phrase("Switching this login also changes the active {name} account in your terminal ({path}).", { name: esc(one.name), path: esc(homeShort || one.home) })}</div>`
    : "";
  if (cellOn()) {
    box.innerHTML = `<div class="ac-login">
      <b>${phrase("Finish signing in on the page that opened")}</b>
      <button type="button" class="cell-bt txt" id="pv-login-close">${phrase("Cancel")}</button>
      <p id="pv-login-hint" role="status">${login.name === "default" && login.replace ? phrase("Your terminal changes to this account too.") : phrase("If the page shows a code, copy it and come back here.")}</p>
      <div class="pv-term" id="pv-term"></div>
    </div>`;
    box.scrollIntoView({ block: "nearest" });
    return attachLoginTerminal(one.id);
  }
  box.innerHTML = `<div class="pv-login">
    <div class="pv-login-top">
      <b>${phrase("signing in to {name} as {login}", { name: esc(one.name), login: esc(login.displayName || login.name) })}</b>
      <span class="hint">${phrase("the CLI's own sign-in, live — pick with the arrows, paste a key, the links open outside")}</span>
      <button class="nbtn" id="pv-login-close">${phrase("cancel")}</button>
    </div>
    ${cliNotice}
    <div class="pv-term" id="pv-term"></div>
    <p class="hint" id="pv-login-hint">${login.direct ? phrase("finish the sign-in in the browser — it comes back here on its own, and the login below turns green") : phrase("when the sign-in lands, the login below turns green on its own")}</p>
    ${window.hiveSignInCode ? `<p class="hint">${phrase("if the page shows a code, copy it and come back — the hive pastes it here")}</p>` : ""}
  </div>`;
  attachLoginTerminal(one.id);
}

let loginTerm = null;

function loginTerminal() {
  if (loginTerm) return loginTerm;
  const host = document.createElement("div");
  host.className = "pv-term-host";
  const term = new Terminal({ fontFamily: raycastOn() ? RAYCAST_FONT.mono : "Hack, ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12, lineHeight: 1, cursorBlink: true, allowProposedApi: true, scrollback: 2000, theme: raycastOn() ? RAYCAST_TERMINAL : THEME });
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.loadAddon(new WebLinksAddon((ev, uri) => openOutside(uri)));
  loginTerm = { term, fit, host, ws: null, size: "", opened: false };
  term.onData((d) => { if (loginTerm?.ws?.readyState === 1) loginTerm.ws.send(d); });
  return loginTerm;
}

function attachLoginTerminal(providerId, slot = $("pv-term")) {
  if (!slot) return;
  const t = loginTerminal();
  if (t.host.parentElement !== slot) slot.appendChild(t.host);
  if (!t.opened) { t.term.open(t.host); t.opened = true; }
  fitLogin();
  connectLogin(providerId);
  t.term.focus();
}

function connectLogin(providerId) {
  const t = loginTerm;
  if (!t || t.ws) return;
  const cols = t.term.cols || 100;
  const rows = t.term.rows || 28;
  const ws = openSocket(`/pty?auth=${encodeURIComponent(providerId)}&cols=${cols}&rows=${rows}`);
  ws.binaryType = "arraybuffer";
  t.ws = ws;
  ws.onopen = () => { t.size = ""; fitLogin(); };
  ws.onmessage = (ev) => t.term.write(typeof ev.data === "string" ? ev.data : new Uint8Array(ev.data));
  ws.onclose = () => { if (t.ws === ws) t.ws = null; };
  ws.onerror = () => {};
}

function fitLogin() {
  const t = loginTerm;
  if (!t?.opened || !t.host.isConnected || !t.host.clientWidth) return;
  try { t.fit.fit(); } catch { return; }
  const size = `${t.term.cols}x${t.term.rows}`;
  if (t.ws?.readyState !== 1 || t.size === size) return;
  t.size = size;
  t.ws.send("\x01" + JSON.stringify({ c: t.term.cols, r: t.term.rows }));
}

function teardownLoginTerminal() {
  const t = loginTerm;
  if (!t) return;
  loginTerm = null;
  try { t.ws?.close(); } catch {}
  try { t.term.dispose(); } catch {}
  try { t.host.remove(); } catch {}
}

function configFormHtml(one) {
  const envRows = Object.entries(one.env || {});
  const swatches = ["#D97757", "#10A37F", "#2E6FEF", "#8B5CF6", "#E8A33D", "#E11D48", "#0EA5E9", "#22C55E", "#A3A3A3"];
  const field = (id, label, control, hint) => `<label class="rt-field" for="${id}"><span>${label}</span>${control}${hint ? `<em class="pv-hint">${hint}</em>` : ""}</label>`;
  return `<form class="rt-editor pv-form" id="pv-config">
    <div class="rt-grid pv-grid">
      ${field("pv-display", phrase("display name"), `<input id="pv-display" maxlength="40" value="${esc(one.name)}" placeholder="${esc(one.label)}">`, phrase("how this provider is called in the pickers and the rail"))}
      <div class="rt-field"><span>${phrase("colour")}</span><div class="pv-swatches" id="pv-swatches">${swatches.map((hex) => `<button type="button" class="pv-swatch${hex.toLowerCase() === String(one.color).toLowerCase() ? " on" : ""}" data-pv-swatch="${hex}" style="--pv-color:${hex}" title="${hex}"></button>`).join("")}<input id="pv-color" value="${esc(one.color)}" maxlength="9" placeholder="#RRGGBB" aria-label="${phrase("colour")}"></div></div>
    </div>
    <p class="pv-cap">${phrase("runtime")}</p>
    <div class="rt-grid pv-grid">
      ${field("pv-binary", phrase("binary path"), `<input id="pv-binary" value="${esc(one.binary)}" placeholder="${esc(one.path || phrase("found on the PATH"))}" spellcheck="false">`, one.path ? phrase("found at {path}", { path: esc(one.path) }) : phrase("nothing on the PATH answers to {binary}", { binary: esc(one.label.toLowerCase()) }))}
      ${field("pv-home", phrase("home path"), `<input id="pv-home" value="${esc(one.home)}" disabled>`, phrase("where the CLI keeps itself for the login you already use"))}
      ${field("pv-shadow", phrase("shadow home path"), `<input id="pv-shadow" value="${esc(one.accountsRoot)}" disabled>`, phrase("account-specific home. Keeps auth separate while sharing state — every other login lives in a folder here, with links to the real home for everything but the sign-in, and {env} points the CLI at it", { env: esc(one.homeEnv) }))}
      ${field("pv-args", phrase("launch arguments"), `<input id="pv-args" value="${esc((one.args || []).join(" "))}" placeholder="--profile work" spellcheck="false">`, phrase("added to every chat this hive opens on it (space separated)"))}
    </div>
    <p class="pv-cap">${phrase("environment")}</p>
    <div class="pv-env" id="pv-env">
      ${envRows.map(([k, v]) => envRowHtml(k, v)).join("")}
    </div>
    <div class="pr-actions pv-form-acts">
      <button class="nbtn" type="button" id="pv-env-add">+ ${phrase("add variable")}</button>
      <span class="hint" id="pv-form-said"></span>
      <button class="btn" type="submit" id="pv-save">${phrase("save")}</button>
    </div>
  </form>`;
}

function setupFormHtml(one) {
  const envRows = Object.entries(one.env || {});
  const swatches = ["#D97757", "#10A37F", "#2E6FEF", "#8B5CF6", "#E8A33D", "#E11D48", "#0EA5E9", "#22C55E", "#A3A3A3"];
  const field = (id, label, control) => `<label class="kp-field" for="${id}"><span>${label}</span>${control}</label>`;
  return `<form class="ac-setup" id="pv-config">
    ${field("pv-display", phrase("Name"), `<input id="pv-display" maxlength="40" value="${esc(one.name)}" placeholder="${esc(one.label)}">`)}
    <div class="kp-field"><span>${phrase("Color")}</span><div class="pv-swatches" id="pv-swatches">${swatches.map((hex) => `<button type="button" class="pv-swatch${hex.toLowerCase() === String(one.color).toLowerCase() ? " on" : ""}" data-pv-swatch="${hex}" style="--pv-color:${hex}" aria-label="${hex}"></button>`).join("")}<input id="pv-color" value="${esc(one.color)}" maxlength="9" placeholder="#RRGGBB" aria-label="${phrase("Color")}"></div></div>
    ${field("pv-binary", phrase("Program"), `<input id="pv-binary" value="${esc(one.binary)}" placeholder="${esc(one.path || phrase("Found on its own"))}" spellcheck="false">`)}
    ${field("pv-args", phrase("Launch options"), `<input id="pv-args" value="${esc((one.args || []).join(" "))}" placeholder="--profile work" spellcheck="false">`)}
    <div class="kp-field"><span>${phrase("Variables")}</span><div class="pv-env" id="pv-env">${envRows.map(([k, v]) => envRowHtml(k, v)).join("")}</div><button type="button" class="cell-bt" id="pv-env-add">${phrase("Add variable")}</button></div>
    <dl class="ac-where"><dt>${phrase("Terminal account")}</dt><dd>${esc(tildeHome(one.home) || one.home)}</dd><dt>${phrase("Other accounts")}</dt><dd>${esc(tildeHome(one.accountsRoot) || one.accountsRoot)}</dd></dl>
    <span class="ac-acts"><button type="submit" class="cell-bt main" id="pv-save">${phrase("Save")}</button><span id="pv-form-said" role="status"></span></span>
  </form>`;
}

function envRowHtml(k = "", v = "") {
  return `<div class="pv-env-row"><input class="pv-env-k" value="${esc(k)}" placeholder="NAME" spellcheck="false" aria-label="${phrase("variable")}"><input class="pv-env-v" value="${esc(v)}" placeholder="${phrase("value")}" spellcheck="false" aria-label="${phrase("value")}"><button type="button" class="nbtn danger pv-env-drop" title="${phrase("remove")}">×</button></div>`;
}

async function tellProvider(action, payload) {
  const r = await fetch("/api/provider", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, ...payload }) });
  return r.json();
}

async function toggleProvider(id, enabled) {
  const one = providerOf(id);
  if (!one?.installed) return;
  one.enabled = enabled;
  paintProviders();
  const d = await tellProvider("toggle", { provider: id, enabled });
  if (d.error) st.providersTrouble = d.error;
  PV_MODELS.delete(id);
  await pullProviders(true);
}

function selectProvider(id) {
  st.providerOpen = id;
  hostsPainted = "";
  st.providerMenu = "";
  st.providerDrawer = null;
  st.providerAddOpen = false;
  st.providerToast = "";
  paintProviders();
  if (st.providerTab === "models" && id !== CHATS_VIEW) pullProviderModels(id);
}

function pickTab(key) {
  st.providerTab = key;
  st.providerMenu = "";
  st.providerDrawer = null;
  st.providerToast = "";
  paintProviders();
  if (key === "models") pullProviderModels(st.providerOpen);
}

function showAddField() {
  const target = st.providerAddMode === "api" ? $("pv-api-name") : $("pv-name");
  target?.focus();
  target?.closest(".ac-add")?.scrollIntoView({ block: "nearest" });
}

function toggleAddPanel(force, mode) {
  st.providerMenu = "";
  st.providerDrawer = null;
  st.providerAddOpen = typeof force === "boolean" ? force : !st.providerAddOpen;
  if (mode) st.providerAddMode = mode;
  paintProviders();
  if (st.providerAddOpen) {
    queueMicrotask(() => {
      showAddField();
    });
  }
}

function setAddMode(mode) {
  st.providerAddMode = mode === "api" ? "api" : "oauth";
  paintProviders();
  queueMicrotask(() => {
    showAddField();
  });
}

function toggleMenu(name) {
  st.providerMenu = st.providerMenu === name ? "" : name;
  paintProviders();
}

function openDrawer(name, kind) {
  const one = providerOf(st.providerOpen);
  if (!one) return;
  st.providerMenu = "";
  const same = st.providerDrawer && st.providerDrawer.provider === one.id && st.providerDrawer.name === name && st.providerDrawer.kind === kind;
  st.providerDrawer = same ? null : { provider: one.id, name, kind };
  paintProviders();
  if (!same) {
    queueMicrotask(() => {
      const selector = kind === "rename" ? `[data-pv-rename-input="${name}"]` : `[data-pv-budget-input="${name}"]`;
      document.querySelector(selector)?.focus();
    });
  }
}

function closeDrawer() {
  if (!st.providerDrawer) return;
  st.providerDrawer = null;
  paintProviders();
}

async function pullProviderModels(id, refresh = false) {
  if (!id) return;
  if (!refresh && PV_MODELS.has(id)) return paintProviders();
  if (st.providerModelsAsked === id) return;
  st.providerModelsAsked = id;
  PV_MODELS.set(id, { models: null, error: phrase("asking {agent} what it can run…", { agent: providerName(id) }) });
  paintProviders();
  const answer = await fetch(`/api/catalog?agent=${encodeURIComponent(id)}`).then((r) => r.json()).catch(() => null);
  st.providerModelsAsked = "";
  PV_MODELS.set(id, answer?.models?.length ? { models: answer.models, error: "" } : { models: [], error: answer?.error || "" });
  paintProviders();
}

async function placeAccount(name, to) {
  const one = providerOf(st.providerOpen);
  if (!one) return;
  const order = accountRows(one).map((row) => row.name);
  const from = order.indexOf(name);
  if (from < 0 || to < 0 || to >= order.length || to === from) return;
  order.splice(to, 0, ...order.splice(from, 1));
  one.order = order;
  paintProviders();
  const d = await tellProvider("order", { provider: one.id, order });
  if (d.error) st.providerToast = d.error;
  await pullProviders(true);
}

async function moveAccount(name, by) {
  const one = providerOf(st.providerOpen);
  if (!one) return;
  st.providerMenu = "";
  const order = (one.order?.length ? one.order : one.accounts.map((a) => a.name)).slice();
  const i = order.indexOf(name);
  const j = i + by;
  if (i < 0 || j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j], order[i]];
  one.order = order;
  paintProviders();
  const d = await tellProvider("order", { provider: one.id, order });
  if (d.error) st.providersTrouble = d.error;
  await pullProviders(true);
}

async function makePrimaryAccount(name) {
  const one = providerOf(st.providerOpen);
  if (!one) return;
  st.providerMenu = "";
  const existing = one.accounts.map((a) => a.name);
  const order = (one.order?.length ? one.order : existing).slice();
  for (const item of existing) if (!order.includes(item)) order.push(item);
  const next = [name, ...order.filter((item) => item !== name)];
  one.order = next;
  const held = one.accounts.find((a) => a.name === name);
  if (held?.paused) {
    held.paused = false;
    await tellProvider("pause", { provider: one.id, name, paused: false }).catch(() => {});
  }
  const label = accountDisplayName(held || { name });
  st.providerToast = phrase("{name} is now the default account", { name: label });
  paintProviders();
  const d = await tellProvider("order", { provider: one.id, order: next });
  if (d.error) st.providersTrouble = d.error;
  await pullProviders(true);
}

async function saveAccountLabel(name, rawLabel) {
  const one = providerOf(st.providerOpen);
  if (!one) return;
  const d = await tellProvider("label", { provider: one.id, name, label: String(rawLabel || "").trim() });
  if (d.error) {
    st.providerToast = d.error;
    paintProviders();
    return;
  }
  st.providerDrawer = null;
  st.providerToast = d.label ? phrase("Label saved as {name}", { name: d.label }) : phrase("Custom label cleared");
  await pullProviders(true);
}

async function saveInlineApiLimit(name, budgetUsd, renewsOn) {
  const one = providerOf(st.providerOpen);
  if (!one) return;
  const d = await tellProvider("api-key", { provider: one.id, name, key: "", budgetUsd: Number(budgetUsd), renewsOn: Number(renewsOn) });
  if (d.error) {
    st.providerToast = d.error;
    paintProviders();
    return;
  }
  st.providerDrawer = null;
  st.providerToast = phrase("Monthly limit updated");
  await pullProviders(true);
}

async function togglePauseAccount(name) {
  const one = providerOf(st.providerOpen);
  if (!one) return;
  st.providerMenu = "";
  const held = one.accounts.find((a) => a.name === name);
  if (!held) return;
  const nextPaused = !held.paused;
  held.paused = nextPaused;
  const label = accountDisplayName(held);
  st.providerToast = nextPaused
    ? phrase("{name} paused in the hive", { name: label })
    : phrase("{name} resumed in the hive", { name: label });
  paintProviders();
  const d = await tellProvider("pause", { provider: one.id, name, paused: nextPaused });
  if (d.error) st.providersTrouble = d.error;
  await pullProviders(true);
}

async function signOutAccount(name) {
  const one = providerOf(st.providerOpen);
  if (!one) return;
  st.providerMenu = "";
  const homeShort = tildeHome(one.home) || one.home;
  const sure = cellOn() ? await ask(...sureOf("signOut", { provider: esc(one.name) })) : await ask(
    phrase("Sign out of the {provider} CLI?", { provider: esc(one.name) }),
    phrase("Signs out of <b>{path}</b> without deleting settings, skills or plugins. Your terminal CLI will also be signed out.", { path: esc(homeShort) }),
    phrase("sign out")
  );
  if (!sure) return;
  const d = await tellProvider("sign-out", { provider: one.id, name });
  if (d.error) {
    st.providerToast = d.error;
    paintProviders();
    return;
  }
  st.providerToast = phrase("Signed out of {path}", { path: homeShort });
  await pullProviders(true);
}

async function switchAccount(name) {
  const one = providerOf(st.providerOpen);
  if (!one) return;
  st.providerMenu = "";
  const isDefault = name === "default";
  if (isDefault) {
    const homeShort = tildeHome(one.home) || one.home;
    const sure = cellOn() ? await ask(...sureOf("switch", { provider: esc(one.name) })) : await ask(
      phrase("Switch the {provider} CLI account?", { provider: esc(one.name) }),
      phrase("This signs out of <b>{path}</b> and opens a new sign-in. It also changes the account used by {provider} in your terminal.", { path: esc(homeShort), provider: esc(one.name) }),
      phrase("switch account")
    );
    if (!sure) return;
  }
  await signIn(name, { replace: true });
}

const shownName = (one, name) => accountDisplayName(one.accounts.find((held) => held.name === name) || { name });

async function removeAccount(name) {
  const one = providerOf(st.providerOpen);
  if (!one) return;
  st.providerMenu = "";
  const sure = cellOn() ? await ask(...sureOf("remove", { name: shownName(one, name) })) : await ask(
    phrase("Remove the login {name}?", { name: esc(name) }),
    phrase("The folder that holds this sign-in for {provider} is deleted. Chats on it keep running until they close; the sign-in itself is not revoked anywhere else.", { provider: esc(one.name) }),
    phrase("remove it")
  );
  if (!sure) return;
  const d = await tellProvider("remove", { provider: one.id, name });
  if (d.error) st.providersTrouble = d.error;
  await pullProviders(true);
}

function sayNickname(text, targetId = "pv-name") {
  const errId = targetId === "pv-api-name" ? "pv-api-name-err" : "pv-name-err";
  const err = $(errId);
  if (!err) return;
  err.textContent = text;
  err.hidden = !text;
  $(targetId)?.classList.toggle("wrong", !!text);
}

async function signIn(name, { replace = false } = {}) {
  const one = providerOf(st.providerOpen);
  if (!one) return;
  const held = providerAccounts(one.id).find((a) => a.name === name);
  const button = $("pv-signin");
  if (button && !replace) { button.disabled = true; button.textContent = phrase("opening the sign-in…"); }
  const d = await tellProvider("sign-in", { provider: one.id, name, replace });
  if (button && !replace) { button.disabled = false; button.textContent = phrase("Sign in to {name}", { name: one.name }); }
  if (d.error) {
    if (replace || !$("pv-name-err")) { st.providerToast = d.error; paintProviders(); return; }
    return sayNickname(d.error);
  }
  st.providerAddOpen = false;
  st.providerLogin = {
    provider: one.id,
    name,
    displayName: accountDisplayName(held || { name }),
    replace,
    beforeEmail: held?.email || "",
    beforeTier: held?.tier || "",
    seenOut: !held?.loggedIn,
    text: d.text || "",
    url: d.url || "",
    direct: !!d.direct,
    code: d.code || "",
    done: false,
    since: Date.now(),
    staleCode: null,
  };
  const login = st.providerLogin;
  window.hiveSignInCode?.read?.().then((held) => { login.staleCode = held?.code || ""; }, () => { login.staleCode = ""; });
  paintProviders();
  every("pv-login", PV_LOGIN_BEAT, watchLogin);
  if (d.url) openOutside(d.url);
}

function sayApiKey(text) {
  const err = $("pv-key-err");
  if (!err) return;
  err.textContent = text;
  err.hidden = !text;
  $("pv-key")?.classList.toggle("wrong", !!text);
}

async function saveApiKey() {
  const one = providerOf(st.providerOpen);
  if (!one) return;
  const inputEl = $("pv-api-name") || $("pv-name");
  const targetId = inputEl?.id || "pv-api-name";
  const name = (inputEl?.value || "").trim().toLowerCase();
  const held = providerAccounts(one.id).find((a) => a.name === name);
  const trouble = held?.apiKey ? "" : nicknameTrouble(name);
  sayNickname(trouble, targetId);
  if (trouble) return inputEl?.focus();
  const key = ($("pv-key")?.value || "").trim();
  if (!key && !held?.apiKey) {
    sayApiKey(phrase("paste a key from Anthropic (sk-ant-…) or from the Vercel AI Gateway (vck_…)"));
    return $("pv-key")?.focus();
  }
  sayApiKey("");
  const button = $("pv-apikey");
  const buttonSaid = button?.textContent || "";
  if (button) { button.disabled = true; button.textContent = phrase("checking the key…"); }
  const d = await tellProvider("api-key", { provider: one.id, name, key, budgetUsd: Number($("pv-budget")?.value), renewsOn: Number($("pv-renews")?.value) });
  if (button) { button.disabled = false; button.textContent = buttonSaid; }
  if (d.error) return sayApiKey(d.error);
  if ($("pv-key")) $("pv-key").value = "";
  if (inputEl) inputEl.value = "";
  st.providerAddOpen = false;
  st.providerToast = phrase("API key {name} saved", { name });
  await pullProviders(true);
  paintProviders();
}

async function addAccount() {
  const name = ($("pv-name")?.value || "").trim().toLowerCase();
  const trouble = nicknameTrouble(name);
  sayNickname(trouble, "pv-name");
  if (trouble) return $("pv-name")?.focus();
  await signIn(name);
}

async function watchLogin() {
  const login = st.providerLogin;
  if (!login || !providersOnScreen()) return stopBeat("pv-login");
  fitLogin();
  if (Date.now() - (login.checked || 0) > 4000) {
    await pullProviders(true);
    login.checked = Date.now();
  }
  if (!st.providerLogin || st.providerLogin !== login) return;
  const held = providerAccounts(login.provider).find((a) => a.name === login.name);
  if (login.replace && !held?.loggedIn) login.seenOut = true;
  const switched = !login.replace || login.seenOut || (held?.email || "") !== login.beforeEmail || (held?.tier || "") !== login.beforeTier;
  if (held?.loggedIn && switched && !login.done) {
    login.done = true;
    const hint = $("pv-login-hint");
    if (hint) hint.textContent = phrase("signed in — this login is ready for chats");
    tellProvider("close", { provider: login.provider }).catch(() => {});
    stopBeat("pv-login");
    setTimeout(() => { if (st.providerLogin === login) { st.providerLogin = null; teardownLoginTerminal(); paintProviders(); } }, 4000);
  }
}

async function pasteSignInCode() {
  const login = st.providerLogin;
  const ws = loginTerm?.ws;
  if (!login || login.done || login.staleCode === null || ws?.readyState !== 1 || !window.hiveSignInCode?.read) return;
  const { code = "" } = (await window.hiveSignInCode.read().catch(() => null)) || {};
  if (!code || code === login.staleCode || code === login.pastedCode || st.providerLogin !== login || loginTerm?.ws !== ws) return;
  login.pastedCode = code;
  ws.send(code);
  setTimeout(() => { if (ws.readyState === 1) ws.send("\r"); }, 150);
  login.checked = 0;
  const hint = $("pv-login-hint");
  if (hint) hint.textContent = phrase("pasted the code from the sign-in page — checking the login…");
}

window.addEventListener("focus", () => { pasteSignInCode(); });

function closeLogin() {
  const login = st.providerLogin;
  if (!login) return;
  st.providerLogin = null;
  stopBeat("pv-login");
  teardownLoginTerminal();
  tellProvider("close", { provider: login.provider }).catch(() => {});
  paintProviders();
}

function readConfigForm() {
  const args = ($("pv-args")?.value || "").trim().split(/\s+/).filter(Boolean);
  const env = {};
  for (const row of document.querySelectorAll("#pv-env .pv-env-row")) {
    const k = row.querySelector(".pv-env-k")?.value.trim() || "";
    const v = row.querySelector(".pv-env-v")?.value || "";
    if (k) env[k] = v;
  }
  return { name: ($("pv-display")?.value || "").trim(), color: ($("pv-color")?.value || "").trim(), binary: ($("pv-binary")?.value || "").trim(), args, env };
}

async function saveConfigForm() {
  const one = providerOf(st.providerOpen);
  if (!one) return;
  const said = $("pv-form-said");
  const patch = readConfigForm();
  if (patch.color && !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(patch.color)) { if (said) said.textContent = phrase("the colour should be hex, like #CD694A"); return; }
  if (said) said.textContent = phrase("saving…");
  const d = await tellProvider("settings", { provider: one.id, ...patch });
  if (d.error) { if (said) said.textContent = d.error; return; }
  await pullProviders(true);
  hostsPainted = "";
  paintProviders();
  const again = $("pv-form-said");
  if (again) again.textContent = phrase("saved");
}

function checkProviders() {
  st.providersCheckedAt = 0;
  paintProviders();
  PV_MODELS.clear();
  pullProviders(true).then(() => { if (st.providerTab === "models") pullProviderModels(st.providerOpen); });
}

function openProviders(id = "") {
  releaseKeyboard();
  if (prsOnScreen()) closePrs();
  if (usageOnScreen()) closeUsage();
  if (worktreesOnScreen()) closeWorktrees();
  if (portariaOnScreen()) closePortaria();
  if (id) st.providerOpen = id;
  st.accountsView = id === CHATS_VIEW ? "chats" : "";
  $("providers").hidden = false;
  hostsPainted = "";
  paintProviders();
  if (cellOn()) showGroup(id);
  pullProviders(!st.providersAsked);
  every("providers", PV_BEAT, () => pullProviders());
  every("pv-chats", 2000, repaintChatsLogins);
  if (st.providerLogin) every("pv-login", PV_LOGIN_BEAT, watchLogin);
}

async function closeProviders() {
  if (st.providerLogin && !st.providerLogin.done) {
    const drop = cellOn() ? await ask(...sureOf("leave", { name: esc(st.providerLogin.displayName || st.providerLogin.name) })) : await ask(
      phrase("A sign-in is still open"),
      phrase("The window is still waiting on the sign-in for <b>{name}</b>. Closing this screen drops it, and the login stays signed out.", { name: esc(st.providerLogin.name) }),
      phrase("abandon it")
    );
    if (!drop) return;
    closeLogin();
  }
  st.providerMenu = "";
  st.providerDrawer = null;
  st.providerToast = "";
  $("providers").hidden = true;
  stopBeat("providers");
  stopBeat("pv-chats");
  stopBeat("pv-login");
  teardownLoginTerminal();
}

function showGroup(id) {
  if (id && id !== CHATS_VIEW) requestAnimationFrame(() => document.querySelector(`#providers [data-ac-group="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" }));
}

function standOn(id) {
  if (st.providerOpen === id) return;
  st.providerOpen = id;
  st.providerDrawer = null;
  st.providerAddOpen = false;
  st.providerToast = "";
  hostsPainted = "";
}

function showPlace(view, id = "") {
  if (id) standOn(id);
  else if (st.providerOpen === CHATS_VIEW) st.providerOpen = st.providers[0]?.id || "";
  st.accountsView = view;
  st.providerToast = "";
  hostsPainted = "";
  paintProviders();
  $("providers").scrollTop = 0;
  if (view === "models") pullProviderModels(id);
  requestAnimationFrame(() => $("providers").querySelector(view ? "[data-ac-back]" : id ? `[data-ac-more="${CSS.escape(id)}"]` : "[data-ac-chats]")?.focus({ preventScroll: true }));
}

function menuUnder(button, items) {
  const box = button.getBoundingClientRect();
  openContextMenu(items, { x: box.right - 200, y: box.bottom + 4, owner: button, label: button.getAttribute("aria-label") || "", byKey: true });
}

function openGroupMenu(id, button) {
  const one = providerOf(id);
  if (!one) return;
  menuUnder(button, groupMenu(one, {
    models: () => showPlace("models", id),
    setup: () => showPlace("setup", id),
    check: () => { standOn(id); checkProviders(); },
    update: () => { standOn(id); sayUpdate(id); },
    toggle: () => { standOn(id); toggleProvider(id, !one.enabled); }
  }));
}

function openAccountMenu(id, name, button) {
  const one = providerOf(id);
  const row = one && accountRows(one).find((held) => held.name === name);
  if (!row) return;
  const on = (act) => () => { standOn(id); act(); };
  menuUnder(button, accountMenu(row, {
    makePrimary: on(() => makePrimaryAccount(name)),
    rename: on(() => openDrawer(name, "rename")),
    editApi: on(() => openDrawer(name, "edit-api")),
    switchAccount: on(() => switchAccount(name)),
    togglePause: on(() => togglePauseAccount(name)),
    signOut: on(() => signOutAccount(name)),
    remove: on(() => removeAccount(name))
  }));
}

function stepBackInProviders() {
  if (!cellOn() || !providersOnScreen()) return false;
  if (contextMenuOpen()) return closeContextMenu(true), true;
  if (st.providerDrawer || st.providerAddOpen) {
    const from = st.providerDrawer ? `[data-pv-menu="${CSS.escape(st.providerDrawer.name)}"]` : `[data-pv-add-toggle="${CSS.escape(st.providerOpen)}"]`;
    st.providerDrawer = null;
    st.providerAddOpen = false;
    paintProviders();
    requestAnimationFrame(() => $("providers").querySelector(from)?.focus({ preventScroll: true }));
    return true;
  }
  if (!st.accountsView) return false;
  placeActions.home();
  return true;
}

async function sayUpdate(id) {
  await updateAgentNow(id);
  st.providerToast = st.agentUpdateSaid[id] || "";
  paintProviders();
}

const rowsOf = (id) => [...document.querySelectorAll(`#providers [data-ac-group="${CSS.escape(id)}"] [data-ac-row]`)];

const placeActions = {
  home: () => showPlace("", st.accountsView === "chats" ? "" : st.providerOpen),
  chats: () => showPlace("chats"),
  again: () => pullProviders(true).then(() => paintProviders()),
  others: () => { st.accountsMore = !st.accountsMore; paintProviders(); },
  add: (id) => { standOn(id); toggleAddPanel(true, "oauth"); },
  closeDrawer,
  toggle: (id, on) => { standOn(id); toggleProvider(id, on); },
  update: (id) => { standOn(id); sayUpdate(id); },
  install: installAgentNow,
  use: (id, name) => { standOn(id); makePrimaryAccount(name); },
  signIn: (id, name) => { standOn(id); signIn(name); },
  groupMenu: openGroupMenu,
  accountMenu: openAccountMenu,
  drag: (id, name, down) => {
    if (down.button !== 0) return;
    down.preventDefault();
    const rows = rowsOf(id);
    dragRow({ row: rows.find((one) => one.dataset.acRow === name), rows, down, done: (to) => { standOn(id); placeAccount(name, to); } });
  },
  nudge: (id, name, ev) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[ev.key];
    if (!step) return;
    ev.preventDefault();
    ev.stopPropagation();
    standOn(id);
    placeAccount(name, rowsOf(id).findIndex((one) => one.dataset.acRow === name) + step);
    requestAnimationFrame(() => rowsOf(id).find((one) => one.dataset.acRow === name)?.querySelector(".ac-grip")?.focus());
  },
  chatsMove: moveChatsLogin,
  chatsUndo: (name) => undoChatLogin(name, chatsLoginsHooks),
  chatsAlong: (name, on) => setChatsAlong(name, on, chatsLoginsHooks.repaint),
  chatsQuery: (text) => { st.chatsLoginsQuery = String(text || ""); paintProviders(); }
};

solidMounts.push((hive) => {
  providersSolid = hive.mountProviders($("providers"), {
    actions: {
      place: placeActions,
      select: selectProvider,
      toggle: toggleProvider,
      tab: pickTab,
      check: checkProviders,
      update: updateAgentNow,
      install: installAgentNow,
      move: moveAccount,
      makePrimary: makePrimaryAccount,
      remove: removeAccount,
      signIn,
      switchAccount,
      signOut: signOutAccount,
      togglePause: togglePauseAccount,
      toggleMenu,
      openDrawer,
      closeDrawer,
      saveLabel: saveAccountLabel,
      saveApiLimit: saveInlineApiLimit,
      toggleAdd: toggleAddPanel,
      chatsMove: moveChatsLogin,
      chatsUndo: (name) => undoChatLogin(name, chatsLoginsHooks),
      chatsAlong: (name, on) => setChatsAlong(name, on, chatsLoginsHooks.repaint),
      chatsQuery: (text) => { st.chatsLoginsQuery = String(text || ""); paintProviders(); },
      chatsAgent: (id) => { st.chatsLoginsAgent = id; paintProviders(); },
    }
  });
});

document.addEventListener("hive:look", () => {
  hostsPainted = "";
  if (providersOnScreen()) paintProviders();
});

document.addEventListener("hive:limits", () => {
  if (providersOnScreen()) paintProviders();
});

$("providers").addEventListener("click", (ev) => {
  const t = ev.target.closest("button, a");
  if (!t) {
    if (st.providerMenu && !ev.target.closest(".pv-row-menu")) {
      st.providerMenu = "";
      paintProviders();
    }
    return;
  }
  if (st.providerMenu && !t.closest(".pv-row-menu") && !t.dataset.pvMenu) {
    st.providerMenu = "";
    paintProviders();
  }
  if (t.id === "pv-signin") return void addAccount();
  if (t.id === "pv-apikey") return void saveApiKey();
  if (t.id === "pv-login-close") return void closeLogin();
  if (t.id === "pv-add-close" || t.dataset.pvAddCancel) return void toggleAddPanel(false);
  if (t.dataset.pvAddMode) return void setAddMode(t.dataset.pvAddMode);
  if (t.id === "pv-env-add") return void $("pv-env")?.insertAdjacentHTML("beforeend", envRowHtml());
  if (t.classList.contains("pv-env-drop")) return void t.closest(".pv-env-row")?.remove();
  if (t.dataset.pvSwatch) {
    const input = $("pv-color");
    if (input) input.value = t.dataset.pvSwatch;
    for (const other of document.querySelectorAll("#pv-swatches .pv-swatch")) other.classList.toggle("on", other === t);
  }
});

$("providers").addEventListener("submit", (ev) => {
  if (ev.target.id === "pv-config") {
    ev.preventDefault();
    saveConfigForm();
    return;
  }
  if (ev.target.dataset.pvRenameForm) {
    ev.preventDefault();
    const input = ev.target.querySelector("[data-pv-rename-input]");
    saveAccountLabel(ev.target.dataset.pvRenameForm, input?.value || "");
    return;
  }
  if (ev.target.dataset.pvApiForm) {
    ev.preventDefault();
    const budget = ev.target.querySelector("[data-pv-budget-input]")?.value;
    const renews = ev.target.querySelector("[data-pv-renews-input]")?.value;
    saveInlineApiLimit(ev.target.dataset.pvApiForm, budget, renews);
  }
});

$("providers").addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && (st.providerMenu || st.providerDrawer)) {
    ev.preventDefault();
    st.providerMenu = "";
    st.providerDrawer = null;
    paintProviders();
    ev.stopPropagation();
    return;
  }
  if (ev.key === "Enter" && ev.target.id === "pv-name") { ev.preventDefault(); addAccount(); }
  if (ev.key === "Enter" && (ev.target.id === "pv-key" || ev.target.id === "pv-api-name")) { ev.preventDefault(); saveApiKey(); }
  ev.stopPropagation();
});

$("providers").addEventListener("input", (ev) => {
  if (ev.target.id === "pv-name" || ev.target.id === "pv-api-name") {
    const name = ev.target.value.trim().toLowerCase();
    const targetId = ev.target.id;
    const errId = targetId === "pv-api-name" ? "pv-api-name-err" : "pv-name-err";
    if (!name) return sayNickname("", targetId);
    if ($(errId)?.hidden && !LOOKS_LIKE_EMAIL.test(name)) return;
    sayNickname(nicknameTrouble(name), targetId);
  }
});


export { attachLoginTerminal, fitLogin, teardownLoginTerminal, accountDisplayName, apiKeyRoomSay, apiKeySay, saveApiKey, agentsAtRisk, agentsBehind, compatSay, updateAgentNow, versionSay, LOOKS_LIKE_EMAIL, NICKNAME_OK, PV_BEAT, accountRoomSay, accountSaid, checkedSay, closeLogin, closeProviders, configFormHtml, loginForNewChat, loginHasRoom, makePrimaryAccount, nicknameTrouble, openProviders, paintProviders, providerAccounts, providerColor, providerName, providerOf, providerReady, providerWhyNot, providersOnScreen, stepBackInProviders, providersViewModel, pullAccounts, pullProviders, readyAgents, saveAccountLabel, saveInlineApiLimit, signOutAccount, statusOf, switchAccount, toggleAddPanel, togglePauseAccount, updateNoticeSay, whoSay };
