import { arrangeKeys, arrangeOn } from "./arrange.js";
import { welcomeKeys } from "./entrance.js";
import { activeItems } from "./blocks.js";
import { codeOf, hasMod, isLeader, keyLabel, modsMatch, silenced, whichAction } from "./brand-face.js";
import { closeCockpit, closeDevice, closeEveryPicker, structuredCtrlC } from "./chat-and-panes.js";
import { attachFilesToSeat, seatReceiving } from "./chat-stretches.js";
import { ROOM_KEYS } from "./composer-head.js";
import { readlineChord } from "./composer-readline.js";
import { $, CHAT_SCROLLS, DIGIT_ACTIONS, FOCUS_MOVES, IS_MAC, MOVE_DIRS, isImageName, phrase, raycastOn, solidMounts, st } from "./core.js";
import { draftFrom, draftInFocus } from "./draft-seat.js";
import { takeAttachments } from "./composer-attachments.js";
import { faceSheetOpen, toggleFaceSheet } from "./face-door.js";
import { backToWall, pull, releaseKeyboard } from "./focus-navigation.js";
import { closeHistory, closePreview, closeReviveHow, reviveAs } from "./history.js";
import { archivedOnScreen, closeArchived } from "./archived.js";
import { armLeader, captureKey, literalOf, paintKeys, pool, resolveLeader, tiles } from "./leader-key.js";
import { closeLimPop, limPopOpen } from "./limit-chip.js";
import { closeMirrorChat, paintBlocks } from "./mirror.js";
import { closeMore } from "./new-chat.js";
import { closeProviders, providersOnScreen, stepBackInProviders } from "./providers.js";
import { cellOn } from "./cell-on.js";
import { fontFieldTakes } from "./font-picker.js";
import { settingsGuest } from "./settings-frame.js";
import { closeExtensions, extensionsOnScreen, stepBackInExtensions } from "./extensions.js";
import { palKeys, palOn } from "./palette.js";
import { panelKeys } from "./panel-window.js";
import { arrowShot, closeShot, openShot, shotOnScreen, toggleShotZoom } from "./picture-preview.js";
import { closeConfirm, closePortaria, closeWorkspace, portariaOnScreen, wsOnScreen } from "./pod.js";
import { roomTakesKey } from "./pure-helpers.js";
import { answerWithDigit, stepQuestionCard } from "./seat-layout.js";
import { closeFinish, closePrPop, closeSeatMenu, finishOn, prPopOpen, seatMenuBack, seatMenuOn } from "./seat-menu.js";
import { aloneOn, setAlone } from "./canvas-alone.js";
import { closeShelf, shelfBack, shelfKeys, shelfOnScreen, shelfWideOn, toggleShelfWide } from "./shelf.js";
import { structPool } from "./structured-seats.js";
import { TALK_TAP_MS, startTalking, stopTalking, talking } from "./stt.js";
import { answerNudge } from "./team.js";
import { backToLive, copySelection, focusedTerminal, lookingBack, refit, terminalSelection } from "./terminal-history.js";
import { terminalKeepsKey } from "./terminal-keys.js";
import { backToThemeBrowse, closeHelp, closeThemes, run, showThemeView, themesOn } from "./themes.js";
import { stepArea } from "./focus-areas.js";
import { closePrs, closeThreadPanel, exitReview, markCurrent, pickPrTab, prsOnScreen, stepFile, stepPr, threadVisible, unmarkLast } from "./thread.js";
import { taskKeys, tasksOn } from "./tasks.js";
import { tourKeys } from "./tour.js";
import { closeUsage, stepUsage, usageOnScreen } from "./usage.js";
import { closeRoutines, routineKeys, routinesOnScreen } from "./routines.js";
import { closeMemories, inMemoryEditor, memoriesOnScreen, memoryEscape, stepMemory } from "./memories.js";
import { sidePanelHoldsDevice } from "./side-panel.js";
import { welcomeOn } from "./welcome.js";
import { closeWorktrees, worktreesOnScreen } from "./worktrees.js";

const HOLD_WAIT = 1000;

const KEY_CAPS_WAIT = 200;

const HOLD_WORD = { seat: "chat", block: "block" };

const MOD_KEYS = ["Meta", "Alt", "Control", "Shift"];

