import { readsOnly, wakesTheSeat, answerWhileAsleep } from "../engine/seat-memory.mjs";
import { restVerdict } from "../sleep.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { effortCommand } from "../engine/routing.mjs";
import { answersAQuestion, dismissNote, sayEvent, sayGate, compactLine, birthBudget, peerSayText, staleInterrupt, answerHold } from "../engine/protocol.mjs";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const driver = readFileSync(join(HERE, "engine/driver.mjs"), "utf8");

function slice(from, to) {
  const a = driver.indexOf(from);
  const b = driver.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `could not cut ${from} … ${to} out of driver.mjs`);
  return driver.slice(a, b);
}

function bench({ session = { interrupt: async () => {} }, sessionId = "", waiting = false } = {}) {
  const source = slice("function dismissQuestions(text)", "async function canUseTool")
    + slice("function handleCommand(cmd, reply)", "const server = createSeatServer");
  const emitted = [];
  const dispatched = [];
  const pendingQuestions = new Map();
  const gate = sayGate();
  const wakes = [];
  const pins = [];
  const heard = [];
  const make = new Function(
    "emit", "gate", "dispatchSay", "sayEvent", "dismissNote", "pendingQuestions", "session", "name", "seq", "sessionId", "persistSession",
    "births", "peerSayText", "expecting", "sessionStore", "side", "ensureAwake", "staleInterrupt", "eventsTrouble",
    "currentModel", "chosenModel", "effortLevel",
    "readsOnly", "wakesTheSeat", "answerWhileAsleep", "restVerdict", "effortCommand", "pinEffort", "answersAQuestion", "heard", "internet",
    `let turnRuns = false; let fastMode = false; let sleeping = false; let watched = false; const anonymous = false; const leaving = false; const talk = { heard: () => {} }; const phone = { heard: () => {} }; const messages = { heard: (text) => heard.push(text) }; const backgroundTasks = new Map(); const armed = []; const retired = []; const armSleep = (ms) => armed.push(ms); const sleepAfter = () => (watched ? 30 : 15); const seatOccupation = () => ({ sleeping, leaving, sessionId, busy: gate.busy, queued: gate.queued, questions: pendingQuestions.size, tasks: backgroundTasks.size }); const retire = (why) => { retired.push(why); sleeping = true; }; ${source}; return { handleCommand, doze: () => { sleeping = true; }, armed, retired };`
  );
  const { handleCommand: handle, doze, armed, retired } = make(
    (e) => emitted.push(e), gate, (item) => dispatched.push(item), sayEvent, dismissNote,
    pendingQuestions, session, "seat", 0, sessionId, () => {},
    birthBudget({ meta: {}, persist: () => {} }), peerSayText, answerHold({ deliver: () => {} }), { meta: {} }, "local", () => wakes.push(Date.now()), staleInterrupt, { broken: false },
    "claude-opus-5", "opus", "high",
    readsOnly, wakesTheSeat, answerWhileAsleep, restVerdict, effortCommand, (why) => pins.push(why), answersAQuestion, heard, { drop: () => waiting, leave: () => waiting }
  );
  const say = (cmd) => {
    let answered = null;
    handle(cmd, (r) => { answered = r; });
    return answered;
  };
  const ask = (cmd) => new Promise((done) => handle(cmd, done));
  return { say, ask, doze, armed, retired, emitted, dispatched, pendingQuestions, gate, wakes, pins, heard };
}

const withoutId = ({ uuid, ...rest }) => rest;

function openQuestion(pendingQuestions, id = "q1") {
  let settled = null;
  pendingQuestions.set(id, (value) => { settled = value; });
  return () => settled;
}

