import { spokenNow } from "/assets/i18n.mjs";
import { besideFits, besideModel } from "./beside.js";
import { $, createEffect, createRoot, on, phrase, st } from "./core.js";
import { goTo, pull } from "./focus-navigation.js";
import { bringBack } from "./history.js";
import { ago } from "./pod.js";
import { sentence } from "./sentence.js";
import { closeSeat } from "./tiles.js";
import { closeUsage, paintUsage, percentOf, usageBarsModel, usageOnScreen } from "./usage.js";

const LISTED = 20;

const DAY_MS = 86_400_000;

const LARGE_TOKENS = 200_000;

const ASK_EVERY_MS = 2000;

const QUIET_FOR_MS = 120_000;

st.usageChat = "";

st.usageSide = "main";

st.usageChatsWhole = false;

st.usageSizes = {};

st.usageSummaries = {};

st.usageRevive = { key: "", trouble: "" };

const usdOf = (rows) => rows.reduce((sum, row) => sum + row.usd, 0);

const noon = (date) => new Date(`${date}T12:00:00`).getTime();

const shortDate = (date) => new Date(noon(date)).toLocaleDateString(spokenNow(), { day: "2-digit", month: "2-digit" });

const daysBetween = (from, to) => Math.round((noon(to) - noon(from)) / DAY_MS);

const seatOf = (row) => (row.seat && (st.data?.sessions || []).find((one) => one.name === row.seat && one.where !== "cloud" && one.kind !== "shell")) || null;

const closedSaid = () => phrase("Closed").toLowerCase();

const titleOf = (row, seat = seatOf(row)) => seat?.title || row.title || phrase("Untitled chat");

function sizeSaid(tokens) {
  if (tokens < 1000) return String(tokens);
  if (tokens < 999_500) return phrase("{n}k", { n: Math.round(tokens / 1000) });
  return phrase("{n}M", { n: (tokens / 1_000_000).toLocaleString(spokenNow(), { maximumFractionDigits: 1 }) });
}

function sharesOf(parts) {
  const total = usdOf(parts);
  const shares = parts.map((part) => ({ ...part, exact: total ? (part.usd / total) * 100 : 0 }));
  let left = 100 - shares.reduce((sum, part) => sum + Math.floor(part.exact), 0);
  const extra = new Set([...shares].sort((a, b) => (b.exact % 1) - (a.exact % 1)).filter(() => left-- > 0).map((part) => part.key));
  return shares.map((part) => ({ ...part, percent: `${Math.floor(part.exact) + (extra.has(part.key) ? 1 : 0) || "<1"}%` }));
}

function chatsHeld() {
  const held = st.usage?.chats;
  const rows = held?.rows || [];
  const silent = Object.entries(Object.groupBy(held?.silent || [], (row) => row.agent)).map(([agent, chats]) => ({ key: `silent:${agent}`, agent, chats }));
  return { days: held?.days || [], rows, silent, total: usdOf(rows) };
}

function spanSaid(days, rows) {
  const first = days.find((_, at) => rows.some((row) => row.days[at] > 0));
  const past = first ? daysBetween(first, days.at(-1)) : 0;
  if (!first || first === days[0]) return phrase("Share of your usage in the last 7 days, on this computer");
  if (past === 0) return phrase("Share of your usage today, on this computer");
  return phrase("Share of your usage since {day}, on this computer", { day: past === 1 ? phrase("yesterday") : shortDate(first) });
}

function rowModel(row, { total, top }) {
  const seat = seatOf(row);
  return {
    key: row.session, title: titleOf(row, seat), dot: seat ? seat.state || "idle" : "gone",
    closed: seat ? "" : closedSaid(),
    bar: `${Math.max(1, Math.round((row.usd / top) * 100))}%`, percent: percentOf(row.usd, total),
    here: row.session === st.usageChat
  };
}

function listModel({ rows, silent, total }) {
  const left = rows.length - LISTED;
  const cut = left > 1 && !st.usageChatsWhole;
  const shown = cut ? rows.slice(0, LISTED) : rows;
  return {
    say: phrase("Heaviest chats"),
    rows: shown.map((row) => rowModel(row, { total, top: rows[0].usd })),
    more: cut ? { say: phrase("Show the other {n} chats", { n: left }), percent: percentOf(usdOf(rows.slice(LISTED)), total) } : null,
    silent: silent.map((one) => ({ key: one.key, title: `${sentence(one.agent)}, ${one.chats.length} ${one.chats.length === 1 ? "chat" : "chats"}`, said: phrase("does not report its spend"), here: one.key === st.usageChat }))
  };
}

const sizeOf = (row) => st.usageSizes[row.seat] || { tokens: row.context, summarized: false };

function stateSaid(row, seat) {
  if (!seat) return phrase("Closed, it no longer spends");
  if (seat.state === "working") return phrase("Working now");
  if (seat.state === "needs") return phrase("Waiting for you");
  const last = Math.max(Date.parse(row.last) || 0, Date.parse(seat.finish?.at || "") || 0);
  return phrase("Last reply {when} ago", { when: ago(new Date(last).toISOString()) });
}

