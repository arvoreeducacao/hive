import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const SHIM_VERSION = "tmux 3.5a (rex)";
export const HOLD_THE_SESSION = "sleep 2147483647";
export const ENV_FILE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const PIPE_POLL = { fastMs: 120, slowMs: 800, aliveEvery: 8 };

const SPECS = {
  "new-session": { bools: "dPEDAX", values: "sncxytFe" },
  "new-window": { bools: "dkPabS", values: "tncFe" },
  "list-windows": { bools: "a", values: "tFf" },
  "list-sessions": { bools: "", values: "Ff" },
  "has-session": { bools: "", values: "t" },
  "kill-session": { bools: "aC", values: "t" },
  "kill-window": { bools: "a", values: "t" },
  "send-keys": { bools: "lHRXMFK", values: "tN" },
  "capture-pane": { bools: "pePJaCNqT", values: "tSEb" },
  "set-option": { bools: "gpuwsoqaUF", values: "t" },
  "set-window-option": { bools: "guoqaF", values: "t" },
  "set-environment": { bools: "guhrF", values: "t" },
  "show-environment": { bools: "ghs", values: "t" },
  "resize-window": { bools: "aADLRU", values: "txy" },
  "display-message": { bools: "paIvlN", values: "tcd" },
  "select-window": { bools: "lnpT", values: "t" },
  "attach-session": { bools: "dErx", values: "tcf" },
  "pipe-pane": { bools: "IOo", values: "t" }
};

const ALIASES = {
  new: "new-session",
  neww: "new-window",
  lsw: "list-windows",
  ls: "list-sessions",
  has: "has-session",
  killw: "kill-window",
  send: "send-keys",
  capturep: "capture-pane",
  set: "set-option",
  setw: "set-window-option",
  setenv: "set-environment",
  showenv: "show-environment",
  resizew: "resize-window",
  display: "display-message",
  selectw: "select-window",
  attach: "attach-session",
  a: "attach-session",
  pipep: "pipe-pane"
};

export const KEY_BYTES = {
  Enter: "\r",
  "C-m": "\r",
  Escape: "\x1b",
  Up: "\x1b[A",
  Down: "\x1b[B",
  Right: "\x1b[C",
  Left: "\x1b[D",
  Home: "\x1b[H",
  End: "\x1b[F",
  Tab: "\t",
  BTab: "\x1b[Z",
  Space: " ",
  BSpace: "\x7f",
  DC: "\x1b[3~",
  PPage: "\x1b[5~",
  NPage: "\x1b[6~"
};

const SKIPPED_ENV = /^(?:TMUX|TMUX_PANE|TERM|TERM_PROGRAM|TERM_PROGRAM_VERSION|TERM_SESSION_ID|COLORTERM|PWD|OLDPWD|SHLVL|_|COLUMNS|LINES|REX_.*)$/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const CSI = /\x1b\[[0-9;:?<>=]*[ -/]*[@-~]/g;
const OSC = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const LONE_ESC = /\x1b[()][0-9A-Za-z]|\x1b[=>78]/g;

export function chainOf(args) {
  const steps = [[]];
  for (const arg of args) {
    if (arg === ";") steps.push([]);
    else steps[steps.length - 1].push(arg);
  }
  return steps.filter((step) => step.length);
}

export function canonicalCommand(name) {
  return SPECS[name] ? name : ALIASES[name] || name;
}

export function parseArgs(command, argv) {
  const spec = SPECS[command] || { bools: "", values: "" };
  const flags = {};
  const positional = [];
  let at = 0;
  while (at < argv.length) {
    const arg = String(argv[at]);
    if (arg === "--") { at += 1; break; }
    if (!arg.startsWith("-") || arg === "-") break;
    let consumed = false;
    for (let i = 1; i < arg.length; i++) {
      const letter = arg[i];
      if (spec.values.includes(letter)) {
        const rest = arg.slice(i + 1);
        if (rest) flags[letter] = rest;
        else { at += 1; flags[letter] = argv[at] === undefined ? "" : String(argv[at]); }
        consumed = true;
        break;
      }
      flags[letter] = true;
    }
    at += 1;
    if (consumed) continue;
  }
  positional.push(...argv.slice(at).map(String));
  return { flags, positional };
}

export function parseTarget(raw) {
  const text = String(raw ?? "");
  if (/^@/.test(text)) return { windowId: text.slice(1) };
  if (/^\$/.test(text)) return { sessionId: text.slice(1) };
  const colon = text.indexOf(":");
  let session = colon >= 0 ? text.slice(0, colon) : text;
  let window = colon >= 0 ? text.slice(colon + 1) : null;
  if (window !== null) window = window.replace(/\.\d+$/, "");
  const sessionExact = session.startsWith("=");
  if (sessionExact) session = session.slice(1);
  const windowExact = !!window && window.startsWith("=");
  if (windowExact) window = window.slice(1);
  return { session, sessionExact, window: window || null, windowExact };
}

export function expandFormat(format, fields) {
  return String(format).replace(/##|#\{([a-z_]+)\}|#([A-Z])/g, (whole, long, short) => {
    if (whole === "##") return "#";
    const name = long || { W: "window_name", S: "session_name", I: "window_index", D: "pane_id", P: "pane_index", T: "pane_title", F: "window_flags" }[short];
    const value = name ? fields[name] : undefined;
    return value === undefined || value === null ? "" : String(value);
  });
}