test("a message typed while a card is open drops the question and carries the words to the model", () => {
  const b = bench();
  const settled = openQuestion(b.pendingQuestions);
  const reply = b.say({ type: "say", text: "esquece as opções, vamos por outro caminho" });
  assert.deepEqual(reply, { ok: true, dismissed: 1 });
  assert.match(settled().dismissed, /esquece as opções, vamos por outro caminho/);
  assert.equal(b.pendingQuestions.size, 0);
  assert.equal(b.heard.length, 1, "words that answer a card still wait for a message back");
  assert.equal(b.dispatched.length, 0, "the words already went out as the tool result — sending them twice would repeat them");
});

test("every open card is dropped by one message, not just the last one", () => {
  const b = bench();
  const first = openQuestion(b.pendingQuestions, "q1");
  const second = openQuestion(b.pendingQuestions, "q2");
  assert.equal(b.say({ type: "say", text: "outro caminho" }).dismissed, 2);
  assert.ok(first().dismissed && second().dismissed);
});

test("a message from another chat never answers a question put to the person", () => {
  const b = bench();
  b.gate.push({ text: "the turn that asked" });
  const settled = openQuestion(b.pendingQuestions);
  for (const from of ["hive-phone", "lia/trade-fair"]) {
    const reply = b.say({ type: "say", from, text: "you can publish it" });
    assert.deepEqual(withoutId(reply), { ok: true, dismissed: 0, queued: true });
  }
  assert.equal(settled(), null, "the card stays open for the person");
  assert.equal(b.gate.queued, 2, "what the other chats said waits for the turn to end");
  b.say({ type: "say", text: "yes, publish it" });
  assert.match(settled().dismissed, /yes, publish it/);
});

test("a note the Hive carries for someone else leaves the question open too", () => {
  const b = bench();
  b.gate.push({ text: "the turn that asked" });
  const settled = openQuestion(b.pendingQuestions);
  assert.equal(b.say({ type: "say", aside: true, text: "lia answers: go ahead" }).dismissed, 0);
  assert.equal(b.say({ type: "say", text: "[hive] PR 12 passed its checks" }).dismissed, 0);
  assert.equal(settled(), null);
});

test("every engine that shows a question lets only the person's words drop it", () => {
  for (const engine of ["driver", "codex-driver", "opencode-driver", "cursor-driver", "gemini-driver", "kimi-driver", "kiro-driver", "antigravity-driver"]) {
    const source = readFileSync(join(HERE, `engine/${engine}.mjs`), "utf8");
    assert.match(source, /const dropped = answersAQuestion\(\{ from, aside: cmd\.aside, text \}\) \? /, engine);
  }
});

test("a message with images is dropped into the queue too, so the pictures still arrive", () => {
  const b = bench();
  openQuestion(b.pendingQuestions);
  b.say({ type: "say", text: "olha isso", images: ["/tmp/a.png"] });
  assert.deepEqual(b.dispatched.map(withoutId), [{ text: "olha isso", images: ["/tmp/a.png"], cid: null }]);
});

test("with no card open a message takes the usual road", () => {
  const b = bench();
  assert.deepEqual(withoutId(b.say({ type: "say", text: "oi" })), { ok: true, dismissed: 0, queued: false });
  assert.deepEqual(b.dispatched.map(withoutId), [{ text: "oi", images: [], cid: null }]);
});

test("the message, its bubble and the reply carry the same id, the one the transcript keeps it under", () => {
  const b = bench();
  const reply = b.say({ type: "say", text: "oi", cid: "c1-ab" });
  const said = b.emitted.find((one) => one.subtype === "say");
  assert.match(reply.uuid, /^[0-9a-f-]{36}$/);
  assert.equal(said.uuid, reply.uuid);
  assert.equal(b.dispatched[0].uuid, reply.uuid);
});

test("words that only answered an open card carry no id, so nobody is offered to edit them", () => {
  const b = bench();
  openQuestion(b.pendingQuestions);
  const reply = b.say({ type: "say", text: "outro caminho" });
  assert.equal(reply.uuid, undefined);
  assert.equal(b.emitted.find((one) => one.subtype === "say").uuid, undefined);
});

