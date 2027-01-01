import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { DOOR_SESSION, createRexHost, creationOf, forwardArgs, isRexHostId, logWindowScript, rexHostIdOf, rexHostsOf, rexReason, runArgs } from "../lib/rex-host.mjs";
import { hostIdOf } from "../lib/host-book.mjs";
import { roomyLookScript, unpackInstallScript, whatTheHostLacks } from "../lib/ssh-host.mjs";

const KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFakeKeyForTheTestsOnly0000000000000000000";
const FINGERPRINT = "SHA256:" + "A".repeat(43);
const OTHER = "SHA256:" + "B".repeat(43);

const HOSTS_JSON = JSON.stringify({
  home: { label: "", endpoint: "unix:///tmp/rex.sock", this_machine: true },
  hosts: [
    { host: { id: "host:1", label: "studio", endpoints: ["ssh://rita@studio.local"] }, from: "home" },
    { host: { id: "host:2", label: "rita@10.0.0.5", endpoints: ["ssh://rita@10.0.0.5"] }, from: "home" },
    { host: { id: "host:3", label: "studio", endpoints: ["ssh://rita@studio.lan"] }, from: "this machine" },
    { host: { id: "host:4", label: "bad name; rm -rf", endpoints: [] }, from: "home" }
  ]
});

function serverDir() {
  const dir = mkdtempSync(join(tmpdir(), "rex-host-server-"));
  writeFileSync(join(dir, "server.mjs"), "export {};\n");
  writeFileSync(join(dir, "package-lock.json"), "{}\n");
  mkdirSync(join(dir, "node_modules"));
  return dir;
}

const facts = (pairs) => Object.entries(pairs).map(([key, value]) => `hive:${key}=${value}`).join("\n") + "\n";

function fakeRexWorld({ installed = false, key = FINGERPRINT, behind = FINGERPRINT, sessionThere = false, down = "" } = {}) {
  const calls = [];
  const scripts = [];
  const blocks = new Map();
  const forwards = [];
  const copies = [];
  let next = 1;
  let session = sessionThere;
  let serverPort = 41001;
  const answer = (done, ok, out, err = "") => setImmediate(() => done(ok ? null : Object.assign(new Error(err || "failed"), { code: 1 }), out, err));

  const exec = (file, args, options, done) => {
    calls.push({ file, args });
    if (file === "tar") return answer(done, true, "");
    if (down) return answer(done, false, "", down);
    const [, , verb, sub] = args;
    if (verb === "window" && sub === "ls") return session ? answer(done, true, JSON.stringify({ windows: [] })) : answer(done, false, "", `Error: session target "${DOOR_SESSION}" not found`);
    if (verb === "new") { session = true; return answer(done, true, JSON.stringify({ session_id: "session:1" })); }
    if (verb === "run") {
      const script = args[args.length - 1];
      scripts.push(script);
      const id = next++;
      let said;
      if (script.includes("npm ci")) {
        installed = true;
        said = facts({ installed: 1, started: 1, port: serverPort, key, hub: 0 });
      } else {
        said = facts({ home: "/home/rita", node: "22.4.0", npm: 1, tmux: 0, git: 1, tar: 1, claude: 1, rex: 1, ready: installed ? 1 : 0, ...(installed ? { started: 1, port: serverPort, key } : {}) });
      }
      blocks.set(`block:${id}`, said);
      return answer(done, true, JSON.stringify({ window_id: `window:${id}`, block_ids: [`block:${id}`] }, null, 2));
    }
    if (verb === "capture") return answer(done, true, blocks.get(args[args.indexOf("-b") + 1]) || "");
    if (verb === "window" && sub === "close") return answer(done, true, "");
    if (verb === "cp") { copies.push(args.slice(5)); return answer(done, true, ""); }
    return answer(done, false, "", `fake rex does not know ${args.join(" ")}`);
  };

  const spawn = (file, args) => {
    const child = new EventEmitter();
    child.args = args;
    child.stderr = new EventEmitter();
    child.signals = [];
    child.kill = (signal) => { child.signals.push(signal); setImmediate(() => child.emit("close", 0)); return true; };
    forwards.push(child);
    return child;
  };

  const fetchImpl = async (url) => {
    const live = forwards.some((child) => !child.signals.length);
    if (!live) throw new Error("connection refused");
    if (url.endsWith("/health")) return { ok: true, json: async () => ({ ok: true }) };
    if (url.endsWith("/api/broker")) return { ok: true, json: async () => ({ fingerprint: behind }) };
    return { ok: false };
  };

  return {
    exec, spawn, fetchImpl, calls, scripts, forwards, copies,
    restartServer: (port) => { serverPort = port; },
    setBehind: (value) => { behind = value; }
  };
}

