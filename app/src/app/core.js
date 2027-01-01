import { st } from "../state.js";
import { cellOn } from "./cell-on.js";
import { createEffect, createMemo, createRoot, createSignal, batch, untrack, on } from "solid-js";
import { Terminal } from "/vendor/xterm.mjs";
import { FitAddon } from "/vendor/addon-fit.mjs";
import { WebLinksAddon } from "/vendor/addon-web-links.mjs";
import { messageHtml, previewOf, emojiOf } from "/assets/slack-text.mjs";
import { renderMarkdown, renderMarkdownBlocks, liveMarkdown, liveStart, liveStep } from "/assets/markdown.mjs";
import { refuseDrop, isImageName } from "/assets/drops.mjs";
import { commandCounts, commandOf, commandSpot, commandsIn, isNativeCommand, NATIVE_COMMAND_NAMES, withCommand, withoutCommand } from "/assets/slash-command.mjs";
import { mountPet } from "/assets/pets/pets.mjs";
import { mountVisitor } from "/assets/pets/visitor.mjs";
import { DEFAULT_LANGUAGE, LANGUAGES, paintStatic, phrase, speak } from "/assets/i18n.mjs";
import { avatarSvg, avatarFor, BLOB_FACE, parseAvatar, avatarKey, lookDeltas, dealFaces, faceSlot, nearestFree, SLOTS, SHAPES, FACES, COLOURS, WEAR, WEAR_SLOTS, parseWear, wearKey, isDressed, fitsBody } from "/assets/avatar/avatar.mjs";
import { mountPlayer, holdOf, PLAY_IDS } from "/assets/avatar/avatar-play.mjs";
import { fleetMood, playOfMood, MOOD_BREATH, STAYS } from "/assets/mood.mjs";
import { readPage, sayPage, reachRef, glideToRef, boxesOfRefs, chooseOption, lookFor, markUpload, forgetUpload } from "/assets/page-map.mjs";
import { THEME_UI_VARS, THEME_TERM_KEYS, THEME_NAME_MAX, hex6, cleanThemeDef, themeShareJson, parseThemeShare, BUILTIN_THEMES, HIVE_CLASSIC_THEME, RAYCAST_THEME } from "/assets/themes.mjs";
import { every, stopBeat, beatOn } from "/assets/pollers.mjs";
import { apiGet, apiPost } from "/assets/api.mjs";
import { makePerf, perfWanted, watchLongTasks } from "/assets/perf.mjs";
import { putAttr, putHidden, putTitle } from "./dom-writes.js";

window.__hiveState = st;

import("/assets/status-strip.mjs?v=4").catch(() => {});

const perf = makePerf({ mark: perfWanted() ? (name) => performance.mark(name) : undefined });

window.__hivePerf = perf;

watchLongTasks(perf);

const solidMounts = [];

const paintHooks = [];

const renderKey = () => JSON.stringify([
  st.data, st.blocks, st.block, st.open, st.focus, st.typing, st.mirrorDev,
  st.seatLayout, st.planeOn, st.holding, st.renaming, st.threadChat, st.reviewChat, st.webChat, st.deviceChat, st.cockChat, st.fieldPane, st.LIMIT
]);

const RUNAWAY_RUNS = 50;

function steady(name, run) {
  const [rested, rest] = createSignal(0);
  let runs = 0;
  let since = 0;
  let warned = 0;
  let resting = 0;
  const restOf = (now) => {
    rested();
    if (!resting) resting = setTimeout(() => { resting = 0; rest((n) => n + 1); }, 1001 - (now - since));
  };
  return () => {
    const now = Date.now();
    if (now - since > 1000) { since = now; runs = 0; }
    if (++runs > RUNAWAY_RUNS) {
      restOf(now);
      if (now - warned > 10000) {
        warned = now;
        console.warn(`${name} ran ${runs} times in a second — the writer is in this stack`, new Error().stack);
      }
      return;
    }
    try { run(); } catch (err) {
      restOf(now);
      console.warn(`${name} could not follow the state`, err);
    }
  };
}

const svgIcon = (name) => `<svg aria-hidden="true"><use href="#${name}"/></svg>`;

const screenOpens = () => document.dispatchEvent(new CustomEvent("hive:screen"));

const TERMINAL_FACES = ["400 12px Hack", "700 12px Hack", "italic 400 12px Hack", "italic 700 12px Hack"];

const RAYCAST_TERMINAL_FACES = ['400 12px "Geist Mono"', '700 12px "Geist Mono"'];

const fontsLoaded = Promise.all([...(document.body.classList.contains("experience-raycast") ? RAYCAST_TERMINAL_FACES : []), ...TERMINAL_FACES]
  .map((face) => document.fonts.load(face).catch(() => {}))).then(() => {});

st.pet = null;

st.visitor = null;

const LABEL = { needs: "needs you", answered: "answered", working: "working", done: "done", ready: "ready", stalled: "stalled", idle: "idle" };

const PILL_LABEL = { ...LABEL, needs: "needs input", answered: "new reply", stalled: "quiet" };

const GLYPH = { needs: "g-needs", answered: "g-answered", working: "g-working", done: "g-done", ready: "g-ready", stalled: "g-stalled", idle: "g-idle" };

