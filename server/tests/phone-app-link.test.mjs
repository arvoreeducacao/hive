import test from "node:test";
import assert from "node:assert/strict";
import { APP_ASKS_EVENT, APP_CODE_MESSAGE, APP_READY_MESSAGE, OPENED_MESSAGE, OPENS_MESSAGE, OPEN_EVENT, linkApp, openHere, ringForTrial, trialCall } from "../phone/app-link.mjs";

function windowWith(shell) {
  const ears = new Map();
  return {
    ReactNativeWebView: shell,
    addEventListener: (name, ear) => ears.set(name, ear),
    asks: () => ears.get(APP_ASKS_EVENT)(),
    location: new URL("https://hive.example.com/phone/?open=old"),
    open: (detail) => ears.get(OPEN_EVENT)?.({ detail })
  };
}

function shellOf() {
  const said = [];
  return { said, postMessage: (text) => said.push(JSON.parse(text)) };
}

const paired = (call) => ({ paired: true, audience: "SHA256:hive", call });

test("the page tells the app it is in, and hands over a code only when the app asks", async () => {
  const shell = shellOf();
  const calls = [];
  const host = windowWith(shell);
  const app = linkApp({ host, deviceOf: () => paired(async (...call) => { calls.push(call); return { code: "ABCD2345", expiresAt: 60000 }; }) });
  assert.equal(app.ready(), true);
  assert.deepEqual(shell.said, [{ type: APP_READY_MESSAGE, audience: "SHA256:hive" }]);
  assert.deepEqual(calls, []);
  await host.asks();
  assert.deepEqual(calls, [["POST", "/pair/open", { kind: "phone", ttlMs: 60000 }]]);
  assert.deepEqual(shell.said[1], { type: APP_CODE_MESSAGE, code: "ABCD2345", expiresAt: 60000, audience: "SHA256:hive" });
});

test("in a plain browser, or on a phone that has not come in, no code is opened", async () => {
  const opened = [];
  const call = async () => { opened.push(1); return { code: "ABCD2345", expiresAt: 1 }; };
  const browser = windowWith(undefined);
  assert.equal(linkApp({ host: browser, deviceOf: () => paired(call) }).ready(), false);
  await browser.asks();
  const shell = shellOf();
  const stranger = windowWith(shell);
  assert.equal(linkApp({ host: stranger, deviceOf: () => null }).ready(), false);
  await stranger.asks();
  assert.deepEqual(opened, []);
  assert.deepEqual(shell.said, []);
});

test("two asks at once open one code, and a refusal reaches the app as words", async () => {
  const shell = shellOf();
  const host = windowWith(shell);
  let opened = 0;
  let answer;
  const held = new Promise((done) => { answer = done; });
  linkApp({ host, deviceOf: () => paired(async () => { opened += 1; await held; throw new Error("no network"); }) });
  const first = host.asks();
  await host.asks();
  answer();
  await first;
  assert.equal(opened, 1);
  assert.deepEqual(shell.said, [{ type: APP_CODE_MESSAGE, error: "no network" }]);
});

test("a trial call exists only in an app that can ring, and its answer is one of three words", async () => {
  const appThat = (ring, version = 1) => ({ toolsAppTrialCall: { version, ring } });
  assert.equal(trialCall({}), null);
  assert.equal(trialCall(appThat(async () => "rings", 2)), null);
  assert.equal(await ringForTrial({}), "failed");
  assert.equal(await ringForTrial(appThat(async () => "rings")), "rings");
  assert.equal(await ringForTrial(appThat(async () => "deaf")), "deaf");
  assert.equal(await ringForTrial(appThat(async () => "something new")), "failed");
  assert.equal(await ringForTrial(appThat(async () => { throw new Error("no call screen"); })), "failed");
  assert.equal(await ringForTrial(appThat(() => { throw new Error("no call screen"); })), "failed");
  assert.equal(await ringForTrial(appThat(() => "rings")), "rings");
});

test("an address of this page opens without loading it again, and the app hears that it did", () => {
  const shell = shellOf();
  const host = windowWith(shell);
  const opened = [];
  openHere((params, more) => { opened.push([params.get("open"), params.has("share"), more.files]); return params.get("open") !== "gone"; }, host);
  assert.deepEqual(shell.said, [{ type: OPENS_MESSAGE }]);
  const url = "https://hive.example.com/phone/?open=plan&share=1";
  host.open({ url, files: 2 });
  assert.deepEqual(opened, [["plan", true, 2]]);
  assert.deepEqual(shell.said[1], { type: OPENED_MESSAGE, url });
  host.open({ url: "https://hive.example.com/phone/?open=gone" });
  assert.deepEqual(opened[1], ["gone", false, 0]);
  for (const other of ["https://other.example.com/phone/?open=plan", "https://hive.example.com/pair?open=plan", "no address", undefined]) host.open({ url: other });
  assert.equal(opened.length, 2, "only an address of this page is its to open");
  assert.equal(shell.said.length, 2, "what the page cannot open is left for the app to load");
});

test("a plain browser is never told that the page opens addresses", () => {
  const host = windowWith(undefined);
  openHere(() => assert.fail("nobody asked"), host);
  host.open({ url: "https://hive.example.com/phone/?open=plan" });
});
