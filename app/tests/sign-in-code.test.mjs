import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const require = createRequire(import.meta.url);
const { signInCodeFrom } = require("../main/sign-in-code.js");
const main = readFileSync(join(HERE, "main.js"), "utf8");
const providers = readFileSync(join(HERE, "src/app/providers.js"), "utf8");

const GOOGLE_CODE = `4/0Afake-${"x".repeat(40)}_test`;

test("a google sign-in code on the clipboard comes back as it is, without the spaces around it", () => {
  assert.equal(signInCodeFrom(GOOGLE_CODE), GOOGLE_CODE);
  assert.equal(signInCodeFrom(`  ${GOOGLE_CODE}\n`), GOOGLE_CODE);
});

test("anything else on the clipboard never leaves the main process", () => {
  for (const other of ["", "hello", "sk-ant-api03-abc", "https://accounts.google.com/o/oauth2/auth?x=1", `${GOOGLE_CODE} and more`, `${GOOGLE_CODE}\nsecond line`, "4/short", null, undefined]) {
    assert.equal(signInCodeFrom(other), "", String(other));
  }
});

test("only the hive window may read the sign-in code", () => {
  const at = main.indexOf('ipcMain.handle("hive:sign-in-code"');
  assert.ok(at > 0);
  const body = main.slice(at, main.indexOf("});", at));
  assert.match(body, /if \(!fromMainWindow\(event\)\) return \{ code: "" \}/);
  assert.match(body, /signInCodeFrom\(clipboard\.readText\(\)\)/);
  assert.ok(main.indexOf("const fromMainWindow") < at, "the guard has to exist before the handler uses it");
});

test("coming back to the window pastes the code into the open sign-in once, then presses enter", () => {
  assert.match(providers, /window\.addEventListener\("focus", \(\) => \{ pasteSignInCode\(\); \}\)/);
  const body = providers.slice(providers.indexOf("async function pasteSignInCode"), providers.indexOf("function closeLogin"));
  assert.match(body, /login\.done/);
  assert.match(body, /code === login\.pastedCode/);
  assert.match(body, /code === login\.staleCode/, "a code already on the clipboard when the sign-in opened belongs to an older login");
  assert.match(body, /login\.staleCode === null/, "nothing is pasted before the clipboard at sign-in time is known");
  assert.match(providers, /login\.staleCode = held\?\.code \|\| ""/);
  assert.match(body, /ws\.send\(code\)/);
  assert.match(body, /ws\.send\("\\r"\)/);
});
