import { apiBinary, apiGet, apiPost } from "/assets/api.mjs";
import { STT_SAMPLE_RATE, joinSound, loudnessOf, wasAnythingSaid, whereTheWordsGo } from "/assets/stt-sound.mjs";
import { activeItems } from "./blocks.js";
import { showNotice } from "./chimes-and-notices.js";
import { phrase, st } from "./core.js";
import { drafts } from "./draft-seat.js";
import { visualWorn } from "./pure-helpers.js";
import { structPool } from "./structured-seats.js";
import { openMacPermissions } from "./mac-permissions.js";

const SETTLE_MS = 2000;

export const DICTATION_BEAT = 20000;

export const TALK_TAP_MS = 400;

export const LISTENING_BEAT = 10000;

export const WAITING_LIMIT = 3;

st.stt = { enabled: false, ready: false, unsupported: null, state: "idle", said: "", saidBy: null, trouble: "", owner: null, waiting: [] };

let tap = null;
let take = null;
let newest = null;
let settling = null;
let painters = new Set();
let listeningBeat = null;
const waiting = new Set();
const levelHearers = new Set();

export const MIC_LEVEL_GAIN = 8;

export function micLevel(pcm) {
  return Math.max(0, Math.min(1, loudnessOf(pcm) * MIC_LEVEL_GAIN));
}

export function onMicLevel(hear) {
  levelHearers.add(hear);
  return () => levelHearers.delete(hear);
}

function heardSound(into, pcm) {
  into.sound.push(pcm);
  if (!levelHearers.size) return;
  const level = micLevel(pcm);
  for (const hear of levelHearers) {
    try { hear(level); } catch {}
  }
}

export function onDictation(paint) {
  painters.add(paint);
  return () => painters.delete(paint);
}

export function repaintDictation() {
  for (const paint of painters) {
    try { paint(st.stt); } catch {}
  }
}

function tell(said = "", saidBy = null) {
  st.stt = {
    ...st.stt,
    state: take ? "hearing" : waiting.size ? "writing" : "idle",
    owner: take?.owner || null,
    since: take?.since,
    waiting: [...waiting].map((one) => one.owner),
    said,
    saidBy
  };
  repaintDictation();
}

function settle(said, saidBy = null) {
  clearTimeout(settling);
  tell(said, saidBy);
  if (said) settling = setTimeout(() => tell(), SETTLE_MS);
}

export function dictationAt(button, sound = st.stt) {
  if (!button) return "";
  if (sound.state === "hearing" && sound.owner === button) return "hearing";
  return sound.waiting?.includes(button) ? "writing" : "";
}

const queueFull = (sound) => visualWorn() !== "full" && (sound.waiting?.length || 0) >= WAITING_LIMIT;

const queueSaid = (sound) => phrase("{count} recordings are still turning into text — talk again when one is done", { count: sound.waiting.length });

function refuse(title, body) {
  settle(title);
  showNotice(title, body);
  return false;
}

export function composerInFocus() {
  const item = st.open ? { kind: "session", name: st.open } : activeItems()[st.focus];
  if (item?.kind === "session") {
    const box = structPool.get(item.name)?.host.querySelector(".sv-composer textarea");
    if (box) return box;
  }
  if (item?.kind === "draft") {
    const box = drafts.get(item.name)?.e?.host?.querySelector(".sv-composer textarea");
    if (box) return box;
  }
  return null;
}

export function talkButtonFor(box) {
  if (!box) return null;
  return box.closest?.(".sv-composer")?.querySelector(".sv-talk") || null;
}

export function putWords(text, box = composerInFocus(), { focus = true } = {}) {
  if (!box || !String(text || "").trim()) return false;
  const { text: whole, cursor } = whereTheWordsGo(text, box.value, box.selectionStart);
  box.value = whole;
  box.selectionStart = cursor;
  box.selectionEnd = cursor;
  box.dispatchEvent(new Event("input", { bubbles: true }));
  if (focus) box.focus();
  return true;
}

