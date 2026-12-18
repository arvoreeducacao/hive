import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { app, dom, state, views } from "./dom.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));

const st = await state();
await views();
const { WAITING_LIMIT, cancelTalking, composerInFocus, pullDictation, putWords, repaintDictation, startTalking, stopTalking, talkSaid, wireTalkButton } = await app("stt");

const answer = (said) => {
  globalThis.fetch = async () => ({ ok: true, json: async () => said, text: async () => JSON.stringify(said) });
};

const textBox = () => dom.document.body.appendChild(dom.document.createElement("textarea"));

const fresh = () => {
  const button = dom.document.createElement("button");
  button.className = "sv-talk";
  button.hidden = true;
  dom.document.body.append(button);
  return button;
};

test("the composers carry a microphone button, and the sprite has the microphone", () => {
  const page = readFileSync(join(HERE, "app.html"), "utf8");
  assert.match(page, /<symbol id="i-mic"/);
  for (const file of ["src/app/chat-stretches.js", "src/app/draft-seat.js"]) {
    const source = readFileSync(join(HERE, file), "utf8");
    assert.match(source, /class="sv-talk"/, `${file} has no microphone button`);
    assert.match(source, /wireTalkButton\(/, `${file} never wires its microphone`);
  }
});

test("the button hides itself until dictation is switched on", async () => {
  const button = fresh();
  wireTalkButton(button, textBox);
  assert.equal(button.hidden, true);
  answer({ enabled: false, engine: "none", model: { state: "none" } });
  await pullDictation();
  assert.equal(button.hidden, true);
  answer({ enabled: true, engine: "ready", model: { state: "ready" } });
  await pullDictation();
  assert.equal(button.hidden, false);
});

test("a machine without the model shows the button worn out, not gone", async () => {
  const button = fresh();
  wireTalkButton(button, textBox);
  answer({ enabled: true, engine: "ready", model: { state: "none" } });
  await pullDictation();
  assert.equal(button.hidden, false);
  assert.equal(button.classList.contains("dead"), true);
  answer({ enabled: true, engine: "ready", model: { state: "handy" } });
  await pullDictation();
  assert.equal(button.classList.contains("dead"), false);
});

test("what the button says changes with what dictation is doing", () => {
  assert.match(talkSaid({ enabled: true, ready: true, state: "idle" }), /click and talk/);
  assert.match(talkSaid({ enabled: true, ready: true, state: "hearing" }), /click to stop/);
  assert.match(talkSaid({ enabled: true, ready: true, state: "writing" }), /words/);
  assert.match(talkSaid({ enabled: true, ready: false, state: "idle" }), /not set up on this machine/, "the model may well be here — what is missing is the setting up");
  assert.equal(talkSaid({ unsupported: "no build for this machine" }), "no build for this machine");
  assert.match(talkSaid({ enabled: true, ready: true, state: "hearing" }, "elsewhere"), /another composer/);
  assert.match(talkSaid({ enabled: true, ready: true, state: "writing", waiting: [1, 2, 3] }, "full"), /^3 recordings are still turning into text/);
});

test("only the composer that started dictation lights up", async () => {
  const mine = fresh();
  const other = fresh();
  wireTalkButton(mine, textBox);
  wireTalkButton(other, textBox);
  answer({ enabled: true, engine: "ready", model: { state: "ready" } });
  await pullDictation();

  let stop = () => {};
  dom.navigator.mediaDevices = { getUserMedia: async () => new Promise((done) => { stop = () => done({ getTracks: () => [] }); }) };
  mine.click();
  await new Promise((done) => setTimeout(done, 10));
  assert.equal(mine.classList.contains("hot"), true);
  assert.equal(other.classList.contains("hot"), false);
  assert.equal(other.disabled, true, "the other button cannot steal the microphone mid-sentence");
  assert.match(other.title, /another composer/);
  stop();
});

test("one click starts, and the click that follows is the one that stops", async () => {
  const button = fresh();
  wireTalkButton(button, textBox);
  answer({ enabled: true, engine: "ready", model: { state: "ready" } });
  await pullDictation();

  const heard = [];
  dom.navigator.mediaDevices = { getUserMedia: async () => { heard.push("open"); throw Object.assign(new Error("no mic here"), { name: "NotFoundError" }); } };
  button.click();
  await new Promise((done) => setTimeout(done, 10));
  assert.deepEqual(heard, ["open"], "the first click reaches for the microphone");

  button.click();
  await new Promise((done) => setTimeout(done, 10));
  assert.deepEqual(heard, ["open", "open"], "and with nothing listening, the next click tries again");
});

test("the words land at the cursor of the box the microphone belongs to", () => {
  const box = dom.document.createElement("textarea");
  dom.document.body.append(box);
  let heard = 0;
  box.addEventListener("input", () => { heard += 1; });
  box.value = "comeco fim";
  box.selectionStart = 6;
  box.selectionEnd = 6;
  assert.equal(putWords("no meio", box), true);
  assert.equal(box.value, "comeco no meio fim");
  assert.equal(box.selectionStart, 14, "the cursor sits right after what was said");
  assert.equal(heard, 1, "the box has to hear input, or it never grows and the send button stays grey");
  assert.equal(putWords("   ", box), false, "silence changes nothing");
  assert.equal(box.value, "comeco no meio fim");
});

test("with no seat in focus there is no box to write into", () => {
  st.open = null;
  st.focus = -1;
  assert.equal(composerInFocus(), null);
});

test("a click while dictation is off says so instead of opening the microphone", async () => {
  const button = fresh();
  wireTalkButton(button, textBox);
  answer({ enabled: false, engine: "none", model: { state: "none" } });
  await pullDictation();
  let reached = false;
  dom.navigator.mediaDevices = { getUserMedia: async () => { reached = true; return {}; } };
  button.click();
  await new Promise((done) => setTimeout(done, 10));
  assert.equal(reached, false);
  assert.equal(st.stt.said, "dictation is off");
});

const inComposer = () => {
  const composer = dom.document.createElement("form");
  composer.className = "sv-composer";
  const button = dom.document.createElement("button");
  button.className = "sv-talk";
  button.hidden = true;
  composer.append(button);
  dom.document.body.append(composer);
  return { composer, button };
};

const listenUntilStopped = async (button) => {
  let stop = () => {};
  dom.navigator.mediaDevices = { getUserMedia: async () => new Promise((done) => { stop = () => done({ getTracks: () => [] }); }) };
  button.click();
  await new Promise((done) => setTimeout(done, 10));
  return stop;
};

test("the composer never takes the talking mark", async () => {
  const { composer, button } = inComposer();
  wireTalkButton(button, textBox);
  answer({ enabled: true, engine: "ready", model: { state: "ready" } });
  await pullDictation();
  const stop = await listenUntilStopped(button);
  assert.equal(button.classList.contains("hot"), true);
  assert.equal(composer.classList.contains("talking"), false);
  stop();
});

test("a new take keeps its button lit when the last one finishes settling behind it", async () => {
  const button = fresh();
  wireTalkButton(button, textBox);
  answer({ enabled: true, engine: "ready", model: { state: "ready" } });
  await pullDictation();
  dom.navigator.mediaDevices = { getUserMedia: async () => { throw Object.assign(new Error("no mic here"), { name: "NotFoundError" }); } };
  button.click();
  await new Promise((done) => setTimeout(done, 10));
  assert.equal(button.classList.contains("hot"), false);

  const stop = await listenUntilStopped(button);
  assert.equal(button.classList.contains("hot"), true);
  await new Promise((done) => setTimeout(done, 2100));
  assert.equal(button.classList.contains("hot"), true, "the last take's goodbye must not put out a microphone that is still open");
  assert.equal(st.stt.state, "hearing");
  stop();
});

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
  globalThis.fetch = (url, options) => {
    if (!String(url).includes("/api/stt/transcribe")) return Promise.resolve({ ok: true, json: async () => READY, text: async () => JSON.stringify(READY) });
    return new Promise((done, fail) => {
      options.signal?.addEventListener("abort", () => fail(new Error("aborted")));
      asked.push((text) => done({ ok: true, text: async () => JSON.stringify({ text }) }));
    });
  };
  const speak = () => mics.at(-1).port.onmessage({ data: new Float32Array(16000).fill(0.5) });
  return { asked, speak };
};

