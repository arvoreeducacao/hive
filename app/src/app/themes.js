import { cellOn } from "./cell-on.js";
import { toggleBeside } from "./cell-beside.js";
import { arrangeOn, closeArrange, openArrange } from "./arrange.js";
import { openWelcome } from "./entrance.js";
import { activeItems, itemOf } from "./blocks.js";
import { keyLabel, saveConfig } from "./brand-face.js";
import { hud } from "./hud.js";
import { openChatFind } from "./chat-find.js";
import { openContextMenu } from "./chat-context-menu.js";
import { copyChatLink, copyPrNumber, pinFocused, reopenClosedChat, settleFocused, stepChat, toggleSidebar } from "./chat-shortcuts.js";
import { retitleChat, startRename } from "./chat-name.js";
import { spread } from "./cell-motion.js";
import { DEFAULT_SOUNDS, ensureAudio, openNewestSeatNotice, paintNotices, playSound, setAnswered, setSound, setVolume } from "./chimes-and-notices.js";
import { $, BUILTIN_THEMES, CHAT_SCROLLS, IS_MAC, DEFAULT_KEYS, DEFAULT_LEADER, FOCUS_MOVES, HIVE_CLASSIC_THEME, HIVE_THEME, MOVE_DIRS, THEME_NAME_MAX, THEME_TERM_KEYS, builtinTheme, defaultChords, esc, fontFromPanel, fullThemeDef, hex6, paintFonts, parseThemeShare, phrase, RAYCAST_THEME, raycastOn, solidMounts, st, svgIcon, themeDef, themeShareJson, wornThemeName } from "./core.js";
import { closeTasks, openTasks, tasksOn } from "./tasks.js";
import { backToWall, goTo, goToBlockAt, goToSeat, openAlone, releaseKeyboard, scrollFocusedChat, sendSeatToBlockAt, stepBlock, stepFocus, stepMove, stepSendSeat, takeKeyboard } from "./focus-navigation.js";
import { stepArea } from "./focus-areas.js";
import { closeHistory, openHistory } from "./history.js";
import { commitKeys, disarmLeader, keyMenuItems, paintKeys } from "./leader-key.js";
import { closeLimPop, limPopOpen, placeLimPop, pullLimits, setLimitsFoot, toggleLimPop } from "./limit-chip.js";
import { archiveSeatNow, closeMirrorChat, focusedSeat, openMirrorChat } from "./mirror.js";
import { closeProviders, openProviders, providersOnScreen } from "./providers.js";
import { closeExtensions, extensionsOnScreen, openExtensions } from "./extensions.js";
import { closePal, openPal, palOn } from "./palette.js";
import { cellNavHtml, paneHome, panesAt, rehouseGroups, sayOptions } from "./settings-cell.js";
import { skyColors, skyCss } from "/assets/sky.mjs";
import { capsOf, dressHost, followRaycast, leavePanel, registerPanel, undressHost } from "./panel-window.js";
import { togglePlane } from "./plane.js";
import { ask } from "./pod.js";
import { setLanguage, setPet } from "./preferences.js";
import { paintAutocompactReach, paintContextUsage, setAutoUpdateAgents, setAutocompact, setStartOver, setContinueRestart, setCalm, setCodeMode, setContextUsage, setRex, setCleanupDays, setKeepAwake, setPref, setQuietDays } from "./pure-helpers.js";
import { askNewChat, discardDraft, draftInFocus } from "./draft-seat.js";
import { openQuickChat } from "./quick-chat.js";
import { setBlockSize, setFocusMode, setLayout } from "./seat-layout.js";
import { closePrPop, placePrPop, prOfChat, prPopOpen, togglePrPop } from "./seat-menu.js";
import { applyFonts, applyTheme } from "./shared.js";
import { closeShelf, openShelf, shelfOnScreen } from "./shelf.js";
import { closeMemories, memoriesOnScreen, openMemories } from "./memories.js";
import { toggleTalking } from "./stt.js";
import { chatAction, stepVisit } from "./chat-bar.js";
import { DIFF_ID, WEB_ID, toggleMax, toggleSidePanel, toggleSurface } from "./side-panel.js";
import { mirrorRow } from "./team.js";
import { copySelection, reconnect, toClipboard } from "./terminal-history.js";
import { closePrs, closeThreadPanel, exitReview, openPrs, openShell, openThreadOf, prsOnScreen, reviewInChat } from "./thread.js";
import { carrySeatOut, closeSeat } from "./tiles.js";
import { closeUsage, openUsage, usageOnScreen } from "./usage.js";
import { closeWorktrees, openWorktrees, worktreesOnScreen } from "./worktrees.js";
import { closeRoutines, openRoutines, routinesOnScreen } from "./routines.js";
import { paintSettingResets, searchSettings, searching, watchSettings } from "./settings-cards.js";
import { paintSettingsFace } from "./welcome.js";
import "./storage.js";

st.themeEditing = null;

const THEME_LIGHT_DEFAULT = "Bonsai Light";

const THEME_UI_LABELS = {
  bg: "background", panel: "panel", panel2: "panel raised", panel3: "panel top", well: "well",
  line: "line", line2: "line strong", line3: "line loud",
  txt: "text", txt2: "text dim", txt3: "text faint",
  accent: "accent", accentD: "accent dark", accentHi: "accent high", accentBg: "accent wash",
  green: "green", yellow: "yellow", blue: "blue", violet: "violet"
};

const TERM_LABELS = {
  selectionBackground: "selection background",
  brightBlack: "bright black", brightRed: "bright red", brightGreen: "bright green", brightYellow: "bright yellow",
  brightBlue: "bright blue", brightMagenta: "bright magenta", brightCyan: "bright cyan", brightWhite: "bright white"
};

const termColorLabel = (key) => TERM_LABELS[key] || key;

const themesOn = () => $("themes").classList.contains("on");

function showThemeView(which) {
  if (raycastOn()) {
    $("thm-browse").hidden = true;
    if (which === "browse") {
      $("themes").classList.remove("on");
      paintThemes();
      return;
    }
    for (const v of ["edit", "paste"]) $(`thm-${v}`).hidden = v !== which;
    $("themes").classList.add("on");
    return;
  }
  for (const v of ["browse", "edit", "paste"]) $(`thm-${v}`).hidden = v !== which;
}

