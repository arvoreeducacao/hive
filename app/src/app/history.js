import { $, phrase, st } from "./core.js";
import { cellOn } from "./cell-on.js";
import { pull, releaseKeyboard } from "./focus-navigation.js";
import { ago } from "./pod.js";
import { mountHistory } from "../panels/history.jsx";
import { chatKey, chatSubject, closeByMeaning, markUp, rankSessions } from "/assets/archive-search.mjs";
import { NOTHING_LEFT } from "./history-beside.js";
import { FEW_RESULTS, historyPlaceModel, placeWords, readMessages } from "./history-place.js";

const shortDir = (p) => (p ? String(p).split("/").filter(Boolean).slice(-2).join("/") : "");

const ROWS_AT_ONCE = 80;

st.histSessions = [];

st.histLoading = false;

st.histWatch = null;

st.histDeep = new Map();

st.histPage = 1;

st.histQuery = "";

st.histBringing = new Set();

st.histMeaning = new Map();

st.histMeaningBusy = false;

st.histMeaningAsked = "";

st.histMeaningOff = false;

st.histWalked = false;

st.histSide = "main";

st.histLeft = NOTHING_LEFT;

const MEANING_AFTER = 700;

const MEANING_FROM = 3;

const PICK_REST = 140;

let meaningSeq = 0;

let meaningTimer = null;

let pickTimer = null;

let histSeq = 0;

let deepSeq = 0;

let deepTimer = null;

let historySolid = null;

const shown = { open: false, list: { count: "", hint: "", rows: [], scanning: false }, sync: { mode: "off" } };

let wordsSaid = { language: null, words: null };

function historyWords() {
  if (wordsSaid.language === st.language && wordsSaid.cell === cellOn() && wordsSaid.words) return wordsSaid.words;
  wordsSaid = { language: st.language, cell: cellOn(), words: sayHistoryWords() };
  return wordsSaid.words;
}

function sayHistoryWords() {
  return {
    archive: {
      title: cellOn() ? phrase("History") : phrase("Past sessions"),
      search: phrase("search title, old title, chat name, prompt or folder…"),
      revive: phrase("revive"),
      reviveSay: phrase("reopens the chat with its whole context, in the same directory, as a new seat — it asks whether you want the native chat or the TUI · esc closes"),
      close: phrase("close")
    },
    preview: { foot: phrase("enter revives · esc closes"), revive: phrase("revive") },
    revive: {
      head: phrase("How should it come back?"),
      native: phrase("native chat"), nativeSay: phrase("the structured seat — markdown, cards, instant commands, questions as buttons"),
      tui: phrase("classic TUI"), tuiSay: phrase("the terminal exactly as this session last saw it"),
      foot: phrase("enter picks the native chat · esc cancels")
    }
  };
}

function historyScreensModel() {
  return {
    open: shown.open, query: st.histQuery, list: shown.list, sync: shown.sync,
    preview: previewModel(), revive: reviveModel(), words: historyWords(), place: cellOn() ? placeModel() : null
  };
}

let lastRank = { from: [], words: 0, ranked: [] };

function rankedNow() {
  const asked = st.histQuery.trim();
  const from = [st.histSessions, asked, st.histDeep, st.histMeaning];
  if (from.every((one, at) => one === lastRank.from[at])) return lastRank.ranked;
  const words = rankSessions(st.histSessions, asked, { deep: st.histDeep });
  const close = asked ? closeByMeaning(words, st.histSessions, st.histMeaning) : [];
  lastRank = { from, words: words.length, ranked: close.length ? [...words, ...close] : words };
  return lastRank.ranked;
}

function byWords() {
  rankedNow();
  return lastRank.words;
}

const pickedSession = () => st.histSessions.find((one) => chatKey(one) === st.histPick) || null;