const pause = () => new Promise((done) => setTimeout(done, 60));

const composer = () => {
  const made = inComposer();
  const box = made.composer.appendChild(dom.document.createElement("textarea"));
  wireTalkButton(made.button, () => box);
  return { ...made, box };
};

const record = async (one, speak) => {
  one.button.click();
  await pause();
  speak();
  one.button.click();
  await pause();
};

test("the app hears when the microphone opens and when it closes", async () => {
  const { speak } = engine();
  const told = [];
  const answerTheRest = globalThis.fetch;
  globalThis.fetch = (url, options) => {
    if (String(url).includes("/api/stt/listening")) told.push(JSON.parse(options.body).listening);
    return answerTheRest(url, options);
  };
  const one = composer();
  await pullDictation();
  one.button.click();
  await pause();
  speak();
  assert.deepEqual(told, [true]);
  await stopTalking({ cancel: true });
  assert.deepEqual(told, [true, false]);
});

test("while one chat waits for its words another records, and each gets its own", async () => {
  const { asked, speak } = engine();
  const first = composer();
  const second = composer();
  await pullDictation();

  await record(first, speak);
  assert.equal(first.button.classList.contains("think"), true);
  assert.equal(first.button.disabled, true);
  assert.equal(second.button.disabled, false, "the other chat can talk right away");

  second.button.click();
  await pause();
  assert.equal(second.button.classList.contains("hot"), true);
  assert.equal(first.button.classList.contains("think"), true, "a new recording does not hide the one still being written");
  speak();
  second.box.focus();

  asked[0]("words of the first");
  await pause();
  assert.equal(first.box.value, "words of the first");
  assert.equal(second.box.value, "");
  assert.equal(dom.document.activeElement, second.box, "words landing elsewhere never take the cursor away");
  assert.equal(st.stt.state, "hearing");
  assert.equal(first.button.disabled, true, "one microphone: it waits while the other one records");

  second.button.click();
  await pause();
  asked[1]("words of the second");
  await pause();
  assert.equal(second.box.value, "words of the second");
  assert.equal(st.stt.state, "idle");
});

