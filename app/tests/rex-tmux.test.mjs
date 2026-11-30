import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { EventEmitter } from "node:events";

import { chainOf, createRexTmux, expandFormat, fileStore, keyData, launchArgv, paintScreen, parseArgs, parseTarget, rexCliEnv, screenLines, snapshotEnv, stripEscapes } from "../../server/rex-tmux.mjs";
import { chooseMultiplexer, findOnPath, launcherScript, multiplexerSetting, rexSeatsHeld } from "../lib/multiplexer.mjs";
import { watchBlock } from "../../server/rex-tmux-main.mjs";

const NEW_SESSION = "new-session";
const KILL_SESSION = "kill-session";

function memoryStore() {
  const kinds = new Map();
  const files = new Map();
  const bucket = (kind) => {
    if (!kinds.has(kind)) kinds.set(kind, new Map());
    return kinds.get(kind);
  };
  return {
    files,
    read: (kind, key) => (bucket(kind).has(key) ? structuredClone(bucket(kind).get(key)) : null),
    write: (kind, key, value) => { bucket(kind).set(key, structuredClone(value)); },
    remove: (kind, key) => { bucket(kind).delete(key); },
    envFile: (text) => {
      const name = `/state/envfiles/${files.size + 1}.env`;
      files.set(name, text);
      return name;
    },
    dropEnvFile: (file) => { files.delete(file); },
    has: (kind, key) => bucket(kind).has(key),
    list: (kind) => [...bucket(kind).keys()]
  };
}

function fakeRex({ inside = null } = {}) {
  const sessions = [];
  const blocks = new Map();
  const calls = [];
  let next = 1;
  const id = (kind) => `${kind}:0000-${String(next++).padStart(4, "0")}`;
  const ok = (value) => ({ ok: true, code: 0, out: JSON.stringify(value), error: "" });
  const missing = (what) => ({ ok: false, code: 3, out: "", error: `Error: session target "${what}" not found` });
  const sessionOf = (target) => sessions.find((one) => one.label === target || one.id === target);
  const addWindow = (session, label, argv) => {
    const window = { id: id("window"), label, blockId: id("block"), argv };
    blocks.set(window.blockId, { content: "", rows: 24, cols: 80, child: { name: "node", cwd: "/work" }, lastExit: null, writes: [] });
    session.windows.push(window);
    return window;
  };
  async function rex(args) {
    calls.push(args);
    const [a, b] = args;
    if (a === "ls") return ok({ sessions: sessions.map((one) => ({ session_id: one.id, label: one.label })) });
    if (a === "new") {
      const label = args[1];
      const session = { id: id("session"), label, windows: [] };
      sessions.push(session);
      const window = addWindow(session, args[args.indexOf("--window") + 1], args.slice(args.indexOf("--") + 1));
      return ok({ session_id: session.id, initial_windows: [{ window_id: window.id, block_ids: [window.blockId] }] });
    }
    if (a === "window" && b === "ls") {
      const session = sessionOf(args[3]);
      if (!session) return missing(args[3]);
      return ok({ session_id: session.id, label: session.label, windows: session.windows.map((window) => ({ window_id: window.id, label: window.label, focused_block_id: window.blockId })) });
    }
    if (a === "window" && b === "new") {
      const session = sessionOf(args[3]);
      if (!session) return missing(args[3]);
      const window = addWindow(session, args[4], args.slice(args.indexOf("--") + 1));
      return ok({ window_id: window.id, block_ids: [window.blockId] });
    }
    if (a === "window" && b === "close") {
      const scoped = args[2] === "-s";
      const target = scoped ? args[4] : args[2];
      const scope = scoped ? args[3] : inside;
      const searched = scope ? sessions.filter((one) => one.label === scope || one.id === scope) : sessions;
      const holder = searched.find((one) => one.windows.some((window) => window.id === target));
      if (!holder) return { ok: false, code: 3, out: "", error: `Error: window target "${target}" not found` };
      holder.windows = holder.windows.filter((window) => window.id !== target);
      return ok({});
    }
    if (a === "kill") {
      const at = sessions.findIndex((one) => one.label === args[1] || one.id === args[1]);
      if (at < 0) return missing(args[1]);
      sessions.splice(at, 1);
      return ok({});
    }
    if (a === "block" && b === "call") {
      const block = blocks.get(args[3]);
      if (!block) return { ok: false, code: 3, out: "", error: "block not found" };
      const method = args[4];
      const input = args[5] ? JSON.parse(args[5]) : {};
      if (method === "process") return ok({ child: block.child, foreground: block.child, last_exit: block.lastExit });
      if (method === "write") { block.writes.push(input.data); return ok({ bytes_written: input.data.length }); }
      if (method === "size") return ok({ columns: block.cols, rows: block.rows });
      if (method === "resize") { block.cols = input.columns; block.rows = input.rows; return ok({}); }
      if (method === "format") return ok({ content: block.content + (input.extra_cursor ? "\x1b[2;3H" : "") });
    }
    return { ok: false, code: 1, out: "", error: `fake rex does not know ${args.join(" ")}` };
  }
  return { rex, sessions, blocks, calls };
}

