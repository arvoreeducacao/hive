import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { FLEET_BURST_NUDGES, FLEET_BURST_WINDOW_MS, FLEET_CALM_MS, FLEET_MOVED, FLEET_NUDGE_MS, FLEET_PATH, createFleetNudges, createTurnWatch, nudgeLine, serveFleetNudges } from "../lib/fleet-nudges.mjs";
import * as client from "../src/app/fleet-socket.js";

const HERE = fileURLToPath(new URL("..", import.meta.url));
const read = (file) => readFileSync(join(HERE, file), "utf8");
const server = read("server.mjs");
const relay = createRequire(import.meta.url)("../main/relay.js");

function cut(text, from, to, what) {
  const a = text.indexOf(from);
  const b = text.indexOf(to, a + from.length);
  assert.ok(a >= 0 && b > a, `could not cut ${from} … ${to} out of ${what}`);
  return text.slice(a, b);
}

function manualClock() {
  const armed = [];
  const wait = (fn, ms) => {
    const timer = { fn, ms, done: false };
    armed.push(timer);
    return timer;
  };
  const fireAll = () => {
    for (const timer of armed.splice(0)) {
      if (timer.done) continue;
      timer.done = true;
      timer.fn();
    }
  };
  return { armed, wait, fireAll };
}

test("a state change in a chat nudges the fleet: turn end, questions, sleep, title and mode", () => {
  const moves = createTurnWatch();
  for (const event of [
    { type: "result" },
    { type: "driver", subtype: "question", id: "q1" },
    { type: "driver", subtype: "question_answered", id: "q1" },
    { type: "driver", subtype: "plan", id: "p1" },
    { type: "driver", subtype: "plan_approved", id: "p1" },
    { type: "driver", subtype: "slept" },
    { type: "driver", subtype: "woke" },
    { type: "driver", subtype: "started" },
    { type: "driver", subtype: "exit" },
    { type: "driver", subtype: "title_changed", title: "Fix the login form" },
    { type: "driver", subtype: "mode_changed", mode: "plan" },
    { type: "driver", subtype: "model_changed", model: "claude-sonnet-4-5" },
    { type: "system", subtype: "background_tasks_changed", tasks: [] }
  ]) assert.equal(moves("demo-chat", event), true, `${event.type}/${event.subtype || ""} should nudge`);
});

test("a plain token delta in a working chat does not nudge, but the first sign of a new turn does", () => {
  const moves = createTurnWatch();
  assert.equal(moves("demo-chat", { type: "stream_event", event: { type: "content_block_delta" } }), true, "the first activity is the turn starting");
  assert.equal(moves("demo-chat", { type: "stream_event", event: { type: "content_block_delta" } }), false);
  assert.equal(moves("demo-chat", { type: "assistant" }), false);
  assert.equal(moves("demo-chat", { type: "user" }), false, "a tool result inside the turn is not a state change");
  assert.equal(moves("demo-chat", { type: "result" }), true);
  assert.equal(moves("demo-chat", { type: "stream_event" }), true, "after the result, the next token starts a new turn");
  assert.equal(moves("demo-chat", { type: "stream_event" }), false);
  assert.equal(moves("other-chat", { type: "stream_event" }), true, "each chat keeps its own turn");
});

test("noise never nudges: ambient system notes, quiet driver notes and replayed history", () => {
  const moves = createTurnWatch();
  moves("demo-chat", { type: "assistant" });
  for (const event of [
    { type: "system", subtype: "init" },
    { type: "system", subtype: "hook_started" },
    { type: "rate_limit_event" },
    { type: "driver", subtype: "presence", watched: true },
    { type: "driver", subtype: "dispatched", cid: "c1" },
    { type: "driver", subtype: "shell", quiet: true },
    { type: "driver", subtype: "warning", message: "a note" },
    { type: "result", replayed: true },
    null,
    "not an event"
  ]) assert.equal(moves("demo-chat", event), false, `${JSON.stringify(event)} should stay quiet`);
});