const COLOR = { needs: "var(--accent)", answered: "var(--yellow)", working: "var(--term-dim)", done: "var(--green)", ready: "var(--txt-2)", stalled: "var(--violet)", idle: "var(--txt-3)" };

const STALE_AFTER = 10 * 60 * 1000;

const COOLS_AFTER = 10 * 60 * 1000;

const RAYCAST_COLOR = { needs: "var(--signal)", answered: "var(--blue)", working: "var(--yellow)", done: "var(--green)", ready: "var(--txt-2)", stalled: "var(--yellow)", idle: "var(--txt-3)" };

const stateColor = (state) => (raycastOn() ? RAYCAST_COLOR : COLOR)[state];

const RAYCAST_FONT = {
  sans: '"Inter", -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif',
  mono: '"Geist Mono", Hack, ui-monospace, SFMono-Regular, Menlo, monospace'
};

const RAYCAST_TERMINAL = { ...RAYCAST_THEME.def.terminal, cursorAccent: RAYCAST_THEME.def.terminal.background };

const ORDER = { needs: 0, answered: 1, working: 2, done: 3, ready: 4, stalled: 5, idle: 6 };

const BLOCK_SIZE_KEY = "hive.blockSize";

const BLOCK_SIZE_RANGE = [2, 6];

const BLOCK_SIZE_DEFAULT = 4;

function blockSizeSaved() {
  try {
    const n = Math.round(Number(localStorage.getItem(BLOCK_SIZE_KEY)));
    return n >= BLOCK_SIZE_RANGE[0] && n <= BLOCK_SIZE_RANGE[1] ? n : BLOCK_SIZE_DEFAULT;
  } catch { return BLOCK_SIZE_DEFAULT; }
}

st.LIMIT = blockSizeSaved();

const THEME = {
  background: "#0A0A0A", foreground: "#EDEBE7", cursor: "#CD694A", cursorAccent: "#0A0A0A",
  selectionBackground: "#3B2C24",
  black: "#15161E", red: "#F7768E", green: "#4EA96F", yellow: "#E0AF68",
  blue: "#7AA2F7", magenta: "#BB9AF7", cyan: "#7DCFFF", white: "#C6C1B8",
  brightBlack: "#4C463E", brightRed: "#F7768E", brightGreen: "#9ECE6A", brightYellow: "#E0AF68",
  brightBlue: "#7AA2F7", brightMagenta: "#BB9AF7", brightCyan: "#7DCFFF", brightWhite: "#FFFDF9"
};

st.customThemes = {};

st.themeName = "Hive";

st.themePreview = null;

const HIVE_THEME = BUILTIN_THEMES[0];

const builtinTheme = (name) => [...BUILTIN_THEMES, HIVE_CLASSIC_THEME].find((t) => t.name === name);

const themeDef = (name) => builtinTheme(name)?.def || st.customThemes[name] || null;

st.appearance = "fixed";

st.themeLight = "Bonsai Light";

st.systemLight = false;

const wantedThemeName = () => (st.appearance === "system" && st.systemLight && themeDef(st.themeLight) ? st.themeLight : st.themeName);

const wornThemeName = () => (themeDef(wantedThemeName()) ? wantedThemeName() : HIVE_THEME.name);

const fullThemeDef = (def) => ({ ui: { ...HIVE_THEME.def.ui, ...(def?.ui || {}) }, terminal: { ...HIVE_THEME.def.terminal, ...(def?.terminal || {}) } });

function themeCssVars(full) {
  const vars = {};
  for (const [key, cssVar] of Object.entries(THEME_UI_VARS)) vars[cssVar] = full.ui[key];
  vars["--term"] = full.terminal.foreground;
  vars["--term-dim"] = full.ui.txt2;
  vars["--term-bg"] = full.terminal.background;
  return vars;
}

const $ = (id) => document.getElementById(id);

const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

st.data = { sessions: [], spawning: [], archived: [], pod: {} };

st.seatsKnown = false;

const unfolded = new Set(JSON.parse(localStorage.getItem("hive.unfolded") || "[]"));

const saveUnfolded = () => localStorage.setItem("hive.unfolded", JSON.stringify([...unfolded]));

const sidesShut = new Set(JSON.parse(localStorage.getItem("hive.sideshut") || "[]"));

const saveSidesShut = () => localStorage.setItem("hive.sideshut", JSON.stringify([...sidesShut]));

const sideShut = (name) => sidesShut.has(name);

const raycastOn = () => document.body.classList.contains("experience-raycast");
const composerShaped = () => raycastOn();

const statusFolded = (name) => !unfolded.has(name);

const foldedNow = (name) => (st.open === name ? sideShut(name) : statusFolded(name));

function paintFold(name, el) {
  const tile = el || document.querySelector(`.tile[data-name="${CSS.escape(name)}"]`);
  if (!tile) return;
  const alone = st.open === name;
  const on = foldedNow(name);
  tile.classList.toggle("folded", on);
  const b = tile.querySelector(".t-fold");
  if (b) {
    putHidden(b, false);
    const icon = on ? "i-plus" : "i-minus";
    if (b.dataset.icon !== icon) {
      b.dataset.icon = icon;
      b.innerHTML = svgIcon(icon);
    }
    putAttr(b, "aria-pressed", String(on));
    const said = on
      ? (alone ? phrase("bring the cards back") : phrase("bring the status back"))
      : (alone ? phrase("fold the cards away — the chat takes the room") : phrase("fold the status away — the terminal takes the room"));
    putTitle(b, said);
    putAttr(b, "aria-label", said);
  }
}

