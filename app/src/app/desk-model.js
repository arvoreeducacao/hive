import { mutedBy } from "./notice-gate.js";
import { resetOf } from "./limit-pace.js";
import { DOING, SAID_MAX, doingSaid, plainSaid } from "../../../server/sync/doing-said.mjs";

const PLANS_MAX = 2;
const HOT_AT = 80;

const TURN = { needs: 0, answered: 1, failed: 1, working: 2, idle: 3 };

const isChat = (seat) => !seat.of && seat.kind !== "shell";

function stateFor(seat, { look, mark, unread, now }) {
  if (mutedBy(mark, now)) return "idle";
  if (look.status === "input" || look.status === "approval" || look.status === "secret") return "needs";
  if (look.busy) return "working";
  if (!unread && !mark?.unread && !mark?.wokeAt) return "idle";
  return look.status === "failed" || look.status === "limited" ? "failed" : "answered";
}

const questionOf = (seat) => (Array.isArray(seat.asks) ? seat.asks : []).find((one) => one?.questions?.length) || null;

function rootsOf(seats) {
  const byName = new Map(seats.map((one) => [one.name, one]));
  return (seat) => {
    const seen = new Set();
    let at = seat;
    while (at.by && at.by !== at.name && byName.has(at.by) && !seen.has(at.name)) {
      seen.add(at.name);
      at = byName.get(at.by);
    }
    return at.name;
  };
}

const FALLBACK = { needs: "Waiting for you", answered: "Finished", failed: "Stopped with an error", working: "Working", idle: "Idle" };

function lineFor(state, speaker, { doing, say }) {
  const said = state === "needs" ? questionOf(speaker)?.questions[0].question
    : state === "working" ? doingSaid(doing, say) || (speaker.structured ? "" : speaker.summary)
      : speaker.finish?.text || speaker.summary;
  return plainSaid(said) || say(FALLBACK[state]);
}

const kidsSaid = (n, say) => say(n === 1 ? "{n} subchat working" : "{n} subchats working", { n });

function planFor(doing) {
  const plan = doing?.plan;
  return plan && plan.total > 1 && plan.done < plan.total ? { done: plan.done, total: plan.total } : null;
}

function chatRow(seat, state, speaker, kids, { doingOf, say }) {
  const doing = state === "working" ? doingOf(speaker.name) : null;
  const byKids = state === "working" && !speaker.turnSince && kids.length > 0;
  const since = byKids ? kids.map((one) => String(one.turnSince || "")).filter(Boolean).sort()[0] : speaker.turnSince;
  return {
    name: seat.name,
    title: String(seat.title || seat.name),
    state,
    kids: kids.length,
    at: String((state === "needs" ? questionOf(speaker)?.at : "") || (state === "working" ? "" : speaker.finish?.at) || since || ""),
    line: byKids ? kidsSaid(kids.length, say) : lineFor(state, speaker, { doing, say }),
    plan: planFor(doing),
    ...(speaker === seat ? {} : { to: speaker.name })
  };
}

function placesOf(open, rootOf, chats) {
  const roots = new Map(chats.map((one) => [one.name, rootOf(one)]));
  const places = new Map();
  for (const name of open) {
    const root = roots.get(name);
    if (root && !places.has(root)) places.set(root, places.size);
  }
  return places;
}

function chatRows(seats, { lookOf, markOf, unreadOf, isArchived, doingOf = () => null, open = [], now, say }) {
  const all = seats.filter((one) => isChat(one) && !isArchived(one.name));
  const rootOf = rootsOf(all);
  const families = new Map(all.filter((one) => rootOf(one) === one.name).map((one) => [one.name, { seat: one, kids: [] }]));
  const stateOf = (seat) => stateFor(seat, { look: lookOf(seat), mark: markOf(seat.name), unread: unreadOf(seat), now });
  for (const one of all) if (rootOf(one) !== one.name) families.get(rootOf(one))?.kids.push(one);
  const rows = [];
  for (const { seat, kids } of families.values()) {
    if (mutedBy(markOf(seat.name), now)) continue;
    const own = stateOf(seat);
    const calling = own === "needs" ? null : kids.find((one) => stateOf(one) === "needs");
    const busy = kids.filter((one) => stateOf(one) === "working");
    const state = calling ? "needs" : own === "idle" && busy.length ? "working" : own;
    rows.push(chatRow(seat, state, calling || seat, busy, { doingOf, say }));
  }
  const places = placesOf(open, rootOf, all);
  const since = new Map(all.map((one) => [one.name, String(one.turnSince || one.finish?.at || "")]));
  const byTime = (one, other) => since.get(one.name).localeCompare(since.get(other.name)) || one.name.localeCompare(other.name);
  const waits = rows.filter((one) => one.state === "needs").sort(byTime);
  const calm = rows.filter((one) => one.state !== "needs");
  return {
    chats: [...waits, ...calm.filter((one) => places.has(one.name)).sort((one, other) => places.get(one.name) - places.get(other.name))],
    rest: calm.filter((one) => !places.has(one.name)).sort((one, other) => (TURN[one.state] - TURN[other.state]) || byTime(one, other))
  };
}

const percentOf = (one) => Math.max(0, Math.min(100, Math.round(Number(one.percent) || 0)));

const resetSaid = (one) => {
  const reset = resetOf(one);
  return reset ? new Date(reset).toISOString() : "";
};

const tightestOf = (limits) => limits.reduce((one, other) => (percentOf(other) > percentOf(one) ? other : one));

function planRows(accounts, { limitsOf, colorOf, brandOf, nameOf, meterName }) {
  const byProvider = new Map();
  for (const row of accounts) {
    if (row.signedIn === false) continue;
    const limits = limitsOf(row);
    if (!limits.length) continue;
    const key = row.provider || "claude";
    byProvider.set(key, [...(byProvider.get(key) || []), { row, limits, tightest: tightestOf(limits), percent: percentOf(tightestOf(limits)) }]);
  }
  return [...byProvider].slice(0, PLANS_MAX).map(([key, held]) => {
    const [freest, ...others] = [...held].sort((one, other) => one.percent - other.percent);
    return {
      key,
      name: nameOf(freest.row),
      color: colorOf(key),
      percent: freest.percent,
      hot: freest.percent >= HOT_AT,
      brand: brandOf(key),
      meters: freest.limits.map((one) => ({ name: meterName(one), percent: percentOf(one), hot: percentOf(one) >= HOT_AT, resets: resetSaid(one) })),
      accounts: others.length ? [freest, ...others].map((one) => ({ name: String(one.row.account || ""), percent: one.percent, resets: resetSaid(one.tightest) })) : []
    };
  }).filter((one) => one.brand);
}

export { DOING, FALLBACK, PLANS_MAX, SAID_MAX, chatRows, doingSaid, planRows, plainSaid, stateFor };