function fakeTmux(windowsBySession = {}) {
  const calls = [];
  async function real(args) {
    calls.push(args);
    const [command] = args;
    if (command === "list-sessions") {
      const format = args[args.indexOf("-F") + 1];
      return { ok: true, code: 0, out: Object.keys(windowsBySession).map((name, at) => expandFormat(format, { session_name: name, session_id: `$${at}` })).join("\n") + "\n", error: "" };
    }
    if (command === "list-windows") {
      const session = args[args.indexOf("-t") + 1].replace(/^=/, "");
      const format = args[args.indexOf("-F") + 1];
      const names = windowsBySession[session] || [];
      return { ok: true, code: 0, out: names.map((name) => expandFormat(format, { window_name: name, pane_dead: "0" })).join("\n") + "\n", error: "" };
    }
    return { ok: true, code: 0, out: `real ${command}\n`, error: "" };
  }
  return { real, calls };
}

function setup({ real = null, inside = null, spawn = null, wait = undefined, env = { HOME: "/home/someone", PATH: "/shim:/usr/bin", TMUX: "/tmp/tmux-1", TERM: "xterm", SECRET_REF: "op://vault/item" } } = {}) {
  const fake = fakeRex({ inside });
  const store = memoryStore();
  const mux = createRexTmux({ rex: fake.rex, real: real?.real || null, store, env, spawn, wait });
  return { fake, store, mux };
}

function fakeSpawn() {
  const started = [];
  const spawn = (file, args) => {
    const child = new EventEmitter();
    child.file = file;
    child.args = args;
    child.written = [];
    child.ended = false;
    child.stdin = new EventEmitter();
    child.stdin.write = (text) => { child.written.push(text); return true; };
    child.stdin.end = () => { child.ended = true; };
    started.push(child);
    return child;
  };
  return { spawn, started };
}

test("flags combine, values attach, and -t=name keeps the exact marker", () => {
  assert.deepEqual(parseArgs("set-environment", ["-gu", "KEY"]), { flags: { g: true, u: true }, positional: ["KEY"] });
  assert.deepEqual(parseArgs("has-session", ["-t=autopush"]), { flags: { t: "=autopush" }, positional: [] });
  assert.deepEqual(parseArgs("send-keys", ["-t", "hive-local:=seat", "-l", "hello world "]), { flags: { t: "hive-local:=seat", l: true }, positional: ["hello world "] });
  assert.deepEqual(parseArgs("capture-pane", ["-p", "-e", "-S", "-400", "-t", "s:=w"]), { flags: { p: true, e: true, S: "-400", t: "s:=w" }, positional: [] });
});

