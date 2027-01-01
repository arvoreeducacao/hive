import { render } from "./arrange.js";
import { saveAvatar } from "./avatars.js";
import { adoptNotices, setAnswered, setKnocks, setSound } from "./chimes-and-notices.js";
import { $, BLOB_FACE, CODE_NAME, actionHidden, chordKeys, IS_MAC, WEAR, nearestFree, overrides, paintFonts, parseWear, phrase, solidMounts, st } from "./core.js";
import { adoptDesk } from "./desk.js";
import { literalOf, paintKeys } from "./leader-key.js";
import { adoptLimitsFoot } from "./limit-chip.js";
import { paintRail } from "./mirror.js";
import { adoptExperience } from "./experience.js";
import { adoptBrandFace, adoptGaze, adoptLanguage, adoptLook, adoptPet, adoptScreenReader, adoptTimeFormat, adoptToolCalls } from "./preferences.js";
import { adoptComposerPrefs } from "./composer-prefs.js";
import { adoptQuitShortcut } from "./quit-hint.js";
import { adoptBehavior } from "./behavior-settings.js";
import { adoptChannel } from "./tour.js";
import { adoptAutoUpdateAgents, adoptAutocompact, adoptStartOver, adoptContinueRestart, adoptKeepAwake, adoptCalm, adoptCodeMode, adoptRex, adoptContextUsage, adoptCleanupDays, adoptPrefs, adoptQuietDays } from "./pure-helpers.js";
import { adoptPromptSuggestions } from "./composer-next-prompt.js";
import { adoptBlockSize, adoptLayout } from "./seat-layout.js";
import { adoptTerminalEngine } from "./terminal-pool.js";
import { adoptTitleInstructions } from "./title-instructions.js";
import { adoptPrViews } from "./pr-views.js";
import { adoptAvatar, adoptTheme, applyBindings, applyFonts, migrateStoredSound } from "./shared.js";
import { takenSlots } from "./team.js";
import { facePickerViewModel, myFaceSvg, ownerOfSlot, paintAvatar, rollAvatar, wAvatar } from "./welcome.js";
import { adoptTerminalShell } from "./terminal-shell-setting.js";
import { adoptThreadSettings } from "./thread-settings.js";

st.faceAsked = false;

st.configRead = false;

st.configHas = {};

st.gateSaid = "";

const faceIsSettled = () => !!st.configHas.avatar;

/* a piece is written the moment it is picked. the settings used to change the face on screen and
   write nothing, so the next launch read the old config back — what people called the face
   "resetting". while the gate is up the keep button is the one write, so nothing lands early. */
function pickWear(slot, value) {
  const worn = { ...(st.myWear || {}) };
  if (value === "none") delete worn[slot];
  else worn[slot] = value;
  st.myWear = parseWear(worn);
  return wearChanged();
}

function stripWear() {
  st.myWear = {};
  return wearChanged();
}

async function wearChanged() {
  paintAvatar();
  paintGate();
  if (!$("face-gate")?.hidden) return false;
  const written = await saveAvatar({ quiet: true });
  /* the write carries the face too, so a piece of clothing is what settles it as well */
  if (written) st.configHas.avatar = true;
  return written;
}

function pickFace(part, value) {
  if (!part || !value) return;
  if (WEAR[part]) return pickWear(part, value);
  if (part === "style") {
    st.myBlob = value === BLOB_FACE;
    if (!st.myBlob && !st.myFace) st.myFace = nearestFree(wAvatar(), takenSlots());
  } else {
    const next = { ...wAvatar(), [part]: value };
    if (part !== "face" && ownerOfSlot(next)) return;
    st.myFace = next;
  }
  paintAvatar();
  paintGate();
  if (!$("face-gate")?.hidden || !$("face-sheet")?.hidden) return;
  return saveAvatar();
}

function offerFace() {
  if (st.faceAsked || !st.configRead || faceIsSettled() || !st.team.me) return;
  if (!$("welcome")?.hidden) return;
  st.faceAsked = true;
  const box = $("face-gate");
  box.hidden = false;
  gateClicks(box);
  paintGate();
}

function paintGate() {
  const box = $("face-gate");
  if (!box || box.hidden) return;
  gateSolid.show(gateViewModel());
}

