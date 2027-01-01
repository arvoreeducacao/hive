import { chatKey, chatSubject, markUp, noteBody, noteSender } from "/assets/archive-search.mjs";
import { spokenNow } from "/assets/i18n.mjs";
import { besideModel } from "./beside.js";
import { clockHM } from "./clock-format.js";
import { phrase, renderMarkdown, st } from "./core.js";
import { historyBeside } from "./history-beside.js";
import { lucide } from "./lucide.js";

const DAY = 24 * 60 * 60 * 1000;

const HIT_LEAD = 24;

const FEW_RESULTS = 5;

st.histPick = "";

st.histRead = { key: "", waiting: false, trouble: "", messages: [] };

st.histTrouble = false;

st.histReviving = "";

st.histReviveTrouble = "";

st.histSyncOpen = false;

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

const startOfDay = (ms) => new Date(ms).setHours(0, 0, 0, 0);

const daysAgo = (ms, now) => Math.round((startOfDay(now) - startOfDay(ms)) / DAY);

const shortDay = (ms) => new Date(ms).toLocaleDateString(spokenNow(), { day: "numeric", month: "short" }).replace(/\./g, "");

function stretchOf(ms, now) {
  const days = daysAgo(ms, now);
  if (days <= 0) return ["today", phrase("Today")];
  if (days === 1) return ["yesterday", phrase("Yesterday")];
  if (days < 7) return ["week", phrase("This week")];
  if (days < 14) return ["last-week", phrase("Last week")];
  const at = new Date(ms);
  const year = at.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" };
  return [`${at.getFullYear()}-${at.getMonth()}`, capital(at.toLocaleDateString(spokenNow(), { month: "long", ...year }))];
}

const whenSay = (ms, now) => (daysAgo(ms, now) <= 1 ? clockHM(new Date(ms)) : shortDay(ms));

function longWhen(ms, now) {
  const time = clockHM(new Date(ms));
  const days = daysAgo(ms, now);
  if (days <= 0) return phrase("Today, {time}", { time });
  if (days === 1) return phrase("Yesterday, {time}", { time });
  return `${shortDay(ms)}, ${time}`;
}

function sayTitle(session) {
  const said = chatSubject(session);
  if (said) return said;
  const from = noteSender(session.title) || noteSender(session.prompt);
  return from ? phrase("Message from {name}", { name: from }) : session.seat || phrase("Untitled chat");
}

function aroundTheHit(parts) {
  const at = parts.findIndex((one) => one.lit);
  if (at < 1 || parts[0].text.length <= HIT_LEAD) return parts;
  const lead = parts[0].text.slice(-HIT_LEAD);
  return [{ text: `…${lead.slice(lead.indexOf(" ") + 1)}` }, ...parts.slice(1)];
}

function rowOf({ session, hit }, asked, now) {
  const key = chatKey(session);
  return { key, on: key === st.histPick, title: markUp(sayTitle(session), asked), when: whenSay(session.at, now), hit: hit && asked ? aroundTheHit(markUp(hit.replace(/\s+/g, " "), asked)) : null };
}

function stretches(page, asked, words, now) {
  if (asked) {
    const rows = page.map((one) => rowOf(one, asked, now));
    return [{ key: "found", say: "", rows: rows.slice(0, words) }, { key: "close", say: phrase("Close in meaning"), rows: rows.slice(words) }].filter((one) => one.rows.length);
  }
  const held = new Map();
  for (const one of page) {
    const [key, say] = stretchOf(one.session.at, now);
    if (!held.has(key)) held.set(key, { key, say, rows: [] });
    held.get(key).rows.push(rowOf(one, asked, now));
  }
  return [...held.values()];
}

function readMessages(messages) {
  return messages.map((one, at) => {
    const from = one.role === "user" ? noteSender(one.text) : "";
    const text = one.role === "user" ? noteBody(one.text) : one.text;
    const time = one.at ? new Date(one.at) : null;
    return {
      key: String(at), mine: one.role === "user", stamp: time && !Number.isNaN(time.getTime()) ? time.getTime() : 0, text, html: one.role === "user" ? "" : renderMarkdown(text),
      from: from ? phrase("Message from {name}", { name: from }) : "",
      at: one.role !== "user" && messages[at + 1]?.role !== one.role && time && !Number.isNaN(time.getTime()) ? clockHM(time) : ""
    };
  });
}