const COMPOSER_MIN = 66;

const SV_ASK = "message this chat — enter sends, shift+enter breaks the line";

const SV_ASK_SLIM = "message this chat";

const finishSeen = (() => {
  try { return JSON.parse(localStorage.getItem("hive.finish.seen") || "{}"); }
  catch { return {}; }
})();

const saveFinishSeen = () => localStorage.setItem("hive.finish.seen", JSON.stringify(finishSeen));

const finishKey = (finish) => (finish.quiet ? finish.said : finish.seq) || 0;

const finishUnseen = (s, since) => !!s.finish?.at && Date.parse(s.finish.at) > since && finishSeen[s.name] !== finishKey(s.finish);

function markFinishSeen(name) {
  const s = st.data.sessions.find((x) => x.name === name);
  if (!s?.finish || finishSeen[name] === finishKey(s.finish)) return false;
  finishSeen[name] = finishKey(s.finish);
  saveFinishSeen();
  if (s.finish.at) apiPost("/api/seen", { chat: name, at: s.finish.at }).catch(() => {});
  return true;
}

st.audio = null;

st.focus = 0;

st.block = 0;

st.open = null;

st.typing = null;

st.sound = false;

st.answeredAlert = false;

st.teamKnocks = true;

const paneOfSeat = new Map();

st.sounds = {};

st.volume = null;

const IS_MAC = /mac/i.test(navigator.userAgentData?.platform || navigator.platform || "");

st.driveOrigin = "";

const shelfHidden = () => !!st.driveOrigin;

const OUT_OF_THE_CELL = new Set(["routines", "tasks"]);

const actionHidden = (action) => (action === "shelf" && shelfHidden()) || (action === "quickChat" && !window.hiveQuickChat) || (OUT_OF_THE_CELL.has(action) && cellOn());

const MAC_KEYS = {
  new: { meta: true, code: "KeyN" },
  quickChat: { ctrl: true, shift: true, code: "Space" },
  term: { meta: true, code: "KeyT" },
  calls: { alt: true, code: "KeyP" },
  prs: { meta: true, code: "KeyG" },
  threads: { meta: true, code: "KeyS" },
  accounts: { alt: true, code: "KeyA" },
  usage: { meta: true, code: "KeyU" },
  routines: { alt: true, code: "KeyI" },
  shelf: { alt: true, code: "KeyE" },
  memories: { alt: true, shift: true, code: "KeyM" },
  tasks: { alt: true, code: "KeyF" },
  history: { alt: true, code: "KeyH" },
  alerts: { alt: true, code: "KeyW" },
  kill: { alt: true, shift: true, code: "KeyW" },
  reopenChat: { meta: true, shift: true, code: "KeyT" },
  seat: { meta: true, code: "Digit" },
  block: { alt: true, code: "Digit" },
  arrange: { meta: true, alt: true, code: "Digit0" },
  prevBlock: { meta: true, alt: true, code: "BracketLeft" },
  nextBlock: { meta: true, alt: true, code: "BracketRight" },
  back: { meta: true, code: "BracketLeft" },
  forward: { meta: true, code: "BracketRight" },
  sidePanel: { meta: true, alt: true, code: "KeyB" },
  sidePanelMax: { meta: true, alt: true, shift: true, code: "KeyB" },
  details: { meta: true, shift: true, code: "KeyB" },
  diff: { meta: true, code: "KeyD" },
  browser: { meta: true, shift: true, code: "KeyJ" },
  terminal: { meta: true, code: "KeyJ" },
  openIn: { meta: true, code: "KeyO" },
  fullscreen: { meta: true, code: "Enter" },
  type: { code: "Enter" },
  release: { meta: true, code: "Escape" },
  reconnect: { alt: true, code: "KeyR" },
  sound: { alt: true, code: "KeyV" },
  answered: { alt: true, shift: true, code: "KeyV" },
  copy: { alt: true, code: "KeyC" },
  help: { meta: true, code: "Comma" },
  palette: { meta: true, code: "KeyK" },
  openFile: { meta: true, code: "KeyP" },
  searchCode: { meta: true, shift: true, code: "KeyF" },
  find: { meta: true, code: "KeyF" },
  talk: { meta: true, shift: true, code: "KeyD" },
  dim: { alt: true, code: "KeyQ" },
  plane: { alt: true, code: "KeyL" },
  newChat: { meta: true, shift: true, code: "KeyO" },
  sidebar: { meta: true, code: "KeyB" },
  prevChat: { meta: true, shift: true, code: "BracketLeft" },
  nextChat: { meta: true, shift: true, code: "BracketRight" },
  copyChat: { meta: true, shift: true, code: "KeyC" },
  copyPr: { meta: true, shift: true, code: "KeyK" },
  settle: { meta: true, shift: true, code: "KeyS" },
  pin: { meta: true, shift: true, code: "KeyP" },
  nextArea: { code: "F6" },
  prevArea: { shift: true, code: "F6" }
};