function leavesIn(row, days) {
  const last = days.findLast((_, at) => row.days[at] > 0) || days.at(-1);
  const left = Math.max(1, days.length - daysBetween(last, days.at(-1)));
  return left === 1 ? phrase("tomorrow") : phrase("in {n} days", { n: left });
}

function factsOf(row, seat, size, { days, total }) {
  const share = { key: "share", label: phrase("Of your usage in the week"), value: percentOf(row.usd, total), small: "" };
  if (!seat) return [share, { key: "leaves", label: phrase("Leaves this list"), value: leavesIn(row, days), small: "" }];
  return size ? [share, { key: "size", label: phrase("Size of the conversation"), value: sizeSaid(size), small: phrase("tokens") }] : [share];
}

function daysModel(row, { days, total }) {
  const cols = usageBarsModel(days.map((date, at) => ({ date, value: row.days[at] })), (day) => shortDate(day.date), (day) => `${shortDate(day.date)} · ${percentOf(day.value, total)}`);
  const top = Math.max(...row.days);
  return cols.map((col, at) => ({ ...col, top: col.top ? percentOf(top, total) : "", height: row.days[at] ? Math.max(2, Math.round((row.days[at] / top) * 100)) : 0 }));
}

function spentOn(row) {
  return sharesOf([
    { key: "reread", say: phrase("Reading its own conversation again"), usd: row.reread_usd, why: { say: phrase("Why a chat reads itself again"), head: phrase("At every reply, the AI reads the whole conversation again"), more: phrase("The larger the conversation, the more it spends. Summarizing lowers the spend of the next replies.") } },
    { key: "reply", say: phrase("Answering"), usd: row.reply_usd },
    { key: "helpers", say: phrase("Helpers"), usd: row.helpers_usd }
  ].filter((part) => part.usd > 0));
}

function summaryModel(row, seat, { tokens, summarized }) {
  const asked = st.usageSummaries[row.seat];
  if (!seat || row.agent !== "claude" || !tokens) return { button: null, told: null };
  const button = { say: asked?.state === "asked" ? phrase("Summarizing") : phrase("Summarize the conversation"), busy: asked?.state === "asked" };
  if (asked?.state === "asked") return { button, told: seat.state === "working" && asked.waits ? { say: phrase("The summary starts when this answer ends") } : null };
  if (asked?.state === "failed") return { button, told: { say: [phrase("The summary failed"), asked.why].filter(Boolean).join(". "), bad: true } };
  if (!summarized) return { button, told: null };
  return { button: null, told: asked ? { say: phrase("Conversation summarized, from {before} to {after} tokens", { before: sizeSaid(asked.before), after: sizeSaid(tokens) }), good: true } : null };
}

function chatDetail(row, held) {
  const seat = seatOf(row);
  const size = sizeOf(row);
  const summary = summaryModel(row, seat, size);
  const reviving = st.usageRevive.key === row.session;
  const summarizeFirst = !!summary.button && size.tokens >= LARGE_TOKENS;
  return {
    key: row.session, title: titleOf(row, seat), said: stateSaid(row, seat),
    facts: factsOf(row, seat, size.tokens, held),
    days: { title: phrase("Day by day"), cols: daysModel(row, held) },
    parts: { title: phrase("What this chat spent on"), rows: spentOn(row) },
    told: reviving && st.usageRevive.trouble ? { say: st.usageRevive.trouble, bad: true } : summary.told,
    foot: seat
      ? { close: phrase("Close chat"), open: { say: phrase("Open chat"), main: !summarizeFirst }, summarize: summary.button && { ...summary.button, main: summarizeFirst } }
      : { resume: { say: reviving && !st.usageRevive.trouble ? phrase("Opening") : phrase("Resume chat"), busy: reviving && !st.usageRevive.trouble } }
  };
}

function silentDetail({ key, agent, chats }) {
  return { key, title: sentence(agent), said: phrase("Does not say how much each chat spends"), silent: { title: phrase("Chats of the last 7 days"), rows: chats.map((row) => ({ key: row.session, title: titleOf(row), dot: seatOf(row)?.state || "gone", closed: seatOf(row) ? "" : closedSaid() })) } };
}

function usageChatsModel() {
  const held = chatsHeld();
  const { rows, silent, days } = held;
  if (!rows.some((row) => row.session === st.usageChat) && !silent.some((one) => one.key === st.usageChat)) st.usageChat = rows[0]?.session || silent[0]?.key || "";
  const picked = rows.find((row) => row.session === st.usageChat);
  const quiet = silent.find((one) => one.key === st.usageChat);
  const beside = besideModel({ tab: st.usageSide, first: phrase("List"), sections: [] });
  return {
    kind: "chats", title: phrase("Heaviest chats"), facts: st.usage ? spanSaid(days, rows) : "", beside,
    why: { say: phrase("How this is counted"), head: phrase("An estimate by the Hive"), more: phrase("It adds up what each chat spent on this computer, on every account. The provider only says the total of the account.") },
    empty: st.usage && !rows.length && !silent.length ? { title: phrase("No chat spent in the last 7 days"), said: "", go: "" } : null,
    list: rows.length || silent.length ? listModel(held) : null,
    detail: picked ? chatDetail(picked, held) : quiet ? silentDetail(quiet) : null
  };
}

