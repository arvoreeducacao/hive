import { test } from "node:test";
import assert from "node:assert/strict";

import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  KEY_BYTES, createNativeRoom, headlessScreen, pickWhere, programOnWindows, ptyCommand, shellArgsFor, shellOnWindows, throughCmd, whereExe
} from "../lib/native-room.mjs";

function fakePty() {
  const listeners = { data: [], exit: [] };
  const child = {
    written: [],
    size: null,
    killed: false,
    onData: (fn) => { listeners.data.push(fn); return { dispose() {} }; },
    onExit: (fn) => { listeners.exit.push(fn); return { dispose() {} }; },
    write: (text) => child.written.push(text),
    resize: (c, r) => { child.size = [c, r]; },
    kill: () => { child.killed = true; },
    emit: (data) => listeners.data.forEach((fn) => fn(data)),
    exit: (code) => listeners.exit.forEach((fn) => fn({ exitCode: code }))
  };
  return child;
}

function roomWith(programs = {}) {
  const spawned = [];
  const room = createNativeRoom({
    spawn: (file, args, options) => {
      const child = fakePty();
      spawned.push({ file, args, options, child });
      return child;
    },
    resolve: async (name) => (name in programs ? programs[name] : { file: `C:\\bin\\${name}.exe`, args: [] }),
    exists: (path) => path !== "C:\\gone",
    env: { PATH: "C:\\bin" },
    hub: "C:\\hub",
    cols: 40,
    rows: 6,
    scrollback: 50,
    graceMs: 20,
    wait: async () => {}
  });
  return { room, spawned };
}

const settled = () => new Promise((done) => setTimeout(done, 15));

test("where.exe answers are read for a real executable first, then a script shim, and nothing else", () => {
  assert.equal(pickWhere("C:\\npm\\claude\r\nC:\\npm\\claude.cmd\r\nC:\\bin\\claude.exe\r\n"), "C:\\bin\\claude.exe");
  assert.equal(pickWhere(["C:\\npm\\claude", "C:\\npm\\claude.cmd"]), "C:\\npm\\claude.cmd");
  assert.equal(pickWhere(["C:\\npm\\claude"]), "");
  assert.equal(pickWhere([]), "");
});

const MODERN_SHIM = (target) => `@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n\r\nIF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n) ELSE (\r\n  SET "_prog=node"\r\n  SET PATHEXT=%PATHEXT:;.JS;=;%\r\n)\r\n\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\${target}" %*\r\n`;

test("an npm shim of either form names the script it wraps, and that script runs under node instead of cmd", async () => {
  const script = "C:\\npm\\node_modules\\@openai\\codex\\bin\\codex.js";
  const asked = (text) => programOnWindows("codex", {
    where: async () => ["C:\\npm\\codex", "C:\\npm\\codex.cmd"],
    read: () => text,
    exists: (path) => path === script,
    node: "C:\\node\\node.exe",
    env: {}
  });
  assert.deepEqual(await asked(MODERN_SHIM("node_modules\\@openai\\codex\\bin\\codex.js")), { file: "C:\\node\\node.exe", args: [script] });
  const older = '@"%~dp0\\node.exe"  "%~dp0\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n';
  assert.deepEqual(await asked(older), { file: "C:\\node\\node.exe", args: [script] });
});

test("a shim nobody can read through is the shim itself, handed to cmd as one escaped line, and a missing program is nobody", async () => {
  const found = await programOnWindows("codex", {
    where: async () => ["C:\\Users\\Jo Doe\\npm\\codex.cmd"],
    read: () => "@echo off\r\nnode %*",
    exists: () => false,
    env: { SystemRoot: "D:\\Win" }
  });
  assert.deepEqual(found, { file: "C:\\Users\\Jo Doe\\npm\\codex.cmd", args: [] });
  assert.deepEqual(ptyCommand(found, ["say \"hi\" & more"], { SystemRoot: "D:\\Win" }), {
    file: "D:\\Win\\System32\\cmd.exe",
    args: '/d /s /c "C:\\Users\\Jo^ Doe\\npm\\codex.cmd ^^^"say^^^ \\^^^"hi\\^^^"^^^ ^^^&^^^ more^^^""'
  });
  assert.deepEqual(ptyCommand({ file: "C:\\node\\node.exe", args: ["C:\\npm\\cli.js"] }, ["a b"]), { file: "C:\\node\\node.exe", args: ["C:\\npm\\cli.js", "a b"] });
  assert.equal(await programOnWindows("nothing", { where: async () => [], env: {} }), null);
  assert.deepEqual(await programOnWindows("node", { where: async () => [], node: "C:\\n.exe", env: {} }), { file: "C:\\n.exe", args: [] });
});

