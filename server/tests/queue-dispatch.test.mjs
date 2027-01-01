import { transferText } from "../engine/transfer-context.mjs";
import { ALREADY_IN_THE_TURN, QUEUE_MISS, queueMiss, sayGate } from "../engine/protocol.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const driver = readFileSync(join(HERE, "engine/driver.mjs"), "utf8");
const turnDriver = readFileSync(join(HERE, "engine/turn-driver.mjs"), "utf8");

function dispatcher({ budgetGone = null, route = async () => {} } = {}) {
  const source = driver.slice(driver.indexOf("function dispatchSay("), driver.indexOf("const SILENCE_IS_A_WEDGE_MS"));
  const emitted = [];
  const handed = [];
  const refused = [];
  const heard = [];
  const gate = sayGate();
  const { dispatchSay, enterTheTurn } = new Function(
    "transferText", "sessionStore", "emit", "ensureAwake", "watchForSilence", "userMessage", "input", "gate", "budgetGoneHere", "refuseForBudget", "routeTheTurn", "heardThem", "internet",
    "let sending = Promise.resolve();\n" + source + "return { dispatchSay, enterTheTurn };"
  )(
    transferText,
    { meta: {} },
    (event) => emitted.push(event),
    () => {},
    () => {},
    (text, images) => Promise.resolve({ text, images }),
    { push: (message) => handed.push(message) },
    gate,
    () => budgetGone,
    (item, refusal) => refused.push({ item, refusal }),
    route,
    (text) => heard.push(text),
    { drop: () => false }
  );
  return { dispatchSay, enterTheTurn, emitted, handed, gate, refused, heard };
}

const ticks = () => new Promise((done) => setTimeout(done, 5));

test("a turn on an API key at its limit never reaches the model and goes to the refusal instead", async () => {
  const refusal = { why: "budget", until: 1, says: "this API key reached its limit of $1.00 for the month" };
  const d = dispatcher({ budgetGone: refusal });
  d.dispatchSay({ text: "one more", images: [], cid: "c2-bb" });
  await Promise.resolve();
  assert.equal(d.handed.length, 0);
  assert.equal(d.refused.length, 1);
  assert.equal(d.refused[0].refusal, refusal);
  assert.equal(d.refused[0].item.cid, "c2-bb");
});

test("the seat says the moment a queued message enters the turn, with the cid the panel is holding", () => {
  const d = dispatcher();
  d.dispatchSay({ text: "typed while it ran", images: [], cid: "c7-ab12x" });
  assert.deepEqual(d.emitted, [{ type: "driver", subtype: "dispatched", cid: "c7-ab12x" }]);
  assert.deepEqual(d.heard, ["typed while it ran"], "the chat now owes the person a message");
});

test("a queued message the board brings enters the turn once, and a paused queue keeps it", async () => {
  const d = dispatcher();
  d.gate.push({ text: "the turn under way", cid: "c0-aa" });
  d.gate.push({ text: "typed while it ran", images: ["/a.png"], cid: "c1-bb", uuid: "u1" });
  d.gate.push({ text: "from the phone", images: [], cid: null, uuid: "u2" });
  assert.equal(d.enterTheTurn("c1-bb"), true);
  assert.equal(d.enterTheTurn("u2"), true);
  assert.equal(d.enterTheTurn("c1-bb"), false);
  await ticks();
  assert.deepEqual(d.handed, [{ text: "typed while it ran", images: ["/a.png"] }, { text: "from the phone", images: [] }]);
  assert.deepEqual(d.emitted, [{ type: "driver", subtype: "dispatched", cid: "c1-bb" }, { type: "driver", subtype: "said_now", cid: "c1-bb" }]);
  assert.deepEqual(d.heard, ["typed while it ran", "from the phone"]);
  assert.equal(d.gate.turnEnded(), null);
  const paused = dispatcher();
  paused.gate.push({ text: "the turn under way", cid: "c0-aa" });
  paused.gate.push({ text: "wait", images: [], cid: "c1-bb" });
  paused.gate.hold();
  assert.equal(paused.enterTheTurn("c1-bb"), false);
  assert.equal(paused.gate.queued, 1);
});

test("a message with no cid — the mission the seat is born with — announces nothing", () => {
  const d = dispatcher();
  d.dispatchSay({ text: "the mission", images: [], cid: null });
  d.dispatchSay(null);
  assert.deepEqual(d.emitted, []);
});

test("the word comes before the handover, so the panel never sees a chip it could still take back", async () => {
  const d = dispatcher();
  d.dispatchSay({ text: "hi", images: [], cid: "c1-aa" });
  assert.equal(d.emitted.length, 1, "the event is out");
  assert.equal(d.handed.length, 0, "the model has not been handed anything yet");
  await ticks();
  assert.equal(d.handed.length, 1);
});