function focusIsNear(box) {
  const at = document.activeElement;
  return !at || at === document.body || at === box || !!box.closest(".sv-composer")?.contains(at);
}

export async function pullDictation() {
  try {
    const said = await apiGet("/api/stt/status");
    st.stt = {
      ...st.stt,
      enabled: !!said.enabled && !said.unsupported,
      ready: said.engine === "ready" && ["ready", "handy"].includes(said.model?.state),
      unsupported: said.unsupported || null,
      trouble: said.trouble || "",
      download: said.download || null,
      backend: said.backend || null,
      model: said.model || null,
      models: said.models || [],
      language: said.language || "",
      mic: said.mic || ""
    };
    repaintDictation();
    return st.stt;
  } catch {
    return st.stt;
  }
}

async function openTap(hear) {
  const machine = await window.hiveMicrophone?.ask?.().catch(() => null);
  if (machine && !machine.allowed) {
    openMacPermissions("microphone");
    throw Object.assign(new Error(phrase("this machine has not let the hive listen")), { name: "NotAllowedError" });
  }
  const stream = await openMic(st.stt.mic);
  const room = new AudioContext({ sampleRate: STT_SAMPLE_RATE });
  if (room.state === "suspended") await room.resume();
  await room.audioWorklet.addModule("/assets/stt-worklet.mjs");
  const from = room.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(room, "dictation-tap", {
    numberOfInputs: 1,
    numberOfOutputs: 0,
    processorOptions: { sampleRate: STT_SAMPLE_RATE }
  });
  node.port.onmessage = (note) => hear(note.data);
  from.connect(node);
  return { stream, room, from, node };
}

async function openMic(deviceId) {
  const audio = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  if (deviceId) {
    try { return await navigator.mediaDevices.getUserMedia({ audio: { ...audio, deviceId: { exact: deviceId } } }); } catch {}
  }
  return navigator.mediaDevices.getUserMedia({ audio });
}

function shutTap(shut) {
  try { shut.node.port.postMessage("flush"); } catch {}
  try { shut.from.disconnect(); } catch {}
  try { shut.node.disconnect(); } catch {}
  for (const track of shut.stream.getTracks()) { try { track.stop(); } catch {} }
  setTimeout(() => { try { shut.room.close(); } catch {} }, 0);
}

function closeTap() {
  if (!tap) return;
  shutTap(tap);
  tap = null;
  tellListening(false);
}

function sayListening(listening) {
  apiPost("/api/stt/listening", { listening }).catch(() => {});
}

function tellListening(listening) {
  clearInterval(listeningBeat);
  listeningBeat = listening ? setInterval(() => sayListening(true), LISTENING_BEAT) : null;
  sayListening(listening);
}

export async function startTalking({ into, owner = null } = {}) {
  if (take) return false;
  if (st.stt.unsupported) return refuse(phrase("dictation does not run on this machine"), st.stt.unsupported);
  if (!st.stt.enabled) return refuse(phrase("dictation is off"), phrase("turn it on in preferences, under Dictation."));
  if (!st.stt.ready) return refuse(phrase("dictation is not set up on this machine yet"), phrase("preferences has the button that finishes it, under Dictation."));
  if (queueFull(st.stt)) return refuse(phrase("dictation is still writing"), queueSaid(st.stt));
  const box = into || composerInFocus();
  if (!box) return refuse(phrase("no message box to write into"), phrase("focus a chat that has a message box, then talk."));
  clearTimeout(settling);
  const mine = { box, owner: owner || talkButtonFor(box), since: Date.now(), sound: [], abort: new AbortController() };
  take = mine;
  newest = mine;
  tell();
  try {
    const opened = await openTap((pcm) => heardSound(mine, pcm));
    if (take !== mine) { shutTap(opened); return false; }
    tap = opened;
    mine.opened = true;
    tellListening(true);
  } catch (wrong) {
    if (take !== mine) return false;
    take = null;
    const denied = wrong?.name === "NotAllowedError" || wrong?.name === "SecurityError";
    const title = denied ? phrase("this machine did not let the hive listen") : phrase("the microphone did not open");
    const body = denied
      ? phrase("let the hive use the microphone in your system settings, then try again. Nothing was recorded.")
      : String(wrong?.message || wrong);
    settle(title, mine.owner);
    showNotice(title, body);
    return false;
  }
  return true;
}

