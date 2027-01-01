import { render } from "./arrange.js";
import { chordStep, codeOf, isLeader, keyLabel, saveBindings, silenced } from "./brand-face.js";
import { cellOn } from "./cell-on.js";
import { paintNotices } from "./chimes-and-notices.js";
import { cycleText } from "./chat-terminal-keys.js";
import { tellMenu } from "./app-menu.js";
import { quickChatNote, tellQuickChat } from "./quick-chat.js";
import { hud } from "./hud.js";
import { paintQuitChoice } from "./quit-hint.js";
import { $, actionHidden, chordKeys, ACTION_GROUPS, ACTION_NAMES, ACTION_SAID, ACTIONS, COOLS_AFTER, DEFAULT_KEYS, DEFAULT_LEADER, DIGIT_ACTIONS, IS_MAC, STALE_AFTER, digitSpan, esc, formatKey, phrase, raycastOn, solidMounts, st } from "./core.js";
import { ago } from "./pod.js";
import { run, THEME_RESCUE_KEY } from "./themes.js";

const leaderPath = () => [keyLabel(st.leader), ...(st.layer?.path || [])].join(" ");

function armLeader(layer) {
  st.pending = true;
  st.layer = layer || null;
  $("mode").hidden = false;
  $("mode").classList.add("leader");
  $("mode-txt").textContent = `${leaderPath()} …`;
  clearTimeout(st.whichTimer);
  if ($("which").classList.contains("on")) showWhich();
  else st.whichTimer = setTimeout(showWhich, 350);
}

function disarmLeader() {
  if (!st.pending) return;
  st.pending = false;
  st.layer = null;
  clearTimeout(st.whichTimer);
  $("which").classList.remove("on");
  $("mode").classList.remove("leader");
  $("mode-txt").textContent = "";
  $("mode").hidden = true;
}

/* what the next key does from here: one row per key, and a key that opens a layer says
   "+" and the actions waiting under it, the way which-key does. the band shows what comes
   before the dash; the whole sentence stays in the row's title. */
function whichRows() {
  const depth = st.layer?.depth || 0;
  const open = st.layer?.open || ACTIONS.filter(([a]) => st.chords[a] && !actionHidden(a)).map(([a]) => [a, st.chords[a]]);
  const rows = new Map();
  for (const [a, b] of open) {
    const keys = chordKeys(b);
    const label = keyLabel(keys[depth], st.layer?.digit, digitSpan(a));
    const full = phrase(ACTION_SAID[a], { limit: st.LIMIT });
    const row = rows.get(label) || { label, layer: keys.length > depth + 1, said: [], full: [] };
    row.said.push(full.split(" — ")[0]);
    row.full.push(full);
    rows.set(label, row);
  }
  return [...rows.values()].map((row) => ({
    label: row.label,
    layer: row.layer,
    said: row.layer ? `+ ${row.said.join(" · ")}` : row.said.join(" · "),
    full: row.full.join(" · ")
  }));
}

function showWhich() {
  if (raycastOn()) return showWhichRaycast();
  const literal = st.typing && !st.layer && literalOf(st.leader)
    ? ` · <b>${keyLabel(st.leader)} ${keyLabel(st.leader)}</b> ${phrase("goes to the terminal")}`
    : "";
  $("which-head").innerHTML = `<span>${phrase("after")} <b>${leaderPath()}</b>${phrase(", one key")}</span><span>${phrase("esc gives up{literal}", { literal: literal })}</span>`;
  $("which-grid").innerHTML = whichRows()
    .map((row) => `<div class="${row.layer ? "layer" : ""}" title="${esc(row.full)}"><b>${row.label}</b><span>${esc(row.said)}</span></div>`).join("");
  $("which").classList.add("on");
}

function showWhichRaycast() {
  const literal = st.typing && !st.layer && literalOf(st.leader)
    ? ` · ${keyCaps(keyLabel(st.leader))} ${keyCaps(keyLabel(st.leader))} ${phrase("goes to the terminal")}`
    : "";
  $("which-head").innerHTML = `<span>${phrase("after")}</span>${keyCaps(leaderPath())}<span>${phrase("one key")}</span><span class="grow"></span>${keyCaps("esc")}<span>${phrase("gives up")}${literal}</span>`;
  $("which-grid").innerHTML = whichRows()
    .map((row) => `<div class="${row.layer ? "layer" : ""}" title="${esc(row.full)}"><span class="wk">${keyCaps(row.label)}</span><span>${esc(row.said)}</span></div>`).join("");
  $("which").classList.add("on");
}

