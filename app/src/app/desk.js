import { spokenNow } from "/assets/i18n.mjs";
import { soloSeat } from "./blocks.js";
import { saveConfig } from "./brand-face.js";
import { appFocused, archivedNow, lookOf, lookingAt, unreadSeat } from "./chimes-and-notices.js";
import { timeFormatOf } from "./clock-format.js";
import { $, apiGet, every, finishUnseen, markFinishSeen, phrase, st, stopBeat } from "./core.js";
import { chatRows, planRows } from "./desk-model.js";
import { askNewChat } from "./draft-seat.js";
import { limitsThatCount } from "./limit-chip.js";
import { restful } from "./pure-helpers.js";
import { sentence } from "./sentence.js";
import { openUsage, usageOnScreen } from "./usage.js";
import { AGENTS } from "./entrance-talk.js";

const SWITCHES = { menuBarIcon: "t-menu-bar-icon", sideDock: "t-side-dock", sideDockInCaptures: "t-side-dock-captures" };

const RING_COLORS = {
  claude: "#FF5A1F",
  codex: "#12E08A",
  gemini: "#3E8BFF",
  kimi: "#22D3EE",
  kiro: "#A259FF",
  cursor: "#F5F31B",
  antigravity: "#FF4D9D",
  opencode: "#FFB020",
};

const WHEN = "{when}";

const SINCE_KEY = "hive.desk.since";

const desk = typeof window === "undefined" ? null : window.hiveDesk || null;

let told = "";

const LOST_AFTER_MS = 6000;

let unheardSince = 0;

const DOING_MS = 2500;

let doing = {};

let following = [];

function dockWords() {
  return {
    chats: phrase("Chats"),
    usage: phrase("Usage"),
    newChat: phrase("New chat"),
    off: phrase("off screen"),
    needs: phrase("Waiting for you"),
    answered: phrase("Finished"),
    failed: phrase("Stopped with an error"),
    working: phrase("Working"),
    idle: phrase("Idle"),
    now: phrase("just now"),
    plan: phrase("{done} of {total}"),
    renewsIn: phrase("renews in {time}", { time: WHEN }),
    renewsAt: phrase("renews {time}", { time: WHEN })
  };
}

function menuWords() {
  return {
    waiting: phrase("Waiting for you"),
    working: phrase("Working"),
    newChat: phrase("New chat"),
    open: phrase("Open the Hive"),
    dock: phrase("Show the side dock"),
    hide: phrase("Hide the side dock"),
    edge: phrase("Side of the screen"),
    top: phrase("Top"),
    bottom: phrase("Bottom"),
    left: phrase("Left"),
    right: phrase("Right")
  };
}

function brandOf(provider) {
  const symbol = document.getElementById(`i-${provider}`);
  return symbol ? { box: symbol.getAttribute("viewBox") || "0 0 24 24", art: symbol.innerHTML } : null;
}

function meterName(one) {
  const name = one.kind === "session" ? phrase("Session") : one.kind === "monthly" ? phrase("Month") : phrase("Week");
  return one.model ? `${name} · ${one.model}` : name;
}

function plansNow() {
  if (!st.limitsAt) return null;
  return planRows(st.limits.accounts || [], {
    limitsOf: limitsThatCount,
    colorOf: (provider) => RING_COLORS[provider] || "#F7F4ED",
    brandOf,
    nameOf: (row) => AGENTS[row.provider || "claude"] || sentence(String(row.label || row.provider || "")),
    meterName
  });
}

function sinceOn(now) {
  const held = Number(localStorage.getItem(SINCE_KEY));
  if (held) return held;
  localStorage.setItem(SINCE_KEY, String(now));
  return now;
}

function noteWhatIsSeen() {
  if (!appFocused()) return;
  for (const one of st.data?.sessions || []) if (one.finish && lookingAt(one.name)) markFinishSeen(one.name);
}

