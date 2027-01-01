import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CONTINUE_ENV, RESTART_RECOVERIES_MAX, continueWanted, cutWork, endsOnlyATaskNote, restartPlan, shelved } from "../engine/restart-continuation.mjs";

const HERE = dirname(dirname(fileURLToPath(import.meta.url)));
const driver = readFileSync(join(HERE, "engine/driver.mjs"), "utf8");
const lines = (...events) => events.map((event, at) => JSON.stringify({ seq: at + 1, ...event })).join("\n");
const say = (text) => ({ type: "user", subtype: "say", message: { role: "user", content: [{ type: "text", text }] }, uuid: `u-${text}` });
const result = { type: "result", subtype: "success", is_error: false };
const tasks = (...names) => ({ type: "system", subtype: "background_tasks_changed", tasks: names.map((description, at) => ({ task_id: `t${at}`, description })) });

test("a turn that never got its result was cut, and one that ended was not", () => {
  assert.deepEqual(cutWork(lines(say("fix the retry"), { type: "assistant", message: { content: [] } })).cut, true);
  assert.equal(cutWork(lines(say("fix the retry"), result)).cut, false);
  assert.equal(cutWork(lines(say("a"), result, { type: "driver", subtype: "dispatched", cid: "c1" })).cut, true, "a queued message that went out opens the turn again");
  assert.equal(cutWork(lines(say("a"), { type: "driver", subtype: "force_stopped" })).cut, false, "a turn the person stopped is not picked up");
  assert.equal(cutWork(lines(say("a"), { type: "driver", subtype: "question", id: "q" })).cut, false, "a chat waiting on the person's answer waits");
  assert.equal(cutWork(lines(say("a"), { type: "driver", subtype: "question", id: "q" }, { type: "driver", subtype: "question_answered", id: "q" })).cut, true);
  assert.equal(cutWork(lines({ ...say("answer"), consumed: true })).cut, false, "an answer another chat collected is not a turn");
  assert.equal(cutWork("not json\n").cut, false);
  const longTurn = lines({ type: "assistant", message: { content: [{ type: "tool_use", id: "t", name: "Bash", input: {} }] } }, { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t", content: "x".repeat(100) }] } });
  assert.equal(cutWork(`partial line from the middle of a long turn\n${longTurn}`).cut, true, "a turn whose first message fell out of the tail is still seen as open");
});

test("a chat that ended its turn waiting on background work learns that the work stopped", () => {
  const waiting = cutWork(lines(say("run the suite in the background"), tasks("npm test", "review subagent"), result));
  assert.deepEqual(waiting, { cut: false, waiting: ["npm test", "review subagent"], asking: false });
  assert.deepEqual(cutWork(lines(say("a"), tasks("npm test"), result, tasks())).waiting, [], "work that finished before the restart is not mentioned");
  assert.deepEqual(cutWork(lines(say("a"), { type: "system", subtype: "background_tasks_changed", tasks: [{ task_id: "x", ambient: true }] }, result)).waiting, []);
});

test("the plan picks the turn up at most three times in a row, and never for a chat the person shelved", () => {
  const cut = { cut: true, waiting: [], asking: false };
  const base = { work: cut, resumed: true, wanted: true, shelvedNow: false, tries: 0 };
  const first = restartPlan(base);
  assert.deepEqual([first.act, first.reason, first.tries], ["continue", "cut", 1]);
  assert.match(first.text, /turn was cut off/);
  assert.equal(restartPlan({ ...base, tries: RESTART_RECOVERIES_MAX }).act, "give-up");
  assert.equal(restartPlan({ ...base, resumed: false }).act, "none", "a brand new chat has nothing to pick up");
  assert.equal(restartPlan({ ...base, wanted: false }).act, "none", "the setting is off");
  assert.equal(restartPlan({ ...base, shelvedNow: true }).act, "none");
  assert.equal(restartPlan({ ...base, resumeAtLimitReset: true }).act, "none", "the turn already runs again at the limit reset");
  assert.equal(restartPlan({ ...base, work: { cut: false, waiting: [], asking: false } }).act, "none");
  const waiting = restartPlan({ ...base, work: { cut: false, waiting: ["npm test"], asking: false } });
  assert.equal(waiting.reason, "waiting");
  assert.match(waiting.text, /that work stopped: npm test/);
  assert.equal(continueWanted({}), true);
  assert.equal(continueWanted({ [CONTINUE_ENV]: "0" }), false);
  const now = Date.now();
  assert.equal(shelved({ a: { settledAt: now } }, "a", now), true);
  assert.equal(shelved({ a: { snoozeUntil: now + 1000 } }, "a", now), true);
  assert.equal(shelved({ a: { snoozeUntil: now - 1000 } }, "a", now), false);
  assert.equal(shelved(undefined, "a", now), false);
});

test("the driver reads its own history before it says it started, and picks the turn up before it reads the session", () => {
  const born = driver.indexOf("const workAtBirth = cutWork(await tailOfFile(eventsFile));");
  const started = driver.indexOf('emit({ type: "driver", subtype: "started"');
  const picked = driver.indexOf("await continueAfterRestart()");
  const consumed = driver.lastIndexOf("if (!bornAsleep) await runConsume();");
  assert.ok(born > 0 && born < started, "the tail is read before the started note is written");
  assert.ok(picked > 0 && picked < consumed);
  assert.match(driver, /persistSession\(\{ restart_recoveries: 0 \}\)/, "a turn that ends resets the count");
  assert.match(driver, /resumeAtLimitReset: logins\.resumeAt > 0/, "a chat that waits for the limit reset is left to it");
});

test("the note about a task the restart stopped does not end the turn that goes on", () => {
  const note = { type: "result", subtype: "success", is_error: false, num_turns: 0, result: "", origin: { kind: "task-notification" } };
  assert.equal(endsOnlyATaskNote(note), true);
  assert.equal(endsOnlyATaskNote({ ...note, num_turns: 3 }), false, "a turn the agent took because of a task ends like any other");
  assert.equal(endsOnlyATaskNote({ ...note, origin: undefined }), false);
  assert.equal(endsOnlyATaskNote({ type: "assistant", origin: note.origin }), false);
  const consume = driver.slice(driver.indexOf("async function runConsume"), driver.indexOf("let startedOver"));
  const skipped = consume.indexOf("if (gate.busy && endsOnlyATaskNote(message)) continue;");
  assert.ok(skipped > 0 && skipped < consume.indexOf("await theTurnEnded(message)") && skipped < consume.indexOf("restart_recoveries: 0"));
});

test("a chat says it is working in a turn it opened by itself, so a pane that connects shows it", () => {
  assert.match(driver, /working: gate\.busy \|\| turnRuns, asleep/);
  assert.match(driver, /turnRuns = !idleCompactTurn;/);
  assert.match(driver, /if \(message\.type === "result"\) turnRuns = false;/);
  const open = driver.slice(driver.indexOf("function openSession("), driver.indexOf("generation += 1;", driver.indexOf("function openSession(")));
  assert.match(open, /turnRuns = false;/, "a session that opens again starts with no turn");
});

test("a new message from the person starts the recovery count over", () => {
  const wrapper = driver.slice(driver.indexOf("function handleFreshRequest(cmd, reply) {"), driver.indexOf("const server = createSeatServer"));
  assert.match(wrapper, /cmd\.type === "say" && !cmd\.from && sessionStore\.meta\.restart_recoveries\) persistSession\(\{ restart_recoveries: 0 \}\)/);
  assert.match(driver, /createSeatServer\(\{[^}]*handleCommand: handleFreshRequest/);
});