test("targets read the way tmux reads them", () => {
  assert.deepEqual(parseTarget("hive-local:=seat"), { session: "hive-local", sessionExact: false, window: "seat", windowExact: true });
  assert.deepEqual(parseTarget("=autopush"), { session: "autopush", sessionExact: true, window: null, windowExact: false });
  assert.deepEqual(parseTarget("hive-local:"), { session: "hive-local", sessionExact: false, window: null, windowExact: false });
  assert.deepEqual(parseTarget("@1234-abcd"), { windowId: "1234-abcd" });
  assert.deepEqual(parseTarget("$99"), { sessionId: "99" });
});

test("formats expand short and long names, and ## stays a hash", () => {
  const fields = { window_name: "seat", pane_dead: "0", pane_current_command: "node", pane_start_command: "cd /x && node d" };
  assert.equal(expandFormat("#W\t#{pane_dead}\t#{pane_current_command}\t#{pane_start_command}", fields), "seat\t0\tnode\tcd /x && node d");
  assert.equal(expandFormat("## #{unknown}", fields), "# ");
});

test("keys become the bytes a terminal reads", () => {
  assert.equal(keyData({ l: true }, ["hello "]), "hello ");
  assert.equal(keyData({}, ["Enter"]), "\r");
  assert.equal(keyData({}, ["C-c"]), "\x03");
  assert.equal(keyData({}, ["y", "Enter"]), "y\r");
  assert.equal(keyData({ H: true }, ["68", "69"]), "hi");
});

test("the screen is the last rows of the padded vt content, plus the history asked", () => {
  const content = "old1\r\nold2\r\nline1\r\nline2\r\n\r\n";
  assert.deepEqual(screenLines(content, 3), ["line1", "line2", ""]);
  assert.deepEqual(screenLines(content, 3, 1), ["old2", "line1", "line2", ""]);
  assert.equal(stripEscapes("\x1b[1;31mred\x1b[0m \x1b]0;title\x07ok"), "red ok");
});

test("the env a window starts with leaves tmux and terminal variables behind", () => {
  const kept = snapshotEnv({ HOME: "/h", TMUX: "x", TMUX_PANE: "%1", TERM: "xterm", REX_BLOCK: "b", "BAD-NAME": "x", PATH: "/p" });
  assert.deepEqual(kept, { HOME: "/h", PATH: "/p" });
  const argv = launchArgv("/state/e.env", "cd /x && node d");
  assert.equal(argv[0], "/bin/sh");
  assert.equal(argv[3], "/state/e.env");
  assert.equal(argv[4], "cd /x && node d");
  assert.match(argv[2], /rm -f "\$0"/);
});

test("-V answers like tmux so the doctor and the server find a multiplexer", async () => {
  const { mux } = setup();
  assert.deepEqual(await mux.run(["-V"]), { code: 0, out: "tmux 3.5a (rex)\n", err: "" });
});

test("a seat window opens in a rex session, which is made on the spot with its hub", async () => {
  const { mux, fake, store } = setup();
  await mux.run(["set-environment", "-g", "HUB_TOKEN_REF", "op://vault/hub"]);
  await mux.run(["set-option", "-t", "hive-local", "default-size", "200x50"]);
  const made = await mux.run(["new-window", "-t", "hive-local:", "-n", "seat-one", "cd /work && HIVE_SEAT=seat-one node driver.mjs"]);
  assert.equal(made.code, 0);
  const session = fake.sessions.find((one) => one.label === "hive-local");
  assert.deepEqual(session.windows.map((window) => window.label), ["hub", "seat-one"]);
  const seat = session.windows[1];
  assert.equal(seat.argv[0], "/bin/sh");
  assert.equal(seat.argv[4], "cd /work && HIVE_SEAT=seat-one node driver.mjs");
  const envText = store.files.get(seat.argv[3]);
  assert.match(envText, /export HUB_TOKEN_REF='op:\/\/vault\/hub'/);
  assert.match(envText, /export SECRET_REF='op:\/\/vault\/item'/);
  assert.doesNotMatch(envText, /TMUX|TERM=/);
  assert.equal(store.files.size, 2);
  const newWindow = fake.calls.find((args) => args[0] === "window" && args[1] === "new");
  assert.ok(newWindow.includes("--keep-open"));
  assert.ok(newWindow.includes("--focus=false"));
});

