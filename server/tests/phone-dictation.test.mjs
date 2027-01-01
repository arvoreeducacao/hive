import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { canListen, createDictation, openMicrophone, troubleOf } from "../phone/dictation.mjs";
import { STT_SAMPLE_RATE } from "../phone/stt-sound.mjs";
import { packVoice, unpackVoice } from "../phone/voice.mjs";

const PHONE = fileURLToPath(new URL("../phone", import.meta.url));
const speech = (seconds) => new Float32Array(STT_SAMPLE_RATE * seconds).fill(0.2);

function stage({ ask = async ({ voice }) => (voice ? { text: " abre um chat " } : { ready: true }), open, longestMs } = {}) {
  const it = { asked: [], words: [], troubles: [], states: [], closed: 0, ear: null };
  it.voice = createDictation({
    ask: (payload) => { it.asked.push(payload); return ask(payload); },
    onChange: () => it.states.push(it.voice.state),
    onWords: (into, text) => it.words.push({ into, text }),
    onTrouble: (why) => it.troubles.push(why),
    open: open || (async (ear) => { it.ear = ear; return { close: async () => { it.closed += 1; } }; }),
    ...(longestMs ? { longestMs } : {})
  });
  return it;
}

test("what is said becomes words in the box it was said into", async () => {
  const it = stage();
  assert.equal(await it.voice.start("box"), true);
  it.ear.hear(speech(1));
  await it.voice.finish();
  assert.deepEqual(it.words, [{ into: "box", text: "abre um chat" }]);
  assert.deepEqual(it.states, ["opening", "hearing", "writing", "writing", "idle"]);
  assert.equal(it.asked[1].voice.length, STT_SAMPLE_RATE);
  assert.equal(it.closed, 1, "the microphone stayed open");
});

test("words that did not come back keep the recording, and trying again sends the same one", async () => {
  let up = false;
  const it = stage({ ask: async ({ voice }) => { if (voice && !up) throw new Error("the computer did not answer in time"); return { text: "oi" }; } });
  await it.voice.start("box");
  it.ear.hear(speech(1));
  await it.voice.finish();
  assert.deepEqual([it.voice.state, it.voice.why], ["failed", "the computer did not answer in time"]);
  up = true;
  await it.voice.again();
  assert.deepEqual(it.words, [{ into: "box", text: "oi" }]);
  assert.equal(it.asked[2].voice, it.asked[1].voice);
});

test("a computer that cannot write closes the microphone and says why", async () => {
  const it = stage({ ask: async () => { throw new Error("this computer does not answer that"); } });
  assert.equal(await it.voice.start("box"), false);
  assert.equal(it.closed, 1);
  assert.equal(it.voice.state, "idle");
  assert.match(it.troubles[0], /older than this page/);
});

test("a tap, a silence and a dropped recording never reach the computer", async () => {
  for (const [sound, why] of [[speech(0.1), /too quick/], [new Float32Array(STT_SAMPLE_RATE), /heard nothing/]]) {
    const it = stage();
    await it.voice.start("box");
    it.ear.hear(sound);
    await it.voice.finish();
    assert.equal(it.asked.filter((one) => one.voice).length, 0);
    assert.match(it.troubles[0], why);
  }
  const it = stage();
  await it.voice.start("box");
  it.ear.hear(speech(2));
  it.voice.cancel();
  assert.deepEqual([it.voice.state, it.closed, it.words.length, it.troubles.length], ["idle", 1, 0, 0]);
});

test("a recording dropped while it was being written puts no words anywhere", async () => {
  let answer;
  const it = stage({ ask: ({ voice }) => (voice ? new Promise((done) => { answer = done; }) : Promise.resolve({ ready: true })) });
  await it.voice.start("box");
  it.ear.hear(speech(1));
  const written = it.voice.finish();
  await new Promise((done) => setTimeout(done, 5));
  it.voice.cancel();
  answer({ text: "tarde demais" });
  await written;
  assert.deepEqual(it.words, []);
});

test("leaving the screen writes what was said and never leaves the microphone open", async () => {
  const it = stage();
  await it.voice.start("box");
  it.ear.hear(speech(1));
  await it.voice.leave();
  assert.deepEqual([it.closed, it.words.length], [1, 1]);

  let grant;
  const slow = stage({ open: () => new Promise((done) => { grant = done; }) });
  const starting = slow.voice.start("box");
  slow.voice.leave();
  let shut = 0;
  grant({ close: async () => { shut += 1; } });
  assert.equal(await starting, false);
  assert.equal(shut, 1, "a microphone allowed after the person left stayed open");
});