function openThemes() {
  releaseKeyboard();
  if (raycastOn()) {
    st.themePick = wornThemeName();
    return openHelp("look");
  }
  showThemeView("browse");
  paintThemes();
  $("themes").classList.add("on");
}

function closeThemes() {
  st.themePreview = null;
  st.themeEditing = null;
  applyTheme();
  $("themes").classList.remove("on");
  if (raycastOn()) paintThemes();
}

function backToThemeBrowse() {
  st.themePreview = null;
  st.themeEditing = null;
  applyTheme();
  paintThemes();
  showThemeView("browse");
}

function paintThemes() {
  $("thm-cfg").textContent = st.configPath;
  if (raycastOn()) {
    if ($("thm-count")) $("thm-count").textContent = String(raycastBuiltins().length + Object.keys(st.customThemes).filter((name) => !builtinTheme(name)).length);
    themesSolid.show(cellOn() ? themeTilesModel() : themesWindowModel());
    if (!cellOn()) themePreviewSolid?.show(themePreviewModel());
    return;
  }
  themesSolid.show(themesViewModel());
}

let themesSolid = null;

let themePreviewSolid = null;

let themesHive = null;

const NEW_THEME_KEY = { alt: true, code: "KeyN" };

const SHARE_THEME_KEY = { meta: true, shift: true, code: "KeyC" };