const CTRL_KEYS = {
  new: { ctrl: true, code: "KeyN" },
  quickChat: null,
  term: { ctrl: true, code: "KeyT" },
  calls: { ctrl: true, code: "KeyP" },
  prs: { ctrl: true, code: "KeyG" },
  threads: { ctrl: true, code: "KeyS" },
  accounts: { ctrl: true, shift: true, code: "KeyA" },
  usage: { ctrl: true, code: "KeyU" },
  routines: { alt: true, code: "KeyI" },
  shelf: { ctrl: true, shift: true, code: "KeyE" },
  memories: { ctrl: true, alt: true, code: "KeyM" },
  tasks: { ctrl: true, alt: true, code: "KeyF" },
  history: { ctrl: true, code: "KeyH" },
  alerts: { ctrl: true, code: "KeyW" },
  kill: { ctrl: true, shift: true, code: "KeyW" },
  reopenChat: { ctrl: true, shift: true, code: "KeyT" },
  seat: { ctrl: true, code: "Digit" },
  block: { alt: true, code: "Digit" },
  arrange: { ctrl: true, alt: true, code: "Digit0" },
  prevBlock: { ctrl: true, alt: true, code: "BracketLeft" },
  nextBlock: { ctrl: true, alt: true, code: "BracketRight" },
  back: { ctrl: true, code: "BracketLeft" },
  forward: { ctrl: true, code: "BracketRight" },
  sidePanel: { ctrl: true, alt: true, code: "KeyB" },
  sidePanelMax: { ctrl: true, alt: true, shift: true, code: "KeyB" },
  details: { ctrl: true, shift: true, code: "KeyB" },
  diff: { ctrl: true, alt: true, code: "KeyD" },
  browser: { ctrl: true, alt: true, code: "KeyJ" },
  terminal: { ctrl: true, code: "Backquote" },
  openIn: { ctrl: true, alt: true, code: "KeyO" },
  fullscreen: { ctrl: true, code: "Enter" },
  type: { code: "Enter" },
  release: { ctrl: true, code: "Period" },
  reconnect: { ctrl: true, code: "KeyE" },
  sound: { ctrl: true, code: "KeyM" },
  answered: { ctrl: true, shift: true, code: "KeyV" },
  copy: { ctrl: true, shift: true, code: "KeyC" },
  help: { ctrl: true, code: "Comma" },
  palette: { ctrl: true, shift: true, code: "KeyK" },
  openFile: { ctrl: true, shift: true, code: "KeyP" },
  searchCode: { ctrl: true, shift: true, code: "KeyF" },
  find: { ctrl: true, code: "KeyF" },
  talk: { ctrl: true, shift: true, code: "Space" },
  dim: { ctrl: true, shift: true, code: "KeyD" },
  plane: { ctrl: true, shift: true, code: "KeyL" },
  newChat: { ctrl: true, shift: true, code: "KeyO" },
  sidebar: { ctrl: true, code: "KeyB" },
  prevChat: { ctrl: true, shift: true, code: "BracketLeft" },
  nextChat: { ctrl: true, shift: true, code: "BracketRight" },
  copyChat: { ctrl: true, alt: true, code: "KeyC" },
  copyPr: { ctrl: true, alt: true, code: "KeyK" },
  settle: { ctrl: true, alt: true, code: "KeyS" },
  pin: { ctrl: true, alt: true, code: "KeyP" },
  nextArea: { code: "F6" },
  prevArea: { shift: true, code: "F6" }
};

const UNBOUND_KEYS = { archive: null, detach: null, rename: null, retitle: null, worktrees: null, themes: null, doctor: null, extensions: null, focusMode: null, focusLeft: null, focusRight: null, focusUp: null, focusDown: null, moveLeft: null, moveRight: null, moveUp: null, moveDown: null, sendPrevBlock: null, sendNextBlock: null, sendBlock: null, scrollUp: null, scrollDown: null };

const RETIRED_ACTIONS = ["pod", "asked", "space", "agent", "day", "compose", "bar"];

const DEFAULT_KEYS = { ...(IS_MAC ? MAC_KEYS : CTRL_KEYS), ...UNBOUND_KEYS };

const DIGIT_ACTIONS = ["seat", "block", "sendBlock"];

const digitSpan = (a) => (a === "block" || a === "sendBlock" ? 9 : st.LIMIT);

const DEFAULT_LEADER = { ctrl: true, code: "KeyB" };

const DEFAULT_CHORDS = {
  new: "n", term: "t", calls: "p", prs: "g", threads: "s", usage: "u", routines: "i", shelf: "e", memories: "shift+m", tasks: "shift+f", history: "h", alerts: "w", accounts: "a", kill: "x", reopenChat: "shift+x", extensions: "shift+e",
  worktrees: "k", themes: "shift+t", doctor: "shift+d", rename: "shift+r",
  seat: "digit", focusLeft: "left", focusRight: "right", focusUp: "up", focusDown: "down",
  prevBlock: "[", nextBlock: "]", sendPrevBlock: "shift+[", sendNextBlock: "shift+]", sendBlock: "alt+digit", fullscreen: "f", detach: "o", type: "enter", release: "esc",
  reconnect: "r", sound: "v", answered: "j", copy: "c", help: ",",
  palette: "space", dim: "q", arrange: "l", plane: "y"
};

