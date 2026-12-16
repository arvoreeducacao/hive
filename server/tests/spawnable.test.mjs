import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { envValue, onWindowsPath, shimCommand, shimRun, spawnProgram, spawnable, throughCmd } from "../engine/spawnable.mjs";

const ENGINE = join(dirname(fileURLToPath(import.meta.url)), "..", "engine");

const CMD_SHIM_HEAD = "@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n";

const npmShim = (target, flags = "") => `${CMD_SHIM_HEAD}\r\nIF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n) ELSE (\r\n  SET "_prog=node"\r\n  SET PATHEXT=%PATHEXT:;.JS;=;%\r\n)\r\n\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%" ${flags} "%dp0%\\${target}" %*\r\n`;

const olderShim = (target) => `@IF EXIST "%~dp0\\node.exe" (\r\n  "%~dp0\\node.exe"  "%~dp0\\${target}" %*\r\n) ELSE (\r\n  @SETLOCAL\r\n  @SET PATHEXT=%PATHEXT:;.JS;=;%\r\n  node  "%~dp0\\${target}" %*\r\n)\r\n`;

const NPM_ITSELF = ':: Created by npm, please don\'t edit manually.\r\n@ECHO OFF\r\n\r\nSETLOCAL\r\n\r\nSET "NODE_EXE=%~dp0\\node.exe"\r\nIF NOT EXIST "%NODE_EXE%" (\r\n  SET "NODE_EXE=node"\r\n)\r\n\r\nSET "NPM_PREFIX_JS=%~dp0\\node_modules\\npm\\bin\\npm-prefix.js"\r\nSET "NPM_CLI_JS=%~dp0\\node_modules\\npm\\bin\\npm-cli.js"\r\nFOR /F "delims=" %%F IN (\'CALL "%NODE_EXE%" "%NPM_PREFIX_JS%"\') DO (\r\n  SET "NPM_PREFIX_NPM_CLI_JS=%%F\\node_modules\\npm\\bin\\npm-cli.js"\r\n)\r\nIF EXIST "%NPM_PREFIX_NPM_CLI_JS%" (\r\n  SET "NPM_CLI_JS=%NPM_PREFIX_NPM_CLI_JS%"\r\n)\r\n\r\n"%NODE_EXE%" "%NPM_CLI_JS%" %*\r\n';

function machine(files) {
  return {
    exists: (path) => path in files,
    read: (path) => {
      if (typeof files[path] !== "string") throw new Error(`ENOENT ${path}`);
      return files[path];
    }
  };
}

const WIN = (files, extra = {}) => ({ platform: "win32", env: { Path: "C:\\npm;C:\\bin", ...extra }, node: "C:\\node\\node.exe", ...machine(files) });

test("off Windows a program is spawned by the name it was asked by, so PATH resolves it as it always did", () => {
  const asked = spawnable("codex", ["app-server"], { platform: "linux", env: { PATH: "/usr/bin" }, exists: () => { throw new Error("no lookup off Windows"); } });
  assert.deepEqual(asked, { file: "codex", args: ["app-server"], verbatim: false });
  assert.deepEqual(spawnable("gemini", ["--acp"], { platform: "darwin" }), { file: "gemini", args: ["--acp"], verbatim: false });
});

test("an npm shim of today runs its script under node, with no cmd.exe in between and every argument kept", () => {
  const files = {
    "C:\\npm\\codex": "#!/bin/sh\n",
    "C:\\npm\\codex.cmd": npmShim("node_modules\\@openai\\codex\\bin\\codex.js"),
    "C:\\npm\\node_modules\\@openai\\codex\\bin\\codex.js": ""
  };
  assert.deepEqual(spawnable("codex", ["app-server", "a b"], WIN(files)), {
    file: "C:\\node\\node.exe",
    args: ["C:\\npm\\node_modules\\@openai\\codex\\bin\\codex.js", "app-server", "a b"],
    verbatim: false
  });
  const beside = { ...files, "C:\\npm\\node.exe": "" };
  assert.equal(spawnable("codex", [], WIN(beside)).file, "C:\\npm\\node.exe");
});