function themeIsLight(full) {
  const bg = String(full.ui.bg || "").replace("#", "");
  if (bg.length !== 6) return false;
  const [r, g, b] = [0, 2, 4].map((at) => parseInt(bg.slice(at, at + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b >= 0.5;
}

const pickedTheme = () => (themeDef(st.themePick) && (builtinTheme(st.themePick) || st.customThemes[st.themePick]) ? st.themePick : wornThemeName());

const wearsRaycast = (name) => name === HIVE_THEME.name;

const raycastBuiltins = () => [HIVE_THEME, HIVE_CLASSIC_THEME, ...BUILTIN_THEMES.slice(1)];

const followsSystem = () => st.appearance === "system";

function wornSlotSay(name, worn) {
  if (!followsSystem()) return name === worn ? phrase("wearing") : "";
  if (name === st.themeLight && themeDef(name)) return phrase("wearing in light");
  if (name === st.themeName) return phrase("wearing in dark");
  return "";
}

function themeRowModel(name, def, custom, worn) {
  const full = fullThemeDef(wearsRaycast(name) ? RAYCAST_THEME.def : def);
  const wearing = wornSlotSay(name, worn);
  const light = themeIsLight(full);
  return {
    key: name, name, say: wearsRaycast(name) ? RAYCAST_THEME.name : name, custom, worn: !!wearing, here: name === pickedTheme(),
    bg: full.ui.bg, panel: full.ui.panel, txt: full.ui.txt, accent: full.ui.accent,
    light, tone: light ? phrase("light") : phrase("dark"), wearing,
    agent: def?.by === "agent", agentSay: phrase("made by an agent")
  };
}

function themeTileModel(name, def, worn) {
  const full = fullThemeDef(wearsRaycast(name) ? RAYCAST_THEME.def : def);
  const light = themeIsLight(full);
  const wearing = wornSlotSay(name, worn);
  return {
    key: name, name, worn: !!wearing, light,
    say: followsSystem() && wearing ? `${name} · ${wearing}` : name,
    vars: { "--c-bg": full.ui.bg, "--c-txt": full.ui.txt, "--c-sky": skyCss(skyColors(st.sky, light).stops) }
  };
}

function themeTilesModel() {
  const worn = wornThemeName();
  const mine = Object.entries(st.customThemes).filter(([name]) => !builtinTheme(name));
  return {
    raycast: true, say: phrase("themes"),
    tiles: [...raycastBuiltins().map((t) => [t.name, t.def]), ...mine].map(([name, def]) => themeTileModel(name, def, worn)),
    acts: helpActions().filter((one) => one && one.key !== "wear").map(({ key, say, combo, go }) => ({ key, say, title: combo ? `${say} (${keyLabel(combo)})` : say, go }))
  };
}

function themesWindowModel() {
  const worn = wornThemeName();
  return {
    raycast: true,
    rows: raycastBuiltins().map((t) => themeRowModel(t.name, t.def, false, worn)),
    mine: Object.entries(st.customThemes).filter(([name]) => !builtinTheme(name)).map(([name, def]) => themeRowModel(name, def, true, worn)),
    mineSay: phrase("yours"), newSay: phrase("new theme from this one"), newKeys: capsOf(NEW_THEME_KEY)
  };
}

function themeChoices() {
  const worn = wornThemeName();
  const builtins = raycastOn() ? raycastBuiltins() : BUILTIN_THEMES;
  const names = [...builtins.map((one) => one.name), ...Object.keys(st.customThemes).filter((name) => !builtinTheme(name))];
  return names.map((name) => {
    const full = fullThemeDef(wearsRaycast(name) ? RAYCAST_THEME.def : themeDef(name));
    return { name, say: wearsRaycast(name) ? RAYCAST_THEME.name : name, worn: name === worn, custom: !builtinTheme(name), swatches: [full.ui.bg, full.ui.panel, full.ui.accent] };
  });
}

const THEME_CHIPS = [["bg", "the wall"], ["panel", "cards"], ["panel2", "raised"], ["line3", "hairline"], ["txt2", "dim text"], ["accent", "accent colour"], ["signal", "signal colour"], ["accentBg", "accent wash"]];

function themePreviewModel() {
  const name = pickedTheme();
  const full = fullThemeDef(wearsRaycast(name) ? RAYCAST_THEME.def : themeDef(name));
  const ui = { ...full.ui, signal: wearsRaycast(name) ? RAYCAST_THEME.def.terminal.red : full.ui.signal || full.ui.accent };
  return {
    key: name, name: wearsRaycast(name) ? RAYCAST_THEME.name : name, fresh: wearsRaycast(name), freshSay: phrase("new"),
    desc: wearsRaycast(name) ? phrase("Void black behind, ink cards on a key shadow, coral only for the brand and for whoever needs you. Inter in the interface, Geist Mono in the metadata and the terminal.") : "",
    seatSay: phrase("validate publishers"),
    vars: { "--p-bg": ui.bg, "--p-panel": ui.panel, "--p-panel2": ui.panel2, "--p-line": ui.line3, "--p-txt": ui.txt, "--p-txt2": ui.txt2, "--p-txt3": ui.txt3, "--p-accent": ui.accent, "--p-signal": ui.signal, "--p-yellow": ui.yellow },
    seats: [
      { key: "a", name: "fix login redirect", state: "working", say: phrase("working") },
      { key: "b", name: "checkout", state: "needs", say: phrase("needs you") },
      { key: "c", name: "explore refunds", state: "ready", say: phrase("ready") }
    ],
    palette: THEME_CHIPS.map(([key, say]) => ({ key, name: phrase(say), value: hex6(ui[key] || "") }))
  };
}

function pickTheme(name) {
  st.themePick = name;
  paintThemes();
  $("thm-grid").querySelector(`[data-name="${CSS.escape(name)}"]`)?.scrollIntoView({ block: "nearest" });
}

function stepTheme(step) {
  const names = [...raycastBuiltins().map((t) => t.name), ...Object.keys(st.customThemes).filter((name) => !builtinTheme(name))];
  const at = names.indexOf(pickedTheme());
  pickTheme(names[(at + step + names.length) % names.length]);
}

function newThemeFromPicked() {
  const name = pickedTheme();
  openThemeEditor(nextFreeThemeName(`${name} (mine)`), themeDef(name), null);
}

function pasteTheme(text) {
  $("thm-json").value = text || "";
  $("thm-paste-err").hidden = true;
  if (text) return keepPastedTheme();
  showThemeView("paste");
  $("thm-json").focus();
}

function themeCardModel(name, def, custom, worn) {
  const full = fullThemeDef(def);
  return {
    key: name, name, custom, here: followsSystem() ? !!wornSlotSay(name, worn) : name === worn,
    bg: full.ui.bg, txt: full.ui.txt, txt2: full.ui.txt2,
    wears: phrase("the hive wears this"), wearing: wornSlotSay(name, worn) || phrase("wearing"), yours: phrase("yours"),
    dots: [full.ui.accent, full.terminal.red, full.terminal.green, full.terminal.yellow, full.terminal.blue, full.terminal.magenta, full.terminal.cyan]
      .map((colour, at) => ({ key: at, colour })),
    acts: custom
      ? [{ key: "edit", act: "edit", label: phrase("edit") }, { key: "share", act: "share", label: phrase("share") }, { key: "delete", act: "delete", label: phrase("delete") }]
      : [{ key: "tweak", act: "tweak", label: phrase("make it mine") }, { key: "share", act: "share", label: phrase("share") }]
  };
}

function themesViewModel() {
  const worn = wornThemeName();
  const cards = BUILTIN_THEMES.map((t) => themeCardModel(t.name, t.def, false, worn));
  for (const [name, def] of Object.entries(st.customThemes)) if (!builtinTheme(name)) cards.push(themeCardModel(name, def, true, worn));
  return { cards };
}

solidMounts.push((hive) => {
  const grid = $("thm-grid");
  if (!grid) return;
  themesHive = hive;
  themesSolid = hive.mountThemes(grid);
  hive.themeRowActions({ pick: (name) => { pickTheme(name); $("pref-find")?.focus(); }, wear: (name) => setTheme(name), fresh: () => newThemeFromPicked() });
  paintThemes();
});

const slotOf = (name) => (followsSystem() && themeIsLight(fullThemeDef(wearsRaycast(name) ? RAYCAST_THEME.def : themeDef(name))) ? "themeLight" : "theme");

function setTheme(name) {
  const slot = slotOf(name);
  if (slot === "themeLight") st.themeLight = name;
  else st.themeName = name;
  st.themePick = name;
  st.themePreview = null;
  spread(() => {
    applyTheme();
    paintThemes();
  });
  saveConfig({ [slot]: name }).catch(() => {});
}

const THEME_RESCUE_KEY = IS_MAC ? { ctrl: true, alt: true, meta: true, code: "KeyT" } : { ctrl: true, alt: true, shift: true, code: "KeyT" };

const isThemeRescue = (event) => event.code === "KeyT" && event.ctrlKey && event.altKey && event.metaKey === !!THEME_RESCUE_KEY.meta && event.shiftKey === !!THEME_RESCUE_KEY.shift;

function restoreDefaultTheme() {
  const patch = { theme: HIVE_THEME.name, appearance: "fixed" };
  for (const name of new Set([wornThemeName(), st.themeName, st.themeLight])) {
    const mine = st.customThemes[name];
    if (!mine?.css) continue;
    const { css, ...kept } = mine;
    st.customThemes[name] = kept;
    patch.themes = st.customThemes;
  }
  st.themeName = HIVE_THEME.name;
  st.appearance = "fixed";
  st.themePick = HIVE_THEME.name;
  st.themePreview = null;
  applyTheme();
  paintThemes();
  paintAppearanceChoice();
  hud({ icon: "i-reload", text: phrase("the default theme is back, with no theme css") });
  saveConfig(patch).catch(() => {});
}

window.addEventListener("keydown", (event) => {
  if (event.repeat || !isThemeRescue(event)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  restoreDefaultTheme();
}, true);

function setAppearance(mode) {
  const system = mode === "system";
  if (system === followsSystem()) return;
  const patch = { appearance: system ? "system" : "fixed" };
  if (system && themeIsLight(fullThemeDef(themeDef(st.themeName)))) {
    patch.themeLight = st.themeName;
    patch.theme = HIVE_THEME.name;
  }
  if (!system && st.systemLight && themeDef(st.themeLight)) patch.theme = st.themeLight;
  st.appearance = patch.appearance;
  if (patch.themeLight) st.themeLight = patch.themeLight;
  if (patch.theme) st.themeName = patch.theme;
  spread(() => {
    applyTheme();
    paintThemes();
    paintAppearanceChoice();
  });
  saveConfig(patch).catch(() => {});
}

function paintAppearanceChoice() {
  const pick = $("f-appearance");
  if (pick && pick.value !== st.appearance) pick.value = st.appearance;
}

const systemTone = globalThis.matchMedia?.("(prefers-color-scheme: light)");

st.systemLight = !!systemTone?.matches;

systemTone?.addEventListener?.("change", (event) => {
  st.systemLight = !!event.matches;
  if (!followsSystem()) return;
  applyTheme();
  paintThemes();
});

function saveThemesToConfig(extra) {
  return saveConfig({ themes: st.customThemes, ...(extra || {}) })
    .catch(() => {});
}

function nextFreeThemeName(base) {
  const taken = (name) => builtinTheme(name) || st.customThemes[name];
  if (!taken(base)) return base;
  for (let n = 2; ; n++) if (!taken(`${base} ${n}`)) return `${base} ${n}`;
}

function shareTheme(name) {
  toClipboard(themeShareJson(name, fullThemeDef(themeDef(name))));
}

async function deleteTheme(name) {
  const yes = await ask(phrase("Delete this theme"), `<b>${esc(name)}</b> ${phrase("goes away from your palettes. A json you already shared keeps living wherever you sent it.")}`, "delete");
  if (!yes) return;
  delete st.customThemes[name];
  if (st.themeName === name) st.themeName = HIVE_THEME.name;
  const lightGone = st.themeLight === name;
  if (lightGone) st.themeLight = THEME_LIGHT_DEFAULT;
  applyTheme();
  paintThemes();
  saveThemesToConfig({ theme: st.themeName, ...(lightGone ? { themeLight: st.themeLight } : {}) });
}

function themeColorRow(group, key, label, value) {
  const v = hex6(value);
  return `<label class="thm-color"><input type="color" data-group="${group}" data-key="${esc(key)}" value="${v}" /><small><b>${esc(phrase(label === "background" ? "background color" : label))}</b><span>${v}</span></small></label>`;
}

function openThemeEditor(name, def, was) {
  st.themeEditing = was || null;
  st.themePreview = fullThemeDef(def);
  $("thm-edit-title").textContent = was ? phrase("Edit theme") : phrase("New theme");
  $("thm-name").value = name;
  $("thm-edit-err").hidden = true;
  $("thm-ui").innerHTML = Object.entries(THEME_UI_LABELS).map(([key, label]) => themeColorRow("ui", key, label, st.themePreview.ui[key])).join("");
  $("thm-terminal").innerHTML = THEME_TERM_KEYS.map((key) => themeColorRow("terminal", key, termColorLabel(key), st.themePreview.terminal[key])).join("");
  applyTheme();
  showThemeView("edit");
}

function saveThemeFromEditor() {
  const name = $("thm-name").value.trim().slice(0, THEME_NAME_MAX);
  const err = $("thm-edit-err");
  const complain = (t) => { err.textContent = t; err.hidden = false; };
  if (!name) return complain("give the theme a name");
  if (builtinTheme(name)) return complain(phrase('"{name}" is a built-in theme — pick another name', { name: name }));
  const was = st.themeEditing ? st.customThemes[st.themeEditing] : null;
  if (st.themeEditing && st.themeEditing !== name) delete st.customThemes[st.themeEditing];
  st.customThemes[name] = { ui: { ...st.themePreview.ui }, terminal: { ...st.themePreview.terminal }, ...(was?.css ? { css: was.css } : {}), ...(was?.by ? { by: was.by } : {}) };
  const slot = slotOf(name);
  if (slot === "themeLight") st.themeLight = name;
  else st.themeName = name;
  st.themePreview = null;
  st.themeEditing = null;
  applyTheme();
  paintThemes();
  showThemeView("browse");
  saveThemesToConfig({ [slot]: name });
}

function keepPastedTheme() {
  const r = parseThemeShare($("thm-json").value);
  const err = $("thm-paste-err");
  if (r.error) { err.textContent = r.error; err.hidden = false; return; }
  err.hidden = true;
  const mine = !builtinTheme(r.name) && st.customThemes[r.name];
  const name = builtinTheme(r.name) ? nextFreeThemeName(r.name) : r.name;
  openThemeEditor(name, r.def, mine ? r.name : null);
}

$("btn-themes").addEventListener("click", () => openThemes());

$("thm-ok").addEventListener("click", closeThemes);

$("themes").addEventListener("click", (e) => { if (e.target === $("themes")) closeThemes(); });

$("thm-new").addEventListener("click", () => openThemeEditor(nextFreeThemeName(`${wornThemeName()} (mine)`), themeDef(wornThemeName()), null));

$("thm-import").addEventListener("click", () => { $("thm-json").value = ""; $("thm-paste-err").hidden = true; showThemeView("paste"); $("thm-json").focus(); });

$("thm-cancel").addEventListener("click", backToThemeBrowse);

$("thm-paste-cancel").addEventListener("click", () => showThemeView("browse"));

$("thm-save").addEventListener("click", saveThemeFromEditor);

$("thm-keep").addEventListener("click", keepPastedTheme);

$("thm-grid").addEventListener("click", (e) => {
  const card = e.target.closest(".thm-card");
  if (!card) return;
  const name = card.dataset.name;
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (!act) return setTheme(name);
  if (act === "share") return shareTheme(name);
  if (act === "delete") return deleteTheme(name);
  if (act === "edit") return openThemeEditor(name, st.customThemes[name], name);
  if (act === "tweak") return openThemeEditor(nextFreeThemeName(`${name} (mine)`), themeDef(name), null);
});

$("thm-grid").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const card = e.target.closest(".thm-card");
  if (!card || e.target.closest("[data-act]")) return;
  e.preventDefault();
  setTheme(card.dataset.name);
});

document.addEventListener("paste", (e) => {
  if (!raycastOn() || !$("help").classList.contains("on") || helpPane !== "look" || themesOn()) return;
  const text = e.clipboardData?.getData("text") || "";
  if (parseThemeShare(text).error) return;
  e.preventDefault();
  pasteTheme(text);
});

followRaycast((on) => {
  if (on) {
    if ($("help").classList.contains("on")) openHelp();
    return;
  }
  undressHelp();
  if (themesSolid) paintThemes();
});

$("thm-edit").addEventListener("input", (e) => {
  const input = e.target.closest('input[type="color"]');
  if (!input || !st.themePreview) return;
  const v = input.value.toUpperCase();
  st.themePreview[input.dataset.group][input.dataset.key] = v;
  input.parentElement.querySelector("small span").textContent = v;
  applyTheme();
});

function paintShotsUsage() {
  const spot = $("f-shots");
  if (!spot) return;
  fetch("/api/shots/usage").then((r) => r.json()).then((said) => {
    if (!said || said.error) { spot.textContent = ""; return; }
    const mb = Math.round((said.bytes || 0) / (1 << 20));
    spot.textContent = phrase("Right now: {mb} MB in {files} shots across {chats} chats.", { mb, files: said.files || 0, chats: said.chats || 0 });
  }).catch(() => { spot.textContent = ""; });
}

let helpPane = "keyboard";

const PANE_TITLES = { keyboard: "Keyboard", look: "Appearance", performance: "Performance", dictation: "Dictation", character: "Your character", notices: "Notices", screen: "The screen", conversation: "The conversation", threads: "Settle and snooze", slack: "Slack", machines: "This computer", devices: "Devices", labs: "Experimental" };

const paneTitle = (pane) => phrase(PANE_TITLES[pane] || "");

const PANE_ICONS = { keyboard: "i-keys", look: "i-image", performance: "i-bolt", dictation: "i-mic", character: "i-user", notices: "i-sound", screen: "i-grid", conversation: "i-quote", threads: "i-check", slack: "i-slack", machines: "i-local", devices: "i-phone", labs: "i-flask" };

const helpTabs = () => (cellOn() ? cellNavHtml() : Object.keys(PANE_TITLES).map((pane) => `<button type="button" data-pane="${pane}">${svgIcon(PANE_ICONS[pane])}<span>${esc(phrase(PANE_TITLES[pane]))}</span></button>`).join(""));

const findSays = () => phrase(cellOn() ? "Search a setting" : "Search a setting — theme, font, shortcut, sound…");

function fitHelp() {
  const find = $("pref-find");
  if (!find) return;
  $("pref-nav").innerHTML = helpTabs();
  find.placeholder = findSays();
  find.setAttribute("aria-label", findSays());
  rehouseGroups();
  paintKeys();
  paintThemes();
  if (searching()) findSetting(find.value);
}

document.addEventListener("hive:look", () => {
  fitHelp();
  showPrefPane(helpPane);
});

function helpActions() {
  if (helpPane !== "look") {
    return [
      { key: "tour", say: phrase("Setup and tour"), icon: "i-play", go: () => $("t-setup").click() },
      helpPane === "keyboard" ? { key: "reset", say: phrase("Restore default shortcuts"), icon: "i-reload", go: () => $("t-reset").click() } : null
    ];
  }
  const name = pickedTheme();
  const custom = !builtinTheme(name);
  return [
    { key: "wear", say: phrase("Wear"), icon: "i-check", primary: true, off: name === wornThemeName(), go: () => setTheme(name) },
    { key: "share", say: phrase("Share"), icon: "i-copy", combo: SHARE_THEME_KEY, foot: true, go: () => shareTheme(name) },
    { key: "paste", say: phrase("Paste a theme"), icon: "i-quote", combo: { meta: true, code: "KeyV" }, foot: true, go: () => pasteTheme("") },
    { key: "fresh", say: phrase("New theme from this one"), icon: "i-plus", combo: NEW_THEME_KEY, go: newThemeFromPicked },
    custom ? { key: "edit", say: phrase("Edit"), icon: "i-pen", group: phrase("Yours"), go: () => openThemeEditor(name, st.customThemes[name], name) } : null,
    custom ? { key: "delete", say: phrase("Delete"), icon: "i-close", group: phrase("Yours"), go: () => deleteTheme(name) } : null
  ];
}

function helpStep(step) {
  if (helpPane === "look" && !cellOn()) return stepTheme(step);
  const tabs = [...$("pref-nav").querySelectorAll("button[data-pane]:not([hidden])")];
  const at = tabs.findIndex((tab) => tab.dataset.pane === helpPane);
  const next = tabs[(at + step + tabs.length) % tabs.length];
  if (next) showPrefPane(next.dataset.pane);
}

registerPanel("help", {
  el: () => $("help").querySelector(".box"),
  search: () => $("pref-find"),
  list: () => (helpPane === "look" ? $("thm-grid") : $("pref-nav")),
  actions: helpActions,
  step: helpStep,
  subject: () => (helpPane === "look" ? pickedTheme() : phrase(PANE_TITLES[helpPane] || "Settings"))
});

function findSetting(text) {
  searchSettings(text);
}

let lookWas = null;

function dressHelp() {
  const box = $("help").querySelector(".box");
  if (!box || box.classList.contains("pw")) return;
  const say = (text) => esc(phrase(text));
  const reset = $("t-reset"), setup = $("t-setup");
  dressHost(box, `
    <header class="pw-head" data-no-t>
      <span class="pw-ico">${svgIcon("i-keys")}</span>
      <h2 class="pw-title">${say("Settings")}</h2>
      <span class="pw-vsep"></span>
      <label class="pw-search">${svgIcon("i-mag")}<input id="pref-find" spellcheck="false" autocomplete="off" placeholder="${esc(findSays())}" aria-label="${esc(findSays())}"></label>
      <button data-pw-keep="h-ok" type="button" class="pw-close" aria-label="${say("Close (esc)")}" title="${say("Close (esc)")}">${svgIcon("i-x")}</button>
    </header>
    <div class="pw-body help-body">
      <nav data-pw-keep="pref-nav" class="pref-nav pw-nav">${helpTabs()}</nav>
      <div data-pw-keep="pref-body"></div>
    </div>`, {
    on: (dressed) => {
      dressed.classList.add("compact");
      dressed.querySelector("#pref-find").addEventListener("input", (e) => findSetting(e.target.value));
      const keyboard = $("pref-body").querySelector('.pref-pane[data-pane="keyboard"]');
      const tour = document.createElement("div");
      tour.className = "stt-act";
      tour.dataset.pwTour = "";
      keyboard.appendChild(tour);
      lookWas = { reset: [reset, reset.parentNode, reset.nextSibling], setup: [setup, setup.parentNode, setup.nextSibling], children: null };
      tour.append(reset, setup);
      const look = $("pref-body").querySelector('.pref-pane[data-pane="look"]');
      lookWas.children = [...look.childNodes];
      const grid = $("thm-grid"), cfg = $("thm-cfg");
      lookWas.grid = [grid, grid.parentNode, grid.nextSibling];
      lookWas.cfg = [cfg, cfg.parentNode, cfg.nextSibling];
      const list = document.createElement("div");
      list.className = "thm-list";
      list.setAttribute("role", "listbox");
      list.setAttribute("aria-label", phrase("themes"));
      list.innerHTML = `<div class="pw-sec"><span>${say("Appearance")}</span><span aria-hidden="true">›</span><span>${say("Theme")}</span><span class="n" id="thm-count"></span></div>`;
      list.appendChild(grid);
      const side = document.createElement("div");
      side.className = "thm-side";
      side.innerHTML = `<div class="pw-cap">${say("Preview")}</div><div id="thm-prev" data-no-t></div><p class="hint thm-where">${say("The choice lives in")} <span data-pw-cfg></span>${say(", next to your fonts and shortcuts.")}</p><div class="pw-hr"></div>`;
      side.querySelector("[data-pw-cfg]").replaceWith(cfg);
      const moved = lookWas.children.filter((node) => !(node.nodeType === 1 && node.tagName === "H2"));
      side.append(...moved);
      lookWas.side = side;
      lookWas.moved = new Set(moved);
      look.classList.add("pref-look");
      const title = document.createElement("h2");
      title.className = "cell-only";
      title.textContent = phrase("Appearance");
      look.replaceChildren(title, list, side);
      rehouseGroups();
    },
    off: () => {
      const look = $("pref-body").querySelector('.pref-pane[data-pane="look"]');
      look.classList.remove("pref-look");
      for (const [node, parent, next] of [lookWas.grid, lookWas.cfg, lookWas.reset, lookWas.setup]) parent.insertBefore(node, next && next.parentNode === parent ? next : null);
      look.replaceChildren(...lookWas.children.filter((node) => !lookWas.moved.has(node) || node.parentNode === lookWas.side));
      $("pref-body").querySelector("[data-pw-tour]")?.remove();
      lookWas = null;
    }
  });
  box.classList.add("compact");
  if (themesHive) {
    themePreviewSolid ||= themesHive.mountThemePreview($("thm-prev"));
  }
  showPrefPane(helpPane);
}

function undressHelp() {
  const box = $("help").querySelector(".box");
  if (!box?.classList.contains("pw")) return;
  themePreviewSolid?.dispose();
  themePreviewSolid = null;
  undressHost(box);
  box.classList.remove("compact");
  delete box.dataset.pane;
  for (const tab of $("pref-nav").querySelectorAll("button")) tab.classList.remove("miss");
  showPrefPane(helpPane);
}

function openHelp(pane) {
  st.cfgFaceOpen = false;
  watchSettings();
  paintSettingsFace();
  paintAutocompactReach();
  paintContextUsage();
  paintShotsUsage();
  if (raycastOn()) {
    dressHelp();
    if (pane) showPrefPane(pane);
    $("help").classList.add("on");
    paintThemes();
    paintSettingResets();
    $("pref-find").focus();
    return;
  }
  $("help").classList.add("on");
  paintSettingResets();
}

function closeHelp() {
  st.cfgFaceOpen = false;
  if (raycastOn() && $("pref-find")) {
    leavePanel($("help"));
    $("pref-find").value = "";
  }
  if ($("pref-search")) $("pref-search").value = "";
  findSetting("");
  $("help").classList.remove("on");
  st.capturing = null;
  st.keysOpen = false;
  st.keysFilter = "";
  paintKeys();
}

function showPrefPane(name) {
  const home = paneHome(name);
  const shown = panesAt(home);
  helpPane = home;
  for (const pane of $("pref-body").querySelectorAll(".pref-pane")) {
    pane.hidden = !shown.includes(pane.dataset.pane);
    pane.classList.toggle("held", shown.indexOf(pane.dataset.pane) > 0);
  }
  for (const tab of $("pref-nav").querySelectorAll("button")) {
    if (tab.dataset.pane === home) tab.setAttribute("aria-current", "true");
    else tab.removeAttribute("aria-current");
  }
  $("pref-body").scrollTop = 0;
  for (const pane of shown) document.dispatchEvent(new CustomEvent("hive:pref-pane", { detail: pane }));
  sayOptions();
  if (raycastOn() && $("help").querySelector(".box").classList.contains("pw")) {
    $("help").querySelector(".box").dataset.pane = home;
  }
  if (name !== home) $("pref-body").querySelector(`.pref-pane[data-pane="${CSS.escape(name)}"]`)?.scrollIntoView({ block: "start" });
}

$("pref-nav").addEventListener("click", (e) => {
  const tab = e.target.closest("button[data-pane]");
  if (!tab) return;
  if (searching()) {
    for (const id of ["pref-find", "pref-search"]) if ($(id)) $(id).value = "";
    findSetting("");
  }
  showPrefPane(tab.dataset.pane);
  tab.scrollIntoView({ block: "nearest", inline: "nearest" });
});

showPrefPane("keyboard");

watchSettings();

$("h-ok").addEventListener("click", closeHelp);

$("help").addEventListener("click", (e) => { if (e.target === $("help")) closeHelp(); });

$("t-setup").addEventListener("click", () => { $("help").classList.remove("on"); openWelcome(); });

$("t-reset").addEventListener("click", () => {
  st.keys = { ...DEFAULT_KEYS };
  st.explicitKeys = new Set();
  st.chords = defaultChords();
  st.directMode = "keep";
  st.leader = null;
  disarmLeader();
  commitKeys("shortcuts back to default, leader key off");
});

$("p-asked").addEventListener("click", () => { ensureAudio(); playSound(DEFAULT_SOUNDS.asked); });

$("btn-prs").addEventListener("click", (ev) => { ev.stopPropagation(); togglePrPop(); });

$("btn-lim").addEventListener("click", (ev) => { ev.stopPropagation(); toggleLimPop(); });

$("btn-lim-alert").addEventListener("click", (ev) => { ev.stopPropagation(); toggleLimPop(); });

$("lim-again").addEventListener("click", (ev) => { ev.stopPropagation(); pullLimits(true); });

$("lp-again").addEventListener("click", (ev) => { ev.stopPropagation(); pullLimits(true); });

$("t-limits-foot").addEventListener("click", () => setLimitsFoot(!st.limitsFoot));

$("lp-all").addEventListener("click", (ev) => {
  ev.stopPropagation();
  closeLimPop();
  if (!usageOnScreen()) openUsage();
});

document.addEventListener("pointerdown", (ev) => {
  if (!limPopOpen()) return;
  if (ev.target.closest?.("#limpop, #btn-lim, #btn-lim-alert, #lim-again")) return;
  closeLimPop();
}, true);

addEventListener("resize", () => { if (limPopOpen()) placeLimPop(); });

$("pp-all").addEventListener("click", (ev) => {
  ev.stopPropagation();
  closePrPop();
  if (!prsOnScreen()) openPrs();
});

document.addEventListener("pointerdown", (ev) => {
  if (!prPopOpen()) return;
  if (ev.target.closest?.("#prpop, #btn-prs")) return;
  closePrPop();
}, true);

addEventListener("resize", () => { if (prPopOpen()) placePrPop(); });

$("s-volume").addEventListener("input", (e) => { st.volume = Number(e.target.value); paintNotices(); });

$("s-volume").addEventListener("change", (e) => {
  setVolume(Number(e.target.value));
  ensureAudio();
  playSound(st.sounds.answered);
});

$("f-lang").addEventListener("change", (e) => setLanguage(e.target.value));

$("f-visual").addEventListener("change", (e) => setCalm(e.target.value !== "full"));

$("f-pet").addEventListener("change", (e) => setPet(e.target.value));

$("f-layout").addEventListener("change", (e) => setLayout(e.target.value));

$("f-size").addEventListener("change", (e) => setBlockSize(e.target.value));

$("f-compact").addEventListener("change", (e) => setAutocompact(e.target.value));
$("f-start-over")?.addEventListener("change", (e) => setStartOver(e.target.value));

$("t-context-usage").addEventListener("click", () => setContextUsage(!st.contextUsage));

$("t-code-mode").addEventListener("click", () => setCodeMode(!st.codeMode));
$("t-continue-restart")?.addEventListener("click", () => setContinueRestart(st.continueAfterRestart === false));

$("t-rex").addEventListener("click", () => setRex(st.multiplexer !== "rex"));

$("t-agent-updates").addEventListener("click", () => setAutoUpdateAgents(st.autoUpdateAgents === false));

$("t-keep-awake").addEventListener("click", () => setKeepAwake(st.keepAwake === false));

$("f-quiet-days").addEventListener("change", (e) => setQuietDays(e.target.value));

$("f-cleanup-days").addEventListener("change", (e) => setCleanupDays(e.target.value));

for (const id of ["f-sans", "f-mono", "f-term", "f-chat-line", "f-chat-gap"]) {
  $(id).addEventListener("change", () => {
    if (!st.fontDefaults) return;
    const font = fontFromPanel();
    applyFonts(font);
    paintFonts();
    saveConfig({ font }).catch(() => {});
  });
}

function startCapture(action) {
  st.capturing = action;
  paintKeys();
  requestAnimationFrame(() => $("help-keys").querySelector(`[data-slot="direct"][data-action="${CSS.escape(action)}"]`)?.focus({ preventScroll: true }));
}

function openKeyMenu(action, anchor, byKey) {
  const box = anchor.getBoundingClientRect();
  const owner = $("help-keys").querySelector(`[data-slot="direct"][data-action="${CSS.escape(action)}"]`) || anchor;
  openContextMenu(keyMenuItems(action, { edit: startCapture }), { x: box.left, y: box.bottom + 2, owner, label: phrase("Shortcut actions"), byKey });
}

$("help-keys").addEventListener("contextmenu", (e) => {
  const row = e.target.closest(".keys-row[data-action]");
  if (!row) return;
  e.preventDefault();
  e.stopPropagation();
  openContextMenu(keyMenuItems(row.dataset.action, { edit: startCapture }), { x: e.clientX, y: e.clientY, owner: row.querySelector('[data-slot="direct"]'), label: phrase("Shortcut actions") });
});

$("help-keys").addEventListener("keydown", (e) => {
  const cell = e.target.closest('[data-slot="direct"]');
  if (!cell || st.capturing) return;
  if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
    e.preventDefault();
    e.stopPropagation();
    return openKeyMenu(cell.dataset.action, cell, true);
  }
  if ((e.key === "Enter" || e.key === " ") && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault();
    e.stopPropagation();
    startCapture(cell.dataset.action);
  }
});

$("help-keys").addEventListener("click", (e) => {
  const more = e.target.closest('[data-w="key-menu"]');
  if (more) return openKeyMenu(more.dataset.action, more, e.detail === 0);
  if (e.target.closest('[data-w="keys-toggle"]')) {
    st.keysOpen = !st.keysOpen;
    paintKeys();
    if (st.keysOpen) $("help-keys").querySelector('[data-w="keys-find"]')?.focus();
    else $("help-keys").scrollIntoView({ block: "nearest" });
    return;
  }
  const cell = e.target.closest("[data-slot]");
  if (!cell) return;
  const want = cell.dataset.slot === "chord" ? `chord:${cell.dataset.action}` : cell.dataset.action;
  st.capturing = st.capturing === want ? null : want;
  paintKeys();
});

$("help-keys").addEventListener("input", (e) => {
  if (!e.target.matches?.('[data-w="keys-find"]')) return;
  st.keysFilter = e.target.value;
  paintKeys();
});

$("help-leader").addEventListener("click", (e) => {
  if (e.target.id === "t-leader") {
    st.leader = st.leader ? null : { ...DEFAULT_LEADER };
    if (!st.leader) disarmLeader();
    return commitKeys(st.leader ? phrase("leader key on: {key} and then one key", { key: keyLabel(st.leader) }) : phrase("leader key off"));
  }
  if (e.target.id === "t-direct") {
    st.directMode = st.directMode === "off" ? "keep" : "off";
    return commitKeys(st.directMode === "off"
      ? phrase("direct shortcuts off — everything goes through {key}", { key: keyLabel(st.leader) })
      : phrase("direct shortcuts back on"));
  }
  const cell = e.target.closest("[data-slot]");
  if (!cell) return;
  st.capturing = st.capturing === "leader" ? null : "leader";
  paintKeys();
});

$("btn-calls").addEventListener("click", () => {
  const s = st.data.sessions.find((x) => x.state === "needs");
  if (s) goTo(s.name);
});

function run(action, digit) {
  switch (action) {
    case "new": return askNewChat();
    case "newChat": return askNewChat();
    case "quickChat": return openQuickChat();
    case "sidebar": return toggleSidebar();
    case "prevChat": return stepChat(-1);
    case "nextChat": return stepChat(1);
    case "copyChat": return copyChatLink();
    case "copyPr": return copyPrNumber();
    case "settle": return settleFocused();
    case "pin": return pinFocused();
    case "nextArea": return stepArea(1);
    case "prevArea": return stepArea(-1);
    case "term": return openShell("local");
    case "dim": return setPref("dim", !st.dimOn);
    case "sound": return setSound(!st.sound);
    case "answered": return setAnswered(!st.answeredAlert);
    case "prs": {
      if (st.threadChat) closeThreadPanel();
      if (st.reviewChat) return exitReview();
      if (prsOnScreen()) return closePrs();
      const target = st.open || activeItems()[st.focus]?.name;
      if (target && prOfChat(target)) return reviewInChat(target);
      return openPrs();
    }
    case "threads": {
      if (st.threadChat) return closeThreadPanel();
      const seat = st.open || activeItems()[st.focus]?.name;
      if (!seat) return;
      return openThreadOf(seat, st.openThread);
    }
    case "usage": return usageOnScreen() ? closeUsage() : openUsage();
    case "routines": if (cellOn()) return;
      return routinesOnScreen() ? closeRoutines() : openRoutines();
    case "shelf": return shelfOnScreen() ? closeShelf() : openShelf();
    case "memories": return memoriesOnScreen() ? closeMemories() : openMemories();
    case "tasks": if (cellOn()) return;
      return tasksOn() ? closeTasks() : openTasks();
    case "worktrees": return worktreesOnScreen() ? closeWorktrees() : openWorktrees();
    case "themes":
      if (raycastOn()) return $("help").classList.contains("on") && helpPane === "look" ? closeHelp() : openThemes();
      return themesOn() ? closeThemes() : openThemes();
    case "doctor": return window.hiveDoctorCheck?.();
    case "talk": return void toggleTalking();
    case "back": return void stepVisit(-1);
    case "forward": return void stepVisit(1);
    case "sidePanel": return void toggleSidePanel();
    case "sidePanelMax": return void toggleMax();
    case "diff": return void toggleSurface(DIFF_ID);
    case "browser": return void toggleSurface(WEB_ID);
    case "details":
      if (cellOn() && (st.open || activeItems()[st.focus]?.kind === "session")) return void toggleBeside(st.open || activeItems()[st.focus].name);
    case "openIn":
    case "terminal": return void chatAction(action);
    case "calls": {
      if (openNewestSeatNotice()) return;
      const targets = [];
      st.blocks.forEach((b, bi) => b.keys.forEach((c, ci) => {
        if (itemOf(c)?.state === "needs") targets.push({ bi, ci, name: c });
      }));
      if (!targets.length) return;
      const current = targets.findIndex((a) => a.bi === st.block && a.ci === st.focus);
      return goTo(targets[(current + 1) % targets.length].name);
    }
    case "reconnect": {
      const it = st.open ? { kind: "session", name: st.open } : activeItems()[st.focus];
      if (it?.kind === "session") reconnect(it.name);
      return;
    }
    case "rename": {
      const it = st.open ? { kind: "session", name: st.open } : activeItems()[st.focus];
      if (it?.kind !== "session") return;
      return startRename(it.name);
    }
    case "retitle": {
      const it = st.open ? { kind: "session", name: st.open } : activeItems()[st.focus];
      if (it?.kind !== "session") return;
      return void retitleChat(it.name);
    }
    case "arrange": return arrangeOn() ? closeArrange() : openArrange();
    case "plane": return togglePlane();
    case "focusMode": return setFocusMode(!st.focusMode);
    case "prevBlock": return stepBlock(-1);
    case "nextBlock": return stepBlock(1);
    case "sendPrevBlock": return stepSendSeat(-1);
    case "sendNextBlock": return stepSendSeat(1);
    case "fullscreen": {
      if (st.mirrorDev) {
        if (st.mirrorOpen) return closeMirrorChat();
        const lent = (mirrorRow()?.seats || []).find((x) => x.keyboard?.with === st.team.me);
        if (!lent) return;
        return openMirrorChat(lent.name);
      }
      const it = st.open ? { kind: "session", name: st.open } : activeItems()[st.focus];
      if (it?.kind === "session") (st.open === it.name ? backToWall() : openAlone(it.name));
      return;
    }
    case "detach": {
      const it = st.open ? { kind: "session", name: st.open } : activeItems()[st.focus];
      if (it?.kind !== "session") return;
      return carrySeatOut(it.name);
    }
    case "help": return openHelp();
    case "palette": return palOn() ? closePal() : openPal();
    case "openFile": return openPal("file");
    case "searchCode": return openPal("code");
    case "accounts": return providersOnScreen() ? closeProviders() : openProviders();
    case "extensions": return extensionsOnScreen() ? closeExtensions() : openExtensions();
    case "history": return $("history").classList.contains("on") ? closeHistory() : openHistory();
    case "archive": return archiveSeatNow(focusedSeat());
    case "reopenChat": return void reopenClosedChat();
    case "kill": {
      const draft = draftInFocus();
      if (draft) {
        if (!draft.sending) discardDraft(draft);
        return;
      }
      const s = focusedSeat();
      if (s) return closeSeat(s);
      const item = activeItems()[st.focus];
      if (item?.kind === "job" && item.error) closeSeat({ name: item.name, where: item.where });
      return;
    }
    case "alerts": return window.hiveAlertsToggle?.();
    case "copy": return copySelection();
    case "find": return void openChatFind(st.open || activeItems()[st.focus]?.name);
    case "type": {
      const it = st.open ? { kind: "session", name: st.open } : activeItems()[st.focus];
      if (it?.kind === "session") takeKeyboard(it.name);
      return;
    }
    case "release": return releaseKeyboard();
    case "seat": return goToSeat(digit - 1);
    case "block": return goToBlockAt(digit - 1);
    case "sendBlock": return sendSeatToBlockAt(digit - 1);
    case "focusLeft":
    case "focusRight":
    case "focusUp":
    case "focusDown": return stepFocus(...FOCUS_MOVES[action]);
    case "moveLeft":
    case "moveRight":
    case "moveUp":
    case "moveDown": return stepMove(...MOVE_DIRS[action]);
    case "scrollUp":
    case "scrollDown": return scrollFocusedChat(CHAT_SCROLLS[action]);
  }
}

export { paneTitle, helpActions, pasteTheme, pickTheme, themeChoices, showPrefPane, stepTheme, themePreviewModel, themeRowModel, themesWindowModel, THEME_UI_LABELS, backToThemeBrowse, closeHelp, closeThemes, deleteTheme, keepPastedTheme, nextFreeThemeName, openHelp, openThemeEditor, openThemes, paintThemes, run, saveThemeFromEditor, saveThemesToConfig, setTheme, shareTheme, showThemeView, termColorLabel, themeCardModel, themeColorRow, themesOn, themesSolid, themesViewModel, paintAppearanceChoice, setAppearance, restoreDefaultTheme, THEME_RESCUE_KEY };
