import { closeArchived } from "./archived.js";
import { closeArrange } from "./arrange.js";
import { cellOn } from "./cell-on.js";
import { focusComposerAtEnd, keyboardIsFree, typesText } from "./composer-focus.js";
import { $, paintHooks, phrase, solidMounts, st } from "./core.js";
import { keyHint } from "./leader-key.js";
import { lucide } from "./lucide.js";
import { watchSelection } from "./cell-select.js";
import { closeHistory, historyOnScreen, openHistory, openHistoryAt } from "./history.js";
import { closeMemories, memoriesOnScreen, openMemories, openMemoryAt, openTeamMemoryAt } from "./memories.js";
import { alertsHover, alertsShown, pressAlerts } from "./alerts-card.js";
import { newsHover, newsWaiting, pressNews, updateWaits } from "./news-card.js";
import { closePrs, openPrs, paintPrs, prsOnScreen } from "./thread.js";
import { closeUsage, openUsage, usageOnScreen } from "./usage.js";
import { closeHelp, openHelp } from "./themes.js";
import { SETTINGS_PLACES } from "./settings-cell.js";
import { frameSettings, keepSettingsAround } from "./settings-frame.js";
import { closeExtensions, extensionsOnScreen, openExtensions } from "./extensions.js";
import { bondsWanted } from "./bonds.js";
import { whenBondsMove } from "./bond-moves.js";
import { closePeople, openPeople, peopleOnScreen } from "./people-place.js";
import { closePortaria, closeWorkspace, openPortaria, portariaOnScreen } from "./pod.js";
import { closeProviders, openProviders, providersOnScreen } from "./providers.js";
import { closeWorktrees, openWorktrees, worktreesOnScreen } from "./worktrees.js";
import { closeRoutines } from "./routines.js";
import { closeShelf } from "./shelf.js";
import { closeTasks } from "./tasks.js";
import { limitsThatCount } from "./limit-chip.js";
import { svLoadEarlier } from "./chat-stretches.js";
import { svConvStick } from "./conversation-model.js";
import { structPool } from "./structured-seats.js";

let rail = null;

const helpOnScreen = () => !!$("help") && $("help").classList.contains("on");

const listFolded = () => $("shell").classList.contains("rail-min");

const narrow = matchMedia("(max-width: 900px)");

let foldedFor = null;

function foldWhenNarrow() {
  if (!cellOn() || foldedFor === narrow.matches) return;
  foldedFor = narrow.matches;
  const folded = narrow.matches || localStorage.getItem("hive-rail-min") === "1";
  $("shell").classList.toggle("rail-min", folded);
}

narrow.addEventListener("change", foldWhenNarrow);

let settingsSeen = false;

function openFirstAtLook() {
  openHelp(settingsSeen ? undefined : "look");
  settingsSeen = true;
}

const PLACES = {
  prs: { shown: prsOnScreen, open: openPrs, close: closePrs },
  history: { shown: historyOnScreen, open: openHistory, close: closeHistory },
  memories: { shown: memoriesOnScreen, open: openMemories, close: closeMemories },
  people: { shown: peopleOnScreen, open: openPeople, close: closePeople },
  usage: { shown: usageOnScreen, open: openUsage, close: closeUsage },
  providers: { shown: providersOnScreen, open: () => openProviders(), close: closeProviders },
  portaria: { shown: portariaOnScreen, open: openPortaria, close: closePortaria },
  extensions: { shown: extensionsOnScreen, open: () => openExtensions(), close: closeExtensions },
  worktrees: { shown: worktreesOnScreen, open: openWorktrees, close: closeWorktrees },
  help: { shown: helpOnScreen, open: openFirstAtLook, close: closeHelp }
};

const settingsHold = (id) => id === "help" || SETTINGS_PLACES.includes(id);

const placeShown = () => Object.keys(PLACES).find((id) => PLACES[id].shown()) || "";

const OUTSIDE_THE_RAIL = { routines: closeRoutines, workspace: closeWorkspace, archived: closeArchived, tasks: closeTasks, shelf: closeShelf, arrange: closeArrange };

const pageUp = (id) => {
  const el = $(id);
  if (!el?.classList.contains("pw") && !el?.querySelector(":scope > :is(.pw, .mm-side), :scope > .box > .mm-side, :scope > #arch-page > .hs, :scope > .fl-head")) return false;
  return el.classList.contains("modal") ? el.classList.contains("on") : !el.hidden;
};

const outsideUp = () => Object.keys(OUTSIDE_THE_RAIL).filter(pageUp);

const pageShown = () => placeShown() || outsideUp()[0] || "";

