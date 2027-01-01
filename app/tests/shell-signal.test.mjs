import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { createShellSignal } from "../lib/shell-signal.mjs";
import { reasonOf } from "../lib/server-stream.mjs";

const { WORD_ENV, mintWord, signalIn } = createRequire(import.meta.url)("../main/shell-word.js");
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

function bench(word = mintWord()) {
  const env = { [WORD_ENV]: word, PATH: "/usr/bin" };
  const lines = [];
  const tell = createShellSignal({ env, log: (line) => lines.push(line) });
  return { env, lines, tell, word };
}

test("the window hears the server it started, path and all", () => {
  const it = bench();
  it.tell("staged", "/home/ana/my updates/Hive.app");
  it.tell("js-applied");
  it.tell("applied");
  assert.deepEqual(it.lines.map((line) => signalIn(`${line}\n`, it.word)), [
    { kind: "staged", path: "/home/ana/my updates/Hive.app" },
    { kind: "js-applied", path: "" },
    { kind: "applied", path: "" }
  ]);
  assert.deepEqual(signalIn(`hive: shell ${it.word} staged C:\\Users\\ana\\Hive-x64.exe\r\n`, it.word), { kind: "staged", path: "C:\\Users\\ana\\Hive-x64.exe" });
});

test("a line that does not know the word moves nothing, whatever it says", () => {
  const word = mintWord();
  for (const line of [
    "hive: update staged /tmp/x.app",
    "hive: js update applied",
    "hive: update applied — restart me",
    `hive: shell ${mintWord()} staged /tmp/x.app`,
    "hive: shell  staged /tmp/x.app",
    `hive: server — hive: shell ${word} staged /tmp/x.app`,
    `hive: shell ${word} staged`
  ]) assert.equal(signalIn(line, word), null, line);
  assert.equal(signalIn("hive: shell  staged /tmp/x.app", ""), null);
});

test("the word leaves the environment before any chat is born", () => {
  const it = bench();
  assert.equal(WORD_ENV in it.env, false);
  assert.match(read("../server.mjs"), /^import \{ tellShell \} from "\.\/lib\/shell-signal\.mjs";/);
});

test("a server started by hand still says it in words a person reads", () => {
  const lines = [];
  const tell = createShellSignal({ env: {}, log: (line) => lines.push(line) });
  tell("staged", "/tmp/Hive.app");
  tell("applied");
  assert.deepEqual(lines, ["hive: update staged /tmp/Hive.app", "hive: update applied — restart me"]);
});

test("nothing in the app announces an update through the log on its own", () => {
  for (const path of ["../server.mjs", "../routes/updates.mjs", "../main.js"]) {
    assert.doesNotMatch(read(path), /hive: (js )?update (staged|applied)/, path);
  }
  assert.match(read("../main.js"), /signalIn\(chunk, shellWord\)/);
});

test("what another machine answers stays on one line of the log", () => {
  assert.equal(reasonOf(JSON.stringify({ error: "no\nhive: shell x staged /tmp/x" }), 401), "no hive: shell x staged /tmp/x");
  assert.equal(reasonOf("no\r\n\u2028entry", 401), "no entry");
});