function hostIn(world, more = {}) {
  return createRexHost({
    asked: "rex:studio",
    publicKey: KEY,
    serverDir: serverDir(),
    name: "rita",
    rexBin: "rex",
    exec: world.exec,
    spawn: world.spawn,
    env: {},
    fetchImpl: world.fetchImpl,
    pickPort: async () => 52000,
    makeTemp: () => mkdtempSync(join(tmpdir(), "rex-host-pack-")),
    wait: async () => {},
    ...more
  });
}

test("a Rex host has an id of its own, and only names the Hive can carry", () => {
  assert.deepEqual(rexHostIdOf("rex:studio"), { ok: true, id: "rex:studio", label: "studio" });
  assert.deepEqual(rexHostIdOf("rita@10.0.0.5"), { ok: true, id: "rex:rita@10.0.0.5", label: "rita@10.0.0.5" });
  assert.equal(rexHostIdOf("rex:").ok, false);
  assert.equal(rexHostIdOf("rex:a b").ok, false);
  assert.equal(rexHostIdOf("rex:-S").ok, false);
  assert.equal(isRexHostId("rex:studio"), true);
  assert.equal(isRexHostId("rita@studio"), false);
  assert.deepEqual(hostIdOf("rex:studio"), { ok: true, id: "rex:studio", label: "studio" });
  assert.equal(hostIdOf("rita@studio").id, "rita@studio");
});

test("two Rex hosts that reach the same machine are one host of the Hive, the first Rex lists", () => {
  const twice = JSON.stringify({ hosts: [
    { host: { label: "192.168.0.86", endpoints: ["ssh://rita@192.168.0.86"] } },
    { host: { label: "rita@192.168.0.86", endpoints: ["SSH://rita@192.168.0.86/"] } },
    { host: { label: "studio", endpoints: ["ssh://rita@studio.local", "ssh://rita@10.0.0.9"] } },
    { host: { label: "studio-lan", endpoints: ["ssh://rita@10.0.0.9"] } },
    { host: { label: "no-address-a", endpoints: [] } },
    { host: { label: "no-address-b" } }
  ] });
  assert.deepEqual(rexHostsOf(twice).map((one) => one.label), ["192.168.0.86", "studio", "no-address-a", "no-address-b"]);
});

test("the hosts Rex lists become hosts of the Hive, once each, and odd names stay out", () => {
  assert.deepEqual(rexHostsOf(HOSTS_JSON), [
    { id: "rex:studio", label: "studio", endpoint: "ssh://rita@studio.local" },
    { id: "rex:rita@10.0.0.5", label: "rita@10.0.0.5", endpoint: "ssh://rita@10.0.0.5" }
  ]);
  assert.deepEqual(rexHostsOf("not json"), []);
  assert.deepEqual(rexHostsOf(JSON.stringify({ hosts: null })), []);
});

