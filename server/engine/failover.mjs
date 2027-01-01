import { existsSync } from "node:fs";
import { ACCOUNT_NAME, CLAUDE, DEFAULT_ACCOUNT, GUESSED_WAIT_MS, accountDir, accountOrder, accountUnder, hasRoom, noteBack, noteSpent, pickAccount, readAccountMeta, readLedger, withDryKeys } from "./accounts.mjs";

/* the part of a seat that moves it from a login with no room left to the next one
   down the order. Every driver has the same story: the turn ends on a refusal, the
   login is written down as spent for the whole machine, the next login with room
   takes the turn over, and the seat walks home once its own login has its hour
   back. What differs per agent is only how the running child is told about the
   new login, so that comes in as a callback. */
export const RESUME_SLACK_MS = 30000;

function firstBack(ledger, order) {
  return order
    .map((name) => ({ name, at: Number(ledger?.[name]?.until) || 0 }))
    .filter((one) => one.at > 0)
    .reduce((best, one) => (!best || one.at < best.at ? one : best), null);
}

function earliestReset(ledger, order, fallback) {
  return firstBack(ledger, order)?.at || fallback;
}

export function accountFailover({
  base,
  provider = CLAUDE,
  bornIn = "",
  home = "",
  leavesGoneLogin = false,
  emit = () => {},
  persist = () => {},
  apply = () => {},
  redo = () => false,
  keep = () => null,
  busy = () => false,
  refuses = () => "",
  guessedWait = GUESSED_WAIT_MS,
  later = (fn, ms) => { const timer = setTimeout(fn, ms); timer.unref?.(); return timer; },
  forget = (timer) => clearTimeout(timer),
  now = () => Date.now(),
}) {
  let accountName = accountUnder(base, provider, bornIn);
  let accountDirNow = accountName ? accountDir(base, provider, accountName) : bornIn ? String(bornIn) : "";
  let lost = "";
  if (leavesGoneLogin && accountName && !existsSync(accountDirNow)) {
    lost = accountName;
    accountName = "";
    accountDirNow = "";
  }
  const holds = (one) => one === DEFAULT_ACCOUNT || existsSync(accountDir(base, provider, one));
  let homeAccount = (home && holds(home) ? home : "") || accountName || DEFAULT_ACCOUNT;
  let handoffs = 0;
  let wake = null;
  let wakeAt = 0;
  let reread = false;
  async function ledgerWithKeys() {
    const ledger = await readLedger(base, provider).catch(() => ({}));
    const names = await accountOrder(base, homeAccount, provider).catch(() => []);
    return withDryKeys(base, provider, [...new Set([...names, homeAccount, accountName || DEFAULT_ACCOUNT])], ledger, now());
  }
  const refusesHere = (one) => refuses(one, accountDir(base, provider, one));
  const pausedAccounts = async () => new Set((await readAccountMeta(base, provider).catch(() => ({}))).paused || []);
  const resumableIn = (order, mine, paused = new Set()) => order.filter((one) => !paused.has(one) && (one === mine || !refusesHere(one)));

  /* the T3 idea of "continue where you left off": with every login spent, the seat
     waits for the earliest reset and runs the refused turn again by itself, instead
     of sitting there until somebody notices the limit came back. */
  function armResume(at) {
    if (wake) forget(wake);
    wakeAt = at;
    wake = later(() => { wake = null; resumeAfterSpent(); }, Math.max(RESUME_SLACK_MS, at - now()));
  }

  function planResume(until) {
    const at = (until || now() + guessedWait) + RESUME_SLACK_MS;
    armResume(at);
    persist({ resume_after_limit: { at, said: keep() } });
    emit({ type: "driver", subtype: "resume_planned", at: new Date(at).toISOString() });
  }

  function dropResume() {
    if (wake) forget(wake);
    wake = null;
    wakeAt = 0;
    persist({ resume_after_limit: null });
  }

  function restoreResume(plan) {
    const at = Number(plan?.at) || 0;
    if (!at || accountName === null) return false;
    armResume(at);
    return true;
  }

  async function replanResume() {
    if (accountName === null) return 0;
    const [ledger, order, paused] = await Promise.all([
      ledgerWithKeys(),
      accountOrder(base, homeAccount, provider).catch(() => []),
      pausedAccounts(),
    ]);
    planResume(earliestReset(ledger, resumableIn(order, accountName || DEFAULT_ACCOUNT, paused), 0));
    return wakeAt;
  }

  function cancelResume() {
    if (!wake) return false;
    dropResume();
    emit({ type: "driver", subtype: "resume_cancelled" });
    return true;
  }

  async function resumeAfterSpent() {
    if (accountName === null) return;
    if (busy()) return dropResume();
    const mine = accountName || DEFAULT_ACCOUNT;
    const [ledger, paused] = await Promise.all([ledgerWithKeys(), pausedAccounts()]);
    if (!hasRoom(ledger, mine) || paused.has(mine)) {
      const order = await accountOrder(base, homeAccount, provider).catch(() => []);
      const next = pickAccount({ order, current: mine, ledger, refuses: refusesHere, paused });
      if (!next) return planResume(0);
      try { moveTo(next === DEFAULT_ACCOUNT ? "" : next, "came-back"); } catch { return planResume(0); }
    } else {
      await noteBack(base, mine, provider).catch(() => {});
    }
    handoffs = 0;
    dropResume();
    if (redo()) emit({ type: "driver", subtype: "resumed_after_limit", account: accountName || DEFAULT_ACCOUNT });
  }

  async function resumeWhenRoomOpens() {
    if (accountName === null || !wake || busy()) return false;
    const mine = accountName || DEFAULT_ACCOUNT;
    const [ledger, order, paused] = await Promise.all([
      ledgerWithKeys(),
      accountOrder(base, homeAccount, provider).catch(() => []),
      pausedAccounts(),
    ]);
    const settled = now() - RESUME_SLACK_MS;
    const roomHere = !paused.has(mine) && hasRoom(ledger, mine, settled);
    if (!roomHere && !pickAccount({ order, current: mine, ledger, now: settled, refuses: refusesHere, paused })) return false;
    if (!wake || busy()) return false;
    await resumeAfterSpent();
    return true;
  }

  function moveTo(wanted, why = "asked") {
    if (wanted && !ACCOUNT_NAME.test(wanted)) throw new Error("no account goes by that name");
    const dir = accountDir(base, provider, wanted);
    if (dir && !existsSync(dir)) throw new Error(`this machine holds no account called ${wanted}`);
    const refusal = wanted === accountName ? "" : refusesHere(wanted || DEFAULT_ACCOUNT);
    if (refusal) throw new Error(refusal);
    const chosenByHand = why === "asked";
    if (chosenByHand) homeAccount = wanted || DEFAULT_ACCOUNT;
    if (wanted === accountName) {
      if (chosenByHand) persist({ home: homeAccount });
      return accountName;
    }
    accountName = wanted;
    accountDirNow = dir;
    apply({ name: accountName, dir, why });
    persist(chosenByHand ? { account: accountName, home: homeAccount } : { account: accountName });
    emit({ type: "driver", subtype: "account_changed", account: accountName, why });
    return accountName;
  }

  async function passTheTurnOn(spent) {
    if (accountName === null) return false;
    const mine = accountName || DEFAULT_ACCOUNT;
    if (spent.why === "login" && !reread) {
      reread = true;
      apply({ name: accountName, dir: accountDirNow, why: "relogin" });
      emit({ type: "driver", subtype: "login_reread", account: mine });
      return redo();
    }
    const until = spent.until || (spent.why === "login" ? 0 : Date.now() + guessedWait);
    await noteSpent(base, mine, { until, why: spent.why, says: spent.says, provider }).catch(() => {});
    const order = await accountOrder(base, homeAccount, provider).catch(() => []);
    if (handoffs >= Math.max(order.length, 2) * 2) {
      emit({ type: "driver", subtype: "account_handoff_stopped", account: mine });
      return false;
    }
    const [ledger, paused] = await Promise.all([ledgerWithKeys(), pausedAccounts()]);
    const next = pickAccount({ order, current: mine, ledger, refuses: refusesHere, paused });
    if (!next) {
      const candidates = resumableIn(order, mine, paused);
      const back = firstBack(ledger, candidates);
      emit({ type: "driver", subtype: "every_account_spent", account: mine, until: back?.at || until || null, back: back?.name || mine, why: spent.why, says: spent.says });
      if (spent.why === "spent" || spent.why === "budget") planResume(earliestReset(ledger, candidates, until));
      return false;
    }
    handoffs += 1;
    try {
      moveTo(next === DEFAULT_ACCOUNT ? "" : next, spent.why);
    } catch (no) {
      emit({ type: "driver", subtype: "warning", message: `this seat could not move to ${next}: ${String(no?.message || no)}` });
      return false;
    }
    emit({ type: "driver", subtype: "account_took_over", from: mine, account: next, why: spent.why, until: until || null });
    redo();
    return true;
  }

  async function turnEnded(spent) {
    if (spent && await passTheTurnOn(spent)) return true;
    if (!spent) {
      handoffs = 0;
      reread = false;
      if (wake) dropResume();
    }
    return false;
  }

  async function goHome() {
    if (accountName === null) return false;
    const mine = accountName || DEFAULT_ACCOUNT;
    if (mine === homeAccount || busy() || refusesHere(homeAccount)) return false;
    const [ledger, paused] = await Promise.all([ledgerWithKeys(), pausedAccounts()]);
    if (paused.has(homeAccount)) return false;
    if (!hasRoom(ledger, homeAccount)) return false;
    await noteBack(base, homeAccount, provider).catch(() => {});
    try {
      moveTo(homeAccount === DEFAULT_ACCOUNT ? "" : homeAccount, "came-back");
    } catch {
      return false;
    }
    handoffs = 0;
    emit({ type: "driver", subtype: "account_came_home", account: homeAccount, from: mine });
    return true;
  }

  async function lookForRoom() {
    return (await resumeWhenRoomOpens()) || goHome();
  }

  return {
    get name() { return accountName; },
    get lost() { return lost; },
    get dir() { return accountDirNow; },
    get home() { return homeAccount; },
    get handoffs() { return handoffs; },
    get resumeArmed() { return !!wake; },
    get resumeAt() { return wake ? wakeAt : 0; },
    resumeAfterSpent,
    resumeWhenRoomOpens,
    lookForRoom,
    restoreResume,
    replanResume,
    cancelResume,
    setHome(name) { if (name && holds(name)) homeAccount = name; },
    moveTo,
    passTheTurnOn,
    turnEnded,
    goHome,
  };
}