const keyCapsAsked = (e) => e.altKey || (IS_MAC ? e.metaKey : e.ctrlKey);

let keyCapsTimer = null;

let keyCapsUp = false;

function showKeyCaps() {
  keyCapsTimer = null;
  keyCapsUp = true;
  paintHoldMarks();
}

function hideKeyCaps() {
  clearTimeout(keyCapsTimer);
  keyCapsTimer = null;
  if (!keyCapsUp) return;
  keyCapsUp = false;
  paintHoldMarks();
}

function trackKeyCaps(e) {
  if (!keyCapsAsked(e)) return hideKeyCaps();
  if (keyCapsUp || keyCapsTimer) return;
  keyCapsTimer = setTimeout(showKeyCaps, KEY_CAPS_WAIT);
}

const holdAllowed = () => !st.pending && !st.capturing && !st.typing && !welcomeOn() && st.tourAt < 0;

function heldLevel(e) {
  for (const a of DIGIT_ACTIONS) {
    const b = st.keys[a];
    if (!b || b.code !== "Digit" || !hasMod(b) || silenced(a)) continue;
    if (modsMatch(b, e)) return a;
  }
  return null;
}

const holdSpan = (a) => (a === "seat" ? activeItems().length : st.blocks.length);

const aMessageBoxKeepsKey = (e) => (codeOf(e) === "Enter" || !!readlineChord(e)) && !!e.target?.closest?.(".sv-composer, .sv-edit");

const FILE_PIECES = "button.mc, .ms-open, .ms video, .ms audio, .ctx-chip.opens";

const aFileKeepsKey = (e) => codeOf(e) === "Enter" && !(e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) && !!e.target?.matches?.(FILE_PIECES);

function seatNumbersModel() {
  if (st.holding !== "seat") return [];
  return activeItems()
    .map((it, i) => ({ key: it.key, well: tiles.get(it.key)?.querySelector(".well") || null, n: String(i + 1), hidden: i >= 9 }))
    .filter((mark) => mark.well);
}

const holdMarksModel = () => ({ key: "hold-marks", caps: keyCapsUp, holdSeat: st.holding === "seat", numbers: seatNumbersModel() });

function paintHoldMarks() {
  holdMarksSolid?.show(holdMarksModel());
}

function paintHold() {
  paintHoldMarks();
  paintBlocks();
  if (st.pending) return;
  holdSolid.show(holdViewModel());
}

let holdSolid = null;

let holdMarksSolid = null;

function holdViewModel() {
  if (!st.holding) return { key: "mode", holding: false, txt: "" };
  return { key: "mode", holding: true, txt: `${keyLabel(st.keys[st.holding], null, holdSpan(st.holding))} · ${phrase(HOLD_WORD[st.holding])}` };
}

solidMounts.push((hive) => {
  holdSolid = hive.mountHold($("mode"));
  holdMarksSolid = hive.mountHoldMarks();
  tuiTrayMount = hive.mountTuiTray;
});

function trackHold(e) {
  if (!holdAllowed()) return dropHold();
  /* any real key means the person committed to a shortcut, so the marker gets out of the way
     instead of appearing a second later behind whatever the shortcut opened. */
  if (!MOD_KEYS.includes(e.key)) return dropHold();
  trackKeyCaps(e);
  /* a level with a single target has no choice in it: showing "1…1" over the canvas reads
     like a defect, so the marker stays out of the way until there are two of something. */
  const level = heldLevel(e);
  if (!level || holdSpan(level) < 2) return dropLevel();
  st.holdArmed = level;
  if (st.holding) {
    if (st.holding === level) return;
    st.holding = level;
    return paintHold();
  }
  if (st.holdTimer) return;
  st.holdTimer = setTimeout(() => {
    st.holdTimer = null;
    st.holding = st.holdArmed;
    paintHold();
  }, HOLD_WAIT);
}

function dropHold() {
  hideKeyCaps();
  dropLevel();
}

function dropLevel() {
  clearTimeout(st.holdTimer);
  st.holdTimer = null;
  st.holdArmed = null;
  if (!st.holding) return;
  st.holding = null;
  paintHold();
}

document.addEventListener("keyup", trackHold, true);

let talkHeldSince = 0;

let talkKeyDown = false;

