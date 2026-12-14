import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const bundle = readFileSync(fileURLToPath(new URL("../assets/ghostty/ghostty.mjs", import.meta.url)), "utf8");
const script = readFileSync(fileURLToPath(new URL("../scripts/rebuild-ghostty.mjs", import.meta.url)), "utf8");

function pick(name) {
  const at = bundle.indexOf(`function ${name}(`);
  assert.ok(at >= 0, `${name} is in the bundle`);
  const end = bundle.indexOf("\n}\n", at);
  return bundle.slice(at, end + 2);
}

function load(platform) {
  const body = `const navigator = { platform: ${JSON.stringify(platform)} };\nfunction isMacPlatform(p) { return /mac/i.test(p); }\n${pick("linkGestureHeld")}\n${pick("ghosttyConsumedMods")}\nreturn { linkGestureHeld, ghosttyConsumedMods };`;
  return new Function(body)();
}

const key = (over) => ({ key: "b", shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...over });

test("a link in the terminal opens only with ⌘ on the Mac and Ctrl elsewhere, not with a plain click", () => {
  const mac = load("MacIntel");
  assert.equal(mac.linkGestureHeld(key({})), false);
  assert.equal(mac.linkGestureHeld(key({ metaKey: true })), true);
  assert.equal(mac.linkGestureHeld(key({ metaKey: true, ctrlKey: true })), false);
  const linux = load("Linux x86_64");
  assert.equal(linux.linkGestureHeld(key({ ctrlKey: true })), true);
  assert.equal(linux.linkGestureHeld(key({ metaKey: true })), false);
});

test("⌥ with a letter stays a modifier on the Mac, so ⌥B and ⌥F still jump a word in the shell", () => {
  const mac = load("MacIntel");
  assert.equal(mac.ghosttyConsumedMods(key({ key: "∫", altKey: true }), "MacIntel"), 0);
  assert.equal(mac.ghosttyConsumedMods(key({ key: "B", shiftKey: true }), "MacIntel"), 1, "shift still makes the capital letter");
});

test("the regeneration script carries the same two choices, so a new bundle keeps them", () => {
  assert.match(script, /HIVE_GESTURES/);
  assert.match(script, /linkGestureHeld\(event\)/);
  assert.match(script, /if \(event\.altKey\)\\n    return 0;/);
});