const DIRECT_MODES = ["keep", "off"];

const OFF_WORDS = ["off", "none", "no", "-"];

const FOCUS_MOVES = { focusLeft: [-1, 0], focusRight: [1, 0], focusUp: [0, -1], focusDown: [0, 1] };

const MOVE_DIRS = { moveLeft: [-1, 0], moveRight: [1, 0], moveUp: [0, -1], moveDown: [0, 1] };

const CHAT_SCROLLS = { scrollUp: -1, scrollDown: 1 };

const MOVE_MODES = ["navigate", "type"];

const ACTION_GROUPS = [
  ["chats", "Chats", ["new", "newChat", "quickChat", "term", "calls", "fullscreen", "detach", "rename", "retitle", "reconnect", "type", "release", "copy", "find", "scrollUp", "scrollDown", "copyChat", "copyPr", "settle", "pin", "archive", "kill", "reopenChat", "details", "openIn", "terminal", "sidePanel", "sidePanelMax", "diff", "browser"]],
  ["screens", "Panels", ["palette", "openFile", "searchCode", "prs", "threads", "tasks", "shelf", "memories", "history", "accounts", "extensions", "usage", "routines", "worktrees", "themes", "help", "doctor", "alerts", "dim"]],
  ["talking", "Voice", ["talk"]],
  ["moving", "Navigation", ["sidebar", "prevChat", "nextChat", "back", "forward", "nextArea", "prevArea", "seat", "block", "prevBlock", "nextBlock", "sendPrevBlock", "sendNextBlock", "sendBlock", "arrange", "plane", "focusMode", "focusLeft", "focusRight", "focusUp", "focusDown", "moveLeft", "moveRight", "moveUp", "moveDown"]],
  ["notices", "Notifications", ["sound", "answered"]]
];

const ACTION_SAID = {
  new: "new chat",
  term: "new terminal — a plain shell in a seat",
  calls: "next one that needs you",
  fullscreen: "open fullscreen",
  detach: "open the focused chat in a window of its own",
  rename: "rename the focused chat — your name sticks, the AI stops renaming it",
  retitle: "regenerate the title of the focused chat — the AI reads the conversation again and names it",
  reconnect: "reconnect the terminal",
  talk: "hold it and talk — let go and the words land in the composer. A quick tap leaves it listening until you tap again",
  type: "type in the focused session (hands over the keyboard)",
  release: "release the terminal keyboard",
  copy: "copy the terminal selection",
  back: "go back to the chat you were reading before",
  forward: "go forward to the chat you came back from",
  details: "the details of the open chat — machine, branch, changes and servers",
  openIn: "open the chat's folder in your editor",
  terminal: "the terminal of the open chat, in its folder",
  sidePanel: "the panel on the right of the open chat",
  sidePanelMax: "make the right panel fill the window, opening it if it is closed, or give it its size back",
  diff: "the diff of the open chat, in the right panel",
  browser: "the browser of the open chat, in the right panel",
  scrollUp: "scroll the focused chat up half a screen",
  scrollDown: "scroll the focused chat down half a screen",
  find: "find in the focused chat — its whole history, not only what is on screen",
  archive: "archive the focused chat — it stops, and comes back the same",
  kill: "kill the focused chat — it stops for good and the seat is freed",
  reopenChat: "reopen the last chat you closed, with its whole conversation — press it again for the one before",
  palette: "search anything — sessions, blocks, commands",
  openFile: "open a file — any repo, this machine or the server",
  searchCode: "search the code of every repo",
  prs: "PR panel",
  threads: "the Slack thread this chat came from",
  tasks: "your tasks — yours, the ones passed to you and the team's",
  shelf: "the shelf — every page this team published",
  memories: "memories — your memories and the team's",
  history: "past sessions (revive)",
  accounts: "providers and accounts — the agents you can use here, their logins and limits",
  extensions: "extensions — what you added to the Hive",
  usage: "usage and concurrency",
  routines: "routines — chats that open themselves on a schedule",
  worktrees: "the worktrees on this machine — what every repo is holding, and how much disk",
  themes: "themes — the colours of the app and every terminal in it",
  help: "open the shortcuts and the settings",
  doctor: "check the environment again — runs the doctor and reports what moved",
  alerts: "show / hide the environment alerts",
  dim: "fade the other chats while you type",
  seat: "chat in the block (1…{limit})",
  block: "block (1…9)",
  prevBlock: "previous block",
  nextBlock: "next block",
  sendPrevBlock: "send the focused chat to the previous block",
  sendNextBlock: "send the focused chat to the next block",
  sendBlock: "send the focused chat to block (1…9)",
  arrange: "the floors — every block at once",
  plane: "the plane \u2014 every seat on one field, and you place them",
  focusMode: "focus mode — the chat in focus stays in the middle, the others of the block beside it",
  focusLeft: "focus the tile on the left",
  focusRight: "focus the tile on the right",
  focusUp: "focus the tile above",
  focusDown: "focus the tile below",
  moveLeft: "move the focused tile left",
  moveRight: "move the focused tile right",
  moveUp: "move the focused tile up",
  moveDown: "move the focused tile down",
  sound: "the sound when a chat needs you",
  answered: "the notice when a chat answers",
  newChat: "a second shortcut for a new chat, the one other apps use",
  quickChat: "open a field over any app, write and press Enter — the chat starts in the Hive",
  sidebar: "hide or show the list of chats on the side",
  prevChat: "open the chat above in the list",
  nextChat: "open the chat below in the list",
  copyChat: "copy the link of the PR you are reading, or a link to this chat that pastes as a chip",
  copyPr: "copy the number of this chat's PR, with the #",
  settle: "settle the open chat — it leaves the list and comes back with the next message; on a settled chat, it reopens it",
  pin: "pin the open chat at the top of the list, or unpin it",
  nextArea: "move the focus to the next area — the list, the conversation, the composer and the panels",
  prevArea: "move the focus to the previous area"
};

