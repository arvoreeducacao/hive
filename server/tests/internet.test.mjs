import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { BLIPS_MAX, CUT_TEXT, KNOCK_MS, cutByTheNetwork, doorAnswers, doorsOf, internetIsOff, internetWait, pluggedIn } from "../engine/internet.mjs";

const settled = () => new Promise((done) => setImmediate(done));
const failed = (result = "API Error: Connection lost mid-response") => ({ type: "result", is_error: true, result });
const synthetic = (text) => ({ type: "assistant", message: { model: "<synthetic>", content: [{ type: "text", text }] } });

function stage({ off = true, plugged = true } = {}) {
  const net = { off, plugged, now: 1000 };
  const emitted = [];
  const resumed = [];
  const closed = [];
  const timers = [];
  const wait = internetWait({
    emit: (event) => emitted.push(event.subtype || event.type),
    resume: (text) => resumed.push(text),
    close: () => closed.push(true),
    off: async () => net.off,
    plugged: () => net.plugged,
    later: (run, ms) => { timers.push({ run, ms }); return timers.length; },
    now: () => net.now
  });
  const tick = async () => {
    const next = timers.shift();
    net.now += next.ms;
    await next.run();
    await settled();
  };
  return { net, emitted, resumed, closed, timers, wait, tick };
}

test("what a dropped connection says is told apart from what the service refuses", () => {
  for (const said of ["API Error: Connection error.", "Connection lost mid-response", "fetch failed", "getaddrinfo ENOTFOUND api.anthropic.com", "stream disconnected before completion"]) assert.equal(cutByTheNetwork(said), true, said);
  for (const said of ["API Error: 529 overloaded", "prompt is too long", "", null]) assert.equal(cutByTheNetwork(said), false, String(said));
});

test("a proxy is the only door, and an address of its own comes before the public ones", () => {
  assert.deepEqual(doorsOf({ HTTPS_PROXY: "http://proxy.local:3128" }), [["proxy.local", 3128]]);
  assert.deepEqual(doorsOf({ ANTHROPIC_BASE_URL: "http://127.0.0.1:9000/v1" })[0], ["127.0.0.1", 9000]);
  assert.equal(doorsOf({})[0][0], "api.anthropic.com");
  assert.equal(doorsOf({ ANTHROPIC_BASE_URL: "not an address" })[0][0], "api.anthropic.com");
});

test("a tunnel or a machine inside this one is no network", () => {
  const way = (address, internal = false) => [{ address, internal }];
  assert.equal(pluggedIn({ lo0: way("127.0.0.1", true), utun4: way("10.8.0.2"), bridge100: way("192.168.64.1"), en0: way("fe80::1") }), false);
  assert.equal(pluggedIn({ lo0: way("127.0.0.1", true), en0: way("192.168.0.10") }), true);
});

test("the internet is off only when no door answers", async () => {
  const nets = () => ({ en0: [{ address: "192.168.0.10", internal: false }] });
  const doors = [["one", 443], ["two", 443], ["three", 443]];
  const asked = [];
  const answering = (open) => async ([host]) => { asked.push(host); return host === open; };
  assert.equal(await internetIsOff({ doors, nets, asks: answering("one") }), false);
  assert.deepEqual(asked, ["one"], "the first answer is enough");
  assert.equal(await internetIsOff({ doors, nets, asks: answering("three") }), false);
  assert.equal(await internetIsOff({ doors, nets, asks: answering("none") }), true);
  assert.equal(await internetIsOff({ doors, nets: () => ({}), asks: answering("one") }), true, "with nothing plugged in there is nobody to ask");
});

test("a door that refuses is a door that answered, and one that never speaks is not", async () => {
  const socketThat = (act) => () => { const socket = new EventEmitter(); socket.destroy = () => {}; setImmediate(() => act(socket)); return socket; };
  assert.equal(await doorAnswers(["a", 1], { dial: socketThat((one) => one.emit("connect")) }), true);
  assert.equal(await doorAnswers(["a", 1], { dial: socketThat((one) => one.emit("error", { code: "ECONNREFUSED" })) }), true);
  assert.equal(await doorAnswers(["a", 1], { dial: socketThat((one) => one.emit("error", { code: "ENOTFOUND" })) }), false);
  assert.equal(await doorAnswers(["a", 1], { waitMs: 5, dial: socketThat(() => {}) }), false);
});