test("list-windows joins the windows still in tmux with the ones in rex", async () => {
  const tmux = fakeTmux({ "hive-local": ["hub", "old-seat"] });
  const { mux, fake } = setup({ real: tmux });
  await mux.run(["new-window", "-t", "hive-local:", "-n", "new-seat", "node driver.mjs"]);
  const said = await mux.run(["list-windows", "-t", "hive-local", "-F", "#W\t#{pane_dead}\t#{pane_current_command}\t#{pane_start_command}"]);
  assert.equal(said.code, 0);
  const rows = said.out.trim().split("\n");
  assert.deepEqual(rows.slice(0, 2), ["hub\t0\t\t", "old-seat\t0\t\t"]);
  assert.ok(rows.includes("new-seat\t0\tnode\tnode driver.mjs"));
  assert.equal(fake.sessions.length, 1);
});

test("a window whose program ended goes away like in tmux, unless it asked to remain", async () => {
  const { mux, fake } = setup();
  await mux.run(["new-window", "-t", "hive-local:", "-n", "driver", "node driver.mjs"]);
  await mux.run(["new-window", "-t", "hive-local:", "-n", "shell", ""]);
  await mux.run(["set-window-option", "-t", "hive-local:=shell", "remain-on-exit", "on"]);
  const windows = fake.sessions[0].windows;
  for (const window of windows.filter((one) => one.label !== "hub")) {
    const block = fake.blocks.get(window.blockId);
    block.child = null;
    block.lastExit = { exit_code: 0 };
  }
  const said = await mux.run(["list-windows", "-t", "hive-local", "-F", "#W #{pane_dead}"]);
  assert.deepEqual(said.out.trim().split("\n"), ["hub 0", "shell 1"]);
  assert.deepEqual(fake.sessions[0].windows.map((window) => window.label), ["hub", "shell"]);
});

test("send-keys types into the rex window, and into tmux for a seat that still lives there", async () => {
  const tmux = fakeTmux({ "hive-local": ["hub", "old-seat"] });
  const { mux, fake } = setup({ real: tmux });
  await mux.run(["new-window", "-t", "hive-local:", "-n", "new-seat", "node d"]);
  await mux.run(["send-keys", "-t", "hive-local:=new-seat", "-l", "hello "]);
  await mux.run(["send-keys", "-t", "hive-local:=new-seat", "Enter"]);
  const block = fake.blocks.get(fake.sessions[0].windows[1].blockId);
  assert.deepEqual(block.writes, ["hello ", "\r"]);
  await mux.run(["send-keys", "-t", "hive-local:=old-seat", "C-c"]);
  assert.deepEqual(tmux.calls.at(-1), ["send-keys", "-t", "hive-local:=old-seat", "C-c"]);
});

test("capture-pane gives the screen, with history and escapes only when asked", async () => {
  const { mux, fake } = setup();
  await mux.run(["new-window", "-t", "hive-local:", "-n", "seat", "node d"]);
  const block = fake.blocks.get(fake.sessions[0].windows[1].blockId);
  block.rows = 2;
  block.content = "history\r\n\x1b[1mbold\x1b[0m  \r\nlast\r\n";
  assert.equal((await mux.run(["capture-pane", "-p", "-t", "hive-local:=seat"])).out, "bold\nlast\n");
  assert.equal((await mux.run(["capture-pane", "-p", "-e", "-S", "-5", "-t", "hive-local:=seat"])).out, "history\n\x1b[1mbold\x1b[0m  \nlast\n");
  assert.equal((await mux.run(["capture-pane", "-p", "-a", "-t", "hive-local:=seat"])).code, 1);
});

