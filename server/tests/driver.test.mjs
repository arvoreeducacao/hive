import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseCommand, answerInput, endedOnApiError, eventLine, lastSeq, compactLine, noConversationToResume, sayEvent, sayGate, staleInterrupt, weaveImageMarks, inlineImageMarks, missionImagesFile, birthBudget, BIRTHS_MAX } from "../engine/protocol.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

test("parseCommand accepts a typed object and refuses everything else", () => {
  assert.deepEqual(parseCommand('{"type":"say","text":"hi"}'), { type: "say", text: "hi" });
  assert.equal(parseCommand("not json"), null);
  assert.equal(parseCommand('"a string"'), null);
  assert.equal(parseCommand('["array"]'), null);
  assert.equal(parseCommand('{"text":"no type"}'), null);
});

const question = {
  questions: [
    { question: "Which color?", header: "Color", options: [{ label: "Red" }, { label: "Blue" }], multiSelect: false },
  ],
};

test("answerInput fills every question with a string", () => {
  const r = answerInput(question, { "Which color?": "Blue" });
  assert.equal(r.error, undefined);
  assert.equal(r.input.answers["Which color?"], "Blue");
  assert.deepEqual(r.input.questions, question.questions);
});

test("answerInput joins a multiSelect array into one string", () => {
  const r = answerInput(question, { "Which color?": ["Red", "Blue"] });
  assert.equal(r.input.answers["Which color?"], "Red, Blue");
});

test("answerInput names the missing question", () => {
  assert.match(answerInput(question, {}).error, /Which color\?/);
  assert.match(answerInput(question, { "Which color?": "  " }).error, /Which color\?/);
  assert.match(answerInput({ questions: [] }, {}).error, /no questions/);
});

test("answerInput takes an answer that came back under a worn key, in the order it was asked", () => {
  const two = {
    questions: [
      { question: "Which color?", options: [{ label: "Red" }] },
      { question: "Which size?", options: [{ label: "Big" }] }
    ]
  };
  const worn = answerInput(two, { "Which color": "Red", "Which size": "Big" });
  assert.equal(worn.error, undefined);
  assert.equal(worn.input.answers["Which color?"], "Red");
  assert.equal(worn.input.answers["Which size?"], "Big");
  assert.match(answerInput(two, { "Which color?": "Red" }).error, /Which size\?/);
});

test("sayEvent records what the person said so a restart can replay it", () => {
  const ev = sayEvent("look at this", ["/tmp/shot.png"], "c3-ab12c");
  assert.equal(ev.type, "user");
  assert.equal(ev.subtype, "say");
  assert.equal(ev.cid, "c3-ab12c");
  assert.deepEqual(ev.images, ["/tmp/shot.png"]);
  assert.deepEqual(ev.message.content, [{ type: "text", text: "look at this" }]);
  assert.equal(sayEvent("hi").cid, null);
  assert.match(compactLine(ev), /user: look at this/);
});

test("weaveImageMarks puts each image where its mark sits in the text", () => {
  const woven = weaveImageMarks("before [Image #1] between [Image #2] after", ["/tmp/a.png", "/tmp/b.png"]);
  assert.deepEqual(woven, [
    { text: "before " },
    { image: "/tmp/a.png" },
    { text: " between " },
    { image: "/tmp/b.png" },
    { text: " after" },
  ]);
});

test("weaveImageMarks keeps images without a mark ahead of the text, as before", () => {
  assert.deepEqual(weaveImageMarks("no marks here", ["/tmp/a.png"]), [
    { image: "/tmp/a.png" },
    { text: "no marks here" },
  ]);
});

test("weaveImageMarks leaves a mark that points at no image as plain text", () => {
  assert.deepEqual(weaveImageMarks("see [Image #4]", ["/tmp/a.png"]), [
    { image: "/tmp/a.png" },
    { text: "see [Image #4]" },
  ]);
});

test("weaveImageMarks drops the whitespace a lone mark leaves behind", () => {
  assert.deepEqual(weaveImageMarks("[Image #1] ", ["/tmp/a.png"]), [{ image: "/tmp/a.png" }]);
});

test("the pictures a mission carries ride in a file beside the words", () => {
  assert.equal(missionImagesFile("/h/.hive/prompts/seat.md"), "/h/.hive/prompts/seat.images.json");
  assert.equal(missionImagesFile(""), ".images.json");
});

