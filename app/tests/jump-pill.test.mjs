import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sheet = readFileSync(new URL("../assets/timeline.css", import.meta.url), "utf8");
const rule = (selector) => sheet.split("\n").find((line) => line.startsWith(`${selector} {`)) || "";

test("the way to the end stays on one line in a narrow chat, and only the summary gives in", () => {
  const pill = rule(".sv .sv-jump[data-tl]");
  assert.match(pill, /white-space: nowrap/);
  assert.match(pill, /width: max-content/);
  assert.match(pill, /max-width: calc\(100% - 32px\)/);
  assert.match(rule(".sv .sv-jump .tl-jsum"), /text-overflow: ellipsis/);
  assert.match(rule(".sv .sv-jump[data-tl] > :not(.tl-jsum)"), /flex: none/);
});
