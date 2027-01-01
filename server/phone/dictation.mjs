import { STT_SAMPLE_RATE, joinSound, loudnessOf, wasAnythingSaid } from "./stt-sound.mjs";
import { VOICE_LONGEST_MS, packVoice } from "./voice.mjs";

export const TAP_MODULE = "/phone/stt-worklet.mjs";
const FLUSH_MS = 40;
const FIRST_SOUND_MS = 2000;
const LEVEL_GAIN = 8;

const TROUBLES = [
  [/does not answer that/, "the Hive on the computer is older than this page: update it there to talk instead of typing"],
  [/failed to fetch|networkerror|load failed/i, "there is no network right now"],
  [/^Notallowed|^Security/i, "the microphone is blocked: allow it for the Hive in the settings of this device"],
  [/^Notfound|^Overconstrained/i, "this device has no microphone the Hive can use"],
  [/^Notreadable|^Abort/i, "another app is using the microphone"]
];

export function troubleOf(wrong) {
  const said = [String(wrong?.name || ""), String(wrong?.message || wrong || "")];
  return TROUBLES.find(([looks]) => said.some((one) => looks.test(one)))?.[1] || said[1] || said[0];
}

export const canListen = (host = globalThis) => !!host.navigator?.mediaDevices?.getUserMedia && !!host.AudioContext && !!host.AudioWorkletNode;

export async function openMicrophone({ hear, ended, ready = null, host = globalThis }) {
  const rooms = [];
  const enter = (options) => {
    const room = new host.AudioContext(options);
    rooms.push(room);
    room.resume?.()?.catch?.(() => {});
    return room;
  };
  let stream = null;
  const shut = () => {
    for (const track of stream?.getTracks() || []) track.stop();
    for (const room of rooms) room.close?.()?.catch?.(() => {});
  };
  try {
    let room = enter({ sampleRate: STT_SAMPLE_RATE });
    await ready;
    stream = await host.navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    let from;
    try { from = room.createMediaStreamSource(stream); }
    catch { room = enter(); from = room.createMediaStreamSource(stream); }
    if (room.state === "suspended") await room.resume();
    await room.audioWorklet.addModule(TAP_MODULE);
    const node = new host.AudioWorkletNode(room, "dictation-tap", { numberOfInputs: 1, numberOfOutputs: 1, processorOptions: { sampleRate: STT_SAMPLE_RATE } });
    const flowing = new Promise((done) => {
      const late = setTimeout(done, FIRST_SOUND_MS);
      node.port.onmessage = (note) => { clearTimeout(late); done(); hear(note.data); };
    });
    from.connect(node);
    node.connect(room.destination);
    for (const track of stream.getTracks()) track.addEventListener("ended", ended);
    await flowing;
    return {
      async close() {
        node.port.postMessage("flush");
        await new Promise((done) => setTimeout(done, FLUSH_MS));
        node.port.onmessage = null;
        shut();
      }
    };
  } catch (wrong) {
    shut();
    throw wrong;
  }
}

export function createDictation({ ask, onChange = () => {}, onLevel = () => {}, onWords, onTrouble = () => {}, open = openMicrophone, longestMs = VOICE_LONGEST_MS, now = Date.now }) {
  let take = null;

  const turn = (mine, state, why = "") => { mine.state = state; mine.why = why; onChange(); };

  function drop(why = "") {
    const mine = take;
    if (!mine) return;
    take = null;
    clearTimeout(mine.limit);
    mine.tap?.close();
    onChange();
    if (why) onTrouble(why);
  }

  async function write(mine) {
    turn(mine, "writing");
    try {
      const { text } = await ask({ voice: mine.voice });
      if (take !== mine) return;
      const words = String(text || "").trim();
      if (!words) return drop("I could not make out any words");
      take = null;
      onChange();
      onWords(mine.into, words);
    } catch (wrong) {
      if (take === mine) turn(mine, "failed", troubleOf(wrong));
    }
  }

  async function finish() {
    const mine = take;
    if (mine?.state !== "hearing") return;
    clearTimeout(mine.limit);
    turn(mine, "writing");
    const { tap } = mine;
    mine.tap = null;
    await tap.close();
    if (take !== mine) return;
    const pcm = joinSound(mine.sound);
    mine.sound = [];
    const { said, why } = wasAnythingSaid(pcm);
    if (!said) return drop(why === "too short" ? "that was too quick: tap, talk, then tap again" : "I heard nothing");
    mine.voice = packVoice(pcm);
    return write(mine);
  }

  return {
    get state() { return take?.state || "idle"; },
    get into() { return take?.into || null; },
    get since() { return take?.since || 0; },
    get why() { return take?.why || ""; },
    finish,
    cancel: () => drop(),

    async start(into, { ready = null } = {}) {
      if (take?.state === "failed") drop();
      if (take) return false;
      const mine = { into, state: "opening", since: 0, sound: [], voice: null, tap: null, limit: null, why: "" };
      take = mine;
      onChange();
      const refused = ask({}).then(() => "", troubleOf);
      let tap;
      try {
        tap = await open({
          ready,
          hear: (pcm) => { mine.sound.push(pcm); if (take === mine && mine.state === "hearing") onLevel(Math.min(1, loudnessOf(pcm) * LEVEL_GAIN)); },
          ended: () => { if (take === mine) finish(); }
        });
      } catch (wrong) {
        if (take === mine) drop(troubleOf(wrong));
        return false;
      }
      if (take !== mine) { tap.close(); return false; }
      mine.tap = tap;
      mine.since = now();
      mine.limit = setTimeout(finish, longestMs);
      turn(mine, "hearing");
      const why = await refused;
      if (why && take === mine && mine.state === "hearing") { drop(why); return false; }
      return true;
    },

    async again() {
      if (take?.state === "failed") await write(take);
    },

    leave() {
      if (take?.state === "opening") drop();
      return finish();
    }
  };
}