test("the older shim, pnpm's that reaches a folder up, and npm's own shim all name the script node runs", () => {
  assert.deepEqual(shimCommand(olderShim("node_modules\\@google\\gemini-cli\\dist\\index.js"), "C:\\npm"), {
    node: "C:\\npm\\node.exe",
    args: ["C:\\npm\\node_modules\\@google\\gemini-cli\\dist\\index.js"]
  });
  assert.deepEqual(shimCommand(olderShim("..\\@google\\gemini-cli\\dist\\index.js"), "C:\\pnpm\\bin"), {
    node: "C:\\pnpm\\bin\\node.exe",
    args: ["C:\\pnpm\\@google\\gemini-cli\\dist\\index.js"]
  });
  assert.deepEqual(shimCommand(NPM_ITSELF, "C:\\nodejs"), { node: "C:\\nodejs\\node.exe", args: ["C:\\nodejs\\node_modules\\npm\\bin\\npm-cli.js"] });
  assert.deepEqual(shimCommand('@ECHO off\r\nnode "%~dp0echo.js" %*\r\n', "C:\\tools"), { node: "", args: ["C:\\tools\\echo.js"] });
});

test("a script without a .js name, a shebang that passes node a flag, and a package that ships an .exe are all run directly", () => {
  assert.deepEqual(shimCommand(npmShim("node_modules\\opencode-ai\\bin\\opencode"), "C:\\npm"), {
    node: "C:\\npm\\node.exe",
    args: ["C:\\npm\\node_modules\\opencode-ai\\bin\\opencode"]
  });
  assert.deepEqual(shimCommand(npmShim("node_modules\\x\\cli.mjs", "--no-warnings"), "C:\\npm"), {
    node: "C:\\npm\\node.exe",
    args: ["--no-warnings", "C:\\npm\\node_modules\\x\\cli.mjs"]
  });
  const exe = `${CMD_SHIM_HEAD}"%dp0%\\node_modules\\kiro\\bin\\kiro-cli.exe"   %*\r\n`;
  assert.deepEqual(shimCommand(exe, "C:\\npm"), { exe: "C:\\npm\\node_modules\\kiro\\bin\\kiro-cli.exe" });
  const files = { "C:\\npm\\kiro-cli.cmd": exe, "C:\\npm\\node_modules\\kiro\\bin\\kiro-cli.exe": "" };
  assert.deepEqual(spawnable("kiro-cli", ["acp"], WIN(files)), { file: "C:\\npm\\node_modules\\kiro\\bin\\kiro-cli.exe", args: ["acp"], verbatim: false });
});

test("a shim the hive cannot read through goes to cmd as one escaped line, never with a bare argument", () => {
  const sh = npmShim("node_modules\\x\\run.sh").replace(/_prog=%dp0%\\node.exe/, "_prog=%dp0%\\sh.exe").replace(/_prog=node/, "_prog=sh");
  assert.equal(shimCommand(sh, "C:\\npm"), null);
  assert.equal(shimCommand("@echo off\r\necho no arguments here\r\n", "C:\\npm"), null);
  assert.equal(shimCommand(npmShim("node_modules\\x\\cli.js", "--flag value"), "C:\\npm"), null);
  const files = { "C:\\npm\\tool.cmd": sh, "C:\\npm\\node_modules\\x\\run.sh": "" };
  assert.deepEqual(spawnable("tool", ["x&calc"], WIN(files, { SystemRoot: "D:\\Win" })), throughCmd("C:\\npm\\tool.cmd", ["x&calc"], { SystemRoot: "D:\\Win" }));
  const gone = { "C:\\npm\\codex.cmd": npmShim("node_modules\\@openai\\codex\\bin\\codex.js") };
  assert.equal(shimRun("C:\\npm\\codex.cmd", { ...machine(gone), node: "C:\\node\\node.exe" }), null);
  assert.equal(spawnable("codex", [], WIN(gone)).verbatim, true);
});

test("the lookup walks PATH whatever its key is spelled, takes a real executable first, then a shim, and nothing else", () => {
  const files = { "C:\\npm\\gemini": "", "C:\\npm\\gemini.cmd": "", "C:\\bin\\gemini.exe": "", "C:\\npm\\gemini.ps1": "" };
  assert.equal(onWindowsPath("gemini", { env: { Path: "C:\\npm;C:\\bin" }, ...machine(files) }), "C:\\bin\\gemini.exe");
  assert.equal(onWindowsPath("gemini", { env: { PATH: "C:\\npm" }, ...machine(files) }), "C:\\npm\\gemini.cmd");
  assert.equal(onWindowsPath("gemini", { env: { PATH: "\"C:\\npm\";", PATHEXT: ".PS1" }, ...machine(files) }), "");
  assert.equal(onWindowsPath("gemini", { env: {}, ...machine(files) }), "");
  assert.equal(onWindowsPath("C:\\npm\\gemini.cmd", { env: {}, ...machine(files) }), "C:\\npm\\gemini.cmd");
  assert.equal(envValue({ Path: "x" }, "PATH"), "x");
  assert.equal(envValue({}, "PATH"), "");
  assert.deepEqual(spawnable("nobody", ["--version"], WIN({})), { file: "nobody", args: ["--version"], verbatim: false });
  assert.deepEqual(spawnable("agy", ["acp"], WIN({ "C:\\bin\\agy.exe": "" })), { file: "C:\\bin\\agy.exe", args: ["acp"], verbatim: false });
});