function placeModel() {
  const ranked = shown.open ? rankedNow() : [];
  const page = ranked.slice(0, ROWS_AT_ONCE * st.histPage);
  const session = pickedSession();
  return {
    ...historyPlaceModel({
      ranked, page, words: shown.open ? byWords() : 0, asked: st.histQuery.trim(), waiting: st.histLoading, session,
      facts: session ? { agent: agentOfRow(session), folder: shortDir(session.cwd), bringing: st.histBringing.has(st.histPick) } : null,
      sync: shown.sync, syncState: st.histSync, syncAgo: (ms) => ago(new Date(ms).toISOString())
    }),
    words: placeWords()
  };
}

function paintHistoryScreens() {
  historySolid?.show(historyScreensModel());
}

const historyOnScreen = () => shown.open;

function closeHistory() {
  forgetMeaning();
  closePreview();
  wanted = "";
  shown.open = false;
  paintHistoryScreens();
}

function renderHistory() {
  if (cellOn()) keepPick();
  else shown.list = historyViewModel();
  paintHistoryScreens();
}

let wanted = "";

function keepWanted(ranked) {
  const key = wanted;
  const at = key ? ranked.findIndex((one) => chatKey(one.session) === key) : -1;
  if (at < 0) return false;
  wanted = "";
  pickChat(key, { paint: false });
  st.histPage = Math.max(st.histPage, Math.ceil((at + 1) / ROWS_AT_ONCE));
  return true;
}

function keepPick({ first = false } = {}) {
  const ranked = rankedNow();
  if (keepWanted(ranked)) return;
  const held = !first && ranked.some((one) => chatKey(one.session) === st.histPick);
  if (!held) pickChat(ranked.length ? chatKey(ranked[0].session) : "", { paint: false });
}

function pickChat(key, { paint = true, rest = 0 } = {}) {
  if (st.histPick === key && st.histRead.key === key) return;
  st.histPick = key;
  st.histReviveTrouble = "";
  st.histSide = "main";
  clearTimeout(pickTimer);
  if (key) pickTimer = setTimeout(() => readPicked(key), rest);
  if (paint) paintHistoryScreens();
}

function stepPick(by) {
  const page = rankedNow().slice(0, ROWS_AT_ONCE * st.histPage);
  const at = page.findIndex((one) => chatKey(one.session) === st.histPick);
  const next = page[Math.min(page.length - 1, Math.max(0, at + by))];
  st.histWalked = true;
  if (next) pickChat(chatKey(next.session), { rest: PICK_REST });
}

let readTurn = 0;

async function readPicked(key) {
  const s = pickedSession();
  if (!s || st.histRead.key === key) return;
  const turn = ++readTurn;
  st.histRead = { key, waiting: true, trouble: "", messages: [] };
  paintHistoryScreens();
  if (cellOn()) readLeft(s, key);
  let read;
  try {
    const r = await askPreview(s);
    if (!r.ok) throw new Error(r.error || "?");
    read = { key, waiting: false, trouble: "", messages: readMessages(r.messages || []) };
  } catch (wrong) {
    read = { key, waiting: false, trouble: String(wrong?.message || "?"), messages: [] };
  }
  if (turn !== readTurn || st.histRead.key !== key) return;
  st.histRead = read;
  paintHistoryScreens();
}

async function readLeft(s, key) {
  if (st.histLeft.key === key) return;
  st.histLeft = { ...NOTHING_LEFT, key, waiting: true };
  let left = {};
  try { left = await (await fetch(`/api/archive/left?id=${encodeURIComponent(s.id)}&seat=${encodeURIComponent(s.seat || "")}`)).json(); } catch {}
  if (st.histLeft.key !== key) return;
  st.histLeft = { ...NOTHING_LEFT, ...left, key, waiting: false };
  paintHistoryScreens();
}

function goFrom(where) {
  if (where.kind === "said") return showSaid(where.at);
  if (where.kind === "chat") return openHistoryAt(where.key);
  document.dispatchEvent(new CustomEvent("hive:go", { detail: where }));
}

