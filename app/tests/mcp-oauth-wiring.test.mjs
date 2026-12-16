import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const server = readFileSync(join(HERE, "server.mjs"), "utf8");

const bindingOf = (name) => [
  new RegExp(`\\b(?:const|let|var|function|class)\\s+${name}\\b`),
  new RegExp(`\\bimport\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from\\b`),
  new RegExp(`\\bfunction\\s*[\\w$]*\\s*\\([^)]*\\b${name}\\b[^)]*\\)`),
  new RegExp(`\\([^()]*\\b${name}\\b[^()]*\\)\\s*=>`)
].some((form) => form.test(server));

test("the antigravity mcp login is handed only names the server has", () => {
  const call = server.match(/runRemoteMcpOAuthLogin\(\{([^}]*)\}\)/);
  assert.ok(call, "the server starts the antigravity mcp login");
  const named = [...call[1].matchAll(/\b[A-Za-z_$][\w$]*\s*:\s*([A-Za-z_$][\w$]*)\b/g)].map((one) => one[1]);
  assert.ok(named.length > 0);
  for (const name of named) assert.ok(bindingOf(name), `${name} is not defined in the server`);
});
