import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sleepVerdict, warmedActivityAt } from "../sleep.mjs";
import { wakesTheSeat } from "../engine/seat-memory.mjs";

const driver = readFileSync(new URL("../engine/driver.mjs", import.meta.url), "utf8");

const slice = (from, to) => {
  const start = driver.indexOf(from);
  assert.ok(start >= 0, `driver.mjs has no ${from}`);
  return driver.slice(start, driver.indexOf(to, start));
};

test("a warmed chat that nobody writes to goes back to sleep after the grace, not after the full idle time", () => {
  const afterMs = 30 * 60 * 1000;
  const graceMs = 3 * 60 * 1000;
  const now = 10_000_000;
  const lastActivity = warmedActivityAt(now, afterMs, graceMs);
  assert.equal(sleepVerdict({ now: now + graceMs - 1000, lastActivity, afterMs, sessionId: "s" }).sleep, false);
  assert.equal(sleepVerdict({ now: now + graceMs, lastActivity, afterMs, sessionId: "s" }).sleep, true);
  assert.equal(warmedActivityAt(now, 60_000, graceMs), now, "a grace longer than the idle time never backdates the clock");
});

test("warm wakes the chat only through its own door, with the short grace", () => {
  assert.equal(wakesTheSeat({ type: "warm" }), false, "the generic wake would arm the full idle time before warm gets its turn");
  assert.equal(wakesTheSeat({ type: "say", text: "oi" }), true);
  const handle = slice("function handleCommand(cmd, reply) {", "if (cmd.type === \"presence\")");
  assert.ok(handle.indexOf('if (cmd.type === "warm") return reply({ ok: true, woke: warmUp() });') < handle.indexOf("wakesTheSeat(cmd)"), "warm must answer before the generic wake runs");
  const warm = slice("function warmUp() {", "\n}\n");
  assert.match(warm, /if \(!sleeping \|\| leaving\) return false;/);
  assert.match(warm, /ensureAwake\(\{ graceMs: WARM_GRACE_MS \}\);/);
  const awake = slice("function ensureAwake({ graceMs = 0 } = {}) {", "\nconst MCP_TOOL_USES_KEPT");
  assert.match(awake, /const settle = \(\) => \(graceMs \? touchBriefly\(graceMs\) : touch\(\)\);/);
  assert.equal((awake.match(/settle\(\);/g) || []).length, 2, "both wake paths, with and without the sdk loaded, end on the same settle");
});

test("any message from the session counts as real activity, so a warmed chat that gets a message keeps the full idle time", () => {
  const consume = slice("async function runConsume(", "if (!hookFate(message).shown) continue;");
  assert.match(consume, /heardFromSession\(\);\n\s+touch\(\);/);
});
