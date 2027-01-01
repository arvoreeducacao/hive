import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findChat, foldClosedChats, foldFile, foldedPath, statChat, tailOfChat, transcriptsIn, unfoldFile } from "../lib/chat-fold.mjs";
import { diariesToPrune, readDiaries } from "../lib/diary-prune.mjs";
import { scanTranscripts } from "../lib/archive-scan.mjs";
import { extract } from "../usage/extract-metrics.mjs";

const DAY = 24 * 60 * 60 * 1000;
const CLOSED = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const OPEN = "11111111-2222-3333-4444-555555555555";
const image = "iVBORw0KGgo".repeat(3000);

const talk = (at = Date.now() - 5 * DAY) => `${[
  { type: "user", cwd: "/Users/me/hub", promptSource: "typed", entrypoint: "cli", timestamp: new Date(at).toISOString(), message: { role: "user", content: `olha isso, ${image}` } },
  { type: "assistant", timestamp: new Date(at + 1000).toISOString(), message: { id: "m1", role: "assistant", model: "claude-opus-5-6", content: [{ type: "text", text: "pronto, não quebrou" }], usage: { input_tokens: 10, output_tokens: 5 } } },
  { type: "last-prompt", lastPrompt: "conserta o histórico" }
].map((one) => JSON.stringify(one)).join("\n")}\n`;

function machine() {
  const home = mkdtempSync(join(tmpdir(), "fold-"));
  const eventsDir = join(home, "events");
  const projectsDir = join(home, "projects");
  mkdirSync(eventsDir);
  mkdirSync(join(projectsDir, "-Users-me-hub"), { recursive: true });
  const put = (path, text, days) => {
    writeFileSync(path, text, { mode: 0o600 });
    const at = (Date.now() - days * DAY) / 1000;
    utimesSync(path, at, at);
    return path;
  };
  return {
    eventsDir, projectsDir,
    diary: (name, days, text = talk()) => put(join(eventsDir, `${name}.ndjson`), text, days),
    transcript: (id, days, text = talk()) => put(join(projectsDir, "-Users-me-hub", `${id}.jsonl`), text, days)
  };
}

test("a file folds smaller, comes back byte for byte, and keeps its date and who can read it", async () => {
  const m = machine();
  const path = m.transcript(CLOSED, 5);
  const before = readFileSync(path);
  const was = statSync(path);
  assert.ok(await foldFile(path) > 0);
  assert.equal(existsSync(path), false);
  const folded = statSync(foldedPath(path));
  assert.ok(folded.size < was.size / 5);
  assert.ok(Math.abs(folded.mtimeMs - was.mtimeMs) < 2);
  if (process.platform !== "win32") assert.equal(folded.mode & 0o777, 0o600);
  assert.equal((await statChat(foldedPath(path))).size, was.size, "a folded file still says how big it is open");
  assert.equal(await unfoldFile(path), true);
  assert.deepEqual(readFileSync(path), before);
  assert.deepEqual(readdirSync(join(m.projectsDir, "-Users-me-hub")), [`${CLOSED}.jsonl`]);
  assert.ok(Date.now() - statSync(path).mtimeMs < DAY, "a chat brought back is not old to whoever clears by age");
});

test("a chat listed before it folds, or before it unfolds, is still found where it went", async () => {
  const m = machine();
  const path = m.transcript(CLOSED, 5);
  const was = statSync(path);
  await foldFile(path);
  const folded = await findChat(path);
  assert.equal(folded.path, foldedPath(path));
  assert.equal(folded.held.size, was.size);
  await unfoldFile(path);
  const open = await findChat(foldedPath(path));
  assert.equal(open.path, path);
  assert.equal(open.held.size, was.size);
  assert.equal(await findChat(join(m.projectsDir, "gone.jsonl")), null);
});

test("a file written while it folds stays as it is", async () => {
  const m = machine();
  const path = m.transcript(CLOSED, 5);
  const folding = foldFile(path, { untouchedSince: Date.now() - 2 * DAY });
  appendFileSync(path, `{"type":"user"}\n`);
  await folding;
  assert.equal(existsSync(path), true);
  assert.ok(readFileSync(path, "utf8").endsWith(`{"type":"user"}\n`));
  assert.deepEqual(readdirSync(join(m.projectsDir, "-Users-me-hub")), [`${CLOSED}.jsonl`]);
});

