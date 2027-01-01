import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { hasRoom, noteBack, noteSpent, readLedger } from "../../server/engine/accounts.mjs";
import { LOGIN_MARK_REST_MS, createLoginMarkCheck } from "../lib/login-marks.mjs";

const server = readFileSync(fileURLToPath(new URL("../server.mjs", import.meta.url)), "utf8");
const SIGNED_OUT = { until: 0, why: "login", says: "Not logged in · Please run /login" };

function machine(signedIn) {
  const base = mkdtempSync(join(tmpdir(), "hive-login-marks-"));
  const asked = [];
  const marks = createLoginMarkCheck({
    readLedger: () => readLedger(base),
    noteBack: (name, writtenAt) => noteBack(base, name, "claude", { writtenAt }),
    signedIn: async (name) => { asked.push(name); return signedIn(name, base); },
  });
  return { base, asked, marks };
}

const longAgo = () => Date.now() - LOGIN_MARK_REST_MS - 1000;

test("a login marked signed out that is signed in gets its room back without anybody using it", async () => {
  const m = machine((name) => name === "work");
  await noteSpent(m.base, "work", { ...SIGNED_OUT, now: longAgo() });
  await noteSpent(m.base, "gone", { ...SIGNED_OUT, now: longAgo() });
  assert.equal(hasRoom(await readLedger(m.base), "work"), false);
  assert.deepEqual(await m.marks.tick(), ["work"]);
  const ledger = await readLedger(m.base);
  assert.equal(hasRoom(ledger, "work"), true);
  assert.equal(ledger.gone.why, "login", "a login that is really signed out stays marked");
});

test("a mark still fresh and a login out of room are not asked about", async () => {
  const m = machine(() => true);
  await noteSpent(m.base, "fresh", SIGNED_OUT);
  await noteSpent(m.base, "spent", { until: Date.now() + 3600000, why: "spent", now: longAgo() });
  assert.deepEqual(await m.marks.tick(), []);
  assert.deepEqual(m.asked, []);
  assert.deepEqual(Object.keys(await readLedger(m.base)).sort(), ["fresh", "spent"]);
});

test("a login refused again while it was being asked keeps the new mark", async () => {
  const m = machine(async (name, base) => { await noteSpent(base, name, { until: Date.now() + 3600000, why: "spent" }); return true; });
  await noteSpent(m.base, "work", { ...SIGNED_OUT, now: longAgo() });
  assert.deepEqual(await m.marks.tick(), []);
  assert.equal((await readLedger(m.base)).work.why, "spent");
});

test("a login that cannot be asked stays marked and does not hold the others back", async () => {
  const m = machine((name) => { if (name === "broken") throw new Error("no answer"); return true; });
  await noteSpent(m.base, "broken", { ...SIGNED_OUT, now: longAgo() });
  await noteSpent(m.base, "work", { ...SIGNED_OUT, now: longAgo() });
  assert.deepEqual(await m.marks.tick(), ["work"]);
  assert.deepEqual(Object.keys(await readLedger(m.base)), ["broken"]);
});

test("the server asks on its own clock, not when a screen is open", () => {
  assert.match(server, /setInterval\(\(\) => \{ loginMarks\.tick\(\)\.catch\(\(\) => \{\}\); \}, LOGIN_MARK_TICK_MS\)/);
});
