import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const main = readFileSync(join(HERE, "main.js"), "utf8");
const { LOGIN_SHELL_FRESH, loginShellSaved, loginShellToSave, skipsTheProbe } = createRequire(import.meta.url)("../main/login-shell.js");

const cut = (from, to) => {
  const a = main.indexOf(from);
  const b = main.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a, `could not cut ${from} … ${to} out of main.js`);
  return main.slice(a, b);
};

const NOW = 1_800_000_000_000;
const TOKEN = "fake_test_token_" + "0".repeat(20);
const where = { shell: "/bin/zsh", home: "/Users/someone", now: NOW };

test("what the app keeps about the login shell is the PATH and whether a token exists, never the token", () => {
  const text = loginShellToSave({ ...where, path: "/opt/homebrew/bin:/usr/bin", token: TOKEN });
  assert.ok(!text.includes(TOKEN), "a github token must never be written to disk");
  assert.ok(!text.includes("ghp_"));
  assert.deepEqual(JSON.parse(text), { shell: "/bin/zsh", home: "/Users/someone", path: "/opt/homebrew/bin:/usr/bin", hasToken: true, at: NOW });
  assert.equal(JSON.parse(loginShellToSave({ ...where, path: "/usr/bin", token: "" })).hasToken, false);
});

test("a saved shell is used only while fresh, for the same shell and home, and only when it is whole", () => {
  const text = loginShellToSave({ ...where, path: "/usr/bin", token: "" });
  assert.deepEqual(loginShellSaved({ ...where, text }), { path: "/usr/bin", hasToken: false });
  assert.deepEqual(loginShellSaved({ ...where, text, now: NOW + LOGIN_SHELL_FRESH - 1 }), { path: "/usr/bin", hasToken: false });
  assert.equal(loginShellSaved({ ...where, text, now: NOW + LOGIN_SHELL_FRESH }), null, "an old PATH is asked for again");
  assert.equal(loginShellSaved({ ...where, text, now: NOW - 1 }), null, "a clock that went back does not make an entry fresh forever");
  assert.equal(loginShellSaved({ ...where, text, shell: "/bin/bash" }), null, "another login shell has another PATH");
  assert.equal(loginShellSaved({ ...where, text, home: "/Users/other" }), null);
  assert.equal(loginShellSaved({ ...where, text: "not json" }), null);
  assert.equal(loginShellSaved({ ...where, text: "null" }), null);
  assert.equal(loginShellSaved({ ...where, text: JSON.stringify({ shell: "/bin/zsh", home: "/Users/someone", path: "", hasToken: false, at: NOW }) }), null);
  assert.equal(loginShellSaved({ ...where, text: JSON.stringify({ shell: "/bin/zsh", home: "/Users/someone", path: "/usr/bin", at: NOW }) }), null);
});

test("the probe is skipped only when nothing secret is missing", () => {
  assert.equal(skipsTheProbe(null, {}), false, "nothing saved, so the shell is asked");
  assert.equal(skipsTheProbe({ path: "/usr/bin", hasToken: false }, {}), true);
  assert.equal(skipsTheProbe({ path: "/usr/bin", hasToken: true }, {}), false, "the token lives only in the shell, so the app waits for it");
  assert.equal(skipsTheProbe({ path: "/usr/bin", hasToken: true }, { inheritedToken: TOKEN }), true, "a token the app already has wins over the shell's anyway");
});

test("the app looks for a running server before it asks the login shell anything", () => {
  const ready = cut("app.whenReady().then(async () => {", "\n});\n");
  assert.doesNotMatch(ready, /loginShellPath\(\)|loginShellGithubToken\(\)|knowLoginShell\(\)/, "the boot waited on interactive shells even when a server was already up");
  const start = cut("async function startServer()", "\n}\n");
  assert.ok(start.indexOf("await answering()") < start.indexOf("await bootServer()"));
  const boot = cut("async function bootServer()", "stdio: [\"ignore\", \"pipe\", \"pipe\"]");
  assert.ok(boot.indexOf("await knowLoginShell()") >= 0 && boot.indexOf("await knowLoginShell()") < boot.indexOf("findNode()"), "the server is spawned with the login shell's PATH");
  assert.match(boot, /env: serverEnv\(\)/);
  assert.match(cut("async function findNode()", "\n}\n"), /!isLent\(saved\) && await recent\(saved\)/, "a node saved long ago is asked its version too");
});

test("the shell is asked once, both questions at the same time, and a fresh answer on disk lets the boot go on", () => {
  const probe = cut("async function probeLoginShell()", "\n}\n");
  assert.match(probe, /await Promise\.all\(\[loginShellPath\(\), loginShellGithubToken\(\)\]\)/);
  assert.match(probe, /githubToken = shellGithubToken;/);
  assert.match(probe, /token: shellGithubToken/, "only whether a token exists reaches the file");
  const know = cut("function knowLoginShell()", "\n}\n");
  assert.match(know, /if \(loginShellKnown\) return loginShellKnown;/, "a revival does not run the shells again");
  assert.ok(know.indexOf("const probing = probeLoginShell();") < know.indexOf("savedLoginShell()"), "the shell is asked again in the background even when the saved answer is used");
  assert.match(know, /skipsTheProbe\(saved, \{ inheritedToken: process\.env\.GH_TOKEN \|\| process\.env\.GITHUB_TOKEN \}\)/);
  assert.match(know, /path = nodeLookup\.uniquePath\(\[saved\.path, CANDIDATES\.join\(PATH_SEP\)\]\);/);
  assert.match(cut("function loginShellFile()", "\n}\n"), /app\.getPath\("userData"\), "login-shell\.json"/, "the file lives with the app's own data, never in ~/.hive");
});

test("the app knocks on the socket fast at first and backs off, within the same budget as before", () => {
  const first = Number(/const FIRST_KNOCK_MS = (\d+);/.exec(main)[1]);
  const last = Number(/const LAST_KNOCK_MS = (\d+);/.exec(main)[1]);
  const budget = Number(/const START_TIMEOUT = (\d+);/.exec(main)[1]);
  assert.ok(first <= 50, "a server that is up in 100 ms waited 400 ms to be seen");
  assert.equal(last, 400, "a slow start does not hammer the socket more than it used to");
  const wait = cut("async function waitForServer()", "\n}\n");
  assert.match(wait, /let knock = FIRST_KNOCK_MS, waited = 0; ; waited \+= knock, knock = Math\.min\(LAST_KNOCK_MS, knock \* 2\)/);
  assert.match(wait, /if \(serverBroke \|\| waited >= START_TIMEOUT\) return false;/);
  let slept = 0;
  const gaps = [];
  for (let knock = first, waited = 0; ; waited += knock, knock = Math.min(last, knock * 2)) {
    if (waited >= budget) { slept = waited; break; }
    gaps.push(knock);
  }
  assert.deepEqual(gaps.slice(0, 5), [first, first * 2, first * 4, first * 8, Math.min(last, first * 16)]);
  assert.ok(slept >= budget && slept < budget + last, "the timeout dialog still comes after the same twelve seconds");
});