test("a burst of changes becomes one nudge, sent after the window, to every listener", () => {
  const clock = manualClock();
  const nudges = createFleetNudges({ wait: clock.wait, now: () => 4242 });
  const heard = [[], []];
  nudges.listen((line) => heard[0].push(line));
  nudges.listen((line) => heard[1].push(line));
  for (let i = 0; i < 20; i++) nudges.moved();
  assert.equal(clock.armed.length, 1, "the burst arms one timer");
  assert.equal(clock.armed[0].ms, FLEET_NUDGE_MS);
  assert.deepEqual(heard, [[], []], "nothing leaves before the window closes");
  clock.fireAll();
  assert.deepEqual(heard, [[nudgeLine(4242)], [nudgeLine(4242)]]);
  assert.deepEqual(JSON.parse(heard[0][0]), { type: FLEET_MOVED, at: 4242 });
  nudges.moved();
  assert.equal(clock.armed.length, 1, "a change after the nudge opens a new window");
  clock.fireAll();
  assert.equal(heard[0].length, 2);
});

test("a fleet that keeps moving without rest is nudged at most once a second, and a quiet one is fast again", () => {
  const clock = manualClock();
  let at = 10_000;
  const nudges = createFleetNudges({ wait: clock.wait, now: () => at });
  const heard = [];
  nudges.listen((line) => heard.push(line));
  const delays = [];
  for (let i = 0; i < 12; i++) {
    nudges.moved();
    delays.push(clock.armed.at(-1).ms);
    at += 80;
    clock.fireAll();
  }
  assert.deepEqual(delays.slice(0, FLEET_BURST_NUDGES), Array(FLEET_BURST_NUDGES).fill(FLEET_NUDGE_MS));
  assert.ok(delays.slice(FLEET_BURST_NUDGES).every((ms) => ms === FLEET_CALM_MS), "a loop of cache drops would pull the fleet more than once a second");
  at += FLEET_BURST_WINDOW_MS + 1;
  nudges.moved();
  assert.equal(clock.armed.at(-1).ms, FLEET_NUDGE_MS, "a fleet that went quiet must be quick again");
});

test("the cache is dropped on every change, before any nudge can leave", () => {
  const clock = manualClock();
  const order = [];
  const nudges = createFleetNudges({ wait: clock.wait, invalidate: () => order.push("invalidate") });
  nudges.listen(() => order.push("nudge"));
  nudges.moved();
  nudges.moved();
  clock.fireAll();
  assert.deepEqual(order, ["invalidate", "invalidate", "nudge"]);
});

test("with nobody listening the cache is still dropped, and no timer is armed", () => {
  const clock = manualClock();
  let dropped = 0;
  const nudges = createFleetNudges({ wait: clock.wait, invalidate: () => { dropped += 1; } });
  nudges.moved();
  assert.equal(dropped, 1);
  assert.equal(clock.armed.length, 0);
  const stop = nudges.listen(() => {});
  assert.equal(nudges.listening, 1);
  stop();
  assert.equal(nudges.listening, 0);
});

test("a socket that closes or breaks stops hearing nudges, and a socket that is not open is skipped", () => {
  const clock = manualClock();
  const nudges = createFleetNudges({ wait: clock.wait });
  const ws = Object.assign(new EventEmitter(), { readyState: 1, sent: [], send(line) { this.sent.push(line); } });
  serveFleetNudges(ws, nudges);
  nudges.moved();
  clock.fireAll();
  assert.equal(ws.sent.length, 1);
  ws.readyState = 2;
  nudges.moved();
  clock.fireAll();
  assert.equal(ws.sent.length, 1, "a closing socket is not written to");
  ws.emit("error", new Error("broken pipe"));
  assert.equal(nudges.listening, 0);
  const other = Object.assign(new EventEmitter(), { readyState: 1, send() {} });
  serveFleetNudges(other, nudges);
  other.emit("close");
  assert.equal(nudges.listening, 0);
});

test("the server and the window agree on the path and the message", () => {
  assert.equal(client.FLEET_PATH, FLEET_PATH);
  assert.equal(client.FLEET_MOVED, FLEET_MOVED);
  assert.equal(client.isFleetMoved(nudgeLine(1)), true);
});

test("the server routes /fleet to its own socket next to /pty and /events, and nothing else opens", () => {
  const climb = cut(server, "const climb = (req, socket, head) => {", "\n};", "server.mjs");
  assert.match(climb, /asked\.pathname === "\/pty" \? wss : asked\.pathname === "\/events" \? eventsWss : asked\.pathname === FLEET_PATH \? fleetWss : null/);
  assert.match(climb, /if \(!target\) return socket\.destroy\(\);/);
  assert.match(server, /const fleetWss = new WebSocketServer\(\{ noServer: true, handleProtocols: pickProtocol \}\);/);
  assert.match(server, /fleetWss\.on\("connection", \(ws\) => serveFleetNudges\(ws, fleetNudges\)\);/);
});

