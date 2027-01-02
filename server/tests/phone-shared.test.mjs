import test from "node:test";
import assert from "node:assert/strict";
import { OLD_FOR_FILES, leftFilesBehind, splitAttached } from "../phone/attached.mjs";
import { SHARED_EVENT, SHARE_READY_MESSAGE, filesOnTheWay, receiveShared } from "../phone/shared.mjs";

function windowWith(shell) {
  const ears = new Map();
  return {
    ears,
    ReactNativeWebView: shell,
    addEventListener: (name, ear) => ears.set(name, ear),
    removeEventListener: (name, ear) => { if (ears.get(name) === ear) ears.delete(name); },
    give: (...parts) => { for (const detail of parts) ears.get(SHARED_EVENT)?.({ detail }); }
  };
}

test("the page says it is ready, and gets the text and the files that came in pieces", async () => {
  const said = [];
  const host = windowWith({ postMessage: (text) => said.push(JSON.parse(text)) });
  const got = [];
  receiveShared((shared) => got.push(shared), { host });
  assert.deepEqual(said, [{ type: SHARE_READY_MESSAGE }]);
  host.give({ kind: "text", text: " https://example.com " }, { kind: "file", name: "plan.pdf", mime: "application/pdf" }, { kind: "chunk", base64: btoa("one ") }, { kind: "chunk", base64: btoa("two") }, { kind: "file", name: "board.png", mime: "image/png" }, { kind: "chunk", base64: btoa("x") });
  assert.equal(got.length, 0, "it was handed over before the end");
  host.give({ kind: "end" }, { kind: "end" });
  assert.equal(got.length, 1);
  assert.equal(got[0].text, "https://example.com");
  assert.deepEqual(got[0].files.map((one) => [one.name, one.type]), [["plan.pdf", "application/pdf"], ["board.png", "image/png"]]);
  assert.equal(await got[0].files[0].text(), "one two");
  assert.equal(host.ears.size, 0);
});

test("the place of a file is kept from its name on, before its pieces are here", () => {
  const host = windowWith({ postMessage: () => {} });
  const places = [];
  receiveShared(() => {}, { host, coming: (files) => places.push(files) });
  host.give({ kind: "text", text: "look" });
  assert.deepEqual(places, []);
  host.give({ kind: "file", name: "a.png", mime: "image/png" });
  assert.deepEqual(places, [1]);
  host.give({ kind: "chunk", base64: btoa("x") }, { kind: "file", name: "b.png", mime: "image/png" }, { kind: "end" });
  assert.deepEqual(places, [1, 2]);
});

test("a second share takes the place of the one that was still coming", () => {
  const host = windowWith({ postMessage: () => {} });
  const got = [];
  const stop = receiveShared(() => assert.fail("the first share landed"), { host });
  stop();
  receiveShared((shared) => got.push(shared.text), { host });
  host.give({ kind: "text", text: "second" }, { kind: "end" });
  assert.deepEqual(got, ["second"]);
});

test("a plain browser waits for nothing", () => {
  const host = windowWith(undefined);
  receiveShared(() => assert.fail("something was shared"), { host });
  assert.equal(host.ears.size, 0);
});

test("the address tells how many files come, before the app gives the first one", () => {
  const inTheApp = windowWith({ postMessage: () => {} });
  const places = (query, host = inTheApp) => filesOnTheWay(new URLSearchParams(query), host);
  assert.equal(places("open=plan&share=1"), 1);
  assert.equal(places("open=plan&share=3"), 3);
  assert.equal(places("open=plan&share=0"), 0);
  assert.equal(places("new=share"), 1);
  assert.equal(places("new=share&share=0"), 0);
  assert.equal(places("open=plan&share=4000"), 10);
  for (const odd of ["", "-2", "1.5", "many"]) assert.equal(places(`open=plan&share=${odd}`), 0);
  assert.equal(places("open=plan&share=1", windowWith(undefined)), 0);
});

test("the files at the end of a message become names, and a path in the middle stays", () => {
  assert.deepEqual(splitAttached('read this\n\n@/hub/.hive/assets/phone-0123456789abcdef-plan.pdf @"/my hub/b c.csv"'), { text: "read this", names: ["plan.pdf", "b c.csv"] });
  assert.deepEqual(splitAttached("@/hub/plan.pdf"), { text: "", names: ["plan.pdf"] });
  assert.deepEqual(splitAttached("look at @/hub/app.js and fix it"), { text: "look at @/hub/app.js and fix it", names: [] });
  assert.deepEqual(splitAttached("mail ana@example.com"), { text: "mail ana@example.com", names: [] });
});

test("a computer that took the words and left the files is told apart from one that took both", () => {
  const intent = { type: "say", text: "read this", files: [{ name: "plan.pdf", pieces: ["a1"] }] };
  const done = { type: "intent-done", n: 4, ok: true, error: "" };
  assert.deepEqual(leftFilesBehind(done, intent), { ...done, ok: false, error: OLD_FOR_FILES });
  assert.equal(leftFilesBehind({ ...done, files: 1 }, intent).ok, true);
  assert.equal(leftFilesBehind(done, { type: "say", text: "read this" }), done);
  assert.equal(leftFilesBehind(undefined, intent), undefined);
});
