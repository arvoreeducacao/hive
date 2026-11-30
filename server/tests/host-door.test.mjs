import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { doorOf, listenOn, multiplexerOf, writeDoorFile } from "../server.mjs";
import { execFileOf } from "../rex-launcher.mjs";

test("a host server asked for port 0 listens on a free port of 127.0.0.1 and says which", async () => {
  const door = doorOf({ PORT: "0", HIVE_BROKER_BIND: "127.0.0.1" });
  assert.deepEqual(door, { kind: "port", port: 0, host: "127.0.0.1" });
  const http = createServer((req, res) => res.end("ok"));
  const opened = await listenOn(http, door);
  assert.ok(opened.port > 0);
  assert.equal(opened.port, http.address().port);
  await new Promise((done) => http.close(done));
});

test("the door file holds the port and the key, and only its owner reads it", () => {
  const dir = mkdtempSync(join(tmpdir(), "host-door-"));
  const file = join(dir, "server.door");
  assert.equal(writeDoorFile("", { port: 1, fingerprint: "x" }), false);
  assert.equal(writeDoorFile(file, { port: 41001, fingerprint: "SHA256:abc" }), true);
  assert.equal(readFileSync(file, "utf8"), "41001 SHA256:abc\n");
  assert.equal(statSync(file).mode & 0o777, 0o600);
  rmSync(dir, { recursive: true, force: true });
});

test("the host server runs its seats in rex only when the start script asks and rex is there", () => {
  assert.equal(multiplexerOf({}).kind, "tmux");
  assert.equal(multiplexerOf({ HIVE_MULTIPLEXER: "tmux" }).kind, "tmux");
  const missing = multiplexerOf({ HIVE_MULTIPLEXER: "rex", HIVE_STATE_DIR: "/tmp/x" }, { setUp: () => ({ error: "rex is not on the PATH" }) });
  assert.deepEqual([missing.kind, missing.mux], ["tmux", null]);
  assert.match(missing.why, /rex is not on the PATH/);
  const broken = multiplexerOf({ HIVE_MULTIPLEXER: "rex", HIVE_STATE_DIR: "/tmp/x" }, { setUp: () => { throw new Error("no room"); } });
  assert.match(broken.why, /no room/);
  const mux = { run: async () => ({ code: 0, out: "", err: "" }) };
  let home = "";
  const taken = multiplexerOf({ HIVE_MULTIPLEXER: "Rex", HIVE_STATE_DIR: "/tmp/state" }, { setUp: (asked) => { home = asked.home; return { mux }; } });
  assert.equal(taken.kind, "rex");
  assert.equal(taken.mux, mux);
  assert.equal(home, "/tmp/state");
});

test("the rex layer answers like execFile, so seats and terminals take it without knowing", async () => {
  const said = [];
  const mux = { run: async (args) => (args[0] === "fail" ? { code: 1, out: "", err: "can't find window: x\n" } : args[0] === "attach-session" ? { attach: { blockId: "b" } } : { code: 0, out: `ran ${args.join(" ")}\n`, err: "" }) };
  const run = execFileOf(mux);
  const call = (args) => new Promise((done) => run("tmux", args, { timeout: 1000 }, (wrong, out, err) => done({ wrong, out, err })));
  said.push(await call(["list-windows", "-t", "s"]));
  said.push(await call(["fail"]));
  said.push(await call(["attach-session", "-t", "s"]));
  assert.equal(said[0].wrong, null);
  assert.equal(said[0].out, "ran list-windows -t s\n");
  assert.equal(said[1].wrong.code, 1);
  assert.match(said[1].wrong.message, /can't find window: x/);
  assert.match(said[2].wrong.message, /attaching needs a terminal/);
});