test("a turn the network cut waits, and goes on once the internet is back", async () => {
  const it = stage();
  assert.equal(await it.wait.takes(failed()), true);
  assert.deepEqual([it.wait.waiting, it.wait.off, it.emitted], [true, true, ["internet_lost"]]);
  await it.tick();
  assert.deepEqual(it.resumed, [], "still off");
  it.net.off = false;
  await it.tick();
  assert.deepEqual([it.emitted, it.resumed, it.wait.waiting, it.wait.off], [["internet_lost", "internet_back"], [CUT_TEXT], false, false]);
});

test("a refusal of the service is not a lost internet", async () => {
  const it = stage();
  assert.equal(await it.wait.takes({ ...failed("API Error: 529 overloaded"), api_error_status: 529 }), false);
  it.net.off = false;
  assert.equal(await it.wait.takes(failed("prompt is too long")), false);
  assert.deepEqual([it.emitted, it.wait.waiting], [[], false]);
});

test("a blink with the internet on is taken up again a few times in a row, and then the error shows", async () => {
  const it = stage({ off: false });
  for (let at = 0; at < BLIPS_MAX; at += 1) {
    assert.equal(await it.wait.takes(failed()), true);
    await it.tick();
  }
  assert.equal(it.resumed.length, BLIPS_MAX);
  assert.equal(await it.wait.takes(failed()), false);
  it.wait.holds({ type: "result", is_error: false });
  assert.equal(await it.wait.takes(failed()), true, "a turn that ends well starts the count over");
});

test("a network that stays silent for ten minutes gets one try anyway", async () => {
  const it = stage();
  await it.wait.takes(failed());
  it.net.now += KNOCK_MS;
  await it.tick();
  assert.equal(it.resumed.length, 1);
  const unplugged = stage({ plugged: false });
  await unplugged.wait.takes(failed());
  unplugged.net.now += KNOCK_MS;
  await unplugged.tick();
  assert.equal(unplugged.resumed.length, 0, "with nothing plugged in there is nothing to try");
});

test("the sentence about the connection is held until the turn says how it ends", async () => {
  const it = stage();
  const note = synthetic("API Error: Connection lost mid-response");
  assert.equal(it.wait.holds(note), true);
  assert.equal(it.wait.letGo(), note);
  assert.equal(it.wait.letGo(), null);
  assert.equal(it.wait.holds(synthetic("You've hit your limit")), false);
  it.wait.holds(note);
  await it.wait.takes(failed());
  assert.equal(it.wait.letGo(), null, "a turn that waits leaves no sentence behind");
});

test("a new message, or a stop, takes the place of the wait, even while the doors are being asked", async () => {
  const it = stage();
  const asking = it.wait.takes(failed());
  assert.equal(it.wait.waiting, true);
  assert.equal(it.wait.drop(), true);
  assert.equal(await asking, true, "the cut turn stays silent");
  assert.deepEqual([it.wait.waiting, it.emitted], [false, []]);
  await it.wait.takes(failed());
  assert.equal(it.wait.leave(), true);
  assert.equal(it.closed.length, 1);
  assert.equal(it.wait.leave(), false);
  it.net.off = false;
  await it.tick();
  assert.deepEqual(it.resumed, [], "nothing is taken up after the person moved on");
});

test("an agent that hands over the whole turn at once keeps its error until the network is asked", async () => {
  const it = stage();
  const finished = [];
  const events = [{ type: "assistant", message: { content: [] } }, { type: "driver", subtype: "error" }, failed()];
  assert.equal(it.wait.weighs(events, (rest) => finished.push(rest)), true);
  await settled();
  assert.deepEqual([it.emitted, finished], [["assistant", "internet_lost"], []]);
  const up = stage({ off: false });
  up.wait.weighs([{ type: "driver", subtype: "error" }, failed("the model is gone")], (rest) => finished.push(rest));
  await settled();
  assert.deepEqual(finished.map((rest) => rest.map((one) => one.subtype || one.type)), [["error", "result"]]);
  assert.equal(up.wait.weighs([{ type: "result", is_error: false }], () => {}), false);
});

test("two failures of one turn that arrive together end it once, by the last of them", async () => {
  const up = stage({ off: false });
  const finished = [];
  for (const text of ["the model is gone", "the agent went away"]) up.wait.weighs([failed(text)], (rest) => finished.push(rest[0].result));
  await settled();
  assert.deepEqual(finished, ["the agent went away"]);
  assert.equal(up.wait.waiting, false);
  const down = stage();
  for (let at = 0; at < 2; at += 1) down.wait.weighs([failed()], () => finished.push("ended"));
  await settled();
  assert.deepEqual([finished.length, down.wait.waiting, down.emitted], [1, true, ["internet_lost"]]);
  down.net.off = false;
  await down.tick();
  assert.equal(down.resumed.length, 1);
});