test("the effort is routed before the message is handed over, and a routing that throws still hands it over", async () => {
  const order = [];
  const d = dispatcher({ route: async (item) => { order.push(`route ${item.text}`); } });
  d.dispatchSay({ text: "one", images: [], cid: "c1-aa" });
  d.dispatchSay({ text: "two", images: [], cid: "c2-bb" });
  await ticks();
  assert.deepEqual(order, ["route one", "route two"]);
  assert.deepEqual(d.handed.map((one) => one.text), ["one", "two"], "the order the person sent them in holds");
  const broken = dispatcher({ route: async () => { throw new Error("no door"); } });
  broken.dispatchSay({ text: "still goes", images: [], cid: null });
  await ticks();
  assert.equal(broken.handed.length, 1);
});

test("the seats that run one process per turn say it too", () => {
  const runTurn = turnDriver.slice(turnDriver.indexOf("function runTurn("), turnDriver.indexOf("const child = spawn("));
  assert.match(runTurn, /emit\(\{ type: "driver", subtype: "dispatched", cid: turn\.cid \}\)/);
  assert.ok(runTurn.indexOf("subtype: \"dispatched\"") < runTurn.indexOf("emit(initEvent())"), "the chip leaves before the turn opens");
});

test("the gate remembers what it let through, so a late button is told it went in and not that it is unknown", () => {
  const gate = sayGate();
  const first = gate.push({ text: "first", cid: "c1-aa" });
  gate.left(first.cid);
  assert.equal(gate.unsay("c1-aa"), null);
  assert.deepEqual(queueMiss(gate, "c1-aa"), { ok: false, gone: true, error: ALREADY_IN_THE_TURN });
  assert.deepEqual(queueMiss(gate, "c9-zz"), { ok: false, error: QUEUE_MISS });
});

test("a message that went straight into the turn is answered queued false, so the panel never guesses", () => {
  const say = driver.slice(driver.indexOf('if (cmd.type === "say")'), driver.indexOf('if (cmd.type === "expect")'));
  assert.match(say, /if \(goes\) answer\.queued = !item;/);
  assert.equal(/answer\.queued = true/.test(say), false, "a reply that only speaks when it queued leaves the panel guessing");
});

test("send now on a message already in the turn is a yes, not a refusal", () => {
  const saynow = driver.slice(driver.indexOf('if (cmd.type === "saynow")'), driver.indexOf('if (cmd.type === "answer")'));
  assert.match(saynow, /gate\.alreadyLeft\(cmd\.target\) \? \{ ok: true, already: true \}/);
  const unsay = driver.slice(driver.indexOf('if (cmd.type === "unsay")'), driver.indexOf('if (cmd.type === "saynow")'));
  assert.match(unsay, /reply\(queueMiss\(gate, cmd\.target\)\)/);
});

function effortWearer(apply) {
  const source = driver.slice(driver.indexOf("async function wearRoutedEffort("), driver.indexOf("function pinEffort("));
  const emitted = [];
  const session = { applyFlagSettings: apply };
  const wear = new Function(
    "within", "emit", "session",
    "let routedEffort = '';\n" + source + "return { wear: wearRoutedEffort, routed: () => routedEffort };"
  )(async (promise) => { await promise; return { late: false }; }, (event) => emitted.push(event), session);
  return { ...wear, emitted };
}

test("a routed effort the session refuses is not recorded nor shown as worn", async () => {
  const refused = effortWearer(() => Promise.reject(new Error("not offered")));
  await refused.wear("xhigh", { source: "router" });
  assert.equal(refused.routed(), "");
  assert.deepEqual(refused.emitted, []);
  const taken = effortWearer(() => Promise.resolve());
  await taken.wear("medium", { source: "rule" });
  assert.equal(taken.routed(), "medium");
  assert.equal(taken.emitted[0].subtype, "effort_routed");
});

test("what the person writes goes before the messages of other chats that already wait", () => {
  const note = (n) => ({ text: `[hive] message from seat agenda. Answer it by name.\n\nnote ${n}`, cid: null });
  const said = (text) => ({ text, cid: text });
  const gate = sayGate();
  gate.push(said("first"));
  for (const item of [note(1), said("is it live?"), note(2), said("and the phone?"), { text: "(the hive, for agenda: it finished)", cid: null }]) gate.push(item);
  const order = [];
  for (let item = gate.turnEnded(); item; item = gate.turnEnded()) order.push(item.text.split("\n").at(-1));
  assert.deepEqual(order, ["is it live?", "and the phone?", "note 1", "note 2", "(the hive, for agenda: it finished)"]);
});

test("a queue kept from before the restart puts the person first too", () => {
  const gate = sayGate({ kept: [{ text: "[hive] message from seat agenda.", cid: null }, { text: "is it live?", cid: "a" }] });
  assert.deepEqual(gate.items().map((one) => one.text), ["is it live?", "[hive] message from seat agenda."]);
});