const MOD_GLYPHS = "⌃⌥⇧⌘";

const KEY_GLYPH = { Enter: "↵", Return: "↵", Esc: "esc", Escape: "esc", Space: "␣", Tab: "⇥" };

function keyParts(label) {
  const said = String(label || "").trim();
  if (!said || said === "—") return [];
  return said.split(/\s+/).flatMap((chunk) => {
    if (/\w\+./.test(chunk)) return chunk.split("+").filter(Boolean);
    const mods = [];
    let rest = chunk;
    while (rest.length > 1 && MOD_GLYPHS.includes(rest[0])) {
      mods.push(rest[0]);
      rest = rest.slice(1);
    }
    return [...mods, rest];
  }).map((one) => KEY_GLYPH[one] || one);
}

const keyCaps = (label) => keyParts(label).map((one) => `<span class="rc-key">${esc(one)}</span>`).join("");

const keyTip = (label) => keyParts(label).join(IS_MAC ? "" : "+");

function literalOf(b) {
  let ch = "";
  if (!b) return "";
  if (b.code.startsWith("Key")) ch = b.code.slice(3).toLowerCase();
  else if (/^Digit\d$/.test(b.code)) ch = b.code.slice(5);
  else if (b.code === "Space") ch = " ";
  else if (b.code === "BracketLeft") ch = "[";
  else if (b.code === "BracketRight") ch = "]";
  else return "";
  if (b.meta) return "";
  if (b.ctrl) {
    if (ch === " ") return "\x00";
    const up = ch.toUpperCase().charCodeAt(0);
    return up >= 64 && up <= 95 ? String.fromCharCode(up - 64) : "";
  }
  return b.alt ? `\x1b${ch}` : ch;
}

function sendLiteral() {
  const seq = literalOf(st.leader);
  const e = st.typing ? pool.get(st.typing) : null;
  if (!seq || !e || e.ws?.readyState !== 1) return;
  e.ws.send(seq);
}