function dropRecording() {
  const { owner } = take;
  take = null;
  closeTap();
  settle("", owner);
}

export async function stopTalking({ cancel = false } = {}) {
  const mine = take;
  if (!mine) return "";
  if (cancel) { dropRecording(); return ""; }
  if (!tap) return "";
  closeTap();
  await new Promise((done) => setTimeout(done, 30));
  if (take !== mine) return "";
  take = null;
  const pcm = joinSound(mine.sound);
  mine.sound = [];

  const { said, why } = wasAnythingSaid(pcm);
  if (!said) {
    settle(why === "too short" ? phrase("that was too quick — click, talk, then click again") : phrase("I heard nothing"), mine.owner);
    return "";
  }

  waiting.add(mine);
  tell();
  let text = "";
  let trouble = "";
  try {
    const out = await apiBinary("/api/stt/transcribe", pcm, { signal: mine.abort.signal });
    text = out.text || "";
    if (!text) trouble = phrase("could not make out any words");
  } catch (wrong) {
    trouble = String(wrong?.message || wrong);
  }
  if (!waiting.delete(mine)) return "";
  if (!trouble) putWords(text, mine.box, { focus: mine === newest && focusIsNear(mine.box) });
  settle(trouble, mine.owner);
  return text;
}

export function cancelTalking(owner) {
  if (take && take.owner === owner) return dropRecording();
  const dropped = [...waiting].filter((one) => one.owner === owner);
  if (!dropped.length) return;
  for (const one of dropped) {
    waiting.delete(one);
    one.abort.abort();
  }
  settle("", owner);
}

export function talking() {
  return !!tap;
}

export function toggleTalking({ into, owner } = {}) {
  if (talking()) return stopTalking();
  if (take && !take.opened) return stopTalking({ cancel: true });
  return startTalking({ into, owner });
}

export function talkSaid(sound, look = sound.state) {
  if (sound.unsupported) return sound.unsupported;
  if (!sound.ready) return phrase("dictation is not set up on this machine yet — set it up in preferences");
  if (look === "elsewhere") return phrase("another composer is listening right now");
  if (look === "full") return queueSaid(sound);
  if (look === "hearing") return phrase("listening — click to stop and write what you said");
  if (look === "writing") return phrase("turning what you said into words…");
  return phrase("click and talk — click again and the words land here");
}

function talkLook(button, sound) {
  const here = dictationAt(button, sound);
  if (here) return here;
  if (sound.state === "hearing") return "elsewhere";
  return queueFull(sound) ? "full" : "idle";
}

export function wireTalkButton(button, into) {
  if (!button) return () => {};
  button.addEventListener("click", (event) => {
    event.preventDefault();
    toggleTalking({ into: into?.() || undefined, owner: button });
  });
  const paint = (sound) => {
    const look = talkLook(button, sound);
    const blocked = look === "elsewhere" || look === "full";
    button.hidden = !sound.enabled;
    button.classList.toggle("hot", look === "hearing");
    button.classList.toggle("think", look === "writing");
    button.classList.toggle("dead", !sound.ready || blocked);
    button.disabled = blocked || look === "writing";
    button.title = talkSaid(sound, look);
    button.setAttribute("aria-pressed", look === "hearing" ? "true" : "false");
  };
  paint(st.stt);
  return onDictation(paint);
}