const ACTION_NAMES = {
  new: "New chat", newChat: "New chat · second shortcut", quickChat: "New chat from any app", term: "New terminal", calls: "Next chat that needs you",
  fullscreen: "Toggle fullscreen", detach: "Open in its own window", rename: "Rename chat", reconnect: "Reconnect the terminal",
  type: "Type in the terminal", release: "Release the terminal", copy: "Copy the terminal selection", find: "Find in chat",
  scrollUp: "Scroll chat up", scrollDown: "Scroll chat down", copyChat: "Copy PR link or chat", copyPr: "Copy PR number", settle: "Settle or reopen chat", pin: "Pin or unpin chat",
  archive: "Archive chat", kill: "Close chat", reopenChat: "Reopen closed chat",
  palette: "Command palette", openFile: "Go to file", searchCode: "Search project contents", prs: "Open pull requests",
  threads: "Open the Slack thread", tasks: "Your tasks", shelf: "The shelf", memories: "Memories",
  history: "Reopen a past chat", accounts: "Providers and accounts", extensions: "Extensions", usage: "Open usage",
  routines: "Routines", worktrees: "Machine worktrees", themes: "Choose a theme", help: "Open settings", doctor: "Run the doctor",
  alerts: "Environment alerts", dim: "Fade the other chats",
  talk: "Dictation",
  sidebar: "Toggle sidebar", prevChat: "Previous chat", nextChat: "Next chat", nextArea: "Focus next area", prevArea: "Focus previous area",
  seat: "Jump to a chat", block: "Jump to a block", prevBlock: "Previous block", nextBlock: "Next block",
  sendPrevBlock: "Send chat to the previous block", sendNextBlock: "Send chat to the next block", sendBlock: "Send chat to a block",
  arrange: "The floors", plane: "The plane", focusMode: "Focus mode",
  focusLeft: "Focus left", focusRight: "Focus right", focusUp: "Focus up", focusDown: "Focus down",
  moveLeft: "Move left", moveRight: "Move right", moveUp: "Move up", moveDown: "Move down",
  sound: "Sound when a chat needs you", answered: "Notice when a chat answers",
  retitle: "Regenerate title", back: "Back to the previous chat", forward: "Forward to the next chat", details: "Chat details",
  openIn: "Open in the editor", terminal: "Terminal of the chat", sidePanel: "Right panel", sidePanelMax: "Right panel in the whole window",
  diff: "Changes", browser: "Browser"
};

const ACTIONS = ACTION_GROUPS.flatMap(([, , actions]) => actions.map((a) => [a, ACTION_SAID[a]]));

st.keys = { ...DEFAULT_KEYS };

st.chords = {};

st.leader = null;

st.directMode = "keep";

st.pending = false;

st.keyHeld = false;

st.layer = null;

st.whichTimer = null;

st.moveMode = "navigate";

st.capturing = null;

st.holding = null;

st.holdArmed = null;

st.holdTimer = null;

st.explicitKeys = new Set();

st.keysOpen = false;

st.keysFilter = "";

const CODE_NAME = {
  Enter: "Enter", Escape: "Esc", Space: "Space", Tab: "Tab", Backspace: "⌫",
  Slash: "/", Backslash: "\\", BracketLeft: "[", BracketRight: "]",
  Comma: ",", Period: ".", Semicolon: ";", Quote: "'", Backquote: "`", Minus: "-", Equal: "=",
  ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→"
};

const KEY_WORD = {
  enter: "Enter", esc: "Escape", escape: "Escape", space: "Space", tab: "Tab",
  backspace: "Backspace", up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight",
  "/": "Slash", "\\": "Backslash", "[": "BracketLeft", "]": "BracketRight",
  ",": "Comma", ".": "Period", ";": "Semicolon", "'": "Quote", "`": "Backquote", "-": "Minus", "=": "Equal",
  digit: "Digit"
};

const WORD_KEY = Object.fromEntries(Object.entries(KEY_WORD).map(([w, c]) => [c, w]));

const RAW_CODE = {
  pageup: "PageUp", pagedown: "PageDown", home: "Home", end: "End", delete: "Delete", insert: "Insert",
  capslock: "CapsLock", numlock: "NumLock", scrolllock: "ScrollLock", pause: "Pause",
  printscreen: "PrintScreen", contextmenu: "ContextMenu",
  numpadadd: "NumpadAdd", numpadsubtract: "NumpadSubtract", numpadmultiply: "NumpadMultiply",
  numpaddivide: "NumpadDivide", numpaddecimal: "NumpadDecimal", numpadcomma: "NumpadComma",
  numpadequal: "NumpadEqual", numpadenter: "NumpadEnter"
};

