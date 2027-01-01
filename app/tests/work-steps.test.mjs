import { test } from "node:test";
import assert from "node:assert/strict";
import { workSteps } from "../src/app/work-steps.js";

const say = (text, vars = {}) => text.replace(/\{(\w+)\}/g, (_, name) => vars[name]);

const look = (more = {}) => ({ say, busy: false, waiting: false, since: 0, thinking: "", steers: new Set(), unreadSteers: new Set(), autoSteers: new Map(), unfolded: { has: () => true, size: 0 }, expanded: new Set(), users: new Set(), turnFiles: null, status: [], ...more });

const ask = (key, at) => ({ kind: "bubble", key, at, text: key, dataset: {} });

const said = (key, at, more = {}) => ({ kind: "said", key, at, parts: [`<p>${key}</p>`, "<p>and the rest</p>"], streaming: false, ...more });

const run = (key, at, more = {}) => ({ kind: "tool", key, at, face: "run", tool: "Bash", cmd: `cat ${key}`, arg: `cat ${key}`, stat: "ok", running: false, keep: false, shots: [], why: "", ...more });

const told = (rows) => rows.map((row) => (row.kind === "step" ? row.parts[0] : row.kind === "work-toggle" ? row.summary : row.kind === "step-shots" ? `${row.shots.length} pictures` : row.kind === "work-live" ? `now: ${row.label}` : row.key));

test("each note names a step, and what was done after it stays under it", () => {
  const rows = workSteps([ask("a", 1), said("looking", 2), run("r1", 3), run("r2", 4), said("fixing", 5), run("r3", 6), run("r4", 7), said("answer", 8)], look());
  assert.deepEqual(told(rows), ["a", "<p>looking</p>", "Ran 2 commands", "<p>fixing</p>", "Ran 2 commands"]);
});

test("a note the chat replaced goes back to the moment it was said", () => {
  const was = [{ key: "n1", at: 2, parts: ["<p>looking</p>"] }, { key: "n2", at: 5, parts: ["<p>fixing</p>"] }];
  const rows = workSteps([ask("a", 1), run("r1", 3), run("r2", 4), run("r3", 6), run("r4", 7), said("answer", 8, { was })], look());
  assert.deepEqual(told(rows), ["a", "<p>looking</p>", "Ran 2 commands", "<p>fixing</p>", "Ran 2 commands"]);
});

test("two notes with nothing done between them are one step, the last one", () => {
  const rows = workSteps([ask("a", 1), said("one", 2), said("two", 3), run("r1", 4), run("r2", 5), said("answer", 6)], look());
  assert.deepEqual(told(rows), ["a", "<p>two</p>", "Ran 2 commands"]);
});

test("pictures of a step are seen together, not one long line for each file", () => {
  const shot = (n) => ({ keep: true, shots: [{ src: `/${n}.png`, alt: "", path: `/${n}.png` }] });
  const rows = workSteps([ask("a", 1), said("photos", 2), run("r1", 3, shot(1)), run("r2", 4, shot(2)), said("answer", 5)], look());
  assert.deepEqual(told(rows), ["a", "<p>photos</p>", "Ran 2 commands", "2 pictures"]);
});

test("while it works, the last line says in plain words what is running", () => {
  const rows = workSteps([ask("a", 1), said("checking", 2), run("r1", 3, { running: true, stat: "", why: "Wait for the tests" })], look({ busy: true, since: 1 }));
  assert.deepEqual(told(rows), ["a", "<p>checking</p>", "now: Wait for the tests"]);
});

test("the work of another chat keeps its last answer", () => {
  const rows = workSteps([ask("a", 1), said("looking", 2), run("r1", 3), run("r2", 4), said("answer", 5)], look(), true);
  assert.equal(told(rows).at(-1), "<p>answer</p>");
});

test("a step keeps every paragraph of its note", () => {
  const step = workSteps([ask("a", 1), said("looking", 2), run("r1", 3), said("answer", 4)], look()).find((row) => row.kind === "step");
  assert.deepEqual(step.parts, ["<p>looking</p>", "<p>and the rest</p>"]);
});

test("what was sent stays in the conversation, and every note stays in the work, the last one too", () => {
  const aside = (key, at) => said(key, at, { aside: true });
  const blocks = [ask("a", 1), aside("looking", 2), aside("found it", 3), run("r1", 4), run("r2", 5), said("live", 6, { told: 1 }), aside("nothing left", 7)];
  assert.deepEqual(told(workSteps(blocks, look())), ["a", "<p>looking</p>", "<p>found it</p>", "Ran 2 commands", "<p>nothing left</p>"]);
  assert.ok(told(workSteps(blocks, look(), true)).includes("<p>live</p>"), "the work of another chat shows what it sent");
});