const talkKeyLetGo = (e, bound) => {
  const modifierLetGo = (bound.ctrl && !e.ctrlKey) || (bound.shift && !e.shiftKey)
    || (bound.alt && !e.altKey) || (bound.meta && !e.metaKey);
  const held = bound.ctrl || bound.shift || bound.alt || bound.meta;
  return held ? modifierLetGo : e.code === bound.code;
};

document.addEventListener("keyup", (e) => {
  if (!talkKeyDown) return;
  const bound = st.keys.talk;
  if (!bound || !talkKeyLetGo(e, bound)) return;
  talkKeyDown = false;
  if (!talking() || Date.now() - talkHeldSince < TALK_TAP_MS) return;
  stopTalking();
}, true);

function talkKeyLost() {
  if (!talkKeyDown) return;
  talkKeyDown = false;
  stopTalking({ cancel: !talking() });
}

window.addEventListener("blur", talkKeyLost);

document.addEventListener("visibilitychange", () => { if (document.hidden) talkKeyLost(); });

window.addEventListener("blur", dropHold);

document.addEventListener("visibilitychange", () => { if (document.hidden) dropHold(); });

const overlayOn = (id) => $(id).matches(".on");

const reopenLeavesTerminal = (key) => hasMod(key) && (key.shift || !literalOf(key));

const AREA_STEPS = { nextArea: 1, prevArea: -1 };

const FUNCTION_KEY = /^F([1-9]|1[0-9]|2[0-4])$/;