test("answering from the card still settles with the answers", () => {
  const b = bench();
  const settled = openQuestion(b.pendingQuestions);
  const reply = b.say({ type: "answer", id: "q1", answers: { "Which color?": "Blue" } });
  assert.deepEqual(reply, { ok: true });
  assert.deepEqual(settled(), { answers: { "Which color?": "Blue" } });
});

test("a question already dropped refuses a late answer", () => {
  const b = bench();
  openQuestion(b.pendingQuestions);
  b.say({ type: "say", text: "outro caminho" });
  assert.match(b.say({ type: "answer", id: "q1", answers: {} }).error, /no pending question/);
});

test("the dropped question reads as dropped in the window log", () => {
  assert.match(compactLine({ type: "driver", subtype: "question_dismissed", id: "q1" }), /dropped q1/);
});

test("uma mensagem acorda o assento adormecido; consultar estado, contexto ou catalogo nao", () => {
  const b = bench();
  b.say({ type: "state" });
  assert.equal(b.wakes.length, 0, "consultar estado nao pode acordar o assento");
  b.say({ type: "control", op: "context" });
  b.say({ type: "control", op: "catalog" });
  b.say({ type: "control", op: "mcp" });
  assert.equal(b.wakes.length, 0, "o painel pergunta contexto e catalogo a todo chat ao abrir: isso nao pode acordar ninguem");
  b.say({ type: "say", text: "oi" });
  assert.equal(b.wakes.length, 1, "mensagem tem que acordar antes de entrar na fila");
  b.say({ type: "interrupt", sent: Date.now() });
  assert.equal(b.wakes.length, 2, "parar o turno tambem passa pelo despertar");
  b.say({ type: "control", op: "setTitle", title: "x" });
  assert.equal(b.wakes.length, 3, "um control que muda algo acorda");
});

test("a stop while the chat waits for the internet ends the wait and never reaches the model", async () => {
  const stopped = [];
  const session = { interrupt: async () => { stopped.push(true); } };
  const waits = bench({ session, waiting: true });
  assert.deepEqual(await waits.ask({ type: "interrupt", sent: Date.now() }), { ok: true });
  assert.deepEqual(stopped, []);
  const works = bench({ session });
  works.say({ type: "interrupt", sent: Date.now() });
  assert.deepEqual(stopped, [true]);
});

test("adormecido, o assento responde contexto e catalogo do que lembra, e diz quando nao lembra", async () => {
  const context = { totalTokens: 12, maxTokens: 200, percentage: 6 };
  const b = bench({ session: { interrupt: async () => {}, getContextUsage: async () => context } });
  const live = await b.ask({ type: "control", op: "context" });
  assert.deepEqual(live, { ok: true, data: context }, "acordado, responde ao vivo e guarda");
  b.doze();
  const ctx = await b.ask({ type: "control", op: "context" });
  assert.deepEqual(ctx, { ok: true, data: context, remembered: true, asleep: true });
  const cat = await b.ask({ type: "control", op: "catalog" });
  assert.equal(cat.ok, false);
  assert.equal(cat.asleep, true);
  assert.equal(b.wakes.length, 0, "nenhuma consulta acordou o assento");
  const state = await b.ask({ type: "state" });
  assert.equal(state.asleep, true, "o estado diz que o assento dorme");
});

test("o painel abrir ou fechar o chat nao acorda ninguem, so muda quanto tempo o assento espera para dormir", async () => {
  const b = bench();
  assert.deepEqual(b.say({ type: "presence", watched: true }), { ok: true, watched: true, sleep_after_ms: 30 });
  assert.equal(b.wakes.length, 0, "abrir o painel nao pode acordar o assento");
  assert.deepEqual(b.armed, [1000], "a troca de prazo confere o sono de novo, sem esperar o prazo antigo");
  assert.equal(b.emitted.filter((e) => e.subtype === "presence").length, 1);
  b.say({ type: "presence", watched: true });
  assert.deepEqual(b.armed, [1000], "repetir o mesmo estado nao mexe em nada");
  assert.deepEqual(b.say({ type: "presence", watched: false }), { ok: true, watched: false, sleep_after_ms: 15 });
  assert.equal((await b.ask({ type: "state" })).watched, false);
  b.doze();
  b.say({ type: "presence", watched: true });
  assert.equal(b.wakes.length, 0, "nem dormindo o painel acorda o assento");
  assert.equal((await b.ask({ type: "state" })).asleep, true);
});