test("two windows with one name are ambiguous by name and still close by id", async () => {
  const { mux, fake } = setup();
  await mux.run(["new-window", "-t", "hive-local:", "-n", "twin", "a"]);
  await mux.run(["new-window", "-t", "hive-local:", "-n", "twin", "b"]);
  assert.equal((await mux.run(["kill-window", "-t", "hive-local:=twin"])).code, 1);
  const ids = (await mux.run(["list-windows", "-t", "hive-local", "-F", "#{window_id} #W"])).out.trim().split("\n").filter((row) => row.endsWith(" twin")).map((row) => row.split(" ")[0]);
  assert.equal(ids.length, 2);
  for (const id of ids) assert.equal((await mux.run(["kill-window", "-t", id])).code, 0);
  assert.deepEqual(fake.sessions[0].windows.map((window) => window.label), ["hub"]);
});

test("a seat window closes in its own session, even when the Hive was started from another Rex terminal", async () => {
  const { mux, fake } = setup({ inside: "the-terminal-that-started-the-hive" });
  await mux.run(["new-window", "-t", "hive-local:", "-n", "chat", "a"]);
  const id = (await mux.run(["list-windows", "-t", "hive-local", "-F", "#{window_id} #W"])).out.trim().split("\n").find((row) => row.endsWith(" chat")).split(" ")[0];
  assert.equal((await mux.run(["kill-window", "-t", id])).code, 0);
  assert.deepEqual(fake.sessions[0].windows.map((window) => window.label), ["hub"]);
});

test("kill-window fails when rex keeps the window, so the server never reads a close that did not happen", async () => {
  const fake = fakeRex();
  const rex = async (args) => (args[0] === "window" && args[1] === "close" ? { ok: false, code: 3, out: "", error: "Error: window target not found" } : fake.rex(args));
  const mux = createRexTmux({ rex, real: null, store: memoryStore(), env: { HOME: "/home/someone" } });
  await mux.run(["new-window", "-t", "hive-local:", "-n", "chat", "a"]);
  const said = await mux.run(["kill-window", "-t", "hive-local:=chat"]);
  assert.equal(said.code, 1);
  assert.match(said.err, /not found/);
  assert.ok(fake.sessions[0].windows.some((window) => window.label === "chat"));
});

test("new-window -e puts the variable in the window's env file, over the session's own", async () => {
  const { mux, store } = setup();
  await mux.run(["new-window", "-d", "-t", "hive-local:", "-n", "chat", "-e", "HIVE_STATE_DIR=/state dir", "driver"]);
  const text = [...store.files.values()].at(-1);
  assert.match(text, /HIVE_STATE_DIR='\/state dir'/);
  assert.match(text, /HOME=/);
});

test("the rex CLI leaves behind the terminal the Hive was started from, and keeps the server it talks to", () => {
  const env = rexCliEnv({ HOME: "/home/someone", PATH: "/usr/bin", REX_BLOCK: "block:1", REX_BIN_DIR: "/rex", REX_SERVER: "unix:///rex.sock", TERM_PROGRAM: "rex" });
  assert.deepEqual(env, { HOME: "/home/someone", PATH: "/usr/bin", REX_SERVER: "unix:///rex.sock", TERM_PROGRAM: "rex" });
});

test("closing the last window ends the session, as tmux does", async () => {
  const { mux, fake } = setup();
  assert.equal((await mux.run([NEW_SESSION, "-d", "-s", "auth-claude", "-x", "120", "-y", "36", "claude auth login"])).code, 0);
  assert.equal(fake.blocks.get(fake.sessions[0].windows[0].blockId).cols, 120);
  assert.equal((await mux.run(["has-session", "-t", "auth-claude"])).code, 0);
  await mux.run(["kill-window", "-t", "auth-claude:=claude"]);
  assert.equal(fake.sessions.length, 0);
  assert.equal((await mux.run(["has-session", "-t", "auth-claude"])).code, 1);
});

