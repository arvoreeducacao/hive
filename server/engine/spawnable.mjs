import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { win32 } from "node:path";

const { basename, dirname, isAbsolute, join } = win32;

const RUNNABLE = /\.(?:exe|com)$/i;
const SCRIPT_SHIM = /\.(?:cmd|bat)$/i;
const SPAWNABLE = [".com", ".exe", ".bat", ".cmd"];
const PATHEXT_DEFAULT = ".COM;.EXE;.BAT;.CMD";
const NODE = /^node(?:\.exe)?$/i;
const ASSIGNMENT = /^\s*@?set\s+"?([A-Za-z_]\w*)=([^"\r\n]*?)"?\s*$/i;
const VARIABLE = /%([A-Za-z_]\w*)%/g;
const SHIM_DIR = "\u0000";
const SHIM_DIR_WORD = /(?:%~dp0|%dp0%)[\\/]*/gi;
const WORD = /(?:"[^"]*"|[^\s"])+/g;
const CMD_META = /([()\][%!^"`<>&|;, *?])/g;

export function envValue(env, name) {
  const wanted = name.toUpperCase();
  const key = Object.keys(env || {}).find((one) => one.toUpperCase() === wanted);
  return key ? String(env[key] ?? "") : "";
}

function systemRoot(env) {
  return envValue(env, "SystemRoot") || envValue(env, "windir") || "C:\\Windows";
}

function cmdWord(word) {
  const quoted = `"${String(word).replace(/(\\*)"/g, '$1$1\\"').replace(/(\\*)$/, "$1$1")}"`;
  return quoted.replace(CMD_META, "^$1").replace(CMD_META, "^$1");
}

export function throughCmd(file, args = [], env = process.env) {
  if (!SCRIPT_SHIM.test(file)) return { file, args, verbatim: false };
  const line = [String(file).replace(CMD_META, "^$1"), ...args.map(cmdWord)].join(" ");
  return { file: join(systemRoot(env), "System32", "cmd.exe"), args: ["/d", "/s", "/c", `"${line}"`], verbatim: true };
}

export function onWindowsPath(program, { env = process.env, exists = existsSync } = {}) {
  const name = String(program || "");
  if (!name) return "";
  const named = RUNNABLE.test(name) || SCRIPT_SHIM.test(name);
  const endings = named ? [""] : (envValue(env, "PATHEXT") || PATHEXT_DEFAULT).split(";")
    .map((one) => one.trim().toLowerCase()).filter((one) => SPAWNABLE.includes(one));
  const dirs = /[\\/]/.test(name) ? [""] : envValue(env, "PATH").split(";")
    .map((one) => one.trim().replace(/^"(.*)"$/, "$1")).filter(Boolean);
  const found = [];
  for (const dir of dirs) {
    for (const ending of endings) {
      const file = dir ? join(dir, name + ending) : name + ending;
      if (exists(file)) found.push(file);
    }
  }
  return found.find((one) => RUNNABLE.test(one)) || found.find((one) => SCRIPT_SHIM.test(one)) || "";
}

export function shimCommand(text, dir) {
  const lines = String(text || "").split(/\r?\n/);
  const values = new Map();
  for (const line of lines) {
    const set = ASSIGNMENT.exec(line);
    if (set && !values.has(set[1].toLowerCase())) values.set(set[1].toLowerCase(), set[2]);
  }
  const run = lines.find((line) => line.includes("%*") && !ASSIGNMENT.test(line));
  if (!run) return null;
  let said = run.slice(0, run.indexOf("%*"));
  for (let pass = 0; pass < 4; pass++) {
    said = said.replace(VARIABLE, (whole, name) => (values.has(name.toLowerCase()) ? values.get(name.toLowerCase()) : whole));
  }
  const words = (said.replace(SHIM_DIR_WORD, SHIM_DIR).match(WORD) || [])
    .map((word) => word.replace(/"/g, "").replace(/^@/, ""))
    .map((word) => (word.startsWith(SHIM_DIR) ? join(dir, word.slice(SHIM_DIR.length)) : word));
  const target = words[words.length - 1] || "";
  if (!isAbsolute(target)) return null;
  const at = words.findLastIndex((word, index) => index < words.length - 1 && NODE.test(basename(word)));
  if (at < 0) return RUNNABLE.test(target) ? { exe: target } : null;
  const flags = words.slice(at + 1, -1);
  if (!flags.every((flag) => flag.startsWith("-"))) return null;
  return { node: isAbsolute(words[at]) ? words[at] : "", args: [...flags, target] };
}

export function shimRun(shim, { read = readFileSync, exists = existsSync, node = process.execPath } = {}) {
  let text = "";
  try { text = read(shim, "utf8"); } catch { return null; }
  const said = shimCommand(text, dirname(shim));
  if (!said || !exists(said.exe || said.args[said.args.length - 1])) return null;
  if (said.exe) return { file: said.exe, args: [] };
  return { file: said.node && exists(said.node) ? said.node : node, args: said.args };
}

export function spawnable(program, args = [], { platform = process.platform, env = process.env, exists = existsSync, read = readFileSync, node = process.execPath } = {}) {
  const asked = { file: program, args: [...args], verbatim: false };
  if (platform !== "win32") return asked;
  const found = onWindowsPath(program, { env, exists });
  if (!found) return asked;
  if (!SCRIPT_SHIM.test(found)) return { file: found, args: [...args], verbatim: false };
  const shim = shimRun(found, { read, exists, node });
  if (shim) return { file: shim.file, args: [...shim.args, ...args], verbatim: false };
  return throughCmd(found, [...args], env);
}

export function spawnProgram(program, args = [], options = {}, { start = spawn, ...how } = {}) {
  const run = spawnable(program, args, { env: options.env || process.env, ...how });
  return start(run.file, run.args, run.verbatim ? { ...options, windowsVerbatimArguments: true } : options);
}