const rowPicked = () => chatsHeld().rows.find((row) => row.session === st.usageChat) || null;

const repaint = () => { if (usageOnScreen()) paintUsage({}); };

const askSize = async (seat) => (await fetch(`/api/seat/size?name=${encodeURIComponent(seat)}`)).json();

async function measure(row) {
  if (!row || !seatOf(row)) return;
  const said = await askSize(row.seat).catch(() => null);
  if (!said?.tokens && !said?.summarized) return;
  st.usageSizes = { ...st.usageSizes, [row.seat]: said };
  repaint();
}

function pickChat(key, { stay = false } = {}) {
  st.usageChat = key;
  if (!stay && !besideFits()) st.usageSide = "details";
  paintUsage({});
  if (!stay && !besideFits()) $("usage").querySelector("[data-side='details']")?.focus();
  measure(rowPicked());
}

function stepChat(step) {
  const list = $("usage").querySelector(".ug-chats");
  const rows = [...(list?.querySelectorAll("[data-chat]") || [])];
  const at = rows.indexOf(document.activeElement);
  if (at < 0) return false;
  const key = rows[Math.max(0, Math.min(rows.length - 1, at + step))].dataset.chat;
  pickChat(key, { stay: true });
  const row = $("usage").querySelector(`[data-chat="${CSS.escape(key)}"]`);
  row?.focus();
  row?.scrollIntoView({ block: "nearest" });
  return true;
}

function noteSummary(seat, next) {
  st.usageSummaries = { ...st.usageSummaries, [seat]: next };
  repaint();
}

function followSummary(row, asked) {
  let quietSince = 0;
  const look = async () => {
    const said = await askSize(row.seat).catch(() => null);
    if (said?.summarized) {
      st.usageSizes = { ...st.usageSizes, [row.seat]: said };
      return noteSummary(row.seat, { state: "done", before: asked.before });
    }
    const seat = seatOf(row);
    if (!seat) return noteSummary(row.seat, null);
    quietSince = seat.state === "working" ? 0 : quietSince || Date.now();
    if (quietSince && Date.now() - quietSince > QUIET_FOR_MS) return noteSummary(row.seat, { state: "failed", why: "" });
    setTimeout(look, ASK_EVERY_MS);
  };
  setTimeout(look, ASK_EVERY_MS);
}

async function summarizeChat() {
  const row = rowPicked();
  const seat = row && seatOf(row);
  if (!seat || st.usageSummaries[row.seat]?.state === "asked") return;
  const asked = { state: "asked", waits: seat.state === "working", before: sizeOf(row).tokens };
  noteSummary(row.seat, asked);
  const said = await fetch("/api/seat/compact", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: row.seat }) }).then((r) => r.json()).catch(() => null);
  if (!said?.ok) return noteSummary(row.seat, { state: "failed", why: said?.error || "" });
  followSummary(row, asked);
}

function openPicked() {
  const row = rowPicked();
  if (!row || !seatOf(row)) return;
  closeUsage();
  goTo(row.seat);
}

async function closePicked(at) {
  const row = rowPicked();
  const seat = row && seatOf(row);
  if (!seat) return;
  await closeSeat(seat, at);
  repaint();
}

async function resumePicked() {
  const row = rowPicked();
  if (!row || (st.usageRevive.key && !st.usageRevive.trouble)) return;
  st.usageRevive = { key: row.session, trouble: "" };
  repaint();
  const trouble = await bringBack({ id: row.session, where: "local", cwd: row.cwd, title: titleOf(row), agent: row.agent, model: row.model }, true);
  st.usageRevive = trouble ? { key: row.session, trouble: `${phrase("Could not open this chat again.")}${trouble === "?" ? "" : ` ${trouble}`}` } : { key: "", trouble: "" };
  if (trouble) return repaint();
  closeUsage();
  pull();
}

const usageChatActions = {
  chat: (key) => pickChat(key),
  side: (key) => { st.usageSide = key; paintUsage({}); },
  whole: () => { st.usageChatsWhole = true; paintUsage({}); },
  summarize: () => summarizeChat(),
  open: () => openPicked(),
  resume: () => resumePicked(),
  close: (at) => closePicked(at)
};

const seatsSaid = () => (st.data?.sessions || []).map((one) => `${one.name} ${one.state} ${one.title}`).join("\n");

createRoot(() => createEffect(on(seatsSaid, () => { if (st.usagePick === "m:chats") repaint(); }, { defer: true })));

document.addEventListener("hive:beside", repaint);

const measurePicked = () => measure(rowPicked());

export { measurePicked, sharesOf, sizeSaid, stepChat, usageChatActions, usageChatsModel };