test("bringing a chat back while it folds waits for the fold and finds the whole chat", async () => {
  const m = machine();
  const path = m.transcript(CLOSED, 5);
  const before = readFileSync(path);
  const [, back] = await Promise.all([foldFile(path), unfoldFile(path, { comingBack: true })]);
  assert.equal(back, true);
  assert.deepEqual(readFileSync(path), before);
});

test("only closed chats quiet for two days fold, and a session an open chat holds is left alone", async () => {
  const m = machine();
  const old = m.transcript(CLOSED, 5);
  const held = m.transcript(OPEN, 5);
  const oldDiary = m.diary("closed-old", 5);
  const freshDiary = m.diary("closed-today", 0.5);
  const openDiary = m.diary("open-now", 5);
  const said = await foldClosedChats({
    eventsDir: m.eventsDir, projectsDir: m.projectsDir, openIds: new Set([OPEN]),
    closed: new Map([["closed-old", CLOSED], ["closed-today", ""], ["an-older-name", OPEN]])
  });
  assert.equal(said.folded, 2);
  assert.ok(said.freed > 0);
  assert.equal(existsSync(foldedPath(old)), true);
  assert.equal(existsSync(foldedPath(oldDiary)), true);
  for (const path of [held, freshDiary, openDiary]) assert.equal(existsSync(path), true, path);
});

test("with the copy on github on, the conversations are not folded, only the screens", async () => {
  const m = machine();
  const path = m.transcript(CLOSED, 5);
  const diary = m.diary("closed-old", 5);
  await foldClosedChats({ eventsDir: m.eventsDir, projectsDir: m.projectsDir, openIds: new Set(), closed: new Map([["closed-old", CLOSED]]), transcripts: false });
  assert.equal(existsSync(path), true);
  assert.equal(existsSync(foldedPath(diary)), true);
});

test("a folded conversation is let go after ninety quiet days", async () => {
  const m = machine();
  const path = m.transcript(CLOSED, 91);
  const all = { eventsDir: m.eventsDir, projectsDir: m.projectsDir, openIds: new Set(), closed: new Map([["closed-old", CLOSED]]) };
  assert.equal((await foldClosedChats({ ...all, keptDays: 120 })).expired, 0);
  assert.equal(existsSync(foldedPath(path)), true);
  assert.equal((await foldClosedChats(all)).expired, 1);
  assert.equal(existsSync(foldedPath(path)), false);
});

test("the screen of a closed chat goes when its conversation is folded on this machine, folded or not itself", async () => {
  const m = machine();
  await foldFile(m.diary("closed-old", 9));
  m.diary("closed-plain", 9);
  const diaries = await readDiaries(m.eventsDir);
  assert.deepEqual(diaries.map((one) => one.name).sort(), ["closed-old", "closed-plain"]);
  const asked = { diaries, open: new Set(), metaOf: () => ({ session_id: CLOSED }), synced: new Set(), days: 7, now: Date.now() };
  assert.deepEqual(diariesToPrune(asked), []);
  assert.equal(diariesToPrune({ ...asked, here: new Set([CLOSED]) }).length, 2);
});

test("a folded chat keeps its row in the past sessions, with or without the index", async () => {
  const m = machine();
  const path = m.transcript(CLOSED, 5);
  const before = await scanTranscripts({ projectsDir: m.projectsDir });
  await foldFile(path);
  const known = await scanTranscripts({ projectsDir: m.projectsDir, known: before.index });
  assert.equal(known.read, 0);
  assert.deepEqual(known.rows, before.rows);
  const fresh = await scanTranscripts({ projectsDir: m.projectsDir });
  assert.equal(fresh.read, 1);
  assert.deepEqual(fresh.rows, before.rows);
});

test("the usage counts a folded chat the same as before", async () => {
  const m = machine();
  const path = m.transcript(CLOSED, 5);
  const before = await extract({ root: m.projectsDir });
  await foldFile(path);
  const after = await extract({ root: m.projectsDir });
  assert.equal(before.totals.sessions_with_activity, 1);
  assert.deepEqual(after.totals, before.totals);
});

test("the last words of a folded chat read the same as those of a plain one", async () => {
  const m = machine();
  const path = m.transcript(CLOSED, 5);
  const plain = await tailOfChat(path, 500);
  assert.ok(plain.includes("não quebrou"));
  await foldFile(path);
  assert.equal(await tailOfChat(foldedPath(path), 500), plain);
  assert.deepEqual((await transcriptsIn(m.projectsDir)).map(({ id, folded }) => ({ id, folded })), [{ id: CLOSED, folded: true }]);
});