function leavePlaces(except = "") {
  for (const [id, place] of Object.entries(PLACES)) if (id !== except && place.shown()) place.close();
  for (const id of outsideUp()) if (id !== except) OUTSIDE_THE_RAIL[id]();
}

let upBefore = [];

function keepOnePage() {
  const up = cellOn() ? [placeShown(), ...outsideUp()].filter(Boolean) : [];
  const fresh = up.find((id) => !upBefore.includes(id));
  const crowded = up.length > 1 && fresh;
  upBefore = crowded ? [fresh] : up;
  if (crowded) leavePlaces(fresh);
}

function go(id) {
  if (id === "chats") {
    if (pageShown()) leavePlaces();
    else $("rail-toggle").click();
  } else if (id === "update") {
    pressNews();
  } else if (id === "alerts") {
    pressAlerts();
  } else if (id === "server") {
    leavePlaces("help");
    settingsSeen = true;
    openHelp("machines");
  } else if (SETTINGS_PLACES.includes(id) && PLACES[id].shown()) {
    return;
  } else if (PLACES[id]) {
    leavePlaces(id);
    if (PLACES[id].shown()) PLACES[id].close();
    else PLACES[id].open();
  }
  paintCell();
  setTimeout(paintCell, 60);
}

function openPull({ key, url }) {
  if (!(st.prs || []).some((one) => one.key === key)) return url && window.open(url, "_blank");
  leavePlaces("prs");
  st.openPr = key;
  st.openFile = null;
  if (prsOnScreen()) paintPrs();
  else openPrs();
}

const WAYS = {
  memory: ({ id }) => { leavePlaces("memories"); openMemoryAt(id); },
  team: ({ file }) => { leavePlaces("memories"); openTeamMemoryAt(file); },
  chat: ({ key }) => { leavePlaces("history"); openHistoryAt(key); },
  pr: openPull
};

function follow(where) {
  if (!cellOn() || !WAYS[where?.kind]) return;
  WAYS[where.kind](where);
  paintCell();
}

document.addEventListener("hive:go", (ev) => follow(ev.detail));

function busiestLimit() {
  const rows = (st.limits?.accounts || []).filter((one) => one.signedIn !== false);
  const parts = rows.flatMap((row) => limitsThatCount(row).map((one) => Number(one.percent) || 0));
  return parts.length ? Math.max(0, Math.min(100, Math.round(Math.max(...parts)))) : 0;
}

function railItem(key, icon, label, { hint = "", on = false, hot = false } = {}) {
  const said = phrase(label);
  return { key, icon: lucide(icon), label: said, title: hint ? `${said} (${hint})` : said, on, hot };
}

function updateItem() {
  const open = !$("relnotes").hidden;
  if (!updateWaits()) return newsWaiting().length || open ? [{ ...railItem("update", "sparkles", "What's new", { on: open, hot: true }), title: "", card: "news" }] : [];
  const item = { ...railItem("update", "download", "Update Hive", { on: open, hot: true }), title: "", card: "news" };
  return [st.updating ? { ...item, ring: st.updateWork?.step === "downloading" ? st.updateWork.share : 100 } : item];
}

function serverItem() {
  const { hasServer, pod, sessions = [] } = st.data || {};
  if (!hasServer) return [];
  const there = sessions.filter((one) => one.where === "cloud").length;
  const said = pod?.up
    ? there ? phrase(there === 1 ? "Server on, one chat there" : "Server on, {n} chats there", { n: there }) : phrase("Server on")
    : phrase("Server not answering");
  return [{ ...railItem("server", "cloud", "Server"), title: said, dim: !pod?.up }];
}

function cellRailModel() {
  const at = pageShown();
  const calling = (st.data?.sessions || []).some((one) => one.state === "needs");
  const waiting = (st.prs || []).some((one) => one.ci === "failed" || one.conflict);
  const alerts = st.alerts?.count ? st.alerts.state : "";
  const used = busiestLimit();
  return {
    key: "cell-rail",
    top: [
      railItem("chats", "messages", "Chats", { hint: keyHint("sidebar"), on: !at && !listFolded(), hot: listFolded() && calling }),
      railItem("prs", "prArrow", "Pull requests", { hint: keyHint("prs"), on: at === "prs", hot: waiting }),
      railItem("history", "history", "History", { hint: keyHint("history"), on: at === "history" }),
      railItem("memories", "library", "Memories", { hint: keyHint("memories"), on: at === "memories" }),
      railItem("people", "users", "People", { on: at === "people", hot: bondsWanted().length > 0 })
    ],
    foot: [
      ...updateItem(),
      ...(alerts ? [{ ...railItem("alerts", "warning", "Something needs a fix", { on: alertsShown(), hot: alerts === "fail" }), title: "", card: "alerts" }] : []),
      ...serverItem(),
      { ...railItem("usage", "clock", "Usage", { hint: keyHint("usage"), on: at === "usage" }), ring: used, title: `${phrase("Usage")} · ${used}%` },
      railItem("help", "settings", "Settings", { hint: keyHint("help"), on: settingsHold(at) })
    ]
  };
}

