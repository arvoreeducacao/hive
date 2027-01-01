import test from "node:test";
import assert from "node:assert/strict";
import { splitAttached } from "../phone/attached.mjs";
import { SHARED_EVENT, SHARE_READY_MESSAGE, receiveShared } from "../phone/shared.mjs";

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
  receiveShared((shared) => got.push(shared), host);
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

test("a plain browser waits for nothing", () => {
  const host = windowWith(undefined);
  receiveShared(() => assert.fail("something was shared"), host);
  assert.equal(host.ears.size, 0);
});

test("the files at the end of a message become names, and a path in the middle stays", () => {
  assert.deepEqual(splitAttached('read this\n\n@/hub/.hive/assets/phone-0123456789abcdef-plan.pdf @"/my hub/b c.csv"'), { text: "read this", names: ["plan.pdf", "b c.csv"] });
  assert.deepEqual(splitAttached("@/hub/plan.pdf"), { text: "", names: ["plan.pdf"] });
  assert.deepEqual(splitAttached("look at @/hub/app.js and fix it"), { text: "look at @/hub/app.js and fix it", names: [] });
  assert.deepEqual(splitAttached("mail ana@example.com"), { text: "mail ana@example.com", names: [] });
});