test("every driver that reads a mission also reads the pictures beside it", () => {
  const engine = join(HERE, "..", "engine");
  for (const file of ["driver.mjs", "codex-driver.mjs", "kimi-driver.mjs", "kiro-driver.mjs", "antigravity-driver.mjs", "opencode-driver.mjs", "turn-driver.mjs"]) {
    const src = readFileSync(join(engine, file), "utf8");
    assert.match(src, /missionShots\(promptFile\)/, `${file} opens a seat without the pictures the mission carried`);
    assert.doesNotMatch(src, /text: mission, images: \[\]/, `${file} throws away the pictures the mission carried`);
  }
});

test("the budget to open chats is spent, refused before it is written, and refilled", () => {
  const meta = {};
  const writes = [];
  const budget = birthBudget({ meta, persist: (patch) => { writes.push(patch); Object.assign(meta, patch); } });
  assert.deepEqual(budget.spend(2), { left: 1, of: BIRTHS_MAX });
  assert.throws(() => budget.spend(2), /has 1 of 3 chats left this round and asked for 2, so nothing was opened/);
  assert.deepEqual(budget.spend(), { left: 0, of: BIRTHS_MAX });
  assert.throws(() => budget.spend(1), /has opened 3 of 3 chats this round, and nothing was opened now/);
  assert.deepEqual(writes, [{ births: 1 }, { births: 0 }], "a refusal writes nothing");
  budget.refill();
  assert.deepEqual(budget.spend(3), { left: 0, of: BIRTHS_MAX });
});

test("every provider's driver spends the budget to open chats and refills it on the person's turn", () => {
  const engine = join(HERE, "..", "engine");
  const drivers = readdirSync(engine).filter((file) => /(^|-)driver\.mjs$/.test(file));
  assert.ok(drivers.length >= 9, `found only ${drivers.join(", ")}`);
  for (const file of drivers) {
    const src = readFileSync(join(engine, file), "utf8");
    assert.match(src, /spendBirth: \(\) => births\.spend\(cmd\.n\)/, `${file} refuses every spawn its chat asks for`);
    assert.match(src, /if \(!from\) births\.refill\(\);/, `${file} never gives the budget back`);
  }
});

test("spawn passes the model on to the seat it opens", () => {
  const mcp = readFileSync(join(HERE, "..", "peer", "peer-tools.mjs"), "utf8");
  assert.match(mcp, /model: args\.model \|\| ""/, "spawn has to pass the model on, or the choice dies at the door");
});

test("the hive never lets a chat into plan mode", () => {
  const src = readFileSync(join(HERE, "..", "engine", "claude-options.mjs"), "utf8");
  assert.match(src, /permissionMode: "bypassPermissions"/);
  assert.match(src, /disallowedTools: \["EnterPlanMode", "ExitPlanMode"\]/);
});

test("a mission born with a picture says it as a picture, not as a path", () => {
  const born = sayEvent("centraliza isso [Image #1]", ["/tmp/a.png"]);
  assert.deepEqual(born.images, ["/tmp/a.png"]);
  assert.deepEqual(weaveImageMarks(born.message.content[0].text, born.images), [
    { text: "centraliza isso " },
    { image: "/tmp/a.png" },
  ]);
});

test("inlineImageMarks writes the path where the mark sits", () => {
  assert.equal(inlineImageMarks("fix [Image #1] please", ["/tmp/a.png"]), "fix /tmp/a.png please");
  assert.equal(inlineImageMarks("see [Image #7]", ["/tmp/a.png"]), "see [Image #7]");
});

test("sayGate hands a say over when idle and holds it while a turn runs", () => {
  const gate = sayGate();
  assert.deepEqual(gate.push({ text: "first" }), { text: "first" });
  assert.equal(gate.busy, true);
  assert.equal(gate.push({ text: "second" }), null);
  assert.equal(gate.push({ text: "third" }), null);
  assert.equal(gate.queued, 2);
  assert.deepEqual(gate.turnEnded(), { text: "second" });
  assert.equal(gate.busy, true);
  assert.deepEqual(gate.turnEnded(), { text: "third" });
  assert.equal(gate.turnEnded(), null);
  assert.equal(gate.busy, false);
  assert.deepEqual(gate.push({ text: "fourth" }), { text: "fourth" });
});

test("sayGate keeps the queue through an interrupted turn", () => {
  const gate = sayGate();
  gate.push({ text: "the turn that will be interrupted" });
  gate.push({ text: "typed while it ran" });
  assert.deepEqual(gate.turnEnded(), { text: "typed while it ran" });
});