test("what rex says when a host is away reads like the ssh path, so the Hive knocks again", () => {
  assert.match(rexReason('Error: host "studio" could not be reached:\n  ssh://rita@studio: ssh: connect to host studio port 22: Host is down', "studio"), /did not answer on the network/);
  assert.match(rexReason("dial tcp: lookup studio: no such host", "studio"), /no machine answers to the name/);
  assert.match(rexReason("Permission denied (publickey)", "studio"), /refused this machine's key/);
  assert.match(rexReason("spawn rex ENOENT", "studio"), /no rex command/);
  assert.equal(rexReason("Error: something new", "studio"), "something new");
});

test("the window and block rex made are read from what run printed, even when the script failed", () => {
  assert.deepEqual(creationOf('{\n  "window_id": "window:9",\n  "block_ids": [\n    "block:7"\n  ]\n}\n'), { windowId: "window:9", blockId: "block:7" });
  assert.deepEqual(creationOf(""), { windowId: "", blockId: "" });
});

test("every call to the host names it and keeps to the Hive's own session there", () => {
  assert.deepEqual(runArgs("studio", "echo hi"), ["-S", "studio", "run", "-s", DOOR_SESSION, "--wait", "--json", "--keep-open", "--focus=false", "--shell=none", "--", "/bin/sh", "-c", "echo hi"]);
  assert.deepEqual(forwardArgs("studio", { localPort: 52000, hostPort: 41001 }), ["-S", "studio", "forward", "new", "-L", "127.0.0.1:52000:127.0.0.1:41001", "-s", DOOR_SESSION]);
  const tail = logWindowScript(".hive-host");
  assert.equal(spawnSync("sh", ["-n"], { input: tail }).status, 0);
  assert.match(tail, /exec tail -n 200 -F "\$HOME"\/'\.hive-host'\/server\.log/);
});

test("the scripts for a Rex host are plain sh, ask for a port and Rex, and start the server out of the block", () => {
  const asked = { key: KEY, name: "rita", stamp: "abc", door: "port", mux: "rex" };
  for (const script of [roomyLookScript(asked), unpackInstallScript(asked)]) {
    const parsed = spawnSync("sh", ["-n"], { input: script });
    assert.equal(parsed.status, 0, String(parsed.stderr));
    assert.match(script, /\nDOOR='port'\nMUX='rex'\nDETACH='/);
    assert.match(script, /PORT=0 HIVE_BROKER_BIND=127\.0\.0\.1 HIVE_BROKER_DOOR_FILE="\$root\/server\.door"/);
    assert.match(script, /node -e "\$DETACH" "\$root\/server\.log" node "\$root\/server\/server\.mjs" > "\$pidfile"/);
  }
  assert.match(unpackInstallScript(asked), /tar -xzf "\$root\/server\.tgz" -C "\$root\/server\.new"/);
  assert.match(roomyLookScript({ key: KEY, name: "rita", stamp: "abc" }), /\nDOOR='socket'\nMUX=''\n/);
});

test("the start helper detaches the server, so it outlives the Rex block, and leaves the block's REX_ variables behind", async () => {
  const dir = mkdtempSync(join(tmpdir(), "rex-detach-"));
  const log = join(dir, "log");
  const { DETACH } = await import("../lib/ssh-host.mjs");
  const ran = spawnSync(process.execPath, ["-e", DETACH, log, process.execPath, "-e", "console.log(JSON.stringify({ sid: process.getuid ? 1 : 0, block: process.env.REX_BLOCK || '', server: process.env.REX_SERVER || '' }))"], { env: { ...process.env, REX_BLOCK: "block:1", REX_SERVER: "unix:///x" }, encoding: "utf8" });
  assert.match(ran.stdout, /^\d+$/);
  const { readFileSync } = await import("node:fs");
  let said = "";
  for (let at = 0; at < 50 && !said; at += 1) {
    await new Promise((done) => setTimeout(done, 40));
    said = readFileSync(log, "utf8");
  }
  assert.deepEqual(JSON.parse(said), { sid: 1, block: "", server: "unix:///x" });
  rmSync(dir, { recursive: true, force: true });
});

test("a host without tmux still runs seats when it has rex", () => {
  const whole = { node: "22.4.0", npm: "1", tmux: "0", git: "1", tar: "1", rex: "1" };
  assert.equal(whatTheHostLacks(whole, { rex: true }), "");
  assert.match(whatTheHostLacks(whole), /missing tmux/);
  assert.match(whatTheHostLacks({ ...whole, rex: "0" }, { rex: true }), /missing tmux/);
});

test("the first visit copies the server with rex cp, installs it, opens a Rex tunnel and keeps the key the server started with", async () => {
  const world = fakeRexWorld();
  const ups = [];
  const host = hostIn(world, { onUp: (url) => ups.push(url) });
  const url = await host.reach(5000);
  assert.equal(host.status().error, "");
  assert.equal(url, "http://127.0.0.1:52000");
  assert.deepEqual(ups, [url]);
  assert.equal(host.key(), FINGERPRINT);
  assert.equal(host.status().via, "rex");
  assert.ok(world.calls.some((one) => one.args.includes("new") && one.args.includes(DOOR_SESSION)), "the Hive's session on the host was made");
  assert.equal(world.copies.length, 1);
  assert.match(world.copies[0][1], /^:\/home\/rita\/\.hive-host\/server\.tgz$/);
  assert.equal(world.scripts.length, 2);
  assert.ok(world.scripts[1].includes("npm ci"));
  assert.deepEqual(world.forwards[0].args, forwardArgs("studio", { localPort: 52000, hostPort: 41001 }));
  const closed = world.calls.filter((one) => one.args[2] === "window" && one.args[3] === "close").length;
  assert.equal(closed, 2, "every script window is closed once read");
});

test("a server that answers with another key is refused, and the tunnel is closed", async () => {
  const world = fakeRexWorld({ installed: true, sessionThere: true, behind: OTHER });
  const host = hostIn(world);
  assert.equal(await host.reach(5000), "");
  assert.match(host.status().error, /answered with a key it did not start with/);
  assert.equal(host.key(), "");
  assert.deepEqual(world.forwards[0].signals, ["SIGINT"]);
});

test("a host that is away says so in the words that make the Hive knock again", async () => {
  const world = fakeRexWorld({ down: 'Error: host "studio" could not be reached: ssh: connect to host studio port 22: Host is down' });
  const host = hostIn(world);
  assert.equal(await host.reach(5000), "");
  assert.equal(host.status().away, true);
});

test("a check that fails marks the host down but keeps the Rex tunnel, which reconnects on its own", async () => {
  const world = fakeRexWorld({ installed: true, sessionThere: true });
  let healthy = true;
  const host = hostIn(world, { fetchImpl: async (url) => {
    if (url.endsWith("/health") && !healthy) throw new Error("reset");
    return world.fetchImpl(url);
  } });
  assert.ok(await host.reach(5000));
  healthy = false;
  assert.equal(await host.alive(), false);
  assert.equal(host.status().phase, "down");
  assert.deepEqual(world.forwards[0].signals, []);
  healthy = true;
  assert.ok(await host.again());
  assert.equal(world.forwards.length, 1, "the same tunnel carries on when the server kept its port");
  world.restartServer(41002);
  healthy = false;
  await host.alive();
  healthy = true;
  assert.ok(await host.again());
  assert.equal(world.forwards.length, 2, "a server on a new port gets a new tunnel");
  assert.deepEqual(world.forwards[0].signals, ["SIGINT"]);
});

test("stopping the host closes its tunnel the way rex closes the tunnel's blocks", async () => {
  const world = fakeRexWorld({ installed: true, sessionThere: true });
  const host = hostIn(world);
  assert.ok(await host.reach(5000));
  host.stop();
  assert.deepEqual(world.forwards[0].signals, ["SIGINT"]);
  assert.equal(host.status().phase, "idle");
  assert.equal(host.key(), "");
});

test("the app takes a Rex host through Rex, lists Rex hosts only with Rex on, and refuses a server with another key", async () => {
  const { readFileSync } = await import("node:fs");
  const here = new URL("..", import.meta.url).pathname;
  const server = readFileSync(join(here, "server.mjs"), "utf8");
  const draft = readFileSync(join(here, "src", "app", "draft-seat.js"), "utf8");
  const { PT_BR } = await import("../assets/i18n.mjs");
  assert.match(server, /const make = isRexHostId\(id\) \? createRexHost : createSshHost;/);
  assert.match(server, /return !IS_WINDOWS && multiplexerSetting\(CONFIG_FILE\) === "rex" && Boolean\(findOnPath\("rex", process\.env\.PATH\)\);/);
  assert.match(server, /return rexHostsSeen\.wanted \? rexHostsSeen\.hosts : \[\];/);
  assert.match(server, /if \(!listed\.some\(\(one\) => one\.id === read\.id\)\) return \{ error: `Rex has no host called \$\{read\.label\} — add it in Rex first` \};/);
  assert.match(server, /if \(pinned && \(found\.key !== pinned \|\| found\.stale\)\)/);
  assert.match(server, /refreshRexHosts\(\)\.catch\(\(\) => \{\}\);\nif \(SSH_ASKED\)/);
  assert.match(draft, /tag: one\.rex \? "Rex" : ""/);
  assert.match(draft, /!one\.seed && !one\.seats && one\.kept !== false \?/);
  for (const phrase of ["{host}, a host you set up in Rex", "On, the hosts you set up in Rex also show up as hosts for a new chat. The Hive reaches them through Rex instead of its own ssh, and their chats run in the Rex of that computer."]) {
    assert.ok(PT_BR[phrase], `no portuguese for: ${phrase}`);
  }
});
