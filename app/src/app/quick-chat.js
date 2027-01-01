import { spokenNow } from "/assets/i18n.mjs";
import { soloSeat } from "./blocks.js";
import { configSeen, keyLabel } from "./brand-face.js";
import { draftCarriesEffort, pillLabel, prettyModelId } from "./chat-and-panes.js";
import { sendShortcut } from "./composer-modes.js";
import { phrase, st } from "./core.js";
import { brandOf } from "./desk.js";
import { newChatPick, startChatWith } from "./draft-seat.js";
import { effortSays } from "./effort-words.js";
import { paintKeys } from "./leader-key.js";
import { restful } from "./pure-helpers.js";
import { AGENTS } from "./entrance-talk.js";

const FACE_VARS = ["--bg", "--txt", "--txt-2", "--txt-3", "--sans", "--k-motion", "--k-spark-a", "--k-spark-b", "--k-spark-c"];

const SETTLES_IN = 40;

const SETTLE_BEAT = 250;

const TAKEN_SAID = {
  app: "Another app already uses {key}. Pick another shortcut.",
  system: "macOS already uses {key}. Pick another shortcut.",
  unfit: "{key} does not work from other apps. Pick another shortcut.",
  shared: "Another app also answers {key}. Pick another shortcut if they get in the way."
};

const MOD_KEYS = new Set(["Alt", "Control", "Shift", "Meta"]);

const HELD_MODS = [["ctrlKey", "⌃"], ["altKey", "⌥"], ["shiftKey", "⇧"], ["metaKey", "⌘"]];

const field = typeof window === "undefined" ? null : window.hiveQuickChat || null;

let started = false;

let ready = false;

let told = "";

let taken = "";

let holding = "";

let missed = "";

function modelSaid({ agent, model, effort, kind }) {
  return {
    ...brandOf(agent),
    name: pillLabel(prettyModelId(model).name) || AGENTS[agent] || "",
    effort: effort && draftCarriesEffort(agent, kind) ? effortSays(effort) : ""
  };
}

function quickFace() {
  const worn = getComputedStyle(document.body);
  const pick = newChatPick();
  return {
    language: spokenNow(),
    tone: document.documentElement.dataset.appearance === "light" ? "light" : "dark",
    vars: Object.fromEntries(FACE_VARS.map((name) => [name, worn.getPropertyValue(name).trim()])),
    calm: restful(),
    sendWith: sendShortcut(),
    where: pick.where,
    model: modelSaid(pick)
  };
}

function quickKey() {
  const key = st.keys?.quickChat;
  if (!key || key.then || st.capturing) return null;
  return { code: key.code, meta: !!key.meta, ctrl: !!key.ctrl, alt: !!key.alt, shift: !!key.shift };
}

async function tellQuickChat({ again = false } = {}) {
  if (!field || soloSeat) return;
  if (!started) startQuickChat();
  if (!ready) return;
  const said = { key: quickKey(), face: quickFace() };
  const text = JSON.stringify(said);
  if (text === told && !again) return;
  told = text;
  const was = taken;
  const answer = await field.tell(said).catch(() => null);
  if (text !== told) return;
  taken = said.key ? answer?.taken || "" : taken;
  if (taken !== was) paintKeys();
}

const heldMods = (event) => HELD_MODS.filter(([name]) => event[name]).map(([, sign]) => sign).join("");

function watchCapture(event) {
  holding = "";
  if (st.capturing !== "quickChat") return;
  if (MOD_KEYS.has(event.key) && (event.ctrlKey || event.altKey || event.metaKey)) holding = heldMods(event);
  sayMissed("");
}

function neverCame() {
  if (st.capturing !== "quickChat" || !holding) return;
  sayMissed(holding);
  holding = "";
}

function sayMissed(keys) {
  if (keys === missed) return;
  missed = keys;
  paintKeys();
}

function quickChatNote() {
  if (st.capturing === "quickChat") return missed ? phrase("Only {keys} reached the Hive. If you pressed one more key, another app already uses that shortcut.", { keys: missed }) : "";
  const said = TAKEN_SAID[taken];
  return said && st.keys?.quickChat && !st.capturing ? phrase(said, { key: keyLabel(st.keys.quickChat) }) : "";
}

const openQuickChat = () => field?.open();

async function settled() {
  await configSeen;
  for (let i = 0; i < SETTLES_IN && !st.seatsKnown; i += 1) await new Promise((done) => setTimeout(done, SETTLE_BEAT));
}

function takeQuickChat(asked) {
  return settled().then(() => startChatWith(asked)).catch((wrong) => ({ ok: false, error: wrong.message })).then((said) => field?.answer(asked.id, said));
}

function startQuickChat() {
  started = true;
  window.hiveTakeQuickChat = takeQuickChat;
  configSeen.then(() => {
    ready = true;
    tellQuickChat();
  });
  for (const event of ["focus", "blur"]) window.addEventListener(event, () => tellQuickChat({ again: true }));
  window.addEventListener("blur", neverCame);
  window.addEventListener("keyup", neverCame, true);
  window.addEventListener("keydown", watchCapture, true);
}

export { openQuickChat, quickChatNote, quickFace, takeQuickChat, tellQuickChat };