test("three takes waiting is the limit, unless visual is full", async () => {
  const { asked, speak } = engine();
  const chats = Array.from({ length: WAITING_LIMIT + 1 }, composer);
  const last = chats.at(-1);
  await pullDictation();
  for (const one of chats.slice(0, WAITING_LIMIT)) await record(one, speak);

  assert.equal(last.button.disabled, true);
  assert.equal(last.button.classList.contains("dead"), true);
  assert.match(last.button.title, /3 recordings are still turning into text/);
  assert.equal(await startTalking({ into: last.box, owner: last.button }), false, "the talk key stops at the same limit");

  st.calmOn = false;
  repaintDictation();
  try {
    assert.equal(last.button.disabled, false, "with visual on full there is no limit");
    await record(last, speak);
    assert.equal(st.stt.waiting.length, WAITING_LIMIT + 1);
  } finally {
    st.calmOn = true;
  }

  for (const [at, land] of asked.entries()) land(`take ${at}`);
  await pause();
  assert.deepEqual(chats.map((one) => one.box.value), ["take 0", "take 1", "take 2", "take 3"]);
  assert.equal(last.button.disabled, false);
});

test("cancelling one chat drops its words and leaves the others coming", async () => {
  const { asked, speak } = engine();
  const first = composer();
  const second = composer();
  await pullDictation();
  await record(first, speak);
  await record(second, speak);

  cancelTalking(first.button);
  assert.equal(first.button.disabled, false);
  assert.equal(second.button.classList.contains("think"), true);

  asked[0]("never wanted");
  asked[1]("still wanted");
  await pause();
  assert.equal(first.box.value, "");
  assert.equal(second.box.value, "still wanted");
});

for (const [how, stop] of [["a cancel", () => stopTalking({ cancel: true })], ["a second click", (button) => button.click()]]) {
  test(`${how} while the microphone is still opening records nothing`, async () => {
    const { asked } = engine();
    let open = () => {};
    let stopped = 0;
    dom.navigator.mediaDevices = { getUserMedia: () => new Promise((done) => { open = () => done({ getTracks: () => [{ stop: () => { stopped += 1; } }] }); }) };
    const one = composer();
    await pullDictation();
    one.button.click();
    await pause();
    await stop(one.button);
    open();
    await pause();
    assert.equal(st.stt.state, "idle");
    assert.equal(stopped, 1, "the microphone that opened late is closed again");
    assert.equal(asked.length, 0);
  });
}