const MOD_WORD = { control: "ctrl", ctrl: "ctrl", alt: "alt", option: "alt", opt: "alt", shift: "shift", meta: "meta", cmd: "meta", command: "meta", super: "meta", win: "meta" };

function parseKey(text) {
  const parts = String(text || "").split("+").map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return null;
  const b = {};
  const last = parts.pop();
  for (const p of parts) {
    const mod = MOD_WORD[p.toLowerCase()];
    if (!mod) return null;
    b[mod] = true;
  }
  const low = last.toLowerCase();
  if (KEY_WORD[low]) b.code = KEY_WORD[low];
  else if (/^[a-z]$/.test(low)) b.code = "Key" + low.toUpperCase();
  else if (/^[0-9]$/.test(low)) b.code = "Digit" + low;
  else if (/^f([1-9]|1[0-9]|2[0-4])$/.test(low)) b.code = "F" + low.slice(1);
  else if (/^intl(ro|yen|backslash)$/.test(low)) b.code = "Intl" + low.slice(4, 5).toUpperCase() + low.slice(5);
  else if (RAW_CODE[low]) b.code = RAW_CODE[low];
  else if (/^numpad[0-9]$/.test(low)) b.code = "Numpad" + low.slice(6);
  else if (/^[A-Za-z][A-Za-z0-9]*$/.test(last)) b.code = last;
  else return null;
  return b;
}

function formatKey(b) {
  if (!b || !b.code) return "";
  const parts = [];
  if (b.ctrl) parts.push("ctrl");
  if (b.alt) parts.push("alt");
  if (b.shift) parts.push("shift");
  if (b.meta) parts.push("meta");
  if (WORD_KEY[b.code]) parts.push(WORD_KEY[b.code]);
  else if (b.code.startsWith("Key")) parts.push(b.code.slice(3).toLowerCase());
  else if (/^Digit\d$/.test(b.code)) parts.push(b.code.slice(5));
  else parts.push(b.code);
  const one = parts.join("+");
  return b.then?.length ? [one, ...b.then.map(formatKey)].join(" ") : one;
}

/* a chord after the leader can be a sequence ("s n"): its first keys open a layer, and the
   keys after the first ride along in then, so every place that holds one binding still does. */
function parseChord(text) {
  const keys = String(text || "").trim().split(/\s+/).filter(Boolean).map(parseKey);
  if (!keys.length || keys.some((b) => !b)) return null;
  const [first, ...then] = keys;
  return then.length ? { ...first, then } : first;
}

function chordKeys(b) {
  if (!b) return [];
  const { then, ...first } = b;
  return [first, ...(then || [])];
}

const isOff = (text) => OFF_WORDS.includes(String(text || "").trim().toLowerCase());

const defaultChord = (action) => parseKey(DEFAULT_CHORDS[action] || "");

const defaultChords = () => Object.fromEntries(Object.keys(DEFAULT_KEYS).map((a) => [a, defaultChord(a)]));

function overrides() {
  const out = {};
  if (st.leader) out.leader = formatKey(st.leader) === formatKey(DEFAULT_LEADER) ? "on" : formatKey(st.leader);
  if (st.directMode !== "keep") out.direct = st.directMode;
  if (st.moveMode !== "navigate") out.move = st.moveMode;
  const leaderHolds = st.leader ? formatKey(st.leader) : "";
  for (const [action, b] of Object.entries(st.keys)) {
    const fallback = formatKey(DEFAULT_KEYS[action]);
    if (formatKey(b) === fallback) continue;
    if (!b && fallback && fallback === leaderHolds && leaderHolds === formatKey(DEFAULT_LEADER)) continue;
    out[action] = formatKey(b) || "off";
  }
  for (const [action, b] of Object.entries(st.chords)) {
    if (formatKey(b) !== formatKey(defaultChord(action))) out[`leader.${action}`] = formatKey(b) || "off";
  }
  return out;
}

st.cfgStamp = "";

st.configPath = "~/.hive/config.jsonc";

st.configIgnored = "";

st.fontDefaults = null;

st.fontPrefs = null;

st.look = ["cell", "dimension"].find((one) => document.body.classList.contains(`look-${one}`)) || "classic";

const FONT_TAIL = {
  classic: {
    sans: '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif',
    mono: 'ui-monospace, SFMono-Regular, Menlo, monospace'
  },
  dimension: {
    sans: '"DM Sans", -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif',
    mono: '"Geist Mono", Hack, ui-monospace, SFMono-Regular, Menlo, monospace'
  }
};

const fontTail = (kind) => (FONT_TAIL[st.look] || FONT_TAIL.classic)[kind];

function withTail(value, kind) {
  const stack = value.trim().replace(/,\s*$/, "");
  const has = (name) => stack.toLowerCase().includes(name);
  if (!stack) return fontTail(kind);
  if (kind === "sans" && (has("system-ui") || has("sans-serif"))) return stack;
  if (kind === "mono" && has("monospace")) return stack;
  return `${stack}, ${fontTail(kind)}`;
}

function wearFont(el, kind) {
  el.style.fontFamily = el.value.trim() ? withTail(el.value, kind) : "";
}

