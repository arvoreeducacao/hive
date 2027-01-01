import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const APP = fileURLToPath(new URL("..", import.meta.url));
const server = readFileSync(join(APP, "server.mjs"), "utf8");
const main = readFileSync(join(APP, "main.js"), "utf8");

function cut(text, from, to, what) {
  const a = text.indexOf(from);
  const b = text.indexOf(to, a + 1);
  assert.ok(a >= 0 && b > a, `could not cut ${from} … ${to} out of ${what}`);
  return text.slice(a, b);
}

test("github is asked whether it can act, not whether every account it remembers is healthy", () => {
  const look = cut(server, "async function machineLook", "let onboardingCache", "server.mjs");
  assert.match(look, /shr\("gh", \["api", "user", "--jq", "\.login"\]/,
    "gh auth status fails on a stale account even when the live credential works");
  assert.doesNotMatch(look, /shr\("gh", \["auth", "status"\]/);
});

test("the app hands its server the github token the terminal has, the way it hands over PATH", () => {
  assert.match(main, /async function loginShellGithubToken/);
  assert.match(main, /printf %s "\$\{GH_TOKEN:-\$GITHUB_TOKEN\}"/);
  assert.match(main, /githubToken && !inherited \? \{ GH_TOKEN: githubToken \} : \{\}/,
    "a token already in the app's environment has to win over the one read from the shell");
  const env = cut(main, "function serverEnv", "function onPath", "main.js");
  assert.match(env, /process\.env\.GH_TOKEN \|\| process\.env\.GITHUB_TOKEN/);
});