test("sayGate.unsay pulls a queued item back and never touches dispatched ones", () => {
  const gate = sayGate();
  gate.push({ text: "running", cid: "c1-aa" });
  gate.push({ text: "stale", cid: "c2-aa" });
  gate.push({ text: "still wanted", cid: "c3-aa" });
  assert.deepEqual(gate.unsay("c2-aa"), { text: "stale", cid: "c2-aa" });
  assert.equal(gate.unsay("c2-aa"), null);
  assert.equal(gate.unsay("c1-aa"), null);
  assert.equal(gate.unsay(undefined), null);
  assert.equal(gate.queued, 1);
  assert.deepEqual(gate.turnEnded(), { text: "still wanted", cid: "c3-aa" });
});

test("eventLine puts seq and ts before the event fields", () => {
  const line = JSON.parse(eventLine(7, { type: "driver", subtype: "started" }, "2026-08-18T00:00:00.000Z"));
  assert.equal(line.seq, 7);
  assert.equal(line.ts, "2026-08-18T00:00:00.000Z");
  assert.equal(line.type, "driver");
});

test("lastSeq survives a torn tail and an empty file", () => {
  assert.equal(lastSeq(""), 0);
  assert.equal(lastSeq('{"seq":3}\n{"seq":4}\n{"seq":5,"tru'), 4);
  assert.equal(lastSeq('{"seq":3}\n{"seq":9}\n'), 9);
  assert.equal(lastSeq("garbage\nmore garbage"), 0);
});

test("compactLine keeps the window log short and skips partials", () => {
  assert.equal(compactLine({ type: "stream_event" }), null);
  assert.match(compactLine({ type: "system", subtype: "init", model: "haiku", session_id: "s1" }), /init model=haiku/);
  assert.match(
    compactLine({ type: "assistant", message: { content: [{ type: "tool_use", name: "Bash", input: { command: "ls" } }] } }),
    />Bash/
  );
  assert.match(compactLine({ type: "result", subtype: "success", total_cost_usd: 0.01, num_turns: 2 }), /result success/);
  assert.match(compactLine({ type: "driver", subtype: "question", id: "q1", questions: [{ question: "A or B?" }] }), /QUESTION q1/);
});

test("compactLine narrates the compactation of a session", () => {
  assert.equal(compactLine({ type: "system", subtype: "status", status: "compacting" }), "compacting the conversation…");
  assert.equal(compactLine({ type: "system", subtype: "status", status: null }), null);
  assert.equal(compactLine({ type: "system", subtype: "status", compact_result: "success" }), null);
  assert.match(compactLine({ type: "system", subtype: "status", compact_result: "failed", compact_error: "nope" }), /compact failed: nope/);
  assert.equal(
    compactLine({ type: "system", subtype: "compact_boundary", compact_metadata: { trigger: "manual", pre_tokens: 154000, post_tokens: 18000 } }),
    "compact boundary (manual) 154k → 18k"
  );
  assert.match(compactLine({ type: "driver", subtype: "compact_asked", queued: true }), /queued behind the turn/);
  assert.equal(compactLine({ type: "driver", subtype: "compact_asked", queued: false }), "compact asked");
});

test("staleInterrupt drops only an interrupt that waited too long in the pipe", () => {
  const now = 1_000_000;
  assert.equal(staleInterrupt({ type: "interrupt", sent: now - 61000 }, now), true);
  assert.equal(staleInterrupt({ type: "interrupt", sent: now - 5000 }, now), false);
  assert.equal(staleInterrupt({ type: "interrupt" }, now), false);
  assert.equal(staleInterrupt({ type: "say", text: "hi", sent: now - 61000 }, now), false);
});

test("the one failure a seat starts over from is the conversation that is not there", () => {
  assert.equal(noConversationToResume("Claude Code returned an error result: No conversation found with session ID: 3cb41ff4"), true);
  assert.equal(noConversationToResume("no conversation found with session id: abc"), true);
  assert.equal(noConversationToResume("Claude Code returned an error result: overloaded"), false);
  assert.equal(noConversationToResume("credit balance is too low"), false);
  assert.equal(noConversationToResume(""), false);
  assert.equal(noConversationToResume(undefined), false);
});

test("a run the API refused is marked, and an interrupted one is left alone", () => {
  assert.equal(endedOnApiError({ type: "result", subtype: "success", is_error: true, terminal_reason: "api_error", api_error_status: 429 }), true);
  assert.equal(endedOnApiError({ type: "result", subtype: "success", is_error: true, terminal_reason: "api_error", api_error_status: null }), true);
  assert.equal(endedOnApiError({ type: "result", subtype: "success", is_error: true, api_error_status: 529 }), true);
  assert.equal(endedOnApiError({ type: "result", subtype: "success", is_error: false, terminal_reason: "completed", api_error_status: null }), false);
  assert.equal(endedOnApiError({ type: "result", subtype: "error_during_execution", is_error: true, terminal_reason: "aborted_streaming" }), false);
  assert.equal(endedOnApiError({ type: "result", subtype: "error_max_turns", is_error: true }), false);
  assert.equal(endedOnApiError({ type: "assistant", terminal_reason: "api_error" }), false);
  assert.equal(endedOnApiError(null), false);
});