test("a script shim is handed to cmd as one escaped line, and a real executable is run as it is", () => {
  assert.deepEqual(throughCmd("C:\\bin\\claude.exe", ["--version"], {}), { file: "C:\\bin\\claude.exe", args: ["--version"], verbatim: false });
  assert.deepEqual(throughCmd("/usr/local/bin/codex", ["--version"], {}), { file: "/usr/local/bin/codex", args: ["--version"], verbatim: false });
  assert.deepEqual(throughCmd("C:\\Users\\Jo Doe\\npm\\codex.cmd", ["--version"], { SystemRoot: "D:\\Win" }), {
    file: "D:\\Win\\System32\\cmd.exe",
    args: ["/d", "/s", "/c", '"C:\\Users\\Jo^ Doe\\npm\\codex.cmd ^^^"--version^^^""'],
    verbatim: true
  });
  assert.equal(throughCmd("C:\\npm\\gemini.BAT", [], {}).verbatim, true);
});

test("an argument with a cmd metacharacter is escaped twice on the line, so the shim's own expansion cannot run it either", () => {
  const line = (arg) => throughCmd("C:\\npm\\codex.cmd", [arg], {}).args[3];
  assert.equal(line("x&calc"), '"C:\\npm\\codex.cmd ^^^"x^^^&calc^^^""');
  assert.equal(line("a|b"), '"C:\\npm\\codex.cmd ^^^"a^^^|b^^^""');
  assert.equal(line("50%PATH%"), '"C:\\npm\\codex.cmd ^^^"50^^^%PATH^^^%^^^""');
  assert.equal(line('say "hi"'), '"C:\\npm\\codex.cmd ^^^"say^^^ \\^^^"hi\\^^^"^^^""');
  assert.equal(line("end\\"), '"C:\\npm\\codex.cmd ^^^"end\\\\^^^""');
  for (const meta of "()[]%!^\"`<>&|;, *?") assert.ok(line(`a${meta}b`).includes(`^^^${meta}`), `${meta} reaches cmd bare`);
});

test("node refuses to spawn a script shim on Windows, and through cmd it runs from a folder with a space, gets every argument whole and runs none of them as a command", { skip: process.platform !== "win32" }, async () => {
  const at = join(mkdtempSync(join(tmpdir(), "hive-shim-")), "Jo Doe");
  mkdirSync(at);
  const shim = join(at, "agent.cmd");
  const ran = join(at, "ran.txt");
  const hit = `echo x>"${ran}"`;
  writeFileSync(join(at, "echo.js"), "console.log(JSON.stringify(process.argv.slice(2)));\n");
  writeFileSync(shim, '@ECHO off\r\nnode "%~dp0echo.js" %*\r\n');
  try {
    assert.throws(() => execFile(shim, ["--version"], () => {}), /EINVAL/);
    const asked = ["--version", "a b", "", `x&${hit}`, `x|${hit}`, `"&${hit}&"`, `a"b&${hit}`, `\\"&${hit}`, `^&${hit}`, `x>${ran}`, "50%PATH%", "!COMSPEC!", 'say "hi"', "(paren)", "end\\"];
    const how = throughCmd(shim, asked);
    const said = await new Promise((done, fail) => {
      execFile(how.file, how.args, { windowsVerbatimArguments: how.verbatim, timeout: 20000 }, (wrong, out) => (wrong ? fail(wrong) : done(out)));
    });
    assert.deepEqual(JSON.parse(said), asked);
    assert.equal(existsSync(ran), false, "an argument was run as a command");
  } finally {
    rmSync(join(at, ".."), { recursive: true, force: true });
  }
});