test("a mirror follows the window it selected, and dies with kill-session", async () => {
  const { mux } = setup();
  await mux.run(["new-window", "-t", "hive-local:", "-n", "seat", "node d"]);
  assert.equal((await mux.run([NEW_SESSION, "-d", "-s", "mirror-1", "-t", "hive-local"])).code, 0);
  await mux.run(["select-window", "-t", "hive-local:=seat"]);
  await mux.run(["select-window", "-t", "mirror-1:=seat"]);
  const attach = await mux.run(["attach-session", "-t", "mirror-1"]);
  assert.equal(attach.attach.real, false);
  assert.equal(attach.attach.mirror, "mirror-1");
  assert.ok(attach.attach.blockId);
  const sessions = await mux.run(["list-sessions", "-F", "#{session_id} #{session_name}"]);
  assert.match(sessions.out, /^=mirror-1 mirror-1$/m);
  assert.equal((await mux.run([KILL_SESSION, "-t", "=mirror-1"])).code, 0);
  assert.equal(mux.mirrorAlive("mirror-1"), false);
});

test("a mirror of a seat still in tmux attaches with the real tmux", async () => {
  const tmux = fakeTmux({ "hive-local": ["hub", "old-seat"] });
  const { mux } = setup({ real: tmux });
  await mux.run([NEW_SESSION, "-d", "-s", "mirror-2", "-t", "hive-local"]);
  assert.deepEqual(tmux.calls.find((args) => args[0] === NEW_SESSION), [NEW_SESSION, "-d", "-s", "mirror-2", "-t", "=hive-local"]);
  await mux.run(["select-window", "-t", "mirror-2:=old-seat"]);
  const attach = await mux.run(["attach-session", "-t", "mirror-2"]);
  assert.equal(attach.attach.real, true);
});

test("set-environment and show-environment keep the session's own values", async () => {
  const { mux } = setup();
  await mux.run(["set-environment", "-t", "hive-local", "ONE", "1"]);
  await mux.run(["set-environment", "-t", "hive-local", "TWO", "2"]);
  await mux.run(["set-environment", "-t", "hive-local", "-u", "TWO"]);
  assert.equal((await mux.run(["show-environment", "-t", "hive-local"])).out, "ONE=1\n-TWO\n");
});

test("display-message answers the pane's directory and whether it ended", async () => {
  const { mux } = setup();
  await mux.run(["new-window", "-t", "hive-local:", "-n", "seat", "node d"]);
  assert.equal((await mux.run(["display-message", "-p", "-t", "hive-local:=seat", "#{pane_current_path}"])).out, "/work\n");
});

test("anything the Hive never asks for goes to the real tmux", async () => {
  const tmux = fakeTmux({});
  const { mux } = setup({ real: tmux });
  assert.equal((await mux.run(["choose-tree"])).out, "real choose-tree\n");
  const alone = setup();
  assert.equal((await alone.mux.run(["choose-tree"])).code, 1);
});

test("the painted screen homes, clears each line and puts the cursor back", () => {
  assert.equal(paintScreen({ lines: ["a", "b"], cursor: "\x1b[2;3H" }), "\x1b[?25l\x1b[Ha\x1b[0m\x1b[K\r\nb\x1b[0m\x1b[K\x1b[J\x1b[2;3H\x1b[?25h");
});

test("watching a block paints it, types into it and stops when the mirror is killed", async () => {
  const { mux, fake, store } = setup();
  await mux.run(["new-window", "-t", "hive-local:", "-n", "seat", "node d"]);
  await mux.run([NEW_SESSION, "-d", "-s", "mirror-3", "-t", "hive-local"]);
  const blockId = fake.sessions[0].windows[1].blockId;
  fake.blocks.get(blockId).content = "hello\r\n";
  const painted = [];
  const listeners = {};
  const input = { isTTY: false, on: (event, fn) => { listeners[event] = fn; }, pause: () => {} };
  const output = { columns: 100, rows: 30, write: (text) => painted.push(text), on: () => {} };
  let rounds = 0;
  await watchBlock(mux, { blockId, mirror: "mirror-3" }, {
    input,
    output,
    wait: async () => {
      rounds += 1;
      if (rounds === 1) listeners.data(Buffer.from("ls\r"));
      if (rounds === 3) store.remove("mirrors", "mirror-3");
    }
  });
  assert.equal(fake.blocks.get(blockId).cols, 100);
  assert.ok(painted[0].includes("hello"));
  assert.deepEqual(fake.blocks.get(blockId).writes, ["ls\r"]);
});