test("the session store exists before the mission is emitted, so a fresh seat does not die on its first event", () => {
  const source = readFileSync(join(HERE, "..", "engine", "driver.mjs"), "utf8");
  const storeAt = source.indexOf("const sessionStore = makeSessionStore(");
  const missionAt = source.indexOf("await deliverMission();");
  const transferAt = source.indexOf("transferEvent(event, sessionStore)");
  assert.ok(storeAt > 0 && missionAt > 0 && transferAt > 0);
  assert.ok(storeAt < missionAt, "deliverMission emits a user event that reads sessionStore; the store must be built first");
});

test("a seat that sleeps is reborn without the agent sdk, and loads it again only to wake", () => {
  const src = readFileSync(join(HERE, "..", "engine", "driver.mjs"), "utf8");
  assert.doesNotMatch(src, /^import \{ query \} from "@anthropic-ai\/claude-agent-sdk"/m, "a top-level import keeps the sdk resident in every sleeping driver");
  assert.match(src, /\(\{ query \} = await importSdk\(\)\)/, "the sdk has to come in on demand");
  const loader = readFileSync(join(HERE, "..", "engine", "sdk-module.mjs"), "utf8");
  assert.doesNotMatch(loader, /^import .* from "@anthropic-ai\/claude-agent-sdk"/m, "the loader must not pull the sdk in at the top either");
  const retire = src.slice(src.indexOf("function retire("), src.indexOf("function ensureAwake("));
  assert.match(retire, /canBeReborn\(process, process\.env, sessionId\)/, "the rebirth has to be guarded by what the platform can do");
  assert.match(retire, /await childrenGone\(/, "the claude child has to be gone before the process image is replaced");
  assert.match(retire, /await sessionStore\.flush\(\);\s*\n\s*await appendChain;/, "the session file and the events have to be on disk before execve");
  assert.match(retire, /const rebornEnv = envWithoutApiLogin\(options\.env \|\| process\.env\);\s*process\.execve\(process\.execPath, \[process\.execPath, \.\.\.rebornArgs\(process\.argv\.slice\(1\), sessionId, script\)\], rebornEnv\)/, "a seat that moved to another login has to wake up on that login, not the one it was born on, and an API key is never carried in the environment it is reborn with");
  assert.match(retire, /const liveScript = \(\) => rebornScript\(process\.argv\[1\], \{ home: base, shipped: process\.env\.HIVE_APP_SHIPPED \|\| "" \}\);/, "a seat open when an update landed has to wake up on the new engine, or the fix never reaches it");
  assert.match(retire, /const script = liveScript\(\);/);
  assert.match(retire, /await appendChain;\s*\n\s*if \(!sleeping \|\| leaving \|\| server\.answering\(\)\) return;/, "a message that lands while the seat moves keeps it where it is");
  assert.match(src, /setInterval\(moveWhileAsleep, NEWER_LOOK_MS \* \(1 \+ Math\.random\(\)\)\)/, "a seat already asleep when an update lands has to look for it, or it wakes up on the old engine");
  assert.match(src, /if \(sleeping\) keepTouchedAt\(eventsFile, diaryTouchedAt\);/, "a chat nobody used must not look used after each update");
  const handle = src.slice(src.indexOf("function handleCommand(cmd, reply)"), src.indexOf("const server = createSeatServer"));
  assert.match(handle, /if \(wakesTheSeat\(cmd\) && sleeping && !query\)/, "a command that wakes a reborn seat has to wait for the sdk before it is handled");
  assert.match(src, /if \(!bornAsleep\) await runConsume\(\);/, "a seat born asleep has no session to consume");
});

test("the seat's peer server comes from one place, and rides the gateway the driver just ensured", () => {
  const src = readFileSync(join(HERE, "..", "engine", "claude-options.mjs"), "utf8");
  assert.match(src, /peerServerFor\(\{ seat: name, side, home: base, entry: peerEntry\(\), gateway \}\)/, "the launch hands the gateway the driver ensured to the peer, or every chat keeps its own child");
  assert.doesNotMatch(src, /args: \[peerEntry\(\)\]/, "a second, inline definition of the peer server would drift from the routed one");
  assert.match(src, /subtype: "mcp_peer", via: hive\.type === "http" \? "gateway" : "stdio"/, "the log has to say which way the peer went, or nobody can tell a chat with a child from one without");
});
