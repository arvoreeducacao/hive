import test from "node:test";
import assert from "node:assert/strict";
import { app, dom, state, views } from "./dom.mjs";

const st = await state();
await views();
await app("hold-numbers");
const { pullDictation, stopTalking, wireTalkButton } = await app("stt");
const { structPool } = await app("structured-seats");

const READY = { enabled: true, engine: "ready", model: { state: "ready" } };

const engine = () => {
  const asked = [];
  const mics = [];
  globalThis.AudioContext = class {
    constructor() { this.state = "running"; this.audioWorklet = { addModule: async () => {} }; }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    close() {}
  };
  globalThis.AudioWorkletNode = class {
    constructor() { this.port = { postMessage() {} }; mics.push(this); }
    disconnect() {}
  };
  dom.navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [] }) };
  globalThis.fetch = (url) => {
    if (!String(url).includes("/api/stt/transcribe")) return Promise.resolve({ ok: true, json: async () => READY, text: async () => JSON.stringify(READY) });
    return new Promise((done) => { asked.push((text) => done({ ok: true, text: async () => JSON.stringify({ text }) })); });
  };
  const speak = () => mics.at(-1).port.onmessage({ data: new Float32Array(16000).fill(0.5) });
  return { asked, speak };
};

const pause = () => new Promise((done) => setTimeout(done, 60));

const seat = (name) => {
  const host = dom.document.createElement("div");
  const composer = host.appendChild(dom.document.createElement("form"));
  composer.className = "sv-composer";
  const button = composer.appendChild(dom.document.createElement("button"));
  button.className = "sv-talk";
  const box = composer.appendChild(dom.document.createElement("textarea"));
  dom.document.body.append(host);
  wireTalkButton(button, () => box);
  structPool.set(name, { name, host });
  return { button, box };
};

const leaveTheWindow = () => dom.window.dispatchEvent(new dom.window.Event("blur"));

const TALK = { ctrl: true, shift: true, code: "Space" };

const talkKey = (type) => dom.document.dispatchEvent(new dom.window.KeyboardEvent(type, { code: "Space", key: " ", ctrlKey: type === "keydown", shiftKey: type === "keydown", bubbles: true }));

test("a click recording keeps listening when another window takes the focus, and its words still land", async () => {
  const { asked, speak } = engine();
  const one = seat("click-seat");
  await pullDictation();

  one.button.click();
  await pause();
  speak();
  leaveTheWindow();
  await pause();
  assert.equal(st.stt.state, "hearing", "a browser opening a link must not throw the recording away");
  assert.equal(asked.length, 0);

  speak();
  one.button.click();
  await pause();
  assert.equal(asked.length, 1);
  asked[0]("everything I said");
  await pause();
  assert.equal(one.box.value, "everything I said");
});

test("a held talk key that loses the window writes what was said instead of dropping it", async () => {
  const { asked, speak } = engine();
  const one = seat("held-seat");
  st.keys = { ...st.keys, talk: TALK };
  st.open = "held-seat";
  await pullDictation();

  talkKey("keydown");
  await pause();
  assert.equal(st.stt.state, "hearing");
  speak();
  leaveTheWindow();
  await pause();
  assert.equal(asked.length, 1, "the key up never reaches a window without the focus, so the words go now");
  asked[0]("held words");
  await pause();
  assert.equal(one.box.value, "held words");
  st.open = null;
});

test("a held talk key that loses the window while the microphone is still opening records nothing", async () => {
  const { asked } = engine();
  let open = () => {};
  let stopped = 0;
  dom.navigator.mediaDevices = { getUserMedia: () => new Promise((done) => { open = () => done({ getTracks: () => [{ stop: () => { stopped += 1; } }] }); }) };
  seat("opening-seat");
  st.keys = { ...st.keys, talk: TALK };
  st.open = "opening-seat";
  await pullDictation();

  talkKey("keydown");
  await pause();
  leaveTheWindow();
  open();
  await pause();
  assert.equal(st.stt.state, "idle", "with the key up lost, nothing could end a recording that opened after the window was gone");
  assert.equal(stopped, 1);
  assert.equal(asked.length, 0);
  st.open = null;
});

test("a key up the talk key did not start leaves a click recording alone", async () => {
  const { asked, speak } = engine();
  const one = seat("typing-seat");
  st.keys = { ...st.keys, talk: TALK };
  await pullDictation();

  one.button.click();
  await pause();
  speak();
  await new Promise((done) => setTimeout(done, 450));
  talkKey("keyup");
  await pause();
  assert.equal(st.stt.state, "hearing");
  assert.equal(asked.length, 0);
  await stopTalking({ cancel: true });
});