test("a chain split by ; runs each command in turn, the way the host opens a seat that remains", async () => {
  assert.deepEqual(chainOf(["new-window", "-n", "a", "cmd", ";", "set-window-option", "-t", "s:=a", "remain-on-exit", "on"]), [["new-window", "-n", "a", "cmd"], ["set-window-option", "-t", "s:=a", "remain-on-exit", "on"]]);
  const { mux, fake, store } = setup();
  const made = await mux.run(["new-window", "-d", "-t", "hive-host:", "-n", "seat", "node driver.mjs", ";", "set-window-option", "-t", "hive-host:=seat", "remain-on-exit", "on"]);
  assert.equal(made.code, 0);
  const seat = fake.sessions[0].windows.find((window) => window.label === "seat");
  assert.equal(seat.argv[4], "node driver.mjs");
  assert.equal(store.read("windows", seat.id.replace(/^window:/, "")).remain, true);
});

test("a chain stops at the first command that fails, as tmux does", async () => {
  const { mux, fake } = setup();
  const said = await mux.run(["kill-window", "-t", "nowhere:=seat", ";", "new-window", "-t", "hive-host:", "-n", "after", "true"]);
  assert.notEqual(said.code, 0);
  assert.equal(fake.sessions.length, 0);
});

test("pipe-pane feeds the screen to the command until the pipe is closed", async () => {
  const children = fakeSpawn();
  let rounds = 0;
  let release = null;
  const parked = new Promise((done) => { release = done; });
  const { mux, fake } = setup({
    spawn: children.spawn,
    wait: async () => {
      rounds += 1;
      if (rounds === 2) fake.blocks.get(fake.sessions[0].windows[1].blockId).content = "second\r\n";
      if (rounds >= 3) await parked;
    }
  });
  await mux.run(["new-window", "-t", "hive-host:", "-n", "seat", "node d"]);
  fake.blocks.get(fake.sessions[0].windows[1].blockId).content = "first\r\n";
  const piped = await mux.run(["pipe-pane", "-o", "-t", "hive-host:seat", 'cat > "/tmp/fifo"']);
  assert.equal(piped.code, 0);
  assert.equal(children.started.length, 1);
  assert.deepEqual(children.started[0].args, ["-c", 'cat > "/tmp/fifo"']);
  assert.equal((await mux.run(["pipe-pane", "-o", "-t", "hive-host:seat", 'cat > "/tmp/other"'])).code, 0);
  assert.equal(children.started.length, 1, "-o leaves an open pipe alone");
  while (rounds < 3) await new Promise((done) => setImmediate(done));
  assert.ok(children.started[0].written[0].includes("first"));
  assert.ok(children.started[0].written[1].includes("second"));
  assert.equal((await mux.run(["pipe-pane", "-t", "hive-host:seat"])).code, 0);
  assert.equal(children.started[0].ended, true);
  release();
});

test("pipe-pane fails outside the server, where nothing can keep polling", async () => {
  const { mux } = setup();
  await mux.run(["new-window", "-t", "hive-host:", "-n", "seat", "node d"]);
  const said = await mux.run(["pipe-pane", "-o", "-t", "hive-host:seat", "cat"]);
  assert.notEqual(said.code, 0);
  assert.match(said.err, /pipe-pane needs the hive server/);
});