export function keyData(flags, keys) {
  if (flags.H) return keys.map((hex) => String.fromCharCode(parseInt(hex, 16) || 0)).join("");
  if (flags.l) return keys.join("");
  return keys.map((key) => {
    if (KEY_BYTES[key] !== undefined) return KEY_BYTES[key];
    const control = /^C-([a-z@\[\\\]^_])$/i.exec(key);
    if (control) return String.fromCharCode(control[1].toUpperCase().charCodeAt(0) & 0x1f);
    const meta = /^M-(.)$/.exec(key);
    if (meta) return `\x1b${meta[1]}`;
    return key;
  }).join("");
}

export function stripEscapes(text) {
  return String(text).replace(OSC, "").replace(CSI, "").replace(LONE_ESC, "");
}

export function screenLines(content, rows, history = 0) {
  const lines = String(content || "").split("\r\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  const wanted = Math.max(1, Number(rows) || lines.length) + Math.max(0, history);
  return lines.slice(-wanted);
}

export function singleQuoted(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

export function snapshotEnv(env) {
  const kept = {};
  for (const [key, value] of Object.entries(env || {})) {
    if (!ENV_NAME.test(key) || SKIPPED_ENV.test(key) || value === undefined) continue;
    kept[key] = String(value);
  }
  return kept;
}

export function envAssignment(value) {
  const found = /^([A-Za-z_][A-Za-z0-9_]*)=([\s\S]*)$/.exec(String(value || ""));
  return found ? { [found[1]]: found[2] } : {};
}

export function rexCliEnv(env) {
  const kept = {};
  for (const [key, value] of Object.entries(env || {})) {
    if (value === undefined || (key.startsWith("REX_") && key !== "REX_SERVER")) continue;
    kept[key] = String(value);
  }
  return kept;
}

export function mergeEnv(base, ...overrides) {
  const merged = { ...base };
  for (const layer of overrides) {
    for (const [key, value] of Object.entries(layer || {})) {
      if (value === null) delete merged[key];
      else merged[key] = String(value);
    }
  }
  return merged;
}

export function envFileText(env) {
  return Object.entries(env)
    .filter(([key]) => ENV_NAME.test(key))
    .map(([key, value]) => `export ${key}=${singleQuoted(value)}`)
    .join("\n") + "\n";
}

export function commandLabel(command) {
  const first = String(command || "").trim().split(/\s+/)[0] || "";
  const base = first.split("/").pop().replace(/["']/g, "");
  return base || "shell";
}

export const LAUNCH_SCRIPT = 'set -a; . "$0"; set +a; rm -f "$0"; exec "${SHELL:-/bin/sh}" -c "$1"';
export const LOGIN_SHELL = 'exec "${SHELL:-/bin/sh}" -l';

export function launchArgv(envFile, command) {
  const run = String(command || "").trim() ? String(command) : LOGIN_SHELL;
  return ["/bin/sh", "-c", LAUNCH_SCRIPT, envFile, run];
}

function sizeOf(value) {
  const found = /^(\d+)x(\d+)$/.exec(String(value || ""));
  return found ? { cols: Number(found[1]), rows: Number(found[2]) } : null;
}

function windowUuid(id) {
  return String(id || "").replace(/^window:/, "");
}

function sessionUuid(id) {
  return String(id || "").replace(/^session:/, "");
}

function result(code = 0, out = "", err = "") {
  return { code, out, err };
}

function failed(message, code = 1) {
  return result(code, "", `${message}\n`);
}

function fromRunner(said) {
  return result(said.code ?? (said.ok ? 0 : 1), said.out || "", said.error ? `${said.error}\n` : "");
}

export function fileStore(dir) {
  const ensure = (kind) => {
    const folder = join(dir, kind);
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    return folder;
  };
  const fileOf = (kind, key) => join(ensure(kind), `${encodeURIComponent(String(key))}.json`);
  return {
    read(kind, key) {
      try { return JSON.parse(readFileSync(fileOf(kind, key), "utf8")); } catch { return null; }
    },
    write(kind, key, value) {
      const file = fileOf(kind, key);
      const temp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}`;
      writeFileSync(temp, JSON.stringify(value), { mode: 0o600 });
      renameSync(temp, file);
    },
    remove(kind, key) {
      rmSync(fileOf(kind, key), { force: true });
    },
    envFile(text) {
      const folder = ensure("envfiles");
      const now = Date.now();
      for (const name of readdirSync(folder)) {
        const old = join(folder, name);
        try { if (now - statSync(old).mtimeMs > ENV_FILE_MAX_AGE_MS) rmSync(old, { force: true }); } catch {}
      }
      const file = join(folder, `${randomBytes(12).toString("hex")}.env`);
      writeFileSync(file, text, { mode: 0o600 });
      chmodSync(file, 0o600);
      return file;
    },
    dropEnvFile: (file) => rmSync(file, { force: true }),
    has: (kind, key) => existsSync(fileOf(kind, key)),
    list(kind) {
      return readdirSync(ensure(kind))
        .filter((name) => name.endsWith(".json"))
        .map((name) => decodeURIComponent(name.slice(0, -".json".length)));
    }
  };
}

export function createRexTmux({ rex, real = null, store, env = process.env, spawn = null, wait = (ms) => new Promise((done) => setTimeout(done, ms)) }) {
  const realCache = new Map();
  const pipes = new Map();

  async function realSessions() {
    if (!real) return [];
    if (realCache.has("sessions")) return realCache.get("sessions");
    const said = await real(["list-sessions", "-F", "#{session_name}"]);
    const names = said.ok ? said.out.split("\n").map((one) => one.trim()).filter(Boolean) : [];
    realCache.set("sessions", names);
    return names;
  }

  async function realHasSession(name) {
    return !!name && (await realSessions()).includes(name);
  }

  async function realWindows(session) {
    if (!(await realHasSession(session))) return [];
    const key = `windows:${session}`;
    if (realCache.has(key)) return realCache.get(key);
    const said = await real(["list-windows", "-t", `=${session}`, "-F", "#{window_name}"]);
    const names = said.ok ? said.out.split("\n").map((one) => one.trim()).filter(Boolean) : [];
    realCache.set(key, names);
    return names;
  }

  async function realOwns(target) {
    if (!real) return false;
    if (target.windowId !== undefined) return /^\d+$/.test(target.windowId);
    if (target.sessionId !== undefined) return /^\d+$/.test(target.sessionId);
    const mirror = store.read("mirrors", target.session);
    if (mirror) return !!mirror.real && (!target.window || (await realWindows(mirror.group)).includes(target.window));
    if (!target.window) return (await realHasSession(target.session)) && !(await rexWindows(target.session));
    return (await realWindows(target.session)).includes(target.window);
  }

  async function rexJson(args) {
    const said = await rex(args);
    if (!said.ok) return { error: String(said.error || said.out || "rex did not answer").trim() || "rex did not answer", missing: /not found/i.test(String(said.error || "")) };
    try { return { value: JSON.parse(said.out || "{}") }; } catch { return { error: "rex answered something that is not JSON" }; }
  }

  async function rexSessions() {
    const listed = await rexJson(["ls", "--json"]);
    return listed.value?.sessions || [];
  }

  async function rexWindows(label) {
    if (!label) return null;
    const listed = await rexJson(["window", "ls", "-s", label, "--json"]);
    if (listed.error) return null;
    return (listed.value.windows || []).map((window, index) => ({
      id: window.window_id,
      label: window.label,
      index,
      session: label,
      sessionId: listed.value.session_id,
      blockId: window.focused_block_id || window.layers?.[0]?.blocks?.[0]?.block_id || window.layers?.[0]?.layout?.block_id || ""
    }));
  }

  async function blockCall(blockId, method, args = null) {
    const argv = ["block", "call", "-b", blockId, method];
    if (args) argv.push(JSON.stringify(args));
    return rexJson(argv);
  }

  async function processOf(window) {
    const said = await blockCall(window.blockId, "process");
    const value = said.value || {};
    const running = value.foreground || value.child || null;
    return {
      dead: !!said.value && !value.child && !!value.last_exit,
      current: running?.name || "",
      path: running?.cwd || ""
    };
  }

  function fieldsOf(window, state) {
    const record = store.read("windows", windowUuid(window.id)) || {};
    return {
      window_name: window.label,
      window_id: `@${windowUuid(window.id)}`,
      window_index: window.index,
      session_name: window.session,
      session_id: `$${sessionUuid(window.sessionId)}`,
      pane_id: `%${String(window.blockId).replace(/^block:/, "")}`,
      pane_index: 0,
      pane_dead: state.dead ? "1" : "0",
      pane_current_command: state.current,
      pane_current_path: state.path,
      pane_start_command: record.command || "",
      pane_title: window.label,
      window_flags: ""
    };
  }

  async function closeWindow(window) {
    const closed = await rex(["window", "close", "-s", window.sessionId || window.session, window.id]);
    if (!closed.ok) return { error: String(closed.error || closed.out || "rex did not close the window").trim() };
    store.remove("windows", windowUuid(window.id));
    const left = await rexWindows(window.session);
    if (left && !left.length) {
      await rex(["kill", window.sessionId || window.session]);
      store.remove("sessions", window.session);
      store.remove("session-env", window.session);
    }
    return {};
  }

  async function liveWindows(label) {
    const windows = await rexWindows(label);
    if (!windows) return null;
    const states = await Promise.all(windows.map((window) => processOf(window)));
    const kept = [];
    for (const [at, window] of windows.entries()) {
      const record = store.read("windows", windowUuid(window.id)) || {};
      if (states[at].dead && !record.remain) { await closeWindow(window); continue; }
      kept.push({ window, state: states[at] });
    }
    return kept;
  }

  async function findWindow(target) {
    if (target.windowId !== undefined) {
      for (const session of await rexSessions()) {
        const windows = await rexWindows(session.label) || [];
        const found = windows.find((window) => windowUuid(window.id) === target.windowId);
        if (found) return { window: found };
      }
      return { error: `can't find window: @${target.windowId}` };
    }
    const mirror = store.read("mirrors", target.session);
    const sessionLabel = mirror ? mirror.group : target.session;
    const wanted = target.window ?? mirror?.window ?? null;
    const windows = await rexWindows(sessionLabel);
    if (!windows) return { error: `can't find session: ${target.session}` };
    const candidates = windows.filter((window) => window.label !== undefined);
    if (wanted === null) {
      const chosen = candidates.find((window) => window.label !== "hub") || candidates[0];
      return chosen ? { window: chosen } : { error: `can't find window in ${target.session}` };
    }
    const exact = candidates.filter((window) => window.label === wanted);
    if (exact.length === 1) return { window: exact[0] };
    if (exact.length > 1) return { error: `can't find window: ${wanted} is ambiguous` };
    if (/^\d+$/.test(wanted) && candidates[Number(wanted)]) return { window: candidates[Number(wanted)] };
    if (!target.windowExact) {
      const loose = candidates.filter((window) => String(window.label).startsWith(wanted));
      if (loose.length === 1) return { window: loose[0] };
    }
    return { error: `can't find window: ${wanted}` };
  }

  function sessionState(label) {
    return store.read("sessions", label);
  }

  function defaultSize(label) {
    return sessionState(label)?.size || store.read("global", "options")?.size || null;
  }

  function envFor(label, caller = env) {
    const base = sessionState(label)?.env || snapshotEnv(caller);
    return mergeEnv(base, store.read("global", "env") || {}, store.read("session-env", label) || {});
  }

  async function shapeWindow(blockId, size) {
    if (blockId && size) await blockCall(blockId, "resize", { columns: size.cols, rows: size.rows });
  }

  async function createSession({ label, windowName, dir, command, size }) {
    store.write("sessions", label, { env: snapshotEnv(env), dir, size });
    const file = store.envFile(envFileText(envFor(label)));
    const made = await rexJson(["new", label, "--window", windowName, "-c", dir, "--keep-open", "--shell=none", "--json", "--", ...launchArgv(file, command)]);
    if (made.error) {
      store.remove("sessions", label);
      return { error: made.error };
    }
    const first = made.value.initial_windows?.[0] || {};
    store.write("windows", windowUuid(first.window_id), { command: command || "", remain: false });
    await shapeWindow(first.block_ids?.[0], size);
    return { sessionId: made.value.session_id, windowId: first.window_id, blockId: first.block_ids?.[0] };
  }

  async function newSession({ flags, positional }) {
    if (flags.t !== undefined) {
      const group = parseTarget(flags.t).session;
      const name = flags.s || `mirror-${randomBytes(4).toString("hex")}`;
      if (store.read("mirrors", name) || await rexWindows(name)) return failed(`duplicate session: ${name}`);
      let alsoReal = false;
      if (await realHasSession(group)) alsoReal = (await real(["new-session", "-d", "-s", name, "-t", `=${group}`])).ok;
      if (!alsoReal && !(await rexWindows(group))) return failed(`can't find session: ${group}`);
      store.write("mirrors", name, { group, window: null, real: alsoReal });
      return result();
    }
    const label = flags.s || String((await rexSessions()).length);
    if (await rexWindows(label)) return failed(`duplicate session: ${label}`);
    const command = positional.join(" ");
    const size = flags.x && flags.y ? { cols: Number(flags.x), rows: Number(flags.y) } : store.read("global", "options")?.size || null;
    const made = await createSession({ label, windowName: flags.n || commandLabel(command), dir: flags.c || env.HOME || "/", command, size });
    if (made.error) return failed(made.error);
    return result();
  }

  async function newWindow({ flags, positional }) {
    const target = parseTarget(flags.t || "");
    const label = target.session;
    if (!label) return failed("no current session");
    const command = positional.join(" ");
    const name = flags.n || commandLabel(command);
    const dir = flags.c || sessionState(label)?.dir || env.HOME || "/";
    let windowId = "";
    let blockId = "";
    const openWindow = async () => {
      const file = store.envFile(envFileText(mergeEnv(envFor(label), envAssignment(flags.e))));
      const said = await rexJson(["window", "new", "-s", label, name, "--focus=false", "--keep-open", "--shell=none", "-c", dir, "--json", "--", ...launchArgv(file, command)]);
      if (said.error) store.dropEnvFile?.(file);
      return said;
    };
    let made = await openWindow();
    if (made.missing) {
      const held = await createSession({ label, windowName: "hub", dir: env.HOME || "/", command: HOLD_THE_SESSION, size: store.read("global", "options")?.size || null });
      if (held.error) return failed(held.error);
      made = await openWindow();
    }
    if (made.error) return failed(made.error);
    windowId = made.value.window_id;
    blockId = made.value.block_ids?.[0] || "";
    store.write("windows", windowUuid(windowId), { command, remain: false });
    await shapeWindow(blockId, defaultSize(label));
    if (flags.P) {
      const window = { id: windowId, label: name, index: 0, session: label, sessionId: "", blockId };
      return result(0, `${expandFormat(flags.F || "#{session_name}:#{window_index}", fieldsOf(window, { dead: false, current: "", path: dir }))}\n`);
    }
    return result();
  }

  async function listWindows({ flags }) {
    const target = parseTarget(flags.t || "");
    const format = flags.F || "#{window_index}: #{window_name}";
    const lines = [];
    let found = false;
    if (await realHasSession(target.session)) {
      const said = await real(["list-windows", "-t", `=${target.session}`, "-F", format]);
      if (said.ok) { found = true; lines.push(...said.out.split("\n").filter(Boolean)); }
    }
    const live = await liveWindows(target.session);
    if (live) {
      found = true;
      for (const { window, state } of live) lines.push(expandFormat(format, fieldsOf(window, state)));
    }
    if (!found) return failed(`can't find session: ${target.session}`);
    return result(0, lines.length ? `${lines.join("\n")}\n` : "");
  }

  async function listSessions({ flags }) {
    const format = flags.F || "#{session_name}: #{session_windows} windows";
    const lines = [];
    if (real) {
      const said = await real(["list-sessions", "-F", format]);
      if (said.ok) lines.push(...said.out.split("\n").filter(Boolean));
    }
    for (const session of await rexSessions()) {
      lines.push(expandFormat(format, { session_name: session.label, session_id: `$${sessionUuid(session.session_id)}` }));
    }
    for (const name of store.list ? store.list("mirrors") : []) {
      const mirror = store.read("mirrors", name);
      if (mirror && !mirror.real) lines.push(expandFormat(format, { session_name: name, session_id: `=${name}` }));
    }
    return lines.length ? result(0, `${lines.join("\n")}\n`) : failed("no server running");
  }

  async function hasSession({ flags }) {
    const target = parseTarget(flags.t || "");
    if (store.read("mirrors", target.session)) return result();
    if (await rexWindows(target.session)) return result();
    if (await realHasSession(target.session)) return result();
    return failed(`can't find session: ${target.session}`);
  }

  async function killSession({ flags }) {
    const target = parseTarget(flags.t || "");
    if (target.sessionId !== undefined) {
      if (/^\d+$/.test(target.sessionId)) return real ? fromRunner(await real(["kill-session", "-t", `$${target.sessionId}`])) : failed("can't find session");
      const killed = await rex(["kill", `session:${target.sessionId}`]);
      return killed.ok ? result() : failed(`can't find session: $${target.sessionId}`);
    }
    const mirror = store.read("mirrors", target.session);
    if (mirror) {
      store.remove("mirrors", target.session);
      if (mirror.real && real) await real(["kill-session", "-t", `=${target.session}`]);
      return result();
    }
    let killed = false;
    if (await rexWindows(target.session)) {
      killed = (await rex(["kill", target.session])).ok;
      store.remove("sessions", target.session);
      store.remove("session-env", target.session);
    }
    if (await realHasSession(target.session)) killed = (await real(["kill-session", "-t", `=${target.session}`])).ok || killed;
    return killed ? result() : failed(`can't find session: ${target.session}`);
  }

  async function onWindow(command, argv, parsed, act) {
    const target = parseTarget(parsed.flags.t || "");
    if (await realOwns(target)) return fromRunner(await real([command, ...argv]));
    const found = await findWindow(target);
    if (found.error) return failed(found.error);
    return act(found.window, target);
  }

  async function killWindow(argv, parsed) {
    return onWindow("kill-window", argv, parsed, async (window) => {
      const closed = await closeWindow(window);
      return closed.error ? failed(closed.error) : result();
    });
  }

  async function sendKeys(argv, parsed) {
    return onWindow("send-keys", argv, parsed, async (window) => {
      const data = keyData(parsed.flags, parsed.positional);
      if (!data) return result();
      const said = await blockCall(window.blockId, "write", { data });
      return said.error ? failed(said.error) : result();
    });
  }

  async function capturePane(argv, parsed) {
    return onWindow("capture-pane", argv, parsed, async (window) => {
      const { flags } = parsed;
      if (flags.a) return failed("no alternate screen");
      const [formatted, size] = await Promise.all([
        blockCall(window.blockId, "format", { format: "vt", unwrap: !!flags.J }),
        blockCall(window.blockId, "size")
      ]);
      if (formatted.error) return failed(formatted.error);
      const start = String(flags.S ?? "");
      const history = start === "-" ? Number.MAX_SAFE_INTEGER : /^-\d+$/.test(start) ? Number(start.slice(1)) : 0;
      let lines = screenLines(formatted.value.content, size.value?.rows, history);
      if (!flags.e) lines = lines.map((line) => stripEscapes(line));
      if (!flags.e && !flags.N) lines = lines.map((line) => line.replace(/\s+$/, ""));
      return result(0, `${lines.join("\n")}\n`);
    });
  }

  async function displayMessage(argv, parsed) {
    return onWindow("display-message", argv, parsed, async (window) => {
      const state = await processOf(window);
      return result(0, `${expandFormat(parsed.positional.join(" "), fieldsOf(window, state))}\n`);
    });
  }

  async function resizeWindow(argv, parsed) {
    return onWindow("resize-window", argv, parsed, async (window) => {
      const cols = Number(parsed.flags.x) || 0;
      const rows = Number(parsed.flags.y) || 0;
      if (cols > 0 && rows > 0) await blockCall(window.blockId, "resize", { columns: cols, rows });
      return result();
    });
  }

  async function selectWindow(argv, parsed) {
    const target = parseTarget(parsed.flags.t || "");
    const mirror = store.read("mirrors", target.session);
    if (mirror) {
      store.write("mirrors", target.session, { ...mirror, window: target.window });
      if (mirror.real && real && (await realWindows(mirror.group)).includes(target.window)) await real(["select-window", ...argv]);
      return result();
    }
    if (await realOwns(target)) return fromRunner(await real(["select-window", ...argv]));
    return result();
  }

  async function setWindowOption(argv, parsed) {
    const [option, value] = parsed.positional;
    if (parsed.flags.g) {
      if (real && (await realSessions()).length) await real(["set-window-option", ...argv]);
      return result();
    }
    const target = parseTarget(parsed.flags.t || "");
    if (await realOwns(target)) return fromRunner(await real(["set-window-option", ...argv]));
    if (option !== "remain-on-exit") return result();
    const found = await findWindow(target);
    if (found.error) return failed(found.error);
    const key = windowUuid(found.window.id);
    store.write("windows", key, { ...(store.read("windows", key) || {}), remain: value === "on" || value === undefined });
    return result();
  }

  async function setOption(argv, parsed) {
    const [option, value] = parsed.positional;
    const target = parseTarget(parsed.flags.t || "");
    if (option === "default-size" && sizeOf(value)) {
      if (parsed.flags.g || !target.session) store.write("global", "options", { ...(store.read("global", "options") || {}), size: sizeOf(value) });
      else {
        const state = sessionState(target.session);
        if (state) store.write("sessions", target.session, { ...state, size: sizeOf(value) });
      }
    }
    if (real && (((parsed.flags.g || parsed.flags.s) && (await realSessions()).length) || (target.session && (await realHasSession(target.session))))) {
      return fromRunner(await real(["set-option", ...argv]));
    }
    return result();
  }

  async function setEnvironment(argv, parsed) {
    const [key, value] = parsed.positional;
    if (!key || !ENV_NAME.test(key)) return failed("bad variable name");
    const target = parseTarget(parsed.flags.t || "");
    const scope = parsed.flags.g || !target.session ? ["global", "env"] : ["session-env", target.session];
    const current = store.read(scope[0], scope[1]) || {};
    store.write(scope[0], scope[1], { ...current, [key]: parsed.flags.u ? null : String(value ?? "") });
    if (real && ((parsed.flags.g && (await realSessions()).length) || (target.session && (await realHasSession(target.session))))) {
      await real(["set-environment", ...argv]);
    }
    return result();
  }

  async function showEnvironment(argv, parsed) {
    const target = parseTarget(parsed.flags.t || "");
    const scope = parsed.flags.g || !target.session ? store.read("global", "env") : store.read("session-env", target.session);
    const lines = Object.entries(scope || {}).map(([key, value]) => (value === null ? `-${key}` : `${key}=${value}`));
    return result(0, lines.length ? `${lines.join("\n")}\n` : "");
  }

  async function attachSession(argv, parsed) {
    const target = parseTarget(parsed.flags.t || "");
    const mirror = store.read("mirrors", target.session);
    if (mirror?.real && real && (!mirror.window || (await realWindows(mirror.group)).includes(mirror.window))) return { attach: { real: true, argv } };
    if (!mirror && (await realOwns(target))) return { attach: { real: true, argv } };
    const found = await findWindow(target);
    if (found.error) return failed(found.error);
    return { attach: { real: false, blockId: found.window.blockId, mirror: mirror ? target.session : "", windowId: found.window.id } };
  }

  function followInto(window, command) {
    const child = spawn("/bin/sh", ["-c", command], { stdio: ["pipe", "ignore", "ignore"] });
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      if (pipes.get(windowUuid(window.id))?.child === child) pipes.delete(windowUuid(window.id));
      try { child.stdin.end(); } catch {}
    };
    child.on("error", stop);
    child.on("exit", stop);
    child.stdin.on("error", stop);
    (async () => {
      let last = "";
      let delay = PIPE_POLL.fastMs;
      let tick = 0;
      while (!stopped) {
        tick += 1;
        const seen = await screen(window.blockId);
        if (stopped || seen.error) break;
        const painted = paintScreen(seen);
        if (painted !== last) {
          child.stdin.write(painted);
          last = painted;
          delay = PIPE_POLL.fastMs;
        } else {
          delay = Math.min(PIPE_POLL.slowMs, Math.round(delay * 1.5));
        }
        if (tick % PIPE_POLL.aliveEvery === 0) {
          const said = await blockCall(window.blockId, "process");
          if (said.error || !said.value?.child) break;
        }
        await wait(delay);
      }
      stop();
    })().catch(stop);
    return { child, stop };
  }

  async function pipePane(argv, parsed) {
    return onWindow("pipe-pane", argv, parsed, async (window) => {
      const key = windowUuid(window.id);
      const command = parsed.positional.join(" ");
      const open = pipes.get(key);
      if (parsed.flags.o && open && command) return result();
      open?.stop();
      if (!command) return result();
      if (!spawn) return failed("pipe-pane needs the hive server's own rex layer");
      pipes.set(key, followInto(window, command));
      return result();
    });
  }

  async function run(argv) {
    const steps = chainOf(argv.map(String));
    if (!steps.length) return runOne([]);
    let last = result();
    for (const step of steps) {
      last = await runOne(step);
      if (last.attach || last.code !== 0) return last;
    }
    return last;
  }

  async function runOne(args) {
    realCache.clear();
    let at = 0;
    while (at < args.length && /^-[2luvCDN]+$/.test(args[at])) at += 1;
    if (args[at] === "-V") return result(0, `${SHIM_VERSION}\n`);
    if (args[at] === "-L" || args[at] === "-S" || args[at] === "-f") {
      return real ? fromRunner(await real(args)) : failed("this tmux only speaks to the Hive's own sessions");
    }
    const command = canonicalCommand(args[at]);
    const rest = args.slice(at + 1);
    const parsed = parseArgs(command, rest);
    switch (command) {
      case "new-session": return newSession(parsed);
      case "new-window": return newWindow(parsed);
      case "list-windows": return listWindows(parsed);
      case "list-sessions": return listSessions(parsed);
      case "has-session": return hasSession(parsed);
      case "kill-session": return killSession(parsed);
      case "kill-window": return killWindow(rest, parsed);
      case "send-keys": return sendKeys(rest, parsed);
      case "capture-pane": return capturePane(rest, parsed);
      case "display-message": return displayMessage(rest, parsed);
      case "resize-window": return resizeWindow(rest, parsed);
      case "select-window": return selectWindow(rest, parsed);
      case "set-window-option": return setWindowOption(rest, parsed);
      case "set-option": return setOption(rest, parsed);
      case "set-environment": return setEnvironment(rest, parsed);
      case "show-environment": return showEnvironment(rest, parsed);
      case "attach-session": return attachSession(rest, parsed);
      case "pipe-pane": return pipePane(rest, parsed);
      default:
        if (real) return fromRunner(await real(args));
        return failed(`unknown command: ${args[at] ?? ""}`);
    }
  }

  async function screen(blockId) {
    const [formatted, size] = await Promise.all([
      blockCall(blockId, "format", { format: "vt", extra_cursor: true }),
      blockCall(blockId, "size")
    ]);
    if (formatted.error) return { error: formatted.error };
    const content = String(formatted.value.content || "");
    const cursor = /\x1b\[\d+;\d+H$/.exec(content);
    const body = cursor ? content.slice(0, cursor.index) : content;
    return { lines: screenLines(body, size.value?.rows), cursor: cursor ? cursor[0] : "", cols: size.value?.columns || 0, rows: size.value?.rows || 0 };
  }

  return {
    run,
    screen,
    write: (blockId, data) => blockCall(blockId, "write", { data }),
    resize: (blockId, cols, rows) => blockCall(blockId, "resize", { columns: cols, rows }),
    alive: async (blockId) => {
      const said = await blockCall(blockId, "process");
      return !said.error && !!said.value?.child;
    },
    mirrorAlive: (name) => !name || !!store.read("mirrors", name),
    stopPipes: () => { for (const open of [...pipes.values()]) open.stop(); }
  };
}

export function paintScreen({ lines, cursor }) {
  return `\x1b[?25l\x1b[H${lines.map((line) => `${line}\x1b[0m\x1b[K`).join("\r\n")}\x1b[J${cursor || ""}\x1b[?25h`;
}