function paintPlace() {
  const at = cellOn() ? pageShown() : "";
  if ((document.body.dataset.place || "") === at) return;
  if (at) document.body.dataset.place = at;
  else delete document.body.dataset.place;
}

frameSettings(Object.fromEntries(SETTINGS_PLACES.map((id) => [id, PLACES[id]])));

function paintCell() {
  keepSettingsAround();
  keepOnePage();
  paintPlace();
  if (!cellOn() || !rail) return;
  rail.show(cellRailModel());
  dressList();
  setTimeout(fillConversations, 0);
}

const FILL_EVERY_MS = 350;

const FILL_PAGES = 24;

const filled = new WeakMap();

function fillConversation(e) {
  const scroll = e?.scroll;
  if (!cellOn() || !scroll?.isConnected || !e.earlier || e.earlier.loading || e.host.classList.contains("filling")) return;
  const last = filled.get(e) || { at: 0, pages: 0 };
  if (last.pages >= FILL_PAGES || Date.now() - last.at < FILL_EVERY_MS) return;
  if (!scroll.clientHeight || scroll.scrollHeight > scroll.clientHeight + 80) return;
  filled.set(e, { at: Date.now(), pages: last.pages + 1 });
  Promise.resolve(svLoadEarlier(e)).then(() => {
    e.atBottom = true;
    svConvStick(e);
    setTimeout(() => fillConversation(e), FILL_EVERY_MS);
  });
}

function fillConversations() {
  for (const tile of document.querySelectorAll("#canvas > .tile[data-name]")) fillConversation(structPool.get(tile.dataset.name));
}

$("pref-nav")?.addEventListener("click", (ev) => {
  const hit = ev.target.closest("[data-cell-place]");
  if (hit) go(hit.dataset.cellPlace);
});

function dressList() {
  const find = document.querySelector("#rail .rail-head .rail-ico");
  if (find) find.dataset.say = phrase("Search");
}

document.addEventListener("hive-alerts", () => { if (cellOn()) requestAnimationFrame(paintCell); });
document.addEventListener("hive:alerts-card", () => { if (cellOn()) paintCell(); });
document.addEventListener("hive:update", () => { if (cellOn()) paintCell(); });
document.addEventListener("hive:look", () => {
  $("cell-rail").hidden = !cellOn();
  paintCell();
});

paintHooks.push(paintCell);

const pageMoves = new MutationObserver(paintCell);

for (const id of [...Object.keys(PLACES), ...Object.keys(OUTSIDE_THE_RAIL)]) if ($(id)) pageMoves.observe($(id), { attributes: true, attributeFilter: ["hidden", "class"] });

paintHooks.push(foldWhenNarrow);

whenBondsMove(paintCell);

let inView = "";

function followColumn() {
  if (!cellOn() || st.open) return;
  const wall = $("canvas");
  const el = wall.querySelector(":scope > .tile.focused");
  const at = `${el?.dataset.key || ""}|${wall.clientWidth}`;
  if (!el || at === inView) return;
  inView = at;
  if (wall.scrollWidth > wall.clientWidth + 2) el.scrollIntoView({ inline: "nearest", block: "nearest", behavior: st.calmOn ? "auto" : "smooth" });
}

paintHooks.push(followColumn);

let handedTo = null;

function handKeyboard() {
  const now = cellOn() ? st.open : null;
  if (now === handedTo) return;
  handedTo = now;
  if (now) requestAnimationFrame(() => { if (st.open === now && keyboardIsFree()) focusComposerAtEnd(); });
}

paintHooks.push(handKeyboard);

watchSelection();

window.addEventListener("keydown", (ev) => {
  if (cellOn() && st.open && typesText(ev) && keyboardIsFree()) focusComposerAtEnd();
});

solidMounts.push((hive) => {
  rail = hive.mountCellRail($("cell-rail"), { go, cards: { news: newsHover, alerts: alertsHover } });
  $("cell-rail").hidden = !cellOn();
  paintCell();
  $("rail-toggle").addEventListener("click", () => requestAnimationFrame(paintCell));
});

export { paintCell };