function deskModel(now = Date.now()) {
  const marks = st.data?.marks || {};
  const since = sinceOn(now);
  noteWhatIsSeen();
  const unheard = unheardSince > 0 && now - unheardSince >= LOST_AFTER_MS;
  const rows = chatRows(unheard ? [] : st.data?.sessions || [], {
    lookOf, unreadOf: (one) => unreadSeat(one) || finishUnseen(one, since), isArchived: archivedNow, doingOf: (name) => doing[name], open: st.blocks.flatMap((one) => one.keys), now, say: phrase, markOf: (name) => marks[name]
  });
  following = [...rows.chats, ...rows.rest].filter((one) => one.state === "working").map((one) => one.name);
  const clock = timeFormatOf();
  return {
    language: spokenNow(),
    clock: clock === "12h" ? "h12" : clock === "24h" ? "h23" : "",
    calm: restful(),
    words: dockWords(),
    menu: menuWords(),
    ...rows,
    plans: plansNow()
  };
}

function tellDesk() {
  if (!desk || soloSeat || !st.seatsKnown || st.sideDock === undefined) return false;
  const on = !!(st.sideDock || st.menuBarIcon);
  if (!on) localStorage.removeItem(SINCE_KEY);
  const said = { menuBar: !!st.menuBarIcon, dock: !!st.sideDock, inCaptures: !!st.sideDockInCaptures, model: on ? deskModel() : null };
  const text = JSON.stringify(said);
  if (text === told) return false;
  told = text;
  desk.show(said);
  return true;
}

async function pullDoing() {
  if (!st.sideDock || st.away || !following.length) return;
  const said = await apiGet(`/api/doing?chats=${following.map(encodeURIComponent).join(",")}`);
  if (!said?.doing) return;
  doing = said.doing;
  tellDesk();
}

function followDoing() {
  if (st.sideDock) every("desk-doing", DOING_MS, pullDoing, { background: true });
  else stopBeat("desk-doing");
}

function hearHive(reached, now = Date.now()) {
  unheardSince = reached ? 0 : unheardSince || now;
  noteWhatIsSeen();
  return tellDesk();
}

function paintDeskSwitches() {
  const group = $("set-desk");
  if (!group) return;
  group.hidden = !desk;
  for (const [key, id] of Object.entries(SWITCHES)) {
    const flip = $(id);
    const on = !!st[key];
    flip.textContent = on ? "on" : "off";
    flip.classList.toggle("on", on);
    flip.setAttribute("aria-pressed", on ? "true" : "false");
  }
}

let started = false;

function startDesk() {
  if (started) return;
  started = true;
  for (const [key, id] of Object.entries(SWITCHES)) $(id)?.addEventListener("click", () => flipDesk(key, !st[key]));
  if (!desk || soloSeat) return;
  desk.does(deskAct);
  for (const event of ["hive:limits", "hive:marks", "hive:blocks"]) document.addEventListener(event, () => tellDesk());
}

function adoptDesk(r) {
  startDesk();
  st.menuBarIcon = !!r?.config?.menuBarIcon;
  st.sideDock = !!r?.config?.sideDock;
  st.sideDockInCaptures = !!r?.config?.sideDockInCaptures;
  paintDeskSwitches();
  if (desk && !soloSeat) followDoing();
  tellDesk();
}

function flipDesk(key, on) {
  st[key] = !!on;
  paintDeskSwitches();
  if (desk && !soloSeat) followDoing();
  tellDesk();
  return saveConfig({ [key]: !!on }).then((r) => { if (r?.config) adoptDesk(r); }).catch(() => {});
}

function deskAct(what) {
  if (what?.do === "new") return askNewChat();
  if (what?.do === "usage") return usageOnScreen() ? null : openUsage();
  if (what?.do === "dock") return flipDesk("sideDock", what.on);
  return null;
}

export { SWITCHES, adoptDesk, brandOf, deskAct, deskModel, flipDesk, hearHive, paintDeskSwitches, pullDoing, tellDesk };