document.addEventListener("keydown", (e) => {
  st.keyHeld = !!e.repeat;
  trackHold(e);
  if (st.capturing) return captureKey(e);
  if (document.activeElement?.closest?.(".md-ctx")) return;
  if (welcomeOn()) return welcomeKeys(e);
  if (st.tourAt >= 0) return tourKeys(e);
  if (st.pending) return resolveLeader(e);
  if (palOn()) return palKeys(e);
  if (arrangeOn() && arrangeKeys(e)) return;
  if (whichAction(e)?.action === "talk") {
    e.preventDefault();
    if (e.repeat) return;
    if (talking()) return void stopTalking();
    talkHeldSince = Date.now();
    talkKeyDown = true;
    startTalking();
    return;
  }
  if (talking() && e.key === "Escape") { e.preventDefault(); return void stopTalking({ cancel: true }); }
  if (!$("nudge").hidden && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return answerNudge(false); }
  if (finishOn() && e.key === "Escape" && !st.typing) { e.preventDefault(); e.stopPropagation(); return closeFinish(); }
  if (seatMenuOn() && e.key === "Escape" && !st.typing) { e.preventDefault(); e.stopPropagation(); return seatMenuBack() || closeSeatMenu(); }
  if (prPopOpen() && e.key === "Escape" && !st.typing) { e.preventDefault(); e.stopPropagation(); return closePrPop(); }
  if (limPopOpen() && e.key === "Escape" && !st.typing) { e.preventDefault(); e.stopPropagation(); return closeLimPop(); }
  if (faceSheetOpen() && e.key === "Escape" && !st.typing) { e.preventDefault(); e.stopPropagation(); return toggleFaceSheet(false); }
  if (window.hiveDoctorPanelOn?.() && e.key === "Escape" && !st.typing) { e.preventDefault(); e.stopPropagation(); return window.hiveDoctorPanel(false); }

  const inField = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName) && !st.typing;

  if (e.key === "c" && e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && !inField && !st.typing) {
    const it = st.open ? { kind: "session", name: st.open } : activeItems()[st.focus];
    const se = it?.kind === "session" ? structPool.get(it.name) : null;
    if (se && !String(window.getSelection() || "")) {
      e.preventDefault();
      return structuredCtrlC(se);
    }
  }

  const directCopy = IS_MAC
    ? (e.metaKey && !e.altKey && !e.ctrlKey)
    : (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey);
  if (directCopy && e.code === "KeyC" && !inField && focusedTerminal()?.term.hasSelection()) {
    e.preventDefault();
    e.stopPropagation();
    return copySelection();
  }

  if (overlayOn("more") && e.key === "Escape") {
    e.preventDefault();
    return closeMore();
  }
  if (themesOn() && !overlayOn("confirm")) {
    if (whichAction(e)?.action === "themes") { e.preventDefault(); return closeThemes(); }
    if (e.key === "Escape") {
      e.preventDefault();
      if (!$("thm-edit").hidden) backToThemeBrowse();
      else if (!$("thm-paste").hidden) showThemeView("browse");
      else closeThemes();
    }
    return;
  }
  if (overlayOn("help") && !settingsGuest()) {
    if (fontFieldTakes(e)) return;
    const area = AREA_STEPS[whichAction(e)?.action];
    if (area) { e.preventDefault(); return void stepArea(area); }
    if (raycastOn() && panelKeys(e, "help")) return;
    if (whichAction(e)?.action === "help") { e.preventDefault(); return closeHelp(); }
    if (e.key === "Escape") {
      e.preventDefault();
      const find = document.activeElement;
      if (find?.dataset?.w === "keys-find" && st.keysFilter) {
        st.keysFilter = "";
        paintKeys();
        return;
      }
      closeHelp();
    }
    return;
  }
  if (overlayOn("revive-how")) {
    if (e.key === "Escape") { e.preventDefault(); closeReviveHow(); }
    if (e.key === "Enter") { e.preventDefault(); reviveAs(true); }
    return;
  }
  if (overlayOn("hist-preview")) {
    if (e.key === "Escape") { e.preventDefault(); closePreview(); }
    if (e.key === "Enter") { e.preventDefault(); $("hp-revive").click(); }
    return;
  }
  if (overlayOn("history")) {
    if (e.key === "Escape") { e.preventDefault(); closeHistory(); }
    return;
  }
  if (archivedOnScreen() && !overlayOn("confirm")) {
    if (e.key === "Escape") { e.preventDefault(); closeArchived(); }
    return;
  }
  if (overlayOn("confirm")) {
    if (e.key === "Escape") { e.preventDefault(); closeConfirm(false); }
    if (e.key === "Enter") { e.preventDefault(); closeConfirm(true); }
    return;
  }
  if (cellOn() && tasksOn()) {
    if (taskKeys(e)) return e.stopPropagation();
    if (!(e.altKey || e.ctrlKey || e.metaKey)) return;
  }
  if (raycastOn() && !cellOn() && tasksOn() && panelKeys(e, "tasks")) return;
  if (shotOnScreen()) {
    if (e.key === "Escape") { e.preventDefault(); return closeShot(); }
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); return toggleShotZoom(); }
    if (!(e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) && arrowShot(e.key)) { e.preventDefault(); return; }
    return;
  }

  if (isLeader(e)) {
    e.preventDefault();
    e.stopPropagation();
    return armLeader();
  }

  if (portariaOnScreen()) {
    if (e.key === "Escape") { e.preventDefault(); return closePortaria(); }
    if (!(e.altKey || e.ctrlKey || e.metaKey)) return;
  }

  if (wsOnScreen()) {
    if (e.key === "Escape") { e.preventDefault(); return closeWorkspace(); }
    if (!(e.altKey || e.ctrlKey || e.metaKey)) return;
  }

  if (usageOnScreen()) {
    if (raycastOn() && !cellOn() && panelKeys(e, "usage")) return;
    const m = whichAction(e);
    if (e.key === "Escape" || m?.action === "usage") { e.preventDefault(); return closeUsage(); }
    if (cellOn() && (e.key === "ArrowDown" || e.key === "ArrowUp") && !(e.altKey || e.ctrlKey || e.metaKey)) { e.preventDefault(); return stepUsage(e.key === "ArrowDown" ? 1 : -1); }
    if (!(e.altKey || e.ctrlKey || e.metaKey)) return;
  }

  if (routinesOnScreen()) {
    if (cellOn() ? routineKeys(e) : raycastOn() && panelKeys(e, "routines")) return;
    const m = whichAction(e);
    if (e.key === "Escape" || m?.action === "routines") { e.preventDefault(); return closeRoutines(); }
    if (!(e.altKey || e.ctrlKey || e.metaKey)) return;
  }

  if (providersOnScreen() && !overlayOn("confirm")) {
    const m = whichAction(e);
    if (e.key === "Escape" && stepBackInProviders()) { e.preventDefault(); return e.stopPropagation(); }
    if (e.key === "Escape" || m?.action === "accounts") { e.preventDefault(); return closeProviders(); }
    if (!(e.altKey || e.ctrlKey || e.metaKey)) return;
  }

  if (extensionsOnScreen()) {
    const m = whichAction(e);
    if (e.key === "Escape" && stepBackInExtensions()) { e.preventDefault(); return e.stopPropagation(); }
    if (e.key === "Escape" || m?.action === "extensions") { e.preventDefault(); return closeExtensions(); }
    if (!(e.altKey || e.ctrlKey || e.metaKey)) return;
  }

  if (worktreesOnScreen()) {
    if (raycastOn() && !cellOn() && panelKeys(e, "worktrees")) return;
    const m = whichAction(e);
    if (e.key === "Escape" || m?.action === "worktrees") { e.preventDefault(); return closeWorktrees(); }
    if (!(e.altKey || e.ctrlKey || e.metaKey)) return;
  }

  if (memoriesOnScreen()) {
    const m = whichAction(e);
    if (e.key === "Escape" && memoryEscape()) { e.preventDefault(); return; }
    if (e.key === "Escape" || m?.action === "memories") { e.preventDefault(); return closeMemories(); }
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !(e.altKey || e.ctrlKey || e.metaKey) && !inMemoryEditor(e.target)) { e.preventDefault(); return stepMemory(e.key === "ArrowDown" ? 1 : -1); }
    if (!(e.altKey || e.ctrlKey || e.metaKey)) return;
  }

  if (shelfOnScreen()) {
    if (cellOn() ? shelfKeys(e) : raycastOn() && panelKeys(e, "shelf")) return;
    const m = whichAction(e);
    if (e.key === "Escape") {
      e.preventDefault();
      if (shelfWideOn()) return toggleShelfWide();
      return st.shelfOpen ? shelfBack() : closeShelf();
    }
    if (m?.action === "fullscreen" && st.shelfOpen) { e.preventDefault(); e.stopPropagation(); return toggleShelfWide(); }
    if (!(e.altKey || e.ctrlKey || e.metaKey)) return;
  }

  if (e.key === "Escape" && document.querySelector(".sv-menu:not(.leaving)")) {
    e.preventDefault();
    return closeEveryPicker();
  }

  if (st.cockChat && !inField) {
    if (e.key === "Escape") { e.preventDefault(); return closeCockpit(); }
  }

  if (aloneOn() && !inField && !st.cockChat && !st.webChat && !st.deviceChat && !st.reviewChat) {
    if (e.key === "Escape") { e.preventDefault(); return setAlone(false); }
  }

  if (st.deviceChat && !inField) {
    if (e.key === "Escape" && !sidePanelHoldsDevice(st.deviceChat)) { e.preventDefault(); return closeDevice(); }
  }

  if (st.reviewChat && !prsOnScreen()) {
    const m = whichAction(e);
    if (e.key === "Escape") {
      e.preventDefault();
      if (document.activeElement === $("pr-text")) return document.activeElement.blur();
      return exitReview();
    }
    if (m?.action === "prs") { e.preventDefault(); return exitReview(); }
    if (!inField && !(e.altKey || e.ctrlKey || e.metaKey)) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); return stepFile(e.key === "ArrowDown" ? 1 : -1); }
      if (e.code === "KeyV") { e.preventDefault(); return e.shiftKey ? unmarkLast() : markCurrent(); }
      if (/^Digit[1-5]$/.test(e.code)) { e.preventDefault(); return pickPrTab(Number(e.code.slice(5)) - 1); }
      return;
    }
  }

  if (prsOnScreen()) {
    if (raycastOn() && panelKeys(e, "prs")) return;
    const m = whichAction(e);
    if (e.key === "Escape") {
      e.preventDefault();
      if (raycastOn()) {
        if ($("pr-detail").contains(document.activeElement)) return $("pr-url").focus();
        return closePrs();
      }
      if (document.activeElement === $("pr-text") || document.activeElement === $("pr-url")) return document.activeElement.blur();
      return closePrs();
    }
    if (m?.action === "prs") { e.preventDefault(); return closePrs(); }
    if (!inField && !(e.altKey || e.ctrlKey || e.metaKey)) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); return stepFile(e.key === "ArrowDown" ? 1 : -1); }
      if (e.code === "KeyV") { e.preventDefault(); return e.shiftKey ? unmarkLast() : markCurrent(); }
      if (e.code === "BracketLeft") { e.preventDefault(); return stepPr(-1); }
      if (e.code === "BracketRight") { e.preventDefault(); return stepPr(1); }
      if (/^Digit[1-5]$/.test(e.code)) { e.preventDefault(); return pickPrTab(Number(e.code.slice(5)) - 1); }
      return;
    }
  }

  if (threadVisible() && !st.typing) {
    const m = whichAction(e);
    if (m?.action === "threads") { e.preventDefault(); return closeThreadPanel(); }
    if (e.key === "Escape" && !inField) { e.preventDefault(); return closeThreadPanel(); }
  }

  const back = lookingBack();
  if (back && e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    return backToLive(back);
  }

  if (aFileKeepsKey(e)) return;
  if (terminalKeepsKey(e, whichAction(e)?.action || "")) return;
  const m = aMessageBoxKeepsKey(e) ? null : whichAction(e);

  if (st.typing) {
    if (m && AREA_STEPS[m.action]) { e.preventDefault(); e.stopPropagation(); return run(m.action); }
    if (m?.action === "release") { e.preventDefault(); e.stopPropagation(); releaseKeyboard(); }
    if (m?.action === "copy" && terminalSelection()) { e.preventDefault(); e.stopPropagation(); copySelection(); }
    if (m && (FOCUS_MOVES[m.action] || MOVE_DIRS[m.action]) && (st.keys[m.action].alt || st.keys[m.action].ctrl || st.keys[m.action].meta)) {
      e.preventDefault();
      e.stopPropagation();
      run(m.action);
    }
    if (m && ROOM_KEYS.includes(m.action) && roomTakesKey(m.action, !!literalOf(st.keys[m.action])) && hasMod(st.keys[m.action])) {
      e.preventDefault();
      e.stopPropagation();
      run(m.action);
    }
    if (m && CHAT_SCROLLS[m.action] && hasMod(st.keys[m.action]) && structPool.has(st.typing)) {
      e.preventDefault();
      e.stopPropagation();
      run(m.action);
    }
    if (m?.action === "reopenChat" && reopenLeavesTerminal(st.keys.reopenChat)) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) run(m.action);
    }
    if (m?.action === "fullscreen" && hasMod(st.keys[m.action]) && !literalOf(st.keys[m.action])) {
      e.preventDefault();
      e.stopPropagation();
      run(m.action);
    }
    return;
  }

  if (!m && !inField && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey
      && /^Digit[1-9]$/.test(e.code) && answerWithDigit(Number(e.code.slice(5)))) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }

  if (!m && !inField && !e.altKey && !e.ctrlKey && !e.metaKey && e.shiftKey
      && codeOf(e) === "Enter" && stepQuestionCard()) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }

  if (m) {
    const b = st.keys[m.action];
    if (inField && !(b.alt || b.ctrl || b.meta) && !FUNCTION_KEY.test(b.code)) return;
    if (m.action === "copy" && !terminalSelection()) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat && m.action === "reopenChat") return;
    return run(m.action, m.digit);
  }

  if (e.key === "Escape" && !inField && st.mirrorOpen) { e.preventDefault(); return closeMirrorChat(); }
  if (e.key === "Escape" && !inField && st.open) { e.preventDefault(); backToWall(); }
}, true);