function showSaid(at) {
  st.histSide = "main";
  paintHistoryScreens();
  const said = $("history-screens").querySelector(`[data-said="${CSS.escape(String(at))}"]`);
  said?.scrollIntoView({ block: "start", behavior: st.calmOn ? "auto" : "smooth" });
}

const askPreview = async (s) => (await fetch(`/api/archive/preview?id=${encodeURIComponent(s.id)}&where=${encodeURIComponent(s.where)}&agent=${encodeURIComponent(agentOfRow(s))}`)).json();

async function resumePicked(structured) {
  const s = pickedSession();
  if (!s || st.histReviving) return;
  st.histReviving = st.histPick;
  st.histReviveTrouble = "";
  paintHistoryScreens();
  const trouble = await bringBack(s, structured);
  st.histReviving = "";
  if (trouble) {
    st.histReviveTrouble = trouble === "?" ? phrase("Could not open this chat again.") : `${phrase("Could not open this chat again.")} ${trouble}`;
    paintHistoryScreens();
    return;
  }
  closeHistory();
  pull();
}

const meaningCanBeAsked = () => cellOn() && !st.histMeaningOff && st.histQuery.trim().length >= MEANING_FROM;

function forgetMeaning() {
  meaningSeq += 1;
  clearTimeout(meaningTimer);
  if (st.histMeaning.size) st.histMeaning = new Map();
  st.histMeaningAsked = "";
  st.histMeaningBusy = false;
}

function meaningAfterAPause() {
  forgetMeaning();
  if (!meaningCanBeAsked()) return;
  st.histMeaningBusy = true;
  meaningTimer = setTimeout(() => {
    if (byWords() < FEW_RESULTS) return askMeaning();
    st.histMeaningBusy = false;
    paintHistoryScreens();
  }, MEANING_AFTER);
}

async function askMeaning() {
  forgetMeaning();
  const asked = st.histQuery.trim();
  const seq = meaningSeq;
  st.histMeaningAsked = asked;
  st.histMeaningBusy = true;
  paintHistoryScreens();
  let said = {};
  try {
    said = await (await fetch("/api/archive/meaning", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ asked })
    })).json();
  } catch {}
  if (seq !== meaningSeq) return;
  st.histMeaningOff = said.off === true;
  st.histMeaningBusy = false;
  st.histMeaning = new Map((said.found || []).map((one) => [one.key, one.fit]));
  renderHistory();
}

function enterInSearch() {
  if (!st.histWalked && meaningCanBeAsked()) {
    if (st.histMeaningAsked !== st.histQuery.trim()) return askMeaning();
    if (st.histMeaningBusy) return;
  }
  return resumePicked(true);
}

function scanningSay() {
  const watch = st.histWatch;
  if (!watch) return "";
  return watch.total
    ? phrase("looking for new chats · {done} of {total}", { done: watch.done.toLocaleString(), total: watch.total.toLocaleString() })
    : phrase("looking for new chats");
}

function countSay(shownRows, matched, asked) {
  const found = asked
    ? phrase("{n} of {total}", { n: matched, total: st.histSessions.length })
    : phrase("{n} sessions", { n: st.histSessions.length });
  const more = shownRows < matched ? phrase("showing the first {n}", { n: shownRows }) : "";
  return [found, more, scanningSay()].filter(Boolean).join(" · ");
}

