import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTraces, stallKind } from "../lib/traces.mjs";

test("a span is written to the local file and the summary ranks routes by their slow tail", () => {
  const dir = mkdtempSync(join(tmpdir(), "traces-"));
  const clock = { t: 1000 };
  const traces = createTraces({ dir, now: () => clock.t });
  for (const ms of [10, 20, 30, 900]) {
    const end = traces.span("http", { method: "GET", route: "/api/hive" });
    clock.t += ms;
    end({ status: 200 });
  }
  const end = traces.span("http", { method: "POST", route: "/api/say" });
  clock.t += 50;
  end({ status: 500 });
  traces.write({ name: "event_loop.stall", start: 1, ms: 2500 });
  const said = traces.summary();
  assert.equal(said.stalls, 1);
  assert.deepEqual(said.routes[0], { route: "GET /api/hive", n: 4, errors: 0, p50: 30, p95: 900, max: 900 });
  assert.equal(said.routes[1].errors, 1);
});

test("the file rotates by size and keeps a bounded number of old files", async () => {
  const dir = mkdtempSync(join(tmpdir(), "traces-"));
  const traces = createTraces({ dir, fileMax: 200, kept: 3 });
  for (let i = 0; i < 60; i++) traces.write({ name: "x", start: i, ms: 1, pad: "y".repeat(40) });
  await traces.settle();
  assert.ok(existsSync(join(dir, "traces.ndjson")));
  assert.ok(existsSync(join(dir, "traces.2.ndjson")));
  assert.equal(existsSync(join(dir, "traces.3.ndjson")), false);
});

test("with an OTLP endpoint the spans leave in batches as OTLP JSON", async () => {
  const dir = mkdtempSync(join(tmpdir(), "traces-"));
  const sent = [];
  const traces = createTraces({ dir, otlp: "http://signoz:4318/", send: async (url, body) => sent.push([url, JSON.parse(body)]) });
  traces.write({ name: "http", start: 1000, ms: 5, method: "GET", route: "/api/hive", status: 200 });
  assert.equal(await traces.flush(), 1);
  assert.equal(sent[0][0], "http://signoz:4318/v1/traces");
  const span = sent[0][1].resourceSpans[0].scopeSpans[0].spans[0];
  assert.equal(span.name, "GET /api/hive");
  assert.equal(span.endTimeUnixNano, "1005000000");
  assert.equal(await traces.flush(), 0);
});

const linesIn = (dir) => {
  try { return readFileSync(join(dir, "traces.ndjson"), "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)); } catch { return []; }
};

test("a span does not touch the disk when it ends: spans wait and go to the file together", async () => {
  const dir = mkdtempSync(join(tmpdir(), "traces-"));
  const traces = createTraces({ dir, flushMs: 60000 });
  for (let i = 0; i < 5; i++) traces.write({ name: "http", start: i, ms: 1, route: "/api/hive" });
  assert.equal(existsSync(join(dir, "traces.ndjson")), false, "nothing was written while the request was ending");
  assert.equal(traces.read().length, 5, "what waits is still read");
  assert.equal(traces.summary().routes[0].n, 5);
  await traces.settle();
  assert.deepEqual(linesIn(dir).map((one) => one.start), [0, 1, 2, 3, 4]);
  assert.equal(traces.read().length, 5, "and it is not counted twice once it is on the disk");
});

test("spans that pile up go to the file before the clock asks", async () => {
  const dir = mkdtempSync(join(tmpdir(), "traces-"));
  const traces = createTraces({ dir, flushMs: 60000, flushAt: 3 });
  traces.write({ name: "a", start: 1, ms: 1 });
  traces.write({ name: "b", start: 2, ms: 1 });
  assert.equal(existsSync(join(dir, "traces.ndjson")), false);
  traces.write({ name: "c", start: 3, ms: 1 });
  await traces.settle();
  assert.deepEqual(linesIn(dir).map((one) => one.name), ["a", "b", "c"]);
});

test("the clock sends what waits without anyone asking", async () => {
  const dir = mkdtempSync(join(tmpdir(), "traces-"));
  const traces = createTraces({ dir, flushMs: 5 });
  traces.write({ name: "a", start: 1, ms: 1 });
  await new Promise((done) => setTimeout(done, 60));
  await traces.settle();
  assert.deepEqual(linesIn(dir).map((one) => one.name), ["a"]);
});

test("a folder that cannot be written loses the spans and keeps the server going", async () => {
  const traces = createTraces({ dir: join(fileURLToPath(import.meta.url), "never"), flushAt: 1 });
  traces.write({ name: "a", start: 1, ms: 1 });
  await traces.settle();
  assert.deepEqual(traces.read(), []);
});

test("a stall says whether the server's own code held the loop or the process was not running", () => {
  assert.equal(stallKind({ ms: 4000, cpuUserMs: 3600, cpuSystemMs: 200 }), "busy");
  assert.equal(stallKind({ ms: 273086, cpuUserMs: 2, cpuSystemMs: 5 }), "away");
  assert.equal(stallKind({ ms: 2500 }), "away");
  const dir = mkdtempSync(join(tmpdir(), "traces-"));
  const traces = createTraces({ dir });
  traces.write({ name: "event_loop.stall", start: 1, ms: 3000, cpuUserMs: 2900, cpuSystemMs: 0, kind: "busy" });
  traces.write({ name: "event_loop.stall", start: 2, ms: 60000, cpuUserMs: 3, cpuSystemMs: 4, kind: "away" });
  traces.write({ name: "event_loop.stall", start: 3, ms: 9000, cpuUserMs: 10, cpuSystemMs: 10 });
  const said = traces.summary();
  assert.deepEqual([said.stalls, said.busy, said.away], [3, 1, 2]);
});

test("the loop watcher writes a late beat down with the processor time it used", () => {
  const dir = mkdtempSync(join(tmpdir(), "traces-"));
  const clock = { t: 0 };
  let beat = null;
  const traces = createTraces({ dir, now: () => clock.t });
  traces.watchLoop({ every: 500, stall: 2000, later: (fn) => { beat = fn; return {}; } });
  clock.t = 500;
  beat();
  clock.t = 4000;
  beat();
  const stalls = traces.read().filter((one) => one.name === "event_loop.stall");
  assert.equal(stalls.length, 1);
  assert.equal(stalls[0].ms, 3000);
  assert.equal(stalls[0].kind, "away");
});
