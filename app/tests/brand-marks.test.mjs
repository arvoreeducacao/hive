import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PROVIDERS } from "../../server/engine/providers.mjs";

const page = readFileSync(new URL("../app.html", import.meta.url), "utf8");

const symbol = (id) => page.match(new RegExp(`<symbol id="i-${id}" [^>]*>(.*?)</symbol>`))?.[1] || "";

test("every provider has its own filled mark on the page", () => {
  const drawn = Object.keys(PROVIDERS).map((id) => [id, symbol(id)]);
  for (const [id, body] of drawn) assert.match(body, /fill="currentColor"/, id);
  assert.equal(new Set(drawn.map(([, body]) => body)).size, drawn.length);
});

test("Slack keeps its four colors", () => {
  assert.equal(new Set(symbol("slack").match(/#[0-9a-f]{6}/g)).size, 4);
});