test("spawnProgram hands spawn the resolved program and asks for a verbatim line only when cmd has to read it", () => {
  const calls = [];
  const start = (file, args, options) => { calls.push({ file, args, options }); return { pid: 1 }; };
  spawnProgram("codex", ["app-server"], { cwd: "/w", env: { PATH: "/usr/bin" } }, { start, platform: "linux" });
  assert.deepEqual(calls.pop(), { file: "codex", args: ["app-server"], options: { cwd: "/w", env: { PATH: "/usr/bin" } } });
  const sh = { "C:\\npm\\tool.cmd": "@echo off\r\nweird %*\r\n" };
  spawnProgram("tool", ["a"], { env: { Path: "C:\\npm" } }, { start, platform: "win32", ...machine(sh) });
  const verbatim = calls.pop();
  assert.equal(verbatim.options.windowsVerbatimArguments, true);
  assert.match(verbatim.file, /cmd\.exe$/);
});

test("every driver and the model catalog start their CLI through spawnProgram, never by a bare spawn", () => {
  const drivers = readdirSync(ENGINE).filter((file) => /-driver\.mjs$/.test(file) && file !== "turn-driver.mjs");
  assert.ok(drivers.length >= 7, drivers.join(", "));
  for (const file of drivers) {
    const text = readFileSync(join(ENGINE, file), "utf8");
    assert.doesNotMatch(text, /(?<![\w.])spawn\(/, `${file} spawns a program by its bare name`);
    assert.match(text, /spawnProgram\(/, file);
  }
  const catalog = readFileSync(join(ENGINE, "..", "provider-catalog.mjs"), "utf8");
  assert.doesNotMatch(catalog, /(?<![\w.])(?:spawn|execFile)\(bin,/);
  const vault = readFileSync(join(ENGINE, "..", "gateway", "vault-run.mjs"), "utf8");
  assert.doesNotMatch(vault, /(?<![\w.])spawn\(command\[0\]/);
});

test("on Windows node will not spawn an npm shim, and through the resolver it runs from a folder with a space with every argument whole", { skip: process.platform !== "win32" }, async () => {
  const root = mkdtempSync(join(tmpdir(), "hive-spawnable-"));
  const prefix = join(root, "Jo Doe", "npm");
  const script = join(prefix, "node_modules", "@fake", "agent", "bin", "agent.js");
  mkdirSync(dirname(script), { recursive: true });
  writeFileSync(script, "#!/usr/bin/env node\nconsole.log(JSON.stringify(process.argv.slice(2)));\n");
  writeFileSync(join(prefix, "fakeagent.cmd"), npmShim("node_modules\\@fake\\agent\\bin\\agent.js"));
  const ran = join(root, "ran.txt");
  const env = { ...process.env, PATH: `${prefix};${envValue(process.env, "PATH")}` };
  for (const key of Object.keys(env)) if (key !== "PATH" && key.toUpperCase() === "PATH") delete env[key];
  try {
    await assert.rejects(new Promise((done, fail) => {
      const child = spawnProgram("fakeagent", ["acp"], { env }, { platform: "linux" });
      child.on("error", fail);
      child.on("close", done);
    }), /ENOENT/);
    const asked = ["acp", "a b", "", "Fix the login bug.\nThen run the tests.", `"&echo x>"${ran}"&"`, "50%PATH%", "!COMSPEC!", "a^b", "end\\"];
    const how = spawnable("fakeagent", asked, { env });
    assert.equal(how.verbatim, false);
    assert.equal(how.file, process.execPath);
    const said = await new Promise((done, fail) => {
      execFile(how.file, how.args, { env, timeout: 20000 }, (wrong, out) => (wrong ? fail(wrong) : done(out)));
    });
    assert.deepEqual(JSON.parse(said), asked);
    assert.equal(existsSync(ran), false, "an argument was run as a command");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