function historyViewModel() {
  if (st.histLoading) return { count: phrase("reading…"), hint: phrase("reading the archives…"), rows: [], scanning: true };
  const asked = st.histQuery.trim();
  const ranked = rankSessions(st.histSessions, asked, { deep: st.histDeep });
  const page = ranked.slice(0, ROWS_AT_ONCE * st.histPage);
  const count = countSay(page.length, ranked.length, asked);
  if (!ranked.length) {
    return { count, hint: st.histSessions.length ? phrase("nothing matches") : phrase("nothing in the archives yet"), rows: [], scanning: !!st.histWatch };
  }
  return {
    count, hint: "", scanning: !!st.histWatch,
    rows: page.map(({ session: s, order, hit, formerly }) => ({
      key: `${s.where}/${s.id}`, at: order, where: s.where,
      whereSay: s.where === "cloud" ? "cloud" : "local",
      agent: agentOfRow(s),
      agentSay: agentOfRow(s) === "claude" ? "" : agentOfRow(s),
      prompt: s.prompt || "", title: markUp(s.title, asked),
      sub: markUp([s.seat && s.seat !== s.title ? s.seat : "", shortDir(s.cwd), s.prompt ? s.prompt.slice(0, 130) : ""].filter(Boolean).join(" · "), asked),
      formerly: formerly ? markUp(phrase("was called {title}", { title: formerly }), asked) : null,
      hit: hit ? markUp(hit, asked) : null,
      sync: s.sync === "ok" ? { tone: "ok", glyph: "g-working", hint: phrase("already in the sync repo") }
        : s.sync === "behind" ? { tone: "behind", glyph: "g-idle", hint: phrase("not in the sync repo yet — the next sync pushes it") }
        : null,
      when: ago(new Date(s.at).toISOString()),
      peekSay: phrase("preview"), peekHint: phrase("read the conversation before reviving it"),
      down: s.where === "cloud" && agentOfRow(s) === "claude",
      downBusy: st.histBringing.has(`${s.where}/${s.id}`),
      downSay: st.histBringing.has(`${s.where}/${s.id}`) ? phrase("copying it here…") : phrase("continue here"),
      downHint: phrase("copy the transcript off the server and continue it on this machine"),
      reviveSay: phrase("revive")
    }))
  };
}

const agentOfRow = (s) => (s?.agent && s.agent !== "claude" ? String(s.agent) : "claude");

function sayArchivesTrouble(said) {
  shown.list = { ...shown.list, hint: said, rows: [] };
  paintHistoryScreens();
}

function pullHistory(quiet, fresh) {
  const seq = ++histSeq;
  if (!quiet) {
    st.histLoading = !st.histSessions.length;
    renderHistory();
  }
  return fetch(fresh ? "/api/archive?fresh=1" : "/api/archive").then((r) => r.json()).then((d) => {
    if (seq !== histSeq) return;
    if (d.error) throw new Error(d.error);
    st.histLoading = false;
    st.histTrouble = false;
    const next = d.sessions || [];
    const watch = d.stale ? d.watch || { done: 0, total: 0 } : null;
    const changed = JSON.stringify(next) !== JSON.stringify(st.histSessions) || JSON.stringify(watch) !== JSON.stringify(st.histWatch);
    st.histSessions = next;
    st.histWatch = watch;
    if (!quiet || changed) renderHistory();
    if (d.stale) setTimeout(() => { if (seq === histSeq && historyOnScreen()) pullHistory(true); }, quiet ? 1500 : 1000);
  }).catch(() => {
    if (seq !== histSeq) return;
    st.histLoading = false;
    st.histTrouble = true;
    if (!quiet) sayArchivesTrouble(phrase("could not read the archives"));
  });
}

st.histSync = undefined;

st.histSyncEditing = false;

st.histSyncTrouble = "";

st.histSyncWhy = "";

const syncFailed = (wrong) => {
  st.histSyncWhy = String(wrong?.message || wrong).slice(0, 200);
  st.histSyncTrouble = phrase("the sync did not run — {why}", { why: st.histSyncWhy });
};

st.histSyncBusy = false;

st.histSyncSetting = false;

st.histSyncTyped = null;

function syncAgo(ms) {
  return ms ? ago(new Date(ms).toISOString()) : "never";
}

function toggleSyncEdit(on) {
  st.histSyncEditing = on;
  renderSyncStrip();
}

function paintSyncStrip() {
  shown.sync = syncStripViewModel();
  if (shown.sync.mode !== "edit") st.histSyncTyped = null;
  paintHistoryScreens();
}