const SHOT_EDGE = 1600;
const BASE64_CHUNK = 0x8000;
const SHRINKABLE = /^data:image\/(png|jpeg|webp);base64,/i;

function bytesOfDataUrl(dataUrl) {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const bytes = new Uint8Array(binary.length);
  for (let at = 0; at < binary.length; at += 1) bytes[at] = binary.charCodeAt(at);
  return bytes;
}

function dataUrlOf(bytes, media) {
  let binary = "";
  for (let at = 0; at < bytes.length; at += BASE64_CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(at, at + BASE64_CHUNK));
  }
  return `data:${media};base64,${btoa(binary)}`;
}

async function shrinkShot(dataUrl) {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") return dataUrl;
  if (!SHRINKABLE.test(dataUrl)) return dataUrl;
  try {
    const bitmap = await createImageBitmap(new Blob([bytesOfDataUrl(dataUrl)]));
    const edge = Math.max(bitmap.width, bitmap.height);
    if (edge <= SHOT_EDGE) { bitmap.close(); return dataUrl; }
    const scale = SHOT_EDGE / edge;
    const canvas = new OffscreenCanvas(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const small = await canvas.convertToBlob({ type: "image/png" });
    return dataUrlOf(new Uint8Array(await small.arrayBuffer()), "image/png");
  } catch { return dataUrl; }
}

function readFile(file) {
  return new Promise((r) => {
    const fr = new FileReader();
    fr.onload = () => r(fr.result);
    fr.onerror = () => r(null);
    fr.readAsDataURL(file);
  }).then((data) => (typeof data === "string" ? shrinkShot(data) : data));
}

async function sendFiles(target, files, marked) {
  const done = marked ? () => {} : seatReceiving(target, files);
  const res = await fetch("/api/screenshot", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: target.name, where: target.where, images: files })
  });
  const d = await res.json();
  done();
  if (d.ok) {
    const e = pool.get(target.name);
    if (e) for (const path of d.paths) if (isImageName(path)) tuiAttachImage(e, path);
  }
  pull();
}