test("every change of the fleet goes through one place that drops the cache and nudges", () => {
  assert.doesNotMatch(server.replace(cut(server, "const fleetNudges = createFleetNudges({", "\n});", "server.mjs"), ""), /cache\.at = 0/, "a bare cache drop would change the fleet without telling the window");
  const made = cut(server, "const fleetNudges = createFleetNudges({", "\n});", "server.mjs");
  assert.match(made, /cache\.at = 0;\n\s+fleetCacheGeneration \+= 1;/);
  assert.match(cut(server, "function invalidateFleetCache() {", "\n}", "server.mjs"), /fleetNudges\.moved\(\);/);
});

test("a chat event reaches the desk first, then nudges only when it moves the fleet", () => {
  const hook = cut(server, "  onEvent: (name, event) => {", "\n  },", "server.mjs");
  assert.ok(hook.indexOf("desk.deliver(name, event);") < hook.indexOf("invalidateFleetCache()"));
  assert.match(hook, /if \(seatTurns\(name, event\)\) invalidateFleetCache\(\);/);
});

test("a fleet read that a change overtook is handed back but never kept as fresh", () => {
  const collect = cut(server, "async function collect() {", "\nconst mcpLogins", "server.mjs");
  assert.match(collect, /if \(Date\.now\(\) - cache\.at < 1500 && cache\.data\) return cache\.data;\n  const generation = fleetCacheGeneration;/);
  assert.match(collect, /cache = \{ at: generation === fleetCacheGeneration \? Date\.now\(\) : 0, data \};/);
});

test("every local chat with an event log is followed, so a chat nobody has open still nudges", () => {
  const collect = cut(server, "async function collect() {", "\nconst mcpLogins", "server.mjs");
  assert.match(collect, /if \(structured\) seats\.follow\(name\);/);
});

test("the work the window picks up from the fleet answer nudges as soon as it is asked", () => {
  assert.match(server, /registerBrowserRoutes\(on, \{[^\n]*moved: invalidateFleetCache \}\);/);
  assert.match(server, /registerRenderRoutes\(on, \{[^\n]*moved: invalidateFleetCache \}\);/);
  assert.match(server, /registerDeviceRoutes\(on, \{[^\n]*moved: invalidateFleetCache \}\);/);
  assert.match(server, /registerConfigRoutes\(on, \{[^\n]*moved: invalidateFleetCache \}\);/);
  assert.match(server, /writeLinks: async \(list\) => \{ await writePrLinks\(list\); invalidateFleetCache\(\); \}/);
});

test("a nudge crosses the Electron relay on /fleet, the same bridge /events uses", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "fleet-"));
  const sock = join(dir, "h.sock");
  const nudges = createFleetNudges({ delayMs: 0 });
  const doors = new WebSocketServer({ noServer: true });
  doors.on("connection", (ws) => serveFleetNudges(ws, nudges));
  const http = createServer();
  http.on("upgrade", (req, socket, head) => {
    if (new URL(req.url, "http://localhost").pathname !== FLEET_PATH) return socket.destroy();
    doors.handleUpgrade(req, socket, head, (ws) => doors.emit("connection", ws, req));
  });
  await new Promise((done) => http.listen(sock, done));
  t.after(() => {
    for (const one of doors.clients) one.terminate();
    doors.close();
    http.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const handlers = new Map();
  const ipcMain = { on: (channel, fn) => handlers.set(channel, fn) };
  const heard = [];
  let wake = () => {};
  const sender = {
    isDestroyed: () => false,
    send: (channel, id, payload, page) => {
      heard.push({ channel, id, payload, page });
      wake();
    }
  };
  const next = (channel) => new Promise((done) => {
    const look = () => {
      const found = heard.find((one) => one.channel === channel);
      if (found) return done(found);
      wake = look;
    };
    look();
  });
  const wired = relay.wireTerminals({ ipcMain, socketPath: sock });
  t.after(() => { for (const key of [...wired.links.keys()]) wired.drop(key); });

  handlers.get("hive:open")({ sender }, 1, FLEET_PATH, "page-a");
  await next("hive:open");
  assert.equal(nudges.listening, 1, "the server holds the socket by the time the window hears it open");
  nudges.moved();
  const data = await next("hive:data");
  assert.equal(data.page, "page-a");
  assert.equal(client.isFleetMoved(data.payload), true);
});