function paintFonts() {
  if (!st.fontPrefs || !st.fontDefaults) return;
  const fill = (id, value) => {
    const el = $(id);
    if (el !== document.activeElement) el.value = value;
  };
  fill("f-sans", st.fontPrefs.sans === st.fontDefaults.sans ? "" : st.fontPrefs.sans);
  fill("f-mono", st.fontPrefs.mono === st.fontDefaults.mono ? "" : st.fontPrefs.mono);
  wearFont($("f-sans"), "sans");
  wearFont($("f-mono"), "mono");
  fill("f-term", st.fontPrefs.terminalSize);
  fill("f-chat-line", st.fontPrefs.chatLineHeight);
  fill("f-chat-gap", st.fontPrefs.chatSpacing);
  $("cfg-path").textContent = st.configPath;
  const ignored = $("cfg-ignored");
  ignored.textContent = st.configIgnored ? phrase("{n} — the default is in use until that line is fixed", { n: st.configIgnored }) : "";
  ignored.hidden = !st.configIgnored;
}

const FONT_AREA_FIELDS = ["prompt", "code", "terminal", "promptSize", "codeSize", "smoothing"];

function fontFromPanel() {
  const size = Number($("f-term").value);
  const [low, high] = [8, 32];
  const line = Number($("f-chat-line").value);
  const gap = Number($("f-chat-gap").value);
  const areas = {};
  for (const field of FONT_AREA_FIELDS) if (st.fontPrefs?.[field] !== undefined) areas[field] = st.fontPrefs[field];
  return {
    ...areas,
    sans: $("f-sans").value.trim() || st.fontDefaults.sans,
    mono: $("f-mono").value.trim() || st.fontDefaults.mono,
    terminalSize: size >= low && size <= high ? Math.round(size) : st.fontDefaults.terminalSize,
    chatLineHeight: line >= 1 && line <= 2.5 ? line : st.fontDefaults.chatLineHeight,
    chatSpacing: gap >= 0 && gap <= 40 ? Math.round(gap) : st.fontDefaults.chatSpacing
  };
}

export { $, paintHooks, actionHidden, shelfHidden, chordKeys, fontsLoaded, parseChord, ACTION_GROUPS, ACTION_NAMES, BLOB_FACE, composerShaped, raycastOn, RAYCAST_COLOR, RAYCAST_FONT, RAYCAST_TERMINAL, RAYCAST_THEME, ACTION_SAID, ACTIONS, apiGet, apiPost, avatarFor, avatarKey, avatarSvg, batch, beatOn, BLOCK_SIZE_DEFAULT, BLOCK_SIZE_KEY, BLOCK_SIZE_RANGE, blockSizeSaved, BUILTIN_THEMES, builtinTheme, boxesOfRefs, chooseOption, glideToRef, HIVE_CLASSIC_THEME, cleanThemeDef, CODE_NAME, COLOR, COLOURS, commandCounts, commandOf, commandsIn, commandSpot, COMPOSER_MIN, COOLS_AFTER, createEffect, createMemo, createRoot, CTRL_KEYS, dealFaces, DEFAULT_CHORDS, DEFAULT_KEYS, DEFAULT_LANGUAGE, DEFAULT_LEADER, defaultChord, defaultChords, DIGIT_ACTIONS, digitSpan, DIRECT_MODES, emojiOf, esc, every, FACES, faceSlot, finishKey, finishSeen, finishUnseen, FitAddon, fleetMood, FOCUS_MOVES, FONT_TAIL, fontFromPanel, forgetUpload, formatKey, fullThemeDef, GLYPH, hex6, HIVE_THEME, holdOf, IS_MAC, isImageName, isNativeCommand, isOff, KEY_WORD, LABEL, LANGUAGES, PILL_LABEL, liveMarkdown, liveStart, liveStep, lookDeltas, lookFor, MAC_KEYS, makePerf, markFinishSeen, markUpload, messageHtml, MOD_WORD, MOOD_BREATH, mountPet, mountPlayer, mountVisitor, MOVE_DIRS, CHAT_SCROLLS, NATIVE_COMMAND_NAMES, MOVE_MODES, nearestFree, OFF_WORDS, on, ORDER, overrides, paintFold, paintFonts, paintStatic, paneOfSeat, parseAvatar, parseKey, parseThemeShare, perf, phrase, PLAY_IDS, playOfMood, previewOf, RAW_CODE, reachRef, readPage, refuseDrop, renderKey, renderMarkdown, renderMarkdownBlocks, RETIRED_ACTIONS, RUNAWAY_RUNS, saveFinishSeen, saveSidesShut, saveUnfolded, sayPage, screenOpens, SHAPES, sideShut, sidesShut, SLOTS, solidMounts, speak, st, STALE_AFTER, stateColor, statusFolded, STAYS, steady, stopBeat, SV_ASK, SV_ASK_SLIM, svgIcon, Terminal, THEME, THEME_NAME_MAX, THEME_TERM_KEYS, THEME_UI_VARS, themeCssVars, themeDef, themeShareJson, UNBOUND_KEYS, unfolded, untrack, watchLongTasks, WEAR, WEAR_SLOTS, wearKey, WebLinksAddon, withCommand, withoutCommand, withTail, WORD_KEY, wornThemeName, isDressed, parseWear, fitsBody, FONT_AREA_FIELDS, wearFont };