function renderSyncStrip(data) {
  if (data !== undefined) {
    const repoChanged = (data?.local?.repo || "") !== (st.histSync?.local?.repo || "");
    st.histSync = data;
    if (repoChanged) st.histSyncEditing = false;
  }
  paintSyncStrip();
}

function syncStripViewModel() {
  if (!st.histSync || !st.histSync.engine || !st.histSync.local) return { mode: "off" };
  const s = st.histSync;
  if (s.local.repo && !st.histSyncEditing) {
    return {
      mode: "set",
      lead: phrase("every transcript here also lives in"),
      repo: s.local.repo.replace(/^https:\/\/github\.com\//, "").replace(/\.git$/, ""),
      local: phrase("this machine synced {when}", { when: syncAgo(s.local.lastSync) }),
      pod: s.cloud === "probing" ? phrase("server checking…")
        : s.cloud === null ? phrase("server asleep")
        : s.cloud.repo ? phrase("pod {when}", { when: syncAgo(s.cloud.lastSync) }) : phrase("server not set up yet"),
      trouble: st.histSyncTrouble || "",
      busy: st.histSyncBusy,
      nowSay: st.histSyncBusy ? phrase("syncing…") : phrase("sync now"),
      nowHint: phrase("push and pull every transcript now — this machine and the server"),
      changeSay: phrase("change")
    };
  }
  return {
    mode: "edit",
    hint: st.histSyncEditing
      ? phrase("point the sync at another private repo — the old one keeps what it already holds")
      : phrase("these transcripts live only where they were born — 31 days, then gone"),
    placeholder: phrase("https://github.com/you/claude-sessions.git"),
    typed: st.histSyncTyped ?? (st.histSyncEditing ? s.local.repo : s.suggestion || ""),
    goBusy: st.histSyncSetting,
    goSay: st.histSyncSetting ? phrase("setting it up — the first push takes a minute…") : phrase("sync to a private GitHub repo"),
    cancelSay: st.histSyncEditing ? phrase("cancel") : ""
  };
}

function pullSyncStatus() {
  let settled = false;
  fetch("/api/session-sync?fast=1").then((r) => r.json()).then((d) => { if (!settled) renderSyncStrip(d); }).catch(() => {});
  return fetch("/api/session-sync").then((r) => r.json()).then((d) => { settled = true; renderSyncStrip(d); })
    .catch(() => { settled = true; renderSyncStrip(null); });
}

/* the button used to swallow whatever came back and put its own label on again,
   so a sync that failed looked exactly like one that worked. And the list it
   asked for afterwards was the cached one — the same snapshot that sent the
   person to press the button, since expiring the archive's clock starts no scan
   on its own: only a read does. It asks for a real scan now, holds itself shut
   until that lands, and says so when the sync could not run. */
async function forceSync() {
  if (st.histSyncBusy) return;
  st.histSyncBusy = true;
  st.histSyncTrouble = "";
  paintSyncStrip();
  try {
    const r = await (await fetch("/api/session-sync/run", { method: "POST" })).json();
    if (!r.ok) throw new Error(r.error || "?");
  } catch (wrong) {
    syncFailed(wrong);
  }
  await pullSyncStatus();
  try {
    await pullHistory(true, true);
  } finally {
    st.histSyncBusy = false;
    renderSyncStrip();
  }
}

async function configureSync() {
  const repo = syncStripViewModel().typed?.trim();
  if (!repo || st.histSyncSetting) return;
  st.histSyncSetting = true;
  st.histSyncTrouble = "";
  paintSyncStrip();
  try {
    const r = await (await fetch("/api/session-sync", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ repo })
    })).json();
    if (!r.ok) throw new Error(r.error || "?");
  } catch (wrong) {
    syncFailed(wrong);
  }
  st.histSyncSetting = false;
  pullSyncStatus();
}

function openHistoryAt(key) {
  if (!historyOnScreen()) openHistory();
  else if (st.histQuery) searchTyped("");
  wanted = key;
  keepPick();
  paintHistoryScreens();
}