let tuiTrayMount = null;

let tuiShotSeq = 0;

const TUI_TRAY_MAX = 8;

const tuiShotModel = (e, shot) => {
  const short = shot.path.split("/").pop();
  return {
    key: shot.key,
    src: `/api/image?path=${encodeURIComponent(shot.path)}&where=${e.where}&name=${encodeURIComponent(e.name)}`,
    alt: short,
    title: phrase("{short} — click to see it big", { short: short }),
    dropSay: phrase("put the strip away — the image stays in the chat")
  };
};

const tuiTrayModel = (e) => {
  const shots = e.tuiShots || [];
  return { key: "tui-tray", on: shots.length > 0, shots: shots.map((shot) => tuiShotModel(e, shot)) };
};

function tuiTrayPaint(e) {
  e.tuiTray ||= tuiTrayMount(e.host, {
    open: (key) => {
      const shot = (e.tuiShots || []).find((one) => one.key === key);
      if (shot) openShot(shot.path, e.where, e.name);
    },
    drop: (key) => {
      e.tuiShots = (e.tuiShots || []).filter((one) => one.key !== key);
      tuiTrayPaint(e);
    }
  });
  e.tuiTray.show(tuiTrayModel(e));
  requestAnimationFrame(() => refit(e));
}

function tuiAttachImage(e, path) {
  e.tuiShots = [...(e.tuiShots || []), { key: `shot-${++tuiShotSeq}`, path }].slice(-TUI_TRAY_MAX);
  tuiTrayPaint(e);
}