let gateSolid = null;

function gateViewModel() {
  return {
    mug: myFaceSvg("gate"),
    head: phrase("Pick the face the team will know you by"),
    say: phrase("It is yours alone — nobody else can take the same body and colour; what it wears is free. Asked once: after this, the face at the top of the window is where you change it."),
    rows: facePickerViewModel(),
    keep: phrase("This one is me"),
    roll: phrase("Another"),
    bad: st.gateSaid || ""
  };
}

solidMounts.push((hive) => {
  const box = $("face-gate");
  if (box) gateSolid = hive.mountGate(box);
});

function gateClicks(box) {
  if (box.dataset.bound === "1") return;
  box.dataset.bound = "1";
  box.addEventListener("click", onGateClick);
}

async function onGateClick(e) {
  const b = e.target.closest("[data-fg], [data-w]");
  if (!b) return;
  if (b.dataset.fg === "roll") { st.myBlob = false; st.myFace = nearestFree(rollAvatar(), takenSlots()); paintAvatar(); return paintGate(); }
  if (b.dataset.w === "face-set") return pickFace(b.dataset.part, b.dataset.value);
  if (b.dataset.fg !== "keep") return;
  b.disabled = true;
  st.myFace = wAvatar();
  /* the gate used to close on the click and mark itself settled whether or not the write landed.
     a write that never landed leaves nothing in the config, so the next launch asks again — and
     the person has already answered, so being asked again reads as the app not listening. the
     answer counts once it is in the file, and until then the gate stays and says so. */
  if (!(await saveAvatar())) {
    st.gateSaid = phrase("your face could not be saved to {n} — nothing changed", { n: st.configPath });
    b.disabled = false;
    return paintGate();
  }
  st.gateSaid = "";
  st.configHas.avatar = true;
  $("face-gate").hidden = true;
  paintRail();
}

let configRead;

const configSeen = new Promise((done) => { configRead = done; });

async function reloadConfig() {
  try {
    const r = await (await fetch("/api/config")).json();
    if (r.file) st.configPath = r.file;
    if (r.error) return;
    st.configIgnored = r.ignored || "";
    st.fontDefaults = r.defaults.font;
    adoptExperience(r);
    adoptLook(r);
    applyFonts(r.config.font);
    applyBindings(r.config.keys);
    if (r.config.sound !== st.sound) setSound(r.config.sound, true);
    if (r.config.answered !== st.answeredAlert) setAnswered(r.config.answered, true);
    if (r.config.knocks !== st.teamKnocks) setKnocks(r.config.knocks, true);
    adoptNotices(r);
    migrateStoredSound(r);
    adoptLayout(r);
    adoptTerminalEngine(r);
    adoptChannel(r);
    adoptBlockSize(r);
    adoptPrefs(r);
    adoptCalm(r);
    adoptAutocompact(r);
    adoptStartOver(r);
    adoptContextUsage(r);
    adoptCodeMode(r);
    adoptDesk(r);
    adoptContinueRestart(r);
    adoptRex(r);
    adoptLimitsFoot(r);
    adoptToolCalls(r);
    adoptTitleInstructions(r);
    adoptTimeFormat(r);
    adoptQuitShortcut(r);
    adoptScreenReader(r);
    adoptPromptSuggestions(r);
    adoptAutoUpdateAgents(r);
    adoptKeepAwake(r);
    adoptBehavior(r);
    adoptQuietDays(r);
    adoptCleanupDays(r);
    adoptTheme(r);
    adoptLanguage(r);
    adoptThreadSettings(r);
    adoptTerminalShell(r);
    adoptPet(r);
    adoptBrandFace(r);
    adoptGaze(r);
    adoptComposerPrefs(r);
    adoptAvatar(r);
    adoptPrViews(r);
    paintKeys();
    paintFonts();
    render();
    configRead();
  } catch {}
}

function saveConfig(patch) {
  return fetch("/api/config", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ config: patch })
  }).then((r) => r.json());
}

const saveBindings = () => saveConfig({ keys: overrides() });