function openHistory() {
  releaseKeyboard();
  shown.open = true;
  st.histQuery = "";
  st.histDeep = new Map();
  st.histPage = 1;
  st.histPick = "";
  st.histRead = { key: "", waiting: false, trouble: "", messages: [] };
  st.histLeft = NOTHING_LEFT;
  st.histSide = "main";
  st.histReviveTrouble = "";
  deepSeq += 1;
  st.histMeaningOff = false;
  st.histWalked = false;
  forgetMeaning();
  renderHistory();
  $("hist-search").focus();
  pullSyncStatus();
  pullHistory(false);
}

function holdBringing(key, held) {
  const next = new Set(st.histBringing);
  if (held) next.add(key);
  else next.delete(key);
  st.histBringing = next;
  renderHistory();
}

async function bringLocal(at) {
  const s = st.histSessions[at];
  const key = s && `${s.where}/${s.id}`;
  if (!s || st.histBringing.has(key)) return;
  holdBringing(key, true);
  try {
    const r = await (await fetch("/api/bring-local", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: s.id, cwd: s.cwd, title: s.title, structured: true, agent: agentOfRow(s) })
    })).json();
    if (!r.ok) throw new Error(r.error || "?");
    holdBringing(key, false);
    closeHistory();
    pull();
  } catch {
    holdBringing(key, false);
  }
}

st.previewTarget = null;

st.previewRead = { note: "", messages: [] };

function previewModel() {
  const s = st.previewTarget;
  if (!s) return { open: false, title: "", meta: "", note: "", messages: [] };
  return {
    open: true, title: s.title || s.id,
    meta: [shortDir(s.cwd), ago(new Date(s.at).toISOString())].filter(Boolean).join(" · "),
    note: st.previewRead.note, messages: st.previewRead.messages
  };
}

function previewOnScreen() { return !!st.previewTarget; }

function closePreview() {
  st.previewTarget = null;
  paintHistoryScreens();
}

function previewMessages(messages, s) {
  return messages.map((m, i) => ({
    key: String(i), role: m.role === "user" ? "user" : "assistant",
    who: m.role === "user" ? phrase("you") : agentOfRow(s), text: m.text
  }));
}

async function openPreview(i) {
  const s = st.histSessions[i];
  if (!s) return;
  st.previewTarget = s;
  st.previewRead = { note: phrase("reading the conversation…"), messages: [] };
  paintHistoryScreens();
  try {
    const r = await askPreview(s);
    if (st.previewTarget !== s || !previewOnScreen()) return;
    if (!r.ok) throw new Error(r.error || "?");
    st.previewRead = r.messages.length
      ? { note: "", messages: previewMessages(r.messages, s) }
      : { note: phrase("nothing readable in this transcript"), messages: [] };
    paintHistoryScreens();
    const box = $("hp-msgs");
    box.scrollTop = box.scrollHeight;
  } catch (wrong) {
    if (st.previewTarget !== s || !previewOnScreen()) return;
    st.previewRead = { note: `${phrase("could not read the conversation")}${wrong?.message && wrong.message !== "?" ? ` — ${wrong.message}` : ""}`, messages: [] };
    paintHistoryScreens();
  }
}

st.reviveTarget = null;

function reviveModel() {
  const s = st.reviveTarget;
  return s ? { open: true, title: s.title || s.id } : { open: false, title: "" };
}

function askRevive(s) {
  if (!s) return;
  st.reviveTarget = s;
  paintHistoryScreens();
}

function reviveFromPreview() {
  const s = st.previewTarget;
  if (!s) return;
  closePreview();
  askRevive(s);
}

function closeReviveHow() {
  st.reviveTarget = null;
  paintHistoryScreens();
}

async function bringBack(s, structured) {
  try {
    const r = await (await fetch("/api/revive", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: s.id, where: s.where, cwd: s.cwd, title: chatSubject(s) || s.title, structured, agent: agentOfRow(s), model: s.model || "" })
    })).json();
    if (!r.ok) throw new Error(r.error || "?");
    return "";
  } catch (wrong) {
    return wrong?.message || "?";
  }
}