const pastedFiles = (data, any) => [...(data?.items || [])]
  .filter((i) => (i.kind === "file" || String(i.type || "").startsWith("image/")) && (any || String(i.type || "").startsWith("image/")))
  .map((i) => i.getAsFile())
  .filter(Boolean);

document.addEventListener("paste", async (e) => {
  const anyFiles = pastedFiles(e.clipboardData, true);
  if (!anyFiles.length) return;
  const images = pastedFiles(e.clipboardData, false);

  const under = (e.target instanceof Element ? e.target : document.activeElement)?.closest?.(".tile");
  const draft = under ? draftFrom(under) : draftInFocus();
  if (draft?.e.files) {
    e.preventDefault();
    takeAttachments(draft.e, anyFiles);
    return;
  }
  const byDom = under && st.data.sessions.find((s) => s.name === under.dataset.name);
  const target = byDom || (st.open ? st.data.sessions.find((s) => s.name === st.open) : activeItems()[st.focus]);
  if (!target || target.kind === "job") return;
  const entry = target.structured && structPool.get(target.name);
  if (entry?.files) {
    e.preventDefault();
    takeAttachments(entry, anyFiles);
    return;
  }
  if (!images.length) return;
  e.preventDefault();
  const shots = (await Promise.all(images.map(readFile))).filter(Boolean);
  if (entry) return attachFilesToSeat(entry, shots);
  return sendFiles(target, shots);
});

export { HOLD_WAIT, HOLD_WORD, KEY_CAPS_WAIT, MOD_KEYS, SHOT_EDGE, TUI_TRAY_MAX, dropHold, heldLevel, holdAllowed, holdMarksModel, holdMarksSolid, holdSolid, holdSpan, holdViewModel, paintHold, paintHoldMarks, readFile, sendFiles, shrinkShot, talkKeyLetGo, trackHold, tuiAttachImage, tuiTrayModel, tuiTrayPaint };