function resolveLeader(e) {
  if (["Alt", "Shift", "Control", "Meta"].includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  const again = !st.layer && isLeader(e);
  const layer = st.layer;
  if (again || codeOf(e) === "Escape") {
    disarmLeader();
    return again ? sendLiteral() : undefined;
  }
  const step = chordStep(e, layer);
  if (step?.layer) return armLeader(step.layer);
  disarmLeader();
  if (step) run(step.action, step.digit);
}

function keyHint(a) {
  if (st.leader && st.chords[a] && (silenced(a) || !st.keys[a])) return `${keyLabel(st.leader)} ${keyLabel(st.chords[a], null, digitSpan(a))}`;
  return keyLabel(st.keys[a], null, digitSpan(a));
}

function paintKeys() {
  const said = keysViewModel();
  for (const [id, hint] of said.hints) $(id).textContent = hint;
  paintNotices();
  $("k-pal").textContent = said.palette;
  keysLeaderSolid.show(said.leader);
  $("help-hint").innerHTML = said.hint;
  keysGridSolid.show(said.grid);
  document.querySelectorAll(".b-reconnect").forEach((b) => b.textContent = said.reconnect);
  document.querySelectorAll(".cover span").forEach((s) => s.textContent = said.cover);
  paintQuitChoice();
  tellMenu();
  tellQuickChat();
}

let keysGridSolid = null;

let keysLeaderSolid = null;

const KEY_SLOTS = ["term", "dim", "accounts", "usage", "routines", "shelf", "memories", "tasks", "plane", "history", "help"];

const anyCombination = () => (IS_MAC ? "⌥" : "ctrl");

const leaderSwitches = () => ({
  cell: true,
  on: !!st.leader,
  change: phrase("click to change"),
  label: st.leader ? (st.capturing === "leader" ? phrase(PRESSING) : keyLabel(st.leader)) : "",
  name: phrase("Leader key"),
  says: phrase("One prefix, {n}, and then a single key, as in tmux.", { n: keyLabel(st.leader || DEFAULT_LEADER) }),
  directOn: st.directMode !== "off",
  directName: phrase("Direct shortcuts"),
  directSays: phrase("Off, every {n} combination goes to Claude Code.", { n: anyCombination() })
});

function keysLeaderModel() {
  if (cellOn()) return leaderSwitches();
  if (!st.leader) {
    return {
      on: false, press: "", change: "", label: "", tail: "", direct: "", flip: "",
      off: phrase("one prefix ({n}) and then a single key, tmux style — with it on you can hand every {n2} combination back to Claude Code.", { n: keyLabel(DEFAULT_LEADER), n2: anyCombination() }),
      turn: phrase("turn the leader key on")
    };
  }
  return {
    on: true, off: "",
    press: phrase("press"),
    change: phrase("click to change"),
    label: st.capturing === "leader" ? "press…" : keyLabel(st.leader),
    tail: `${phrase("and then one key, tmux style — the second column below.")} Pressing it twice sends it to the terminal.`,
    turn: phrase("turn the leader key off"),
    direct: st.directMode === "off"
      ? phrase("the direct shortcuts are off — every {n} combination goes to Claude Code", { n: anyCombination() })
      : phrase("the direct shortcuts on the left work too"),
    flip: st.directMode === "off" ? phrase("bring them back") : phrase("turn them off")
  };
}

const FIXED_KEYS = () => [
  { key: "paste", combo: IS_MAC ? "⌘V" : "Ctrl+V", desc: phrase("pastes a screenshot into the focused session") },
  { key: "newline", combo: phrase("⇧Enter"), desc: phrase("breaks the line without sending, while you type in a session") },
  { key: "drop", combo: phrase("drag"), desc: phrase("drop a file on the session under the cursor — or on the new chat box") },
  { key: "swap", combo: phrase("drag"), desc: phrase("a seat by its title swaps places with the seat you drop it on") },
  { key: "escape", combo: phrase("Esc"), desc: phrase("leaves fullscreen") },
  ...(IS_MAC ? [{ key: "drawerTerminals", combo: `${cycleText({ mac: true })} · ${cycleText({ mac: true, shift: true })}`, desc: phrase("the next or the previous terminal of the drawer, while it has the keyboard") }] : []),
  { key: "themeRescue", combo: keyLabel(THEME_RESCUE_KEY), desc: phrase("back to the default theme, even when a theme hides the screen") }
];

const SET_ONE = "Set a shortcut";

const PRESSING = "Press shortcut";

const UNSET = "Unassigned";

const keyIsDefault = (a) => formatKey(st.keys[a]) === formatKey(DEFAULT_KEYS[a]);

function keyRow(a) {
  const capturing = st.capturing === a ? "direct" : st.capturing === `chord:${a}` ? "chord" : "";
  const chord = st.chords[a];
  const name = phrase(ACTION_NAMES[a] || a);
  const label = capturing === "direct" ? phrase(PRESSING) : st.keys[a] ? keyLabel(st.keys[a], null, digitSpan(a)) : phrase(UNSET);
  return {
    key: a, action: a, muted: silenced(a), unset: !st.keys[a], capturing, name, label,
    title: silenced(a) ? phrase("off while the leader is on") : phrase(st.keys[a] ? "Edit shortcut" : SET_ONE),
    said: phrase("{name}, shortcut {key}", { name, key: label }),
    custom: !keyIsDefault(a),
    menuSay: phrase("Shortcut actions"),
    chord: st.leader
      ? { unset: !chord, title: phrase(chord ? "Edit shortcut" : SET_ONE), label: capturing === "chord" ? phrase(PRESSING) : (chord ? keyLabel(chord) : phrase(UNSET)) }
      : null,
    desc: phrase(ACTION_SAID[a], { limit: st.LIMIT }),
    note: a === "quickChat" ? quickChatNote() : ""
  };
}

const rowSays = (row) => `${row.name || ""} ${row.desc} ${row.combo || row.label || ""} ${row.chord?.label || ""}`.toLowerCase();

const keyWords = () => st.keysFilter.trim().toLowerCase().split(/\s+/).filter(Boolean);

const rowMatches = (row, words) => words.every((w) => rowSays(row).includes(w));

function keysGridModel() {
  const words = keyWords();
  const groups = ACTION_GROUPS
    .map(([key, title, actions]) => ({ key, title: phrase(title), rows: actions.filter((a) => !actionHidden(a)).map(keyRow).filter((row) => rowMatches(row, words)) }))
    .filter((group) => group.rows.length);
  const fixed = FIXED_KEYS().map((row) => ({ ...row, fixed: true })).filter((row) => rowMatches(row, words));
  if (fixed.length) groups.push({ key: "fixed", fixed: true, title: phrase("the ones you cannot change"), rows: fixed });
  const shown = ACTIONS.filter(([a]) => !actionHidden(a));
  const total = shown.length;
  const bound = shown.filter(([a]) => st.keys[a] || (st.leader && st.chords[a])).length;
  return {
    cell: cellOn(),
    open: st.keysOpen,
    name: phrase("Shortcuts"),
    summary: phrase(cellOn() ? "{bound} of {total} actions have a shortcut." : "{bound} of {total} actions answer a key — the rest are one click from having one", { bound, total }),
    toggle: st.keysOpen ? phrase("fold the list") : phrase("show them all"),
    edit: cellOn() ? esc(phrase("Click a shortcut to change it. Esc cancels.")) : `<b>${phrase("Click a shortcut to change it")}</b> ${phrase("— press the new combination (Esc cancels). A shortcut with no {n} only works while the keyboard belongs to hive; if your system steals a combination, just pick another.", { n: IS_MAC ? "⌃/⌥/⌘" : "Ctrl/Alt" })}`,
    find: phrase("find an action…"),
    filter: st.keysFilter,
    head: {
      action: phrase("what it does"),
      direct: phrase("shortcut"),
      chord: st.leader ? phrase("after {n}", { n: keyLabel(st.leader) }) : null
    },
    groups,
    empty: groups.length ? "" : phrase("No keybindings match your search.")
  };
}

function keysViewModel() {
  return {
    hints: [...KEY_SLOTS.map((slot) => [`k-${slot}`, keyHint(slot)]), ["k-plane-top", keyHint("plane")]],
    palette: keyHint("palette"),
    leader: keysLeaderModel(),
    grid: keysGridModel(),
    hint: `${phrase("By default the keyboard belongs to")} <b>${phrase("hive")}</b>${phrase(". Clicking inside a terminal — or pressing")} <code>${keyLabel(st.keys.type)}</code> ${phrase("on the focused session — hands the keyboard to the Claude Code in that session; the tile turns blue and the top bar says so. Click outside, or")} <code>${keyLabel(st.keys.release)}</code>${phrase(", to take it back.")}` +
      (st.leader ? ` ${phrase("With the")} <b>${phrase("leader key")}</b> ${phrase("on, the second column is what to press after")} <code>${keyLabel(st.leader)}</code> ${phrase("— that one works even while you are typing in a terminal.")}` : ""),
    reconnect: phrase("reconnect ({n})", { n: keyHint("reconnect") }),
    cover: phrase("click or {n} to type in this session", { n: keyHint("type") })
  };
}

solidMounts.push((hive) => {
  const grid = $("help-keys");
  const lead = $("help-leader");
  if (!grid || !lead) return;
  keysGridSolid = hive.mountKeysGrid(grid);
  keysLeaderSolid = hive.mountKeysLeader(lead);
  paintKeys();
});

const sameBinding = (x, b) => !!x && x.code === b.code && !!x.alt === b.alt && !!x.ctrl === b.ctrl && !!x.shift === b.shift && !!x.meta === b.meta;

function commitKeys(said) {
  st.capturing = null;
  paintKeys();
  render();
  saveBindings().catch(() => {});
}

function removeKey(a) {
  if (!(a in DEFAULT_KEYS)) return;
  st.keys[a] = null;
  st.explicitKeys.delete(a);
  commitKeys();
}

function restoreKey(a) {
  const fallback = DEFAULT_KEYS[a];
  if (!(a in DEFAULT_KEYS)) return null;
  st.explicitKeys.delete(a);
  const owner = fallback ? Object.entries(st.keys).find(([other, b]) => other !== a && formatKey(b) === formatKey(fallback)) : null;
  if (owner && st.explicitKeys.has(owner[0])) {
    st.keys[a] = null;
    commitKeys();
    return owner[0];
  }
  if (owner) st.keys[owner[0]] = null;
  st.keys[a] = fallback ? { ...fallback } : null;
  commitKeys();
  return null;
}

function sayTaken(owner, a) {
  if (!owner) return;
  hud({ icon: "i-warn", tone: "warn", text: phrase("{key} belongs to “{name}” — change that one first", { key: keyLabel(DEFAULT_KEYS[a]), name: phrase(ACTION_NAMES[owner] || owner) }) });
}

function keyMenuItems(a, { edit }) {
  return [
    { label: phrase("Edit shortcut"), run: () => edit(a) },
    st.keys[a] ? { label: phrase("Remove shortcut"), run: () => removeKey(a) } : null,
    keyIsDefault(a) ? null : { label: phrase("Restore default"), run: () => sayTaken(restoreKey(a), a) }
  ].filter(Boolean);
}

function captureKey(e) {
  e.preventDefault();
  e.stopPropagation();
  if (["Alt", "Shift", "Control", "Meta"].includes(e.key)) return;
  if (codeOf(e) === "Escape" && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    st.capturing = null;
    paintKeys();
    return;
  }
  const chord = st.capturing.startsWith("chord:");
  const action = chord ? st.capturing.slice(6) : st.capturing;
  const b = {
    alt: e.altKey, ctrl: e.ctrlKey, shift: e.shiftKey, meta: e.metaKey,
    code: DIGIT_ACTIONS.includes(action) && /^Digit[1-9]$/.test(codeOf(e)) ? "Digit" : codeOf(e)
  };
  if (st.capturing === "leader") {
    if (!(b.alt || b.ctrl || b.meta)) return;
    st.leader = b;
    return commitKeys();
  }
  if (DIGIT_ACTIONS.includes(action) && b.code !== "Digit") return;
  if (chord) {
    const owner = Object.entries(st.chords).find(([a, x]) => a !== action && sameBinding(x, b));
    if (owner) return;
    st.chords[action] = b;
    return commitKeys();
  }
  if (action === "release" && !(b.alt || b.ctrl || b.meta || b.shift)) return;
  if (action === "quickChat" && !(b.alt || b.ctrl || b.meta) && !/^F\d+$/.test(b.code)) return;
  const owner = Object.entries(st.keys).find(([a, x]) => a !== action && sameBinding(x, b));
  if (owner && st.explicitKeys.has(owner[0])) return;
  if (owner) st.keys[owner[0]] = null;
  st.keys[action] = b;
  st.explicitKeys.add(action);
  return commitKeys();
}

const tiles = new Map();

const pool = new Map();

const receiving = new Map();

const readMark = new Map();

const sawWorking = new Map();

const lastLively = new Map();

const lastMark = new Map();

function seatMark(s) {
  return `${s.raw ?? s.state}|${s.summary || ""}|${s.now || ""}|${s.history?.at(-1)?.at || ""}|${s.when || ""}`;
}

function markSeatRead(name) {
  const s = st.data.sessions.find((x) => x.name === name);
  if (s) readMark.set(name, seatMark(s));
}

const liveOf = (s) => (Array.isArray(s?.live) ? s.live : []);

function liveAge(s) {
  const at = Date.parse(s?.liveSince || "");
  return Number.isFinite(at) ? ago(new Date(at).toISOString()) : "";
}

function liveBadge(s) {
  const n = liveOf(s).length;
  if (!n) return "";
  const age = liveAge(s);
  return age ? `${n} · ${age}` : String(n);
}

function liveTitle(s) {
  const live = liveOf(s);
  if (!live.length) return "";
  const said = live.map((one) => one.said || one.kind).filter(Boolean).join(" · ");
  return said || phrase("{n} running", { n: live.length });
}

const readBefore = new Map();

const endedWell = (s) => !!s.parked || (!!s.finish && !s.finish.error);

function stateOf(s) {
  const raw = s.raw ?? s.state;
  if (raw === "needs" || raw === "working") {
    if (!readBefore.has(s.name)) readBefore.set(s.name, readMark.get(s.name) === lastMark.get(s.name));
    if (raw === "working") sawWorking.set(s.name, Date.now());
    lastLively.set(s.name, Date.now());
    lastMark.set(s.name, seatMark(s));
    return raw;
  }
  const mark = seatMark(s);
  const seen = readMark.get(s.name);
  const before = lastMark.get(s.name);
  if (before !== mark) { lastLively.set(s.name, Date.now()); lastMark.set(s.name, mark); }
  const nothingNew = !!s.finish?.quiet && readBefore.get(s.name) === true;
  readBefore.delete(s.name);
  if (seen === undefined || nothingNew) readMark.set(s.name, mark);
  if (seen === undefined) return raw;
  if (!nothingNew && seen !== mark && raw !== "done") return "answered";
  const since = sawWorking.get(s.name);
  if (raw === "idle" && since && Date.now() - since > STALE_AFTER && !liveOf(s).length && !endedWell(s)) return "stalled";
  if (raw === "idle") {
    const touched = lastLively.get(s.name);
    if (touched && Date.now() - touched < COOLS_AFTER) return "ready";
  }
  return raw;
}

const previousState = new Map();

const jobName = new Map();

const justCreated = new Map();

export { KEY_SLOTS, armLeader, captureKey, commitKeys, keyTip, disarmLeader, keyMenuItems, removeKey, restoreKey, jobName, justCreated, keyCaps, keyHint, keyParts, keysGridModel, keysGridSolid, keysLeaderModel, keysLeaderSolid, keysViewModel, lastLively, lastMark, literalOf, liveAge, liveBadge, liveOf, liveTitle, markSeatRead, paintKeys, pool, previousState, readMark, receiving, resolveLeader, sameBinding, sawWorking, seatMark, sendLiteral, showWhich, stateOf, tiles };