async function reviveAs(structured) {
  const s = st.reviveTarget;
  if (!s) return;
  closeReviveHow();
  const trouble = await bringBack(s, structured);
  if (!trouble) {
    closeHistory();
    pull();
    return;
  }
  shown.list = { ...shown.list, count: `${phrase("could not revive it")}${trouble === "?" ? "" : ` — ${trouble}`}` };
  paintHistoryScreens();
}

function searchDeeper() {
  const asked = st.histQuery.trim();
  const seq = ++deepSeq;
  if (asked.length < 3) {
    if (st.histDeep.size) { st.histDeep = new Map(); renderHistory(); }
    return;
  }
  fetch(`/api/archive/search?q=${encodeURIComponent(asked)}`).then((r) => r.json()).then((d) => {
    if (seq !== deepSeq) return;
    const deep = new Map();
    for (const one of d.found || []) deep.set(`local/${one.id}`, one.hit);
    st.histDeep = deep;
    renderHistory();
  }).catch(() => {});
}

function moreRows(list = $("hist-list")) {
  if (list.scrollTop + list.clientHeight < list.scrollHeight - 240) return;
  if (st.histPage * ROWS_AT_ONCE >= st.histSessions.length) return;
  st.histPage += 1;
  renderHistory();
}

function searchTyped(text = st.histQuery) {
  st.histQuery = text;
  st.histPage = 1;
  st.histWalked = false;
  meaningAfterAPause();
  if (cellOn()) keepPick({ first: true });
  renderHistory();
  clearTimeout(deepTimer);
  deepTimer = setTimeout(searchDeeper, 180);
}

historySolid = mountHistory($("history-screens"), {
  actions: {
    close: () => closeHistory(),
    search: (text) => searchTyped(text),
    scrolled: (list) => moreRows(list),
    peek: (at) => openPreview(at),
    down: (at) => bringLocal(at),
    revive: (at) => askRevive(st.histSessions[at]),
    closePreview: () => closePreview(),
    reviveFromPreview: () => reviveFromPreview(),
    closeRevive: () => closeReviveHow(),
    reviveAs: (structured) => reviveAs(structured),
    pick: (key) => { pickChat(key); $("hist-search")?.focus({ preventScroll: true }); },
    step: (by) => stepPick(by),
    resume: (structured) => resumePicked(structured),
    enter: () => enterInSearch(),
    bring: () => bringLocal(st.histSessions.indexOf(pickedSession())),
    again: () => pullHistory(false),
    side: (key) => { st.histSide = key; paintHistoryScreens(); },
    go: (where) => goFrom(where),
    syncOpen: () => { st.histSyncOpen = !st.histSyncOpen; paintHistoryScreens(); },
    syncTyped: (text) => { st.histSyncTyped = text; },
    syncGo: () => configureSync(),
    syncNow: () => forceSync(),
    syncEdit: (on) => toggleSyncEdit(on)
  }
});

paintHistoryScreens();

document.addEventListener("hive:look", () => (historyOnScreen() ? renderHistory() : paintHistoryScreens()));

document.addEventListener("hive:beside", paintHistoryScreens);

$("btn-history").addEventListener("click", () => (historyOnScreen() ? closeHistory() : openHistory()));

export { agentOfRow, askPreview, bringBack, bringLocal, closeHistory, closePreview, closeReviveHow, configureSync, forceSync, histSeq, historyOnScreen, historyScreensModel, historySolid, historyViewModel, openHistory, openHistoryAt, openPreview, previewOnScreen, pullHistory, pullSyncStatus, renderHistory, renderSyncStrip, reviveAs, resumePicked, reviveFromPreview, moreRows, sayArchivesTrouble, searchDeeper, searchTyped, shortDir, syncAgo, syncStripViewModel, toggleSyncEdit };