function keyLabel(b, digit, many) {
  if (!b) return "—";
  const mods = [];
  if (b.ctrl) mods.push(IS_MAC ? "⌃" : "Ctrl");
  if (b.alt) mods.push(IS_MAC ? "⌥" : "Alt");
  if (b.shift) mods.push(IS_MAC ? "⇧" : "Shift");
  if (b.meta) mods.push(IS_MAC ? "⌘" : "Win");
  let key;
  if (b.code === "Digit") key = digit ?? `1…${many ?? st.LIMIT}`;
  else if (b.code.startsWith("Key")) key = b.code.slice(3);
  else if (/^Digit\d$/.test(b.code)) key = b.code.slice(5);
  else key = CODE_NAME[b.code] || b.code;
  const one = IS_MAC ? mods.join("") + key : [...mods, key].join("+");
  return b.then?.length ? [one, ...b.then.map((x) => keyLabel(x, digit, many))].join(" ") : one;
}

const modsMatch = (b, e) => e.altKey === !!b.alt && e.ctrlKey === !!b.ctrl && e.shiftKey === !!b.shift && e.metaKey === !!b.meta;

const codeOf = (e) => (e.code === "NumpadEnter" ? "Enter" : e.code);

const hasMod = (b) => !!(b && (b.alt || b.ctrl || b.meta));

const isLeader = (e) => !!st.leader && codeOf(e) === st.leader.code && modsMatch(st.leader, e);

const silenced = (a) => !!st.leader && st.directMode === "off" && !!st.chords[a] && hasMod(st.keys[a]) && !!literalOf(st.keys[a]);

const shiftPicksCase = (b) => /^Key[A-Z]$/.test(b.code || "");

const chordMods = (b, e) => e.altKey === !!b.alt && e.ctrlKey === !!b.ctrl && e.metaKey === !!b.meta
  && (shiftPicksCase(b) ? e.shiftKey === !!b.shift : (!b.shift || e.shiftKey));

function keyHit(b, e) {
  if (b.code !== "Digit") return codeOf(e) === b.code && chordMods(b, e) ? { digit: undefined } : null;
  const m = codeOf(e).match(/^Digit([1-9])$/);
  return m && chordMods(b, e) ? { digit: Number(m[1]) } : null;
}

/* one key further down the chords: an action when a chord ends here, or the layer of the
   chords that still go on. layer carries how deep it is and which chords are still open. */
function chordStep(e, layer) {
  const depth = layer?.depth || 0;
  const open = layer?.open || Object.entries(st.chords).filter(([action, b]) => b && !actionHidden(action));
  const hits = open.flatMap(([action, b]) => {
    const key = chordKeys(b)[depth];
    const hit = key && keyHit(key, e);
    return hit ? [{ action, b, key, digit: hit.digit ?? layer?.digit }] : [];
  }).sort((x, y) => !!y.key.shift - !!x.key.shift);
  const top = hits[0];
  if (!top) return null;
  if (chordKeys(top.b).length === depth + 1) return top.digit ? { action: top.action, digit: top.digit } : { action: top.action };
  const same = hits.filter((h) => !!h.key.shift === !!top.key.shift && chordKeys(h.b).length > depth + 1);
  return {
    layer: {
      depth: depth + 1,
      open: same.map((h) => [h.action, h.b]),
      digit: top.digit,
      path: [...(layer?.path || []), keyLabel(top.key, top.digit)]
    }
  };
}

function whichChord(e) {
  const hit = chordStep(e);
  return hit?.action ? hit : null;
}

function whichAction(e) {
  for (const [a, b] of Object.entries(st.keys)) {
    if (!b || silenced(a) || actionHidden(a)) continue;
    if (b.code === "Digit") {
      const m = codeOf(e).match(/^Digit([1-9])$/);
      if (m && modsMatch(b, e)) return { action: a, digit: Number(m[1]) };
    } else if (codeOf(e) === b.code && modsMatch(b, e)) return { action: a };
  }
  return null;
}

export { chordMods, chordStep, codeOf, configSeen, faceIsSettled, gateClicks, gateSolid, gateViewModel, hasMod, isLeader, keyLabel, modsMatch, offerFace, onGateClick, paintGate, pickFace, pickWear, reloadConfig, saveBindings, saveConfig, shiftPicksCase, silenced, stripWear, whichAction, whichChord };