function whyUnread(said) {
  if (/server is down/.test(said)) return phrase("The server is off, and this chat is only there.");
  if (/no longer has/.test(said)) return phrase("This chat is not on this computer any more.");
  return phrase("Could not open this chat.");
}

function readModel(session, { agent, folder, bringing }, now) {
  if (!session) return null;
  const read = st.histRead.key === chatKey(session) ? st.histRead : { waiting: true, trouble: "", messages: [] };
  const cloud = session.where === "cloud";
  const key = chatKey(session);
  return {
    key, title: sayTitle(session),
    meta: [longWhen(session.at, now), folder, agent === "claude" ? "" : capital(agent), cloud ? phrase("On the server") : ""].filter(Boolean).join(" · "),
    waiting: read.waiting,
    note: read.trouble ? whyUnread(read.trouble) : !read.waiting && !read.messages.length ? phrase("There is no text to show in this chat.") : "",
    messages: read.messages,
    beside: historyBeside(session, read, now),
    busy: st.histReviving === key,
    bring: cloud && agent === "claude" ? { say: bringing ? phrase("Copying") : phrase("Continue on this computer"), busy: bringing } : null,
    trouble: st.histReviveTrouble
  };
}

function syncModel(sync, state, ago) {
  if (sync.mode === "off") return { mode: "off" };
  const last = Number(state?.local?.lastSync) || 0;
  const line = st.histSyncTrouble ? phrase("The copy did not run")
    : sync.mode === "set" ? (last ? phrase("Copied to GitHub, {when} ago", { when: ago(last) }) : phrase("The copy to GitHub has not run yet"))
    : state?.local?.repo ? phrase("Copy on GitHub") : phrase("No copy of your chats");
  return {
    mode: sync.mode, line, worry: !!st.histSyncTrouble, open: st.histSyncOpen, trouble: st.histSyncTrouble ? st.histSyncWhy : "",
    repo: sync.repo || "", typed: sync.typed || "", placeholder: sync.placeholder || "",
    busy: !!sync.busy || !!sync.goBusy, canCancel: !!sync.cancelSay
  };
}

function historyPlaceModel({ ranked, page, words, asked, waiting, session, facts, sync, syncState, syncAgo }, now = Date.now()) {
  const rows = stretches(page, asked, words, now);
  const looking = !!asked && st.histMeaningBusy && !st.histMeaning.size && (words < FEW_RESULTS || !!st.histMeaningAsked);
  return {
    query: st.histQuery, waiting, looking, why: !st.histMeaningOff,
    trouble: st.histTrouble && !st.histSessions.length,
    waitingBeside: rows.length && session ? null : waiting || looking ? besideModel({ tab: "", first: "", sections: [], waiting: true }) : null,
    none: waiting || looking || ranked.length ? "" : asked ? phrase("No chat matches your search.") : phrase("No past chats yet. A chat you close comes here."),
    groups: rows,
    read: rows.length ? readModel(session, facts, now) : null,
    sync: syncModel(sync, syncState, syncAgo)
  };
}

const placeWords = () => ({
  loadingList: phrase("Loading the history"),
  loadingChat: phrase("Loading the chat"),
  copyWhy: phrase("A chat leaves this computer after 31 days. A private GitHub repository keeps a copy."),
  repo: phrase("Address of the repository"),
  saving: phrase("Saving"),
  keepCopy: phrase("Keep a copy"),
  cancel: phrase("Cancel"),
  copying: phrase("Copying"),
  copyNow: phrase("Copy now"),
  change: phrase("Change repository"),
  opening: phrase("Opening"),
  resume: phrase("Resume chat"),
  terminal: phrase("Open in the terminal"),
  beside: phrase("What to see"),
  title: phrase("History"),
  searchSay: phrase("Search the history"),
  search: phrase("Search"),
  list: phrase("Past chats"),
  unread: phrase("Could not read the history."),
  again: phrase("Try again"),
  close: phrase("Close in meaning"),
  whySay: phrase("How this search works"),
  why: phrase("When words find little, or when you press Enter, the titles of your 200 latest chats go to Jev, an AI model that searches by meaning. To turn it off: Settings, The conversation, “pick the model and effort for me”.")
});

const PLACE_ICONS = { search: lucide("search"), down: lucide("chevronDown"), help: lucide("help") };

export { FEW_RESULTS, PLACE_ICONS, historyPlaceModel, longWhen, placeWords, readMessages, sayTitle, stretchOf, whenSay, whyUnread };