test("a probe the system refuses to spawn answers not ok instead of rejecting, so one agent cannot take the providers list down", () => {
  const server = readFileSync(new URL("../server.mjs", import.meta.url), "utf8");
  const from = server.indexOf("function shr(cmd, args, opts = {}) {");
  const probe = server.slice(from, server.indexOf("async function sh(", from));
  assert.match(probe, /const run = IS_WINDOWS \? spawnable\(cmd, argv, \{ env \}\) : \{ file: cmd, args: argv, verbatim: false \};/);
  assert.match(probe, /try \{\s+child = execFile\(run\.file, run\.args, \{[^\n]*windowsVerbatimArguments: run\.verbatim/);
  assert.match(probe, /\} catch \(wrong\) \{\s+return resolve\(\{ ok: false, out: "", error: String\(wrong\?\.message \|\| wrong\) \}\);/);
});

test("claude is the copy the hive already keeps when there is one, and where.exe otherwise", async () => {
  const kept = await programOnWindows("claude", { where: async () => ["C:\\other\\claude.exe"], exists: (p) => p === "C:\\hive\\claude.exe", claude: "C:\\hive\\claude.exe", env: {} });
  assert.deepEqual(kept, { file: "C:\\hive\\claude.exe", args: [] });
  const found = await programOnWindows("claude", { where: async () => ["C:\\other\\claude.exe"], exists: () => false, claude: "C:\\hive\\claude.exe", env: {} });
  assert.deepEqual(found, { file: "C:\\other\\claude.exe", args: [] });
});

test("the shell is PowerShell 7 when it is there, the built-in one when not, and whatever HIVE_SHELL names first", async () => {
  assert.deepEqual(await shellOnWindows({ where: async () => ["C:\\PS\\pwsh.exe"], env: {} }), { file: "C:\\PS\\pwsh.exe", args: ["-NoLogo"] });
  assert.deepEqual(await shellOnWindows({ where: async () => [], env: { SystemRoot: "C:\\Windows" } }),
    { file: "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe", args: ["-NoLogo"] });
  assert.deepEqual(await shellOnWindows({ where: async () => ["C:\\PS\\pwsh.exe"], env: { HIVE_SHELL: "C:\\Git\\bin\\bash.exe" }, exists: () => true }),
    { file: "C:\\Git\\bin\\bash.exe", args: ["-l"] });
  assert.deepEqual(shellArgsFor("C:\\x\\nu.exe"), []);
});

test("the headless screen keeps what the program printed and hands the last lines back without the blank tail", async () => {
  const screen = headlessScreen({ cols: 20, rows: 4, scrollback: 10 });
  await new Promise((done) => screen.write("one\r\ntwo\r\n\x1b[32mthree\x1b[0m\r\n", done));
  assert.equal(screen.tail(10), "one\ntwo\nthree");
  assert.equal(screen.tail(2), "two\nthree");
  assert.match(screen.serialize(), /\x1b\[32mthree/);
  screen.dispose();
});

test("a seat opens as a pty in its folder with the hive's variables, and is listed while it lives", async () => {
  const { room, spawned } = roomWith();
  const opened = await room.open({ name: "orca", program: "claude", args: ["--resume", "abc"], env: { CLAUDE_CONFIG_DIR: "C:\\hive\\accounts\\extra\\" }, cwd: "C:\\work" });
  assert.deepEqual(opened, { ok: true, cwd: "C:\\work" });
  assert.equal(spawned.length, 1);
  assert.equal(spawned[0].file, "C:\\bin\\claude.exe");
  assert.deepEqual(spawned[0].args, ["--resume", "abc"]);
  assert.equal(spawned[0].options.cwd, "C:\\work");
  assert.equal(spawned[0].options.env.CLAUDE_CONFIG_DIR, "C:\\hive\\accounts\\extra\\");
  assert.equal(spawned[0].options.env.TERM, "xterm-256color");
  assert.equal(spawned[0].options.env.PATH, "C:\\bin");
  assert.deepEqual(room.list(), [{ name: "orca", dead: false, command: "claude", cwd: "C:\\work", account: "extra" }]);
  assert.equal(room.has("orca"), true);
  assert.equal(room.cwdOf("orca"), "C:\\work");
  const again = await room.open({ name: "orca", program: "claude" });
  assert.match(again.error, /already a seat here/);
});

test("a folder that is gone falls back to the hub, and a program nobody has is refused before anything spawns", async () => {
  const { room, spawned } = roomWith({ nothing: null });
  const opened = await room.open({ name: "lua", program: "claude", cwd: "C:\\gone" });
  assert.equal(opened.cwd, "C:\\hub");
  assert.equal(spawned[0].options.cwd, "C:\\hub");
  const refused = await room.open({ name: "x", program: "nothing" });
  assert.match(refused.error, /nothing is not installed/);
  assert.equal(spawned.length, 1);
});

test("a seat on a shim nobody can read through gets cmd with one escaped line, so the pty never splits or runs its arguments", async () => {
  const { room, spawned } = roomWith({ codex: { file: "C:\\npm\\codex.cmd", args: [] } });
  await room.open({ name: "lua", program: "codex", args: ["fix it & run\ntests"], cwd: "C:\\work" });
  assert.match(spawned[0].file, /System32\\cmd\.exe$/);
  assert.equal(typeof spawned[0].args, "string");
  assert.equal(spawned[0].args, throughCmd("C:\\npm\\codex.cmd", ["fix it & run\ntests"], {}).args.join(" "));
});

test("on Windows a seat on an npm shim gets every argument whole through the real pty, and one cmd has to read runs none of them", { skip: process.platform !== "win32" }, async () => {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), "hive-room-shim-")));
  const prefix = join(root, "Jo Doe", "npm");
  const said = join(root, "said.json");
  const ran = join(root, "ran.txt");
  mkdirSync(join(prefix, "node_modules", "fake", "bin"), { recursive: true });
  writeFileSync(join(prefix, "node_modules", "fake", "bin", "agent.js"), `require("node:fs").writeFileSync(${JSON.stringify(said)}, JSON.stringify(process.argv.slice(2)));\n`);
  writeFileSync(join(prefix, "fakeagent.cmd"), MODERN_SHIM("node_modules\\fake\\bin\\agent.js"));
  writeFileSync(join(prefix, "oddagent.cmd"), '@echo off\r\nfor %%i in ("%~dp0node_modules\\fake\\bin\\agent.js") do node "%%~i" %*\r\n');
  const pathKey = Object.keys(process.env).find((key) => key.toUpperCase() === "PATH") || "PATH";
  const env = { ...process.env, [pathKey]: `${prefix};${process.env[pathKey] || ""}` };
  const room = createNativeRoom({ env, hub: root, graceMs: 20 });
  const heard = async () => {
    for (let waited = 0; waited < 20000 && !existsSync(said); waited += 50) await new Promise((done) => setTimeout(done, 50));
    const text = readFileSync(said, "utf8");
    rmSync(said, { force: true });
    return JSON.parse(text);
  };
  try {
    assert.deepEqual(await room.program("fakeagent"), { file: process.execPath, args: [join(prefix, "node_modules", "fake", "bin", "agent.js")] });
    const prompt = ["--yolo", "Fix the login bug.\nThen run the tests.", "Use 100%PATH% coverage", `Rename the "Save button & echo x>"${ran}"`, "a^b"];
    assert.deepEqual(await room.open({ name: "seat-one", program: "fakeagent", args: prompt, cwd: root }), { ok: true, cwd: root });
    assert.deepEqual(await heard(), prompt);
    const flags = ["--version", "x&echo x>ran.txt", "50%PATH%", "(paren)"];
    assert.deepEqual(await room.open({ name: "seat-two", program: "oddagent", args: flags, cwd: root }), { ok: true, cwd: root });
    assert.deepEqual(await heard(), flags);
    assert.equal(existsSync(ran), false, "an argument was run as a command");
    assert.equal(existsSync(join(root, "ran.txt")), false, "an argument was run as a command");
  } finally {
    for (let waited = 0; waited < 10000 && room.list().length; waited += 50) await new Promise((done) => setTimeout(done, 50));
    room.closeAll();
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test("a shell seat runs the shell the machine has, not a program called shell", async () => {
  const { room, spawned } = roomWith({ shell: { file: "C:\\PS\\pwsh.exe", args: ["-NoLogo"] } });
  await room.open({ name: "term", kind: "shell", cwd: "C:\\hub" });
  assert.equal(spawned[0].file, "C:\\PS\\pwsh.exe");
  assert.deepEqual(spawned[0].args, ["-NoLogo"]);
  assert.equal(room.list()[0].command, "shell");
});

test("what the program prints is what capture reads back, and typing reaches its keyboard", async () => {
  const { room, spawned } = roomWith();
  await room.open({ name: "orca", program: "claude" });
  spawned[0].child.emit("hello\r\n> ");
  await settled();
  assert.equal(room.capture("orca", 10), "hello\n>");
  assert.equal(await room.type("orca", "ls", { enter: true }), true);
  assert.deepEqual(spawned[0].child.written, ["ls", "\r"]);
  assert.equal(await room.type("nobody", "x"), false);
});

test("a viewer gets the screen so far, then the live bytes, and leaving does not kill the seat", async () => {
  const { room, spawned } = roomWith();
  await room.open({ name: "orca", program: "claude" });
  spawned[0].child.emit("before\r\n");
  await settled();
  const seen = [];
  const view = room.attach("orca", { cols: 100, rows: 30, onData: (d) => seen.push(d) });
  assert.deepEqual(spawned[0].child.size, [100, 30]);
  assert.match(seen[0], /before/);
  spawned[0].child.emit("after");
  assert.equal(seen[1], "after");
  view.write("y");
  view.resize(80, 24);
  assert.deepEqual(spawned[0].child.written, ["y"]);
  assert.deepEqual(spawned[0].child.size, [80, 24]);
  view.detach();
  spawned[0].child.emit("unseen");
  assert.equal(seen.length, 2);
  assert.equal(spawned[0].child.killed, false);
  assert.equal(room.attach("nobody", {}), null);
});

test("a seat that dies leaves the list, keeps its last screen for a while, and tells whoever was watching", async () => {
  const { room, spawned } = roomWith();
  await room.open({ name: "orca", program: "claude" });
  let ended = null;
  room.attach("orca", { onExit: (code) => { ended = code; } });
  spawned[0].child.emit("bash: claude: command not found\r\n");
  await settled();
  spawned[0].child.exit(127);
  assert.equal(ended, 127);
  assert.equal(room.has("orca"), false);
  assert.deepEqual(room.list(), []);
  assert.equal(room.knows("orca"), true);
  assert.deepEqual(room.list({ dead: true }).map((one) => [one.name, one.dead]), [["orca", true]]);
  assert.match(room.capture("orca", 5), /command not found/);
  const reopened = await room.open({ name: "orca", program: "claude" });
  assert.equal(reopened.ok, true);
  assert.equal(spawned.length, 2);
});

test("kill takes the pty down and forgets the window, and closeAll does that for every seat", async () => {
  const { room, spawned } = roomWith();
  await room.open({ name: "a", program: "claude" });
  await room.open({ name: "b", program: "claude" });
  assert.equal(room.kill("a"), true);
  assert.equal(spawned[0].child.killed, true);
  assert.equal(room.kill("a"), false);
  assert.deepEqual(room.list().map((one) => one.name), ["b"]);
  room.closeAll();
  assert.equal(spawned[1].child.killed, true);
  assert.deepEqual(room.list(), []);
});

test("the keys the sign-in takes are the bytes a terminal sends for them", () => {
  assert.equal(KEY_BYTES.Enter, "\r");
  assert.equal(KEY_BYTES.Down, "\x1b[B");
  assert.equal(KEY_BYTES["C-c"], "\x03");
  assert.equal(KEY_BYTES.BSpace, "\x7f");
});

test("a window whose process refuses the kill stays listed, so whoever asked can tell it is still alive", async () => {
  const { room, spawned } = roomWith();
  await room.open({ name: "ada-terminal", kind: "shell", cwd: "C:\\hub" });
  await settled();
  spawned[0].child.kill = () => { throw new Error("access denied"); };
  assert.equal(room.kill("ada-terminal"), false);
  assert.ok(room.list().some((one) => one.name === "ada-terminal"), "the window is still there");
  spawned[0].child.kill = () => {};
  assert.equal(room.kill("ada-terminal"), true);
  assert.ok(!room.list().some((one) => one.name === "ada-terminal"));
});