test("the multiplexer is rex only when the setting turns it on and rex is there", () => {
  assert.equal(chooseMultiplexer({ rex: "/x/rex", platform: "darwin" }).kind, "tmux");
  assert.equal(chooseMultiplexer({ asked: "tmux", rex: "/x/rex", platform: "darwin" }).kind, "tmux");
  assert.equal(chooseMultiplexer({ asked: "rex", rex: "/x/rex", platform: "darwin" }).kind, "rex");
  assert.equal(chooseMultiplexer({ asked: "rex", rex: "", platform: "darwin" }).kind, "tmux");
  assert.equal(chooseMultiplexer({ asked: "rex", rex: "/x/rex", platform: "win32" }).kind, "native");
});

test("with rex turned off, the hive stays on rex while rex still holds its chats", () => {
  const held = chooseMultiplexer({ asked: "tmux", rex: "/x/rex", held: 4, platform: "darwin" });
  assert.equal(held.kind, "rex");
  assert.equal(held.held, 4);
  assert.match(held.why, /close them and restart to go back to tmux/);
  assert.equal(chooseMultiplexer({ asked: "tmux", rex: "", held: 4, platform: "darwin" }).kind, "tmux");
  assert.equal(chooseMultiplexer({ asked: "tmux", rex: "/x/rex", held: 0, platform: "darwin" }).kind, "tmux");
});

test("the chats rex holds are the windows of the hive's session, the hub left out, and rex is never started to count them", () => {
  const asked = [];
  const run = (file, args) => { asked.push([file, args]); return JSON.stringify({ windows: [{ label: "hub" }, { label: "chat-a" }, { label: "chat-b" }] }); };
  assert.equal(rexSeatsHeld({ rex: "/x/rex", session: "hive-local", run }), 2);
  assert.deepEqual(asked[0], ["/x/rex", ["window", "ls", "--autostart=false", "-s", "hive-local", "--json"]]);
  assert.equal(rexSeatsHeld({ rex: "", session: "hive-local", run }), 0);
  assert.equal(rexSeatsHeld({ rex: "/x/rex", session: "hive-local", run: () => { throw new Error("session target not found"); } }), 0);
});

test("the config setting reads jsonc and falls back to tmux", () => {
  const read = (text) => () => text;
  assert.equal(multiplexerSetting("c", read('{ // comment\n "multiplexer": "rex", }')), "rex");
  assert.equal(multiplexerSetting("c", read('{ "multiplexer": "auto" }')), "tmux");
  assert.equal(multiplexerSetting("c", read("{}")), "tmux");
  assert.equal(multiplexerSetting("c", () => { throw new Error("missing"); }), "tmux");
});

test("findOnPath skips folders without the program", () => {
  const runnable = (file) => file === "/b/rex";
  assert.equal(findOnPath("rex", "/a:/b:/c", runnable), "/b/rex");
  assert.equal(findOnPath("rex", "/a", runnable), "");
});

test("the launcher quotes every path, spaces included", () => {
  const script = launcherScript({ node: "/n/node", main: "/app/lib/rex-tmux-main.mjs", rex: "/Users/x/Library/Application Support/rex", realTmux: "/opt/homebrew/bin/tmux", stateDir: "/h/state" });
  assert.match(script, /HIVE_REX_BIN='\/Users\/x\/Library\/Application Support\/rex'/);
  assert.match(script, /exec '\/n\/node' '\/app\/lib\/rex-tmux-main.mjs' "\$@"/);
});

test("the file store keeps state private and env files short-lived", () => {
  const dir = mkdtempSync(join(tmpdir(), "rex-tmux-"));
  try {
    const store = fileStore(dir);
    store.write("windows", "a/b", { remain: true });
    assert.deepEqual(store.read("windows", "a/b"), { remain: true });
    assert.deepEqual(store.list("windows"), ["a/b"]);
    const file = store.envFile("export A='1'\n");
    assert.equal(readFileSync(file, "utf8"), "export A='1'\n");
    assert.equal(statSync(file).mode & 0o777, 0o600);
    store.remove("windows", "a/b");
    assert.equal(store.read("windows", "a/b"), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
