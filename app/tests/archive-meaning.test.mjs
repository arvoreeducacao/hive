import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CHATS_SENT, TITLE_CAP, closestOf, createMeaningSearch, isAnonymous, titlesToSend } from "../lib/archive-meaning.mjs";
import { scanTranscripts } from "../lib/archive-scan.mjs";
import { hiveSessionRow } from "../lib/own-history.mjs";
import { peerSayText } from "../../server/engine/protocol.mjs";

const chat = (id, title, more = {}) => ({ id, where: "local", at: 1, cwd: "/home/ana/secret-folder", title, custom: title, prompt: "", seat: `seat-${id}`, ...more });
const sent = (sessions) => titlesToSend(sessions).map((one) => one.title);

function search(sessions, answer, { on = true, key = "a-key" } = {}) {
  const calls = [];
  const closest = createMeaningSearch({ sessions: async () => sessions, on: async () => on, key: () => key, ask: async (asked) => { calls.push(asked); return answer(asked); } });
  return { calls, closest };
}

const pick = (value, others = {}) => () => ({ answers: [{ type: "choice", name: "wantedChat", choice: value, probabilities: [{ value, probability: 0.8 }, ...Object.entries(others).map(([name, probability]) => ({ value: name, probability }))] }] });

test("with routing off or no key nothing leaves the machine", async () => {
  for (const how of [{ on: false }, { key: "" }]) {
    const { calls, closest } = search([chat("a", "Login slow")], pick("c0"), how);
    assert.deepEqual(await closest("cannot sign in"), { off: true, found: [] });
    assert.equal(calls.length, 0);
  }
});

test("only the title of a chat goes out, never its prompt, its folder, its name or what was said", async () => {
  const { calls, closest } = search([chat("a", "Login slow", { prompt: "The page takes long", was: ["An old title"], says: ["a body"] })], pick("c0"));
  await closest("cannot sign in");
  const out = JSON.stringify(calls[0].questions) + calls[0].input;
  assert.doesNotMatch(out, /The page takes|secret-folder|seat-a|An old title|a body|local\/a/);
  assert.deepEqual(calls[0].questions[0].choices, [{ value: "c0", description: "Login slow" }, { value: "none", description: "None of these chats" }]);
  assert.equal(calls[0].input, "cannot sign in");
  assert.deepEqual(calls[0].options, { gateway: { zeroDataRetention: true } });
});

test("a chat with no title goes by the start of its message, and one named only by its folder stays home", () => {
  const long = `The page ${"very ".repeat(60)}`;
  const [title] = sent([chat("a", "", { custom: "", prompt: long })]);
  assert.ok(long.startsWith(title) && title.length <= TITLE_CAP);
  assert.deepEqual(sent([chat("b", "secret-folder", { custom: "" })]), []);
});

test("the latest chats go, up to the ceiling, and the same words go once", () => {
  const many = Array.from({ length: CHATS_SENT + 50 }, (_, n) => chat(`n${n}`, `Chat number ${n}`, { at: n }));
  const titles = sent(many);
  assert.equal(titles.length, CHATS_SENT);
  assert.equal(titles[0], `Chat number ${CHATS_SENT + 49}`);
  assert.ok(!titles.includes("Chat number 0"));
  assert.ok(CHATS_SENT + 1 <= 255, "the decision model takes at most 255 choices");
  assert.deepEqual(sent([chat("a", "Fix the login"), chat("b", "fix the login!")]), ["Fix the login"]);
});

test("an anonymous chat never goes, open or closed", async () => {
  assert.deepEqual(sent([chat("a", "A secret", { seat: "anon-ab12cd" }), chat("b", "Another secret", { seat: "", cwd: join(tmpdir(), "hive-anon-q1w2e3") }), chat("c", "One more", { anon: true }), chat("d", "Login slow")]), ["Login slow"]);
  assert.equal(isAnonymous(chat("e", "Anonymous reading", { seat: "anonymous-reading" })), false);
  const projects = mkdtempSync(join(tmpdir(), "hive-meaning-"));
  const lines = [`{"type":"user","cwd":"/private/var/folders/x/T/hive-anon-q1w2e3","entrypoint":"cli","timestamp":"2027-01-10T10:00:00Z"}`, `{"type":"last-prompt","lastPrompt":"a secret"}`].join("\n");
  for (const folder of ["-private-var-folders-x-T-hive-anon-q1w2e3", "-home-ana-tmp-hive-anon-q1w2e3"]) {
    mkdirSync(join(projects, folder));
    writeFileSync(join(projects, folder, `${folder.length}f1c9a2e-1111-4222-8333-444455556666.jsonl`), lines);
  }
  const { rows } = await scanTranscripts({ projectsDir: projects });
  assert.deepEqual(sent(rows), [], "the transcript of an open anonymous chat reached the list that goes out");
});

test("a chat named by the message of someone else never goes", () => {
  const note = peerSayText("ana/report", "Our numbers for the board");
  assert.deepEqual(sent([chat("a", note, { custom: "" }), chat("b", "Our numbers", { custom: "", theirs: true })]), []);
  const said = (text) => JSON.stringify({ type: "user", message: { content: text } });
  const row = (meta, first) => hiveSessionRow("report", { agent: "codex", session_id: "abcdefgh1234", cwd: "/home/ana/school", ...meta }, 1800000000, said(first), "local");
  assert.deepEqual(sent([row({}, note)]), []);
  assert.deepEqual(sent([row({ title: "Board report" }, note)]), ["Board report"]);
  assert.deepEqual(sent([row({}, peerSayText("crm", "The filter takes two schools"))]), ["The filter takes two schools"]);
});

test("the closest chat comes first, and what barely fits stays out", async () => {
  const { closest } = search([chat("a", "Login slow", { at: 3 }), chat("b", "Fair invitation", { at: 2 }), chat("c", "Sign in with a code", { at: 1 })], pick("c2", { c0: 0.16, c1: 0.001, none: 0.049 }));
  assert.deepEqual((await closest("cannot sign in")).found, [{ key: "local/c", fit: 1 }, { key: "local/a", fit: 0.2 }]);
});

test("when the model says none of them, none of them shows", () => {
  assert.deepEqual(closestOf([{ key: "local/a" }], { probabilities: [{ value: "c0", probability: 0.03 }, { value: "none", probability: 0.97 }] }), []);
});

test("a model that does not answer leaves the word search alone, and is asked again next time", async () => {
  const { calls, closest } = search([chat("a", "Login slow")], () => ({ error: "timeout" }));
  assert.deepEqual(await closest("cannot sign in"), { failed: true, found: [] });
  await closest("cannot sign in");
  assert.equal(calls.length, 2);
});

test("the same search is paid for once", async () => {
  const { calls, closest } = search([chat("a", "Login slow")], pick("c0"));
  await closest("cannot sign in");
  assert.deepEqual((await closest(" cannot  sign in ")).found.map((one) => one.key), ["local/a"]);
  assert.equal(calls.length, 1);
});

test("a chat that gets another title is asked about again", async () => {
  const chats = [chat("a", "Login slow"), chat("b", "Draft")];
  const { calls, closest } = search(chats, pick("c0"));
  await closest("cannot sign in");
  chats[1].title = "Password never arrives";
  await closest("cannot sign in");
  assert.equal(calls.length, 2);
});