test("stop_task stops every background task it names, once each, without waking anyone", async () => {
  const stopped = [];
  const b = bench({ session: { interrupt: async () => {}, stopTask: async (id) => { stopped.push(id); } } });
  assert.deepEqual(b.say({ type: "stop_task", task_ids: ["b1", "b2", "b1", ""] }), { ok: true });
  await new Promise((done) => setTimeout(done, 0));
  assert.deepEqual(stopped, ["b1", "b2"]);
  assert.equal(b.wakes.length, 0);
  assert.equal(b.emitted.filter((e) => e.subtype === "stop_task_failed").length, 0);
});

test("stop_task with nothing named, or on a sleeping seat, says so instead of acting", () => {
  const b = bench({ session: { interrupt: async () => {}, stopTask: async () => { throw new Error("should not run"); } } });
  assert.equal(b.say({ type: "stop_task", task_ids: [] }).ok, false);
  b.doze();
  const asleep = b.say({ type: "stop_task", task_ids: ["b1"] });
  assert.equal(asleep.ok, false);
  assert.match(asleep.error, /asleep/);
  assert.equal(b.wakes.length, 0, "stopping background work never wakes a sleeping seat");
});

test("a task the agent refuses to stop is reported, so the line can say it did not stop", async () => {
  const b = bench({ session: { interrupt: async () => {}, stopTask: async (id) => { if (id === "b2") throw new Error("no such task"); } } });
  b.say({ type: "stop_task", task_ids: ["b1", "b2"] });
  await new Promise((done) => setTimeout(done, 0));
  const failed = b.emitted.filter((e) => e.subtype === "stop_task_failed");
  assert.equal(failed.length, 1);
  assert.match(failed[0].error, /b2: no such task/);
});

test("asked to rest, a chat with nothing pending goes to sleep at once and nothing wakes it to do so", () => {
  const b = bench({ sessionId: "abc" });
  assert.equal(b.say({ type: "state" }).rests, true, "the state says this chat knows how to rest on request");
  assert.deepEqual(b.say({ type: "rest" }), { ok: true, asleep: true });
  assert.deepEqual(b.retired, ["asked"]);
  assert.equal(b.wakes.length, 0);
  assert.deepEqual(b.say({ type: "rest" }), { ok: true, asleep: true, already: true }, "a second ask finds it asleep and leaves it there");
  assert.deepEqual(b.retired, ["asked"]);
  assert.equal(b.wakes.length, 0);
});

test("asked to rest with a question open or no conversation to come back to, a chat stays awake and says why", () => {
  const open = bench({ sessionId: "abc" });
  open.pendingQuestions.set("q1", () => {});
  const held = open.say({ type: "rest" });
  assert.equal(held.ok, false);
  assert.equal(held.why, "questions");
  assert.match(held.error, /waiting for an answer/);
  assert.deepEqual(open.retired, []);
  const fresh = bench();
  assert.equal(fresh.say({ type: "rest" }).why, "session");
  assert.deepEqual(fresh.retired, []);
});

test("the person typing /effort pins the chat's effort, and the same words from another chat do not", () => {
  const b = bench();
  b.say({ type: "say", text: "/effort xhigh" });
  assert.deepEqual(b.pins, ["the person typed /effort"]);
  b.say({ type: "say", text: "/effort low", from: "orquestra" });
  b.say({ type: "say", text: "pode ir" });
  assert.equal(b.pins.length, 1);
});