test("the longest recording ends by itself and is written", async () => {
  const it = stage({ longestMs: 20 });
  await it.voice.start("box");
  it.ear.hear(speech(1));
  await new Promise((done) => setTimeout(done, 60));
  assert.equal(it.words.length, 1);
});

test("a refused microphone is closed and explained, and a browser with none shows no button", async () => {
  let closed = 0;
  const host = {
    AudioContext: class { state = "running"; resume() {} close() { closed += 1; } },
    AudioWorkletNode: class {},
    navigator: { mediaDevices: { getUserMedia: async () => { throw Object.assign(new Error("Permission denied"), { name: "NotAllowedError" }); } } }
  };
  assert.equal(canListen(host), true);
  assert.equal(canListen({ navigator: {} }), false);
  await assert.rejects(() => openMicrophone({ hear() {}, ended() {}, host }), (wrong) => /blocked/.test(troubleOf(wrong)));
  assert.equal(closed, 1);
});

test("a voice loses little when it is packed, and silence stays silent", () => {
  const said = new Float32Array(4000).map((_, at) => Math.sin(at / 11) * (at / 4000));
  const back = unpackVoice(packVoice(said));
  assert.ok(back.every((one, at) => Math.abs(one - said[at]) < 0.025));
  assert.ok(Math.abs(unpackVoice(packVoice(new Float32Array(1)))[0]) < 0.001);
  assert.deepEqual([...packVoice(new Float32Array([-9, 9, NaN]))], [0, 255, 128]);
});

test("everything the microphone may say to the person has its Portuguese", () => {
  const app = readFileSync(join(PHONE, "app.js"), "utf8");
  const words = app.slice(app.indexOf("const PT_BR"), app.indexOf("let language"));
  const source = readFileSync(join(PHONE, "dictation.mjs"), "utf8") + readFileSync(join(PHONE, "..", "..", "app", "routes", "stt.mjs"), "utf8").split("forThePhone")[1];
  const said = [...source.matchAll(/"([^"\n]*)"/g)].map((one) => one[1]).filter((one) => one.split(" ").length > 2);
  assert.ok(said.length >= 9, String(said.length));
  for (const one of said) assert.ok(words.includes(`${JSON.stringify(one)}: `), one);
});

test("the person is told it is recording only once sound is really arriving, and that first sound is kept", async () => {
  let tap;
  const quiet = { postMessage() {} };
  const host = {
    AudioContext: class {
      state = "running";
      destination = {};
      audioWorklet = { addModule: async () => {} };
      resume() {}
      close() {}
      createMediaStreamSource() { return { connect() {} }; }
    },
    AudioWorkletNode: class { constructor() { this.port = quiet; tap = this; } connect() {} },
    navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {}, addEventListener() {} }] }) } }
  };
  const it = stage({ open: (ear) => openMicrophone({ ...ear, host }) });
  const starting = it.voice.start("box");
  await new Promise((done) => setTimeout(done, 20));
  assert.equal(it.voice.state, "opening", "it said it was recording while nothing arrived");
  tap.port.onmessage({ data: speech(0.5) });
  await starting;
  assert.equal(it.voice.state, "hearing");
  await it.voice.finish();
  assert.equal(it.asked[1].voice.length, STT_SAMPLE_RATE / 2, "the first sound was lost");
});

test("the microphone opens only after the screen has started to move, and the sound room before that", async () => {
  const order = [];
  let start;
  const ready = new Promise((done) => { start = done; });
  const host = {
    AudioContext: class { constructor() { order.push("room"); } resume() { return Promise.resolve(); } close() { return Promise.resolve(); } },
    navigator: { mediaDevices: { getUserMedia: async () => { order.push("microphone"); throw Object.assign(new Error("denied"), { name: "NotAllowedError" }); } } }
  };
  const it = stage({ open: (ear) => openMicrophone({ ...ear, host }) });
  const starting = it.voice.start("box", { ready });
  await new Promise((done) => setTimeout(done, 5));
  assert.deepEqual(order, ["room"]);
  start();
  await starting;
  assert.deepEqual(order, ["room", "microphone"]);
});
