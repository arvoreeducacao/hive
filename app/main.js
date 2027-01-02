const { app, BrowserWindow, Menu, clipboard, desktopCapturer, globalShortcut, Notification, nativeImage, nativeTheme, dialog, powerMonitor, screen, session, shell, ipcMain, systemPreferences, Tray, webContents, WebContentsView } = require("electron");
const { spawn, execFile } = require("node:child_process");
const { readFileSync, writeFileSync, existsSync, accessSync, statSync, constants } = require("node:fs");
const { basename, join } = require("node:path");
const { homedir } = require("node:os");
const boot = require("./main/boot.js");
const { bundleOf, swapScript, appImageOf, swapAppImage, rpmInstallOf, swapRpm, installedExeOf, installerArgs } = require("./main/update.js");
const { readCurrent, pickJsRoot } = require("./main/ota.js");
const { readDeath, REVIVALS } = require("./main/revive.js");
const relay = require("./main/relay.js");
const entry = require("./main/entry.js");
const pageGuard = require("./main/page-guard.js");
const { WORD_ENV, mintWord, signalIn } = require("./main/shell-word.js");
const { linkOf, deliverLink, LINK_WAIT } = require("./main/deeplink.js");
const { createOpenFiles } = require("./main/open-files.js");
const { bundleIdIn, createFinder } = require("./main/finder.js");
const passkey = require("./main/passkey.js");
const { createSecretFill } = require("./main/secret-fill.js");
const { createSeatHands } = require("./main/seat-hands.js");
const { createSeatDownloads } = require("./main/seat-downloads.js");
const { createSeatDialogs } = require("./main/seat-dialogs.js");
const { createSeatPasskeys } = require("./main/seat-passkeys.js");
const { createRadio } = require("./main/passkey-radio.js");
const { createPageWindows } = require("./main/page-windows.js");
const { createOtherMac, partitionOf, preloadOf } = require("./main/other-mac.js");
const zoom = require("./main/zoom.js");
const { watchAway } = require("./main/away.js");
const { createWindowRest } = require("./main/window-rest.js");
const { signInCodeFrom } = require("./main/sign-in-code.js");
const { badgeText } = require("./main/dock-badge.js");
const nodeLookup = require("./main/node-lookup.js");
const bundledTools = require("./main/bundled-tools.js");
const loginShellCache = require("./main/login-shell.js");
const { rexCliDirs } = require("./main/rex-cli.js");
const { quitShortcut } = require("./main/quit-hold.js");
const { bindingHits, cleanBinding, hiveAppMenu } = require("./main/app-menu.js");
const { fileDragHandler, hubOf } = require("./main/file-drag.js");
const macPermissions = require("./main/mac-permissions.js");
const { createDesk } = require("./main/desk.js");
const { followFront } = require("./main/front-window.js");
const { windowHold } = require("./main/window-hold.js");
const { createQuickChat } = require("./main/quick-chat.js");
const { ownerOf } = require("./main/key-owner.js");

/* the AppImage runtime exports ARGV0 as the AppImage's path, and mise reads it as its own name: the `mise activate`
   in the rc of a shell we spawn then runs as a shim, finds the AppImage on PATH and launches hive again, forever */
delete process.env.ARGV0;

const HIVE_HOME = process.env.HIVE_HOME || join(homedir(), ".hive");
const SOCK = process.env.HIVE_SOCK || relay.socketPathFor({ home: HIVE_HOME, hub: process.env.HIVE_HUB || "" });
const BASE = relay.HOME_PAGE;
const ANOTHER_HIVE_OWNS_THE_PORT = 75;
const GONE_TICKS = 3;
const HERE = __dirname;
const IS_MAC = process.platform === "darwin";
const IS_WINDOWS = process.platform === "win32";
const HOME = homedir();
const PATH_SEP = IS_WINDOWS ? ";" : ":";
const TOOLS_ROOT = join(process.resourcesPath || HERE, "tools");
const TOOLS_HOME = join(HIVE_HOME, "tools");
const START_TIMEOUT = 12000;
const FIRST_KNOCK_MS = 25;
const LAST_KNOCK_MS = 400;
const LEAVE_MS = 5000;
const CANDIDATES = IS_WINDOWS
  ? String(process.env.PATH || "").split(";").filter(Boolean)
  : ["/opt/homebrew/bin", "/usr/local/bin", join(HOME, ".local/bin"), "/usr/bin", "/bin", "/usr/sbin", "/sbin", ...rexCliDirs({ home: HOME })];

const APP_CSS = `
  html { -webkit-app-region: no-drag; }
  #top { -webkit-app-region: drag; }
  #top button, #top select, #top input, #top .menu, #top .relpop { -webkit-app-region: no-drag !important; }
`;
const MAC_LIGHTS = { x: 16, y: 15 };

const SOLID_WINDOW = "#0C0C0C";

const FIRST_FRAME_MS = 1500;

const CLEAR_WINDOW = "#00000000";


const SEAT_LIGHTS = { x: 14, y: 13 };

/* the room the three buttons need on the left of the bar. a look that moves them says how much
   it wants through --mac-lights; the classic bar, which leaves them where the window put them,
   never sets it and keeps the measure that was here before. */
const MAC_TOP_CSS = `
  #top { padding-left: var(--mac-lights, 82px) !important; }
  html.fullscreen #top { padding-left: 14px !important; }
`;
const OVERLAY_TOP_CSS = `
  #top { padding-right: calc(100vw - env(titlebar-area-width, 100vw) + 14px) !important; }
  html.fullscreen #top { padding-right: 14px !important; }
`;

let window_ = null;
let readingAlone = false;
let systemSoundUntil = 0;
let server = null;
let quitting = false;
let clock = null;
let path = CANDIDATES.join(PATH_SEP);
let lent = [];
let nodeInUse = "";
let githubToken = "";
let menuSaid = null;
let settingsKey = null;
let lastLines = "";
const shellWord = mintWord();
let firstRound = true;
let pageNotices = false;
let serverBroke = false;
let revivals = 0;
let bornAt = 0;
let bootState = boot.initial();
let jsRoot = "";
let pageRoot = "";
let straightIn = false;
let frameOwed = false;
const gate = entry.createGate();
const glassWorn = new WeakMap();
const lightsWorn = new WeakMap();
const before = new Map();

app.setName("Hive");

const CURRENT_JS = join(HIVE_HOME, "js", "current.json");

const shellPrint = () => {
  try { return String(JSON.parse(readFileSync(join(HERE, "build.json"), "utf8")).shell || ""); } catch { return ""; }
};

const shippedRelease = () => {
  try { return Number(JSON.parse(readFileSync(join(HERE, "build.json"), "utf8")).release) || 0; } catch { return 0; }
};

function jsRootNow() {
  const print = shellPrint();
  if (!print) return "";
  return pickJsRoot({ home: HIVE_HOME, print, current: readCurrent(CURRENT_JS, readFileSync), exists: existsSync, shipped: shippedRelease(), read: readFileSync });
}

function dropJsRoot(why) {
  const dropped = jsRoot;
  jsRoot = "";
  if (!dropped) return;
  console.log(`hive: the update in ${dropped} did not start (${why}) — going back to the one that shipped`);
  try { writeFileSync(CURRENT_JS, `${JSON.stringify({ rejected: dropped, why, at: new Date().toISOString() }, null, 2)}\n`); } catch {}
}

function stateFile() {
  return join(app.getPath("userData"), "window.json");
}

function readState() {
  try {
    const b = JSON.parse(readFileSync(stateFile(), "utf8"));
    if (b.width > 400 && b.height > 300) return b;
  } catch {}
  return { width: 1440, height: 900 };
}

function saveState() {
  if (!window_ || window_.isDestroyed() || window_.isFullScreen()) return;
  try { writeFileSync(stateFile(), JSON.stringify(window_.getBounds())); } catch {}
}

function entryFile() {
  return join(app.getPath("userData"), "entry.json");
}

function wornEntry() {
  try { return entry.savedEntry(readFileSync(entryFile(), "utf8")); } catch { return null; }
}

function keepEntry(said) {
  try { writeFileSync(entryFile(), JSON.stringify(said || {})); } catch {}
}

function looksLikePath(line) {
  return line.startsWith("/") || /^[A-Za-z]:[\\/]/.test(line);
}

function asTheSystemWritesIt(line) {
  if (!IS_WINDOWS) return line;
  const unix = line.match(/^\/([A-Za-z])\/(.*)$/);
  return unix ? `${unix[1].toUpperCase()}:\\${unix[2].replace(/\//g, "\\")}` : line;
}

function loginShell() {
  if (!IS_WINDOWS) return process.env.SHELL || "/bin/zsh";
  const candidates = [
    process.env.SHELL,
    "C:\\msys64\\usr\\bin\\bash.exe",
    join(process.env.ProgramFiles || "C:\\Program Files", "Git", "bin", "bash.exe")
  ];
  return candidates.find((s) => s && /bash\.exe$/i.test(s) && existsSync(s)) || "";
}

function shellSaid(flags, command, timeout = 20000) {
  return new Promise((done) => {
    const shell = loginShell();
    if (!shell) return done("");
    execFile(shell, [flags, command], { timeout }, (err, out) => {
      done(String(out || "").trim().split("\n").filter(Boolean).pop() || "");
    });
  });
}

async function inShell(flags, command, timeout = 20000) {
  const line = await shellSaid(flags, command, timeout);
  return looksLikePath(line) ? asTheSystemWritesIt(line) : "";
}

async function loginShellPath() {
  if (IS_WINDOWS) return nodeLookup.windowsSavedPath();
  return (await inShell("-ilc", 'printf %s "$PATH"')) || (await inShell("-lc", 'printf %s "$PATH"'));
}

async function loginShellGithubToken() {
  if (IS_WINDOWS) return "";
  const asked = 'printf %s "${GH_TOKEN:-$GITHUB_TOKEN}"';
  const said = (await shellSaid("-ilc", asked)) || (await shellSaid("-lc", asked));
  return /^[A-Za-z0-9_]{20,255}$/.test(said) ? said : "";
}

function loginShellFile() {
  return join(app.getPath("userData"), "login-shell.json");
}

function savedLoginShell() {
  try {
    return loginShellCache.loginShellSaved({ text: readFileSync(loginShellFile(), "utf8"), shell: loginShell(), home: HOME, now: Date.now() });
  } catch { return null; }
}

async function probeLoginShell() {
  const [shellPath, shellGithubToken] = await Promise.all([loginShellPath(), loginShellGithubToken()]);
  path = nodeLookup.uniquePath([shellPath, CANDIDATES.join(PATH_SEP)]);
  githubToken = shellGithubToken;
  if (!shellPath) return;
  try { writeFileSync(loginShellFile(), loginShellCache.loginShellToSave({ shell: loginShell(), home: HOME, path: shellPath, token: shellGithubToken, now: Date.now() })); } catch {}
}

let loginShellKnown = null;

function knowLoginShell() {
  if (loginShellKnown) return loginShellKnown;
  const probing = probeLoginShell();
  const saved = savedLoginShell();
  if (!loginShellCache.skipsTheProbe(saved, { inheritedToken: process.env.GH_TOKEN || process.env.GITHUB_TOKEN })) {
    loginShellKnown = probing;
    return loginShellKnown;
  }
  path = nodeLookup.uniquePath([saved.path, CANDIDATES.join(PATH_SEP)]);
  loginShellKnown = Promise.resolve();
  return loginShellKnown;
}

function nodeFile() {
  return join(app.getPath("userData"), "node.json");
}

function runnable(file) {
  try {
    accessSync(file, constants.X_OK);
    return true;
  } catch { return false; }
}

function savedNode() {
  try {
    const { path: saved } = JSON.parse(readFileSync(nodeFile(), "utf8"));
    return saved && runnable(saved) ? saved : "";
  } catch { return ""; }
}

function saveNode(found) {
  try { writeFileSync(nodeFile(), JSON.stringify({ path: found })); } catch {}
}

function configFile() {
  if (process.env.HIVE_CONFIG) return process.env.HIVE_CONFIG;
  return join(process.env.HIVE_HOME || join(app.getPath("home"), ".hive"), "config.jsonc");
}

function readQuitMode() {
  try {
    const { parse } = require("jsonc-parser");
    return (parse(readFileSync(configFile(), "utf8")) || {}).quitShortcut;
  } catch { return undefined; }
}

function concealForQuit(win) {
  if (!win || win.isDestroyed()) return;
  if (win.isFullScreen()) win.setFullScreen(false);
  win.setOpacity(0);
}

function guardQuit(win) {
  const onKey = quitShortcut({
    mac: IS_MAC,
    mode: readQuitMode,
    notify: (hint) => { if (!win.isDestroyed()) win.webContents.send("hive:quit-hint", hint); },
    conceal: () => concealForQuit(win),
    quit: () => app.quit()
  });
  win.webContents.on("before-input-event", (event, input) => onKey(event, input));
}

function menuAct(what) {
  show();
  if (!window_ || window_.isDestroyed()) return;
  window_.webContents.send("hive:menu", what);
}

function fontCss() {
  try {
    const { parse } = require("jsonc-parser");
    const font = (parse(readFileSync(configFile(), "utf8")) || {}).font || {};
    const tail = {
      sans: '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif',
      mono: "ui-monospace, SFMono-Regular, Menlo, monospace"
    };
    const generic = { sans: /system-ui|sans-serif/i, mono: /monospace/i };
    const rules = ["sans", "mono"]
      .filter((family) => typeof font[family] === "string" && font[family].trim())
      .map((family) => {
        const stack = font[family].trim().replace(/,\s*$/, "");
        return `--${family}: ${generic[family].test(stack) ? stack : `${stack}, ${tail[family]}`};`;
      });
    return rules.length ? `:root { ${rules.join(" ")} }` : "";
  } catch { return ""; }
}

const UTF8_LOCALE = process.platform === "darwin" ? "en_US.UTF-8" : "C.UTF-8";

function speakingUtf8(env) {
  const spoken = env.LC_ALL || env.LC_CTYPE || env.LANG || "";
  if (/utf-?8/i.test(spoken)) return env;
  return { ...env, LANG: UTF8_LOCALE, LC_ALL: UTF8_LOCALE };
}

function serverEnv() {
  const bundle = appImageOf(process.env) || bundleOf(process.execPath) || rpmInstallOf(process.execPath) || installedExeOf(process.execPath);
  const inherited = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  const env = speakingUtf8({ ...process.env, HIVE_SOCK: SOCK, HIVE_APP_SHIPPED: HERE, [WORD_ENV]: shellWord, ...(bundle ? { HIVE_APP_BUNDLE: bundle } : {}), ...bashLent(), ...(githubToken && !inherited ? { GH_TOKEN: githubToken } : {}) });
  if (!IS_WINDOWS) return { ...env, PATH: wholePath() };
  for (const key of Object.keys(env)) {
    if (/^path$/i.test(key)) delete env[key];
  }
  env.Path = wholePath();
  return env;
}

function onPath(command) {
  return new Promise((done) => {
    const [exe, args] = IS_WINDOWS
      ? [join(process.env.SystemRoot || "C:\\Windows", "System32", "where.exe"), [command]]
      : ["/bin/sh", ["-c", `command -v ${command}`]];
    execFile(exe, args, { env: IS_WINDOWS ? { ...process.env, PATH: path } : { PATH: path }, timeout: 8000 }, (err, out) => {
      const lines = String(out || "").trim().split("\n").map((l) => l.trim()).filter(Boolean);
      const line = IS_WINDOWS ? lines.find((l) => /\.(exe|cmd|bat)$/i.test(l)) || lines[0] || "" : lines.pop() || "";
      done(looksLikePath(line) ? asTheSystemWritesIt(line) : "");
    });
  });
}

const lentRoot = (tool) => bundledTools.placeTool({ root: TOOLS_ROOT, home: TOOLS_HOME, tool });

const isLent = (file) => !!file && [TOOLS_ROOT, TOOLS_HOME].some((root) => file.startsWith(root));

function answersWith(file, args) {
  return new Promise((done) => execFile(file, args, { timeout: 8000, windowsHide: true }, (err, out) => done(err ? "" : String(out || "").trim())));
}

async function lendTools() {
  const ships = bundledTools.shipped({ root: TOOLS_ROOT });
  if (!ships.length) return [];
  const found = Object.fromEntries(await Promise.all(ships.map(async (tool) => [tool, await onPath(tool)])));
  const developerTools = !IS_MAC || found.git !== bundledTools.APPLE_GIT || existsSync(await answersWith("/usr/bin/xcode-select", ["-p"]));
  const missing = bundledTools.toolsToLend({ ships, found, developerTools });
  return Promise.all(missing.map(async (one) => ({ ...one, root: await lentRoot(one.tool) })));
}

function wholePath() {
  const withLent = nodeLookup.withNodeDir(bundledTools.withTools({ path, lent }), nodeInUse);
  return IS_WINDOWS && isLent(nodeInUse) && process.env.APPDATA ? nodeLookup.uniquePath([withLent, join(process.env.APPDATA, "npm")]) : withLent;
}

function bashLent() {
  const git = lent.find((one) => one.tool === "git");
  return IS_WINDOWS && git && !process.env.HIVE_BASH ? { HIVE_BASH: bundledTools.bashOf(git.root) } : {};
}

async function findNode() {
  const saved = savedNode();
  const ships = bundledTools.shipped({ root: TOOLS_ROOT }).includes("node");
  const recent = async (file) => !ships || bundledTools.newEnough(await answersWith(file, ["--version"]));
  if (saved && !isLent(saved) && await recent(saved)) return saved;

  const tries = saved
    ? [await onPath("node")]
    : [
      await onPath("node"),
      await inShell("-ilc", "command -v node"),
      await inShell("-lc", "command -v node"),
      ...nodeLookup.versionManagerNodes({ home: HOME })
    ];
  const runs = tries.filter((t) => t && runnable(t));
  for (const t of runs) {
    if (await recent(t)) { saveNode(t); return t; }
  }
  const carried = ships ? bundledTools.programOf({ root: await lentRoot("node"), tool: "node" }) : "";
  if (carried && runnable(carried)) { saveNode(carried); return carried; }
  return runs[0] || saved || "";
}

function answering() {
  return new Promise((tell) => {
    const ask = require("node:http").request({ socketPath: SOCK, path: "/", method: "GET", timeout: 1200 }, (res) => {
      res.resume();
      tell(res.statusCode > 0 && res.statusCode < 500);
    });
    ask.on("error", () => tell(false));
    ask.on("timeout", () => { ask.destroy(); tell(false); });
    ask.end();
  });
}

async function waitForServer() {
  for (let knock = FIRST_KNOCK_MS, waited = 0; ; waited += knock, knock = Math.min(LAST_KNOCK_MS, knock * 2)) {
    if (await answering()) return true;
    if (serverBroke || waited >= START_TIMEOUT) return false;
    await new Promise((r) => setTimeout(r, knock));
  }
}

function swapBundle(from) {
  quitting = true;
  try { server?.kill(); } catch {}
  if (IS_WINDOWS) {
    try {
      spawn(from, installerArgs(), { detached: true, stdio: "ignore" }).unref();
    } catch {
      app.relaunch();
    }
    return app.exit(0);
  }
  const image = appImageOf(process.env);
  const rpm = rpmInstallOf(process.execPath);
  const to = image || bundleOf(process.execPath) || rpm;
  if (!to || from === to) {
    app.relaunch();
    return app.exit(0);
  }
  const script = image ? swapAppImage({ from, to, pid: process.pid })
    : rpm ? swapRpm({ from, exe: rpm, pid: process.pid })
    : swapScript({ from, to, pid: process.pid });
  try {
    spawn("/bin/bash", ["-c", script], { detached: true, stdio: "ignore" }).unref();
  } catch {
    app.relaunch();
  }
  app.exit(0);
}

function keepOutput(chunk) {
  lastLines = (lastLines + chunk).slice(-3000);
  process.stdout.write(chunk);
  const signal = signalIn(chunk, shellWord);
  if (!signal) return;
  if (signal.kind === "staged") return swapBundle(signal.path);
  if (signal.kind === "js-applied") {
    try { server?.kill(); } catch {}
    return;
  }
  if (signal.kind === "applied") {
    quitting = true;
    try { server?.kill(); } catch {}
    app.relaunch();
    app.exit(0);
  }
}

const wholeLines = (text) => (text.length < lastLines.length ? text.slice(text.indexOf("\n") + 1) : text).trim();

const withLastLines = (said) => (lastLines.trim() ? `${said}\n\nLast lines:\n${wholeLines(lastLines.slice(-2400))}` : said);

function sayBroken(type, details) {
  const opened = bootState.step === "ready" || !window_ || window_.isDestroyed();
  setBootStep({ type, details });
  if (opened) dialog.showErrorBox("Hive", details);
}

function serverIsGone(wrong) {
  serverBroke = true;
  if (jsRoot) return;
  sayBroken("failed", withLastLines(`The server could not start.\n\n${wrong.message || wrong.code || "unknown error"}`));
}

function showBase() {
  if (spawnedHere) pageRoot = jsRoot;
  if (!window_ || window_.isDestroyed()) return;
  window_.loadURL(BASE)
    .then(() => {
      if (!window_ || window_.isDestroyed()) return;
      window_.webContents.navigationHistory.clear();
    })
    .catch(() => {});
}

function bootFailed() {
  setBootStep({ type: "failed" });
  if (otherMac?.remembered()) show();
  if (!straightIn || !window_ || window_.isDestroyed()) return;
  straightIn = false;
  loadBoot();
}

function loadBoot() {
  window_.loadFile(join(HERE, "boot.html"), { query: { tone: wornEntry()?.tone || "dark" } });
}

let bootSpeaks = "";

function bootLanguage() {
  if (bootSpeaks) return bootSpeaks;
  let saved = "";
  try {
    const { parse } = require("jsonc-parser");
    saved = (parse(readFileSync(configFile(), "utf8")) || {}).language || "en";
  } catch {}
  bootSpeaks = boot.languageOf(saved, app.getLocale());
  return bootSpeaks;
}

function bootAgain() {
  quitting = true;
  try { server?.kill(); } catch {}
  app.relaunch();
  app.exit(0);
}

async function reviveServer(death) {
  revivals = death.revivals;
  serverBroke = false;
  console.log(`hive: the server was killed (${death.killedBy}) — starting it again (${death.revivals}/${death.of})`);
  if (!(await startServer())) return bootFailed();
  gate.open();
  setBootStep({ type: "ready" });
  showBase();
}

async function startServer() {
  if (await answering()) return true;
  if (await bootServer()) return true;
  if (!jsRoot) return false;
  dropJsRoot("it never answered");
  serverBroke = false;
  return bootServer();
}

async function bootServer() {
  await knowLoginShell();
  const [borrowed, node] = await Promise.all([lendTools(), findNode()]);
  if (!node) {
    sayBroken("failed", nodeLookup.nodeMissingMessage(path));
    return false;
  }
  lent = borrowed;
  nodeInUse = node;

  setBootStep({ type: "step", step: "server" });
  jsRoot = jsRootNow();
  try {
    server = spawn(node, ["./server.mjs"], {
      cwd: jsRoot ? join(jsRoot, "app") : HERE,
      env: serverEnv(),
      stdio: ["ignore", "pipe", "pipe"]
    });
  } catch (wrong) {
    server = null;
    serverIsGone(wrong);
    return false;
  }
  bornAt = Date.now();
  spawnedHere = true;
  server.stdout.on("data", (d) => keepOutput(String(d)));
  server.stderr.on("data", (d) => keepOutput(String(d)));
  server.on("error", (wrong) => {
    server = null;
    if (quitting) return;
    serverIsGone(wrong);
  });
  server.on("exit", (code, signal) => {
    server = null;
    if (quitting) return;
    if (code === ANOTHER_HIVE_OWNS_THE_PORT) spawnedHere = false;
    if (code === ANOTHER_HIVE_OWNS_THE_PORT) return;
    const death = readDeath({ code, signal, revivals, aliveFor: Date.now() - bornAt });
    if (death.verdict === "revive") return reviveServer(death);
    if (jsRoot) {
      dropJsRoot(death.reason);
      return reviveServer({ revivals: 0, of: REVIVALS, killedBy: "a bad update" });
    }
    serverBroke = true;
    sayBroken("failed", withLastLines(death.said));
  });

  if (await waitForServer()) return true;
  if (serverBroke || jsRoot) return false;
  sayBroken("timeout", withLastLines(`The server did not answer at ${BASE}.`));
  return false;
}

function setBootStep(event) {
  if (event) bootState = boot.reduce(bootState, event);
  if (!window_ || window_.isDestroyed()) return;
  const view = JSON.stringify(boot.screen(bootState, bootLanguage()));
  window_.webContents.executeJavaScript(`window.hiveBoot && window.hiveBoot(${view})`).catch(() => {});
}

function show(name) {
  const solo = name && seatWindows.get(name);
  if (solo && !solo.isDestroyed()) {
    if (!solo.isVisible()) solo.show();
    solo.focus();
    return;
  }
  if (!window_ || window_.isDestroyed()) return createWindow();
  if (!frameOwed) {
    if (!window_.isVisible()) window_.show();
    window_.focus();
  }
  if (name) {
    const target = JSON.stringify(name);
    window_.webContents.executeJavaScript(`window.hiveGoTo && window.hiveGoTo(${target})`).catch(() => {});
  }
}

let desk = null;

function toThePage(channel, ...said) {
  if (!window_ || window_.isDestroyed()) return false;
  window_.webContents.send(channel, ...said);
  return true;
}

function openFromDesk(name) {
  show(name);
  app.focus({ steal: true });
}

function sideDockFile() {
  return join(app.getPath("userData"), "side-dock.json");
}

function sideDockPage() {
  const moved = pageRoot ? join(pageRoot, "app", "assets", "side-dock.html") : "";
  return moved && existsSync(moved) ? moved : join(HERE, "assets", "side-dock.html");
}

const macDockSaid = () => new Promise((done, fail) => {
  execFile("/usr/bin/defaults", ["export", "com.apple.dock", "-"], { maxBuffer: 16 * 1024 * 1024 }, (wrong, out) => (wrong ? fail(wrong) : done(out)));
});

function startDesk() {
  if (!IS_MAC) return;
  desk = createDesk({
    electron: { BrowserWindow, Menu, Tray, screen, systemPreferences },
    files: {
      read: () => { try { return readFileSync(sideDockFile(), "utf8"); } catch { return ""; } },
      write: (text) => { try { writeFileSync(sideDockFile(), text); } catch {} }
    },
    macDockSaid,
    page: sideDockPage,
    preload: join(HERE, "main", "side-dock-preload.js"),
    picture: () => nativeImage.createFromPath(join(HERE, "assets", "menu-bar-Template.png")),
    headers: Number(process.getSystemVersion().split(".")[0]) >= 14,
    openHive: openFromDesk,
    tellPage: (what) => toThePage("hive:desk-do", what)
  });
  followFront({ app, BrowserWindow, mine: (win) => desk.owns(win), over: (win) => !!quickChat?.owns(win), tell: (bounds) => desk.front(bounds) });
  const fromThePage = (event) => !!window_ && !window_.isDestroyed() && event.sender === window_.webContents;
  ipcMain.on("hive:desk", (event, said) => { if (fromThePage(event)) desk.take(said); });
  ipcMain.on("side-dock:say", (event, what, more) => { desk.said(event.sender, what, more); });
  ipcMain.handle("side-dock:ask", (event, what, more) => desk.said(event.sender, what, more));
}

if (IS_MAC) {
  const hold = windowHold({ screen, onDoubleClick: () => systemPreferences.getUserDefault("AppleActionOnDoubleClick", "string") });
  ipcMain.on("hive:window-hold", (event, what, by) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return;
    if (what === "drop") hold.drop(win);
    if (what === "take") hold.take(win, by);
    if (what === "twice") hold.twice(win);
  });
}

let quickChat = null;

function startQuickChat() {
  if (!IS_MAC) return;
  quickChat = createQuickChat({
    BrowserWindow,
    screen,
    globalShortcut,
    page: () => `${BASE}assets/quick-chat.html${pageRoot ? `?v=${encodeURIComponent(basename(pageRoot))}` : ""}`,
    preload: join(HERE, "main", "quick-chat-preload.js"),
    ownerOf,
    awake: () => !!window_ && !window_.isDestroyed(),
    openHive: () => openFromDesk(""),
    offer: (asked) => offerLink({ kind: "quick", asked })
  });
  const fromThePage = (event) => !!window_ && !window_.isDestroyed() && event.sender === window_.webContents;
  ipcMain.handle("hive:quick-chat", (event, said) => (fromThePage(event) ? quickChat.wear({ key: cleanBinding(said?.key), face: said?.face }) : null));
  ipcMain.on("hive:quick-chat-open", (event) => { if (fromThePage(event)) quickChat.toggle(); });
  ipcMain.on("hive:quick-chat-answer", (event, id, how) => { if (fromThePage(event)) quickChat.answer(id, how); });
  ipcMain.on("quick-chat:say", (event, what, more) => { quickChat.said(event.sender, what, more); });
  ipcMain.handle("quick-chat:ask", (event, what, more) => quickChat.said(event.sender, what, more));
}

const seatWindows = new Map();

const isHiveWindow = (wc) => [window_, ...seatWindows.values()].some((win) => !!win && !win.isDestroyed() && win.webContents === wc);

/* where each window keeps its buttons when no look asks for anything else. */
const homeLights = new WeakMap();

function seatStateFile() {
  return join(app.getPath("userData"), "seat-window.json");
}

function readSeatState() {
  try {
    const b = JSON.parse(readFileSync(seatStateFile(), "utf8"));
    if (b.width > 360 && b.height > 300) return { width: b.width, height: b.height };
  } catch {}
  return { width: 760, height: 880 };
}

function saveSeatState(win) {
  if (!win || win.isDestroyed() || win.isFullScreen()) return;
  try { writeFileSync(seatStateFile(), JSON.stringify(win.getBounds())); } catch {}
}

function openSeatWindow(name) {
  const seat = String(name || "").trim();
  if (!seat) return;
  const already = seatWindows.get(seat);
  if (already && !already.isDestroyed()) {
    if (!already.isVisible()) already.show();
    already.focus();
    return;
  }
  const win = new BrowserWindow({
    ...readSeatState(),
    minWidth: 420,
    minHeight: 360,
    title: seat,
    backgroundColor: SOLID_WINDOW,
    ...(IS_MAC ? { visualEffectState: "active" } : {}),
    ...(IS_MAC
      ? { titleBarStyle: "hiddenInset", trafficLightPosition: SEAT_LIGHTS }
      : {
        icon: join(HERE, "assets/icon.png"),
        autoHideMenuBar: true,
        titleBarStyle: "hidden"
      }),
    webPreferences: {
      preload: join(HERE, "main", "preload.js"),
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      webviewTag: true
    }
  });
  homeLights.set(win, SEAT_LIGHTS);
  seatWindows.set(seat, win);
  guardQuit(win);
  win.loadURL(`${BASE}?seat=${encodeURIComponent(seat)}`);
  win.webContents.on("did-finish-load", () => {
    win.webContents.insertCSS(APP_CSS + (IS_MAC ? MAC_TOP_CSS : OVERLAY_TOP_CSS));
    const fonts = fontCss();
    if (fonts) win.webContents.insertCSS(fonts);
    tellAway(win);
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  pageGuard.guardPageFrames(win.webContents);
  win.on("resize", () => saveSeatState(win));
  win.on("move", () => saveSeatState(win));
  win.on("closed", () => {
    seatWindows.delete(seat);
    if (!window_ || window_.isDestroyed()) return;
    window_.webContents.send("hive:seat-back", seat);
  });
}

let otherMac = null;

const otherMacFile = () => join(app.getPath("userData"), "other-mac.json");

function guardOtherMac(from, contents) {
  from.setUserAgent(from.getUserAgent().replace(/\s*Electron\/\S+/, ""));
  from.setPermissionRequestHandler((wc, permission, grant, details) => {
    const known = ["clipboard-sanitized-write", "fullscreen", "media"].includes(permission);
    grant(known && wc === contents() && details?.isMainFrame !== false);
  });
  pageGuard.guardDefaultSession(from);
}

function dressOtherMac(win) {
  const contents = win.webContents;
  const markFullscreen = (on) => contents.executeJavaScript(`document.documentElement.classList.toggle("fullscreen", ${on})`).catch(() => {});
  contents.on("context-menu", (_event, params) => popEditMenu(contents, params));
  contents.on("did-finish-load", () => {
    contents.insertCSS(APP_CSS + (IS_MAC ? MAC_TOP_CSS : OVERLAY_TOP_CSS));
    markFullscreen(win.isFullScreen());
    tellAway(win);
  });
  win.on("enter-full-screen", () => markFullscreen(true));
  win.on("leave-full-screen", () => markFullscreen(false));
  pageGuard.guardPageFrames(contents);
  guardQuit(win);
}

function startOtherMac() {
  otherMac = createOtherMac({
    read: () => readFileSync(otherMacFile(), "utf8"),
    write: (text) => { try { writeFileSync(otherMacFile(), text); } catch {} },
    ask: async (path) => (await relay.askTheSocket({ url: path, method: "GET", headers: new Map() }, SOCK)).json(),
    language: bootLanguage,
    tone: () => wornEntry()?.tone || "dark",
    sessionFor: (id) => session.fromPartition(partitionOf(id)),
    makeWindow: (options, from, lights) => {
      const win = new BrowserWindow({
        ...options,
        backgroundColor: SOLID_WINDOW,
        ...(IS_MAC
          ? { titleBarStyle: "hiddenInset", trafficLightPosition: lights }
          : { icon: join(HERE, "assets/icon.png"), autoHideMenuBar: true, titleBarStyle: "hidden" }),
        webPreferences: { session: from, preload: preloadOf(HERE), backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, webviewTag: false }
      });
      homeLights.set(win, lights);
      return win;
    },
    openExternal: (url) => shell.openExternal(url),
    guard: guardOtherMac,
    dress: dressOtherMac,
    onOpen: () => {
      if (window_ && !window_.isDestroyed()) window_.hide();
      buildMenu();
    },
    onClosed: buildMenu,
    goHome: backToThisComputer
  });
  ipcMain.on("hive:mac-home", (event) => { if (event.sender === otherMac.windowOf()?.webContents) backToThisComputer(); });
  ipcMain.handle("hive:mac-open", (event, id) => {
    if (!window_ || window_.isDestroyed() || event.sender !== window_.webContents) return { error: "only the hive window may ask" };
    return otherMac.open(String(id || ""));
  });
}

function backToThisComputer() {
  otherMac.leave();
  show();
  buildMenu();
}

function comeForward() {
  if (otherMac?.front()) return;
  if (!otherMac?.remembered()) return show();
  otherMac.openAgain().catch(() => false).then((opened) => { if (!opened) show(); });
}

function popEditMenu(contents, params) {
  const image = params.mediaType === "image";
  const link = /^https?:/i.test(params.linkURL || "") ? params.linkURL : "";
  if (!params.isEditable && !params.selectionText && !image && !link) return;
  const can = params.editFlags || {};
  Menu.buildFromTemplate([
    ...(link ? [{ label: "Copy Link", click: () => clipboard.writeText(link) }, { type: "separator" }] : []),
    ...(image ? [{ label: "Copy Image", click: () => contents.copyImageAt(params.x, params.y) }, { type: "separator" }] : []),
    { role: "cut", enabled: !!(params.isEditable && can.canCut) },
    { role: "copy", enabled: !!can.canCopy },
    { role: "paste", enabled: !!(params.isEditable && can.canPaste) },
    { type: "separator" },
    { role: "selectAll", enabled: !!can.canSelectAll }
  ]).popup({ window: window_ });
}

function showOnFirstFrame(win) {
  frameOwed = true;
  const appear = () => {
    clearTimeout(late);
    if (!frameOwed || win !== window_ || win.isDestroyed()) return;
    frameOwed = false;
    if (!IS_MAC) return win.show();
    win.setOpacity(0);
    win.show();
    entry.onceDrawn(win).then(() => {
      if (win.isDestroyed()) return;
      if (lightsWorn.get(win)) win.setWindowButtonPosition(lightsWorn.get(win));
      win.setOpacity(1);
    });
  };
  const late = setTimeout(appear, FIRST_FRAME_MS);
  win.once("ready-to-show", appear);
}

function createWindow() {
  const worn = wornEntry();
  const clear = IS_MAC && !!worn?.clear;
  if (clear) nativeTheme.themeSource = worn.tone;
  window_ = new BrowserWindow({
    ...readState(),
    minWidth: 960,
    minHeight: 620,
    title: "Hive",
    show: !worn && !otherMac?.remembered(),
    backgroundColor: clear ? CLEAR_WINDOW : worn?.paper || SOLID_WINDOW,
    ...(IS_MAC ? { visualEffectState: "active" } : {}),
    ...(clear ? { vibrancy: "under-window" } : {}),
    ...(IS_MAC
      ? { titleBarStyle: "hiddenInset", trafficLightPosition: worn?.lights || MAC_LIGHTS }
      : {
        icon: join(HERE, "assets/icon.png"),
        autoHideMenuBar: true,
        titleBarStyle: "hidden"
      }),
    webPreferences: {
      preload: join(HERE, "main", "preload.js"),
      backgroundThrottling: false,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      webviewTag: true
    }
  });

  homeLights.set(window_, MAC_LIGHTS);

  if (clear) glassWorn.set(window_, `true ${worn.tone}`);
  if (worn?.lights) lightsWorn.set(window_, worn.lights);
  if (worn && !otherMac?.remembered()) showOnFirstFrame(window_);
  straightIn = !!worn && !boot.shouldSwitchToBase(bootState);
  if (worn || boot.shouldSwitchToBase(bootState)) window_.loadURL(BASE);
  else loadBoot();
  const markFullscreen = (on) => {
    if (!window_ || window_.isDestroyed()) return;
    window_.webContents.executeJavaScript(`document.documentElement.classList.toggle("fullscreen", ${on})`).catch(() => {});
  };
  window_.webContents.on("context-menu", (_event, params) => popEditMenu(window_.webContents, params));
  window_.webContents.on("did-finish-load", () => {
    window_.webContents.insertCSS(APP_CSS + (IS_MAC ? MAC_TOP_CSS : OVERLAY_TOP_CSS));
    const fonts = fontCss();
    if (fonts) window_.webContents.insertCSS(fonts);
    readingAlone = false;
    markFullscreen(window_.isFullScreen());
    setBootStep();
    tellAway(window_);
  });
  window_.on("enter-full-screen", () => markFullscreen(true));
  window_.on("leave-full-screen", () => markFullscreen(false));
  guardQuit(window_);
  window_.webContents.on("before-input-event", (event, input) => {
    if (bindingHits(settingsKey, input)) {
      event.preventDefault();
      window_.webContents.send("hive:menu", "settings");
      return;
    }
    if (!readingAlone || input.type !== "keyDown" || input.key !== "Escape") return;
    event.preventDefault();
    window_.webContents.send("hive:leave-reading");
  });
  window_.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  window_.webContents.session.setPermissionRequestHandler((wc, permission, grant, details) => {
    if (permission === "clipboard-sanitized-write") return grant(wc === window_.webContents);
    if (permission === "fullscreen") return grant(isHiveWindow(wc) && details?.isMainFrame !== false);
    if (permission !== "media" && permission !== "display-capture") return grant(false);
    grant(wc === window_.webContents && details?.isMainFrame !== false);
  });
  window_.webContents.session.setDisplayMediaRequestHandler(async (request, hand) => {
    const armed = Date.now() < systemSoundUntil;
    systemSoundUntil = 0;
    if (!armed || request.frame !== window_.webContents.mainFrame) { try { hand({}); } catch {} return; }
    try {
      const screens = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } });
      hand({ video: screens[0], audio: "loopback" });
    } catch { try { hand({}); } catch {} }
  });

  const seatBrowser = session.fromPartition("persist:seat-browser");
  seatBrowser.setPermissionRequestHandler((_wc, permission, grant) => grant(permission === "clipboard-sanitized-write"));
  const tellThePage = (channel, ...said) => {
    if (window_ && !window_.isDestroyed()) window_.webContents.send(channel, ...said);
  };
  const seatDownloads = createSeatDownloads({ folder: () => app.getPath("downloads"), tell: (said) => tellThePage("seat-browser:download", said), shell });
  seatBrowser.on("will-download", (_event, item, contents) => {
    const { fresh, wcId } = seatDownloads.take(item, contents);
    if (fresh && pageWindows.has(wcId)) setImmediate(() => pageWindows.close(wcId));
  });
  const pagesSession = session.fromPartition(pageGuard.PAGES_PARTITION);
  pageGuard.guardPagesSession(pagesSession);
  pageGuard.guardDefaultSession(window_.webContents.session);
  pageGuard.guardPageFrames(window_.webContents);
  const seatWc = new Set();
  const seatGuest = (wcId) => (seatWc.has(wcId) ? webContents.fromId(wcId) : null);
  const seatHands = createSeatHands({
    debuggerOf: (wc) => {
      if (!wc.debugger.isAttached()) wc.debugger.attach("1.3");
      return wc.debugger;
    }
  });
  const leaving = new Map();
  const seatDialogs = createSeatDialogs({ tell: (said) => tellThePage("seat-browser:question", said) });
  const pageWindows = createPageWindows({
    host: () => window_,
    makeView: (options) => new WebContentsView({ webContents: options.webContents, webPreferences: options.webPreferences }),
    tell: (said) => tellThePage("seat-browser:window", said)
  });
  const SEAT_PROFILES = { teacher: "DESIGN_REVIEW_TOKEN", principal: "DESIGN_REVIEW_TOKEN_PRINCIPAL", teacher2: "DESIGN_REVIEW_TOKEN_TEACHER2", student: "DESIGN_REVIEW_TOKEN_STUDENT" };
  const readHubToken = (profile) => {
    const key = SEAT_PROFILES[profile];
    if (!key) return { error: "unknown profile" };
    const hub = process.env.HIVE_HUB || "";
    if (!hub) return { error: "the hub path is not set, so there is no .env to read the token from" };
    let raw = "";
    try { raw = readFileSync(join(hub, ".env"), "utf8"); } catch { return { error: "could not read the hub .env" }; }
    const line = raw.split(/\r?\n/).find((l) => l.replace(/^\s*export\s+/, "").startsWith(key + "="));
    if (!line) return { error: `${key} is not in the hub .env` };
    let value = line.slice(line.indexOf("=") + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    return value ? { value } : { error: `${key} is empty in the hub .env` };
  };
  const maskCookie = (v) => { const s = String(v || ""); return s.length <= 10 ? "\u2022".repeat(s.length) : s.slice(0, 6) + "\u2026" + s.slice(-4); };
  /* the cursor, for the face at the foot of the rail. it is a poll because there is no event for
     "the mouse moved somewhere else entirely", and it is stopped the moment the window cannot be
     seen — a hidden window has nobody to look at, and this would otherwise wake the cpu all day.
     the point handed over is relative to the content, so the page reads it as a client point. */
  ipcMain.on("hive:boot-again", (event) => {
    if (window_ && !window_.isDestroyed() && event.sender === window_.webContents && bootState.error) bootAgain();
  });
  ipcMain.on("hive:menu-words", (event, said) => {
    if (!window_ || window_.isDestroyed() || event.sender !== window_.webContents) return;
    menuSaid = said?.words || null;
    settingsKey = cleanBinding(said?.settingsKey);
    buildMenu();
  });
  ipcMain.on("hive:reading-alone", (event, on) => {
    if (window_ && !window_.isDestroyed() && event.sender === window_.webContents) readingAlone = !!on;
  });
  ipcMain.on("hive:detach", (_event, name) => openSeatWindow(name));
  ipcMain.on("hive:seat-close", (_event, name) => {
    const win = seatWindows.get(String(name || "").trim());
    if (win && !win.isDestroyed()) win.close();
  });
  ipcMain.on("hive:seat-give-back", (_event, name) => {
    const seat = String(name || "").trim();
    const win = seatWindows.get(seat);
    if (!win || win.isDestroyed()) return;
    win.once("closed", () => show(seat));
    win.close();
  });

  ipcMain.on("hive:badge", (event, count) => {
    if (!window_ || window_.isDestroyed() || event.sender !== window_.webContents) return;
    pageNotices = true;
    if (app.dock) app.dock.setBadge(badgeText(count));
  });

  const isHiveWindow = (sender) => {
    const win = BrowserWindow.fromWebContents(sender);
    return !!win && !win.isDestroyed() && win.webContents === sender && (win === window_ || [...seatWindows.values()].includes(win));
  };
  ipcMain.removeHandler("hive:file-drag");
  ipcMain.handle("hive:file-drag", fileDragHandler({
    home: HIVE_HOME,
    hub: () => hubOf(process.env, HIVE_HOME),
    isHiveWindow,
    iconOf: (file) => app.getFileIcon(file, { size: "normal" })
  }));

  ipcMain.on("hive:reveal", (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    if (!win.isVisible()) win.show();
    if (IS_MAC) app.focus({ steal: true });
    win.focus();
  });

  ipcMain.on("hive:window", (event, act) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return;
    if (act === "min") return win.minimize();
    if (act === "max") return win.isMaximized() ? win.unmaximize() : win.maximize();
    if (act === "full") return win.setFullScreen(true);
    if (act === "windowed") return win.setFullScreen(false);
    if (act === "close") win.close();
  });

  /* the page says where its own top bar wants the three buttons. nothing is what the classic
     look sends, and that is not the same as the system default: these windows are born with a
     spot of their own, so nothing means back to the one this window was opened with. */
  ipcMain.on("hive:window-buttons", (event, at) => {
    if (!IS_MAC) return;
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return;
    const wanted = entry.lightsOf(at);
    lightsWorn.set(win, wanted);
    const spot = wanted || homeLights.get(win);
    if (spot) win.setWindowButtonPosition(spot);
  });

  ipcMain.on("hive:window-glass", (event, on, tone) => {
    if (!IS_MAC) return;
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return;
    const wanted = `${!!on} ${tone}`;
    if (glassWorn.get(win) === wanted) return;
    glassWorn.set(win, wanted);
    win.setVibrancy(on ? "under-window" : null);
    win.setBackgroundColor(on ? CLEAR_WINDOW : SOLID_WINDOW);
    const source = on && ["light", "dark"].includes(tone) ? tone : "system";
    if (nativeTheme.themeSource !== source) nativeTheme.themeSource = source;
  });

  ipcMain.on("hive:entry", (event, said) => {
    if (!window_ || window_.isDestroyed() || event.sender !== window_.webContents) return;
    keepEntry(entry.readEntry({ ...said, lights: lightsWorn.get(window_) }));
  });

  ipcMain.on("hive:gaze", (event, on) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return;
    if (on) return watchCursor(win);
    stopCursor(win);
  });

  ipcMain.handle("seat-browser:profile", async (_e, arg) => {
    const profile = arg && arg.profile;
    const origin = String(arg && arg.origin || "");
    if (!SEAT_PROFILES[profile]) return { error: "unknown profile — use teacher, principal, teacher2 or student" };
    if (!/^https?:\/\//.test(origin)) return { error: "no page origin to set the cookie on" };
    const tok = readHubToken(profile);
    if (tok.error) return { error: tok.error };
    try {
      await seatBrowser.cookies.set({ url: origin, name: "access_token", value: tok.value, httpOnly: true, secure: origin.startsWith("https") });
      return { ok: true, profile };
    } catch (err) { return { error: String(err && err.message || err) }; }
  });
  ipcMain.handle("seat-browser:setcookie", async (_e, arg) => {
    const name = String(arg && arg.name || "");
    const value = String(arg && arg.value || "");
    const origin = String(arg && arg.origin || "");
    if (!/^[A-Za-z0-9_-]+$/.test(name)) return { error: "cookie name must be letters, numbers, _ or -" };
    if (!/^https?:\/\//.test(origin)) return { error: "no page origin to set the cookie on" };
    try {
      await seatBrowser.cookies.set({ url: origin, name, value, secure: origin.startsWith("https") });
      return { ok: true, name };
    } catch (err) { return { error: String(err && err.message || err) }; }
  });
  const seatPasskeys = createSeatPasskeys({
    tell: (said) => tellThePage("seat-browser:question", said),
    radio: createRadio(),
    chrome: passkey.bridge({ dir: join(HIVE_HOME, "passkey"), home: HOME }),
    browserName: () => passkey.pickBrowser()?.say || "",
    ownsSite: passkey.siteOwner(seatBrowser.cookies),
    openSettings: () => shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_Bluetooth").catch(() => {})
  });
  ipcMain.handle("seat-browser:passkey", async (event, ask) => {
    if (!IS_MAC) return { error: { name: "NotSupportedError", message: "the passkey bridge only runs on a Mac" } };
    if (!seatWc.has(event.sender.id)) return { error: { name: "NotAllowedError", message: "only a seat browser tab can ask for a passkey" } };
    const origin = passkey.originOf(event.senderFrame && event.senderFrame.url);
    if (!origin) return { error: { name: "SecurityError", message: "a passkey is only bridged for an https page" } };
    return seatPasskeys.ask({ wcId: event.sender.id, token: String(ask && ask.token || ""), kind: ask && ask.kind, origin, options: ask && ask.options });
  });
  ipcMain.on("seat-browser:passkey-stop", (event, token) => { if (token) seatPasskeys.drop(event.sender.id, String(token)); });
  ipcMain.handle("seat-browser:cookies", async (_e, arg) => {
    const origin = String(arg && arg.origin || "");
    if (!/^https?:\/\//.test(origin)) return { error: "no page origin to read cookies from" };
    try {
      const list = await seatBrowser.cookies.get({ url: origin });
      return { ok: true, cookies: list.map((c) => ({ name: c.name, hint: maskCookie(c.value), httpOnly: !!c.httpOnly, domain: c.domain || "" })) };
    } catch (err) { return { error: String(err && err.message || err) }; }
  });
  ipcMain.handle("seat-browser:emulate", async (_e, wcId, params) => {
    const wc = seatGuest(wcId);
    if (!wc) return { error: "not a seat browser tab" };
    try {
      if (!wc.debugger.isAttached()) wc.debugger.attach("1.3");
      if (!params || !params.width) {
        await wc.debugger.sendCommand("Emulation.clearDeviceMetricsOverride");
        await wc.debugger.sendCommand("Emulation.setTouchEmulationEnabled", { enabled: false });
      } else {
        await wc.debugger.sendCommand("Emulation.setDeviceMetricsOverride", { width: params.width, height: params.height, deviceScaleFactor: 0, mobile: !!params.mobile });
        await wc.debugger.sendCommand("Emulation.setTouchEmulationEnabled", params.mobile ? { enabled: true, maxTouchPoints: 5 } : { enabled: false });
      }
      return { ok: true };
    } catch (err) { return { error: String(err && err.message || err) }; }
  });
  const NET_KEEP = 300;
  const seatNet = new Map();
  const netOf = (wcId) => {
    let kept = seatNet.get(wcId);
    if (!kept) { kept = []; seatNet.set(wcId, kept); }
    return kept;
  };
  const watchNetwork = (guest) => {
    guest.debugger.on("message", (_event, method, params) => {
      if (method === "Network.requestWillBeSent") {
        const kept = netOf(guest.id);
        if (params.type === "Document" && !params.redirectResponse && params.frameId && params.loaderId === params.requestId) kept.length = 0;
        kept.push({ id: params.requestId, at: params.timestamp, method: params.request?.method || "", url: String(params.request?.url || "").slice(0, 400), kind: params.type || "", status: 0, size: 0, ms: 0, failed: "" });
        if (kept.length > NET_KEEP) kept.splice(0, kept.length - NET_KEEP);
      }
      if (method === "Network.responseReceived") {
        const call = netOf(guest.id).find((one) => one.id === params.requestId);
        if (call) { call.status = params.response?.status || 0; call.kind = params.type || call.kind; call.ms = Math.max(0, Math.round((params.timestamp - call.at) * 1000)); }
      }
      if (method === "Network.loadingFinished") {
        const call = netOf(guest.id).find((one) => one.id === params.requestId);
        if (call) { call.size = params.encodedDataLength || 0; call.ms = Math.max(call.ms, Math.round((params.timestamp - call.at) * 1000)); }
      }
      if (method === "Network.loadingFailed") {
        const call = netOf(guest.id).find((one) => one.id === params.requestId);
        if (call) call.failed = String(params.errorText || "failed").slice(0, 120);
      }
    });
    try { guest.debugger.sendCommand("Network.enable", { maxTotalBufferSize: 5 << 20, maxResourceBufferSize: 1 << 20 }).catch(() => {}); } catch {}
    guest.once("destroyed", () => seatNet.delete(guest.id));
  };
  ipcMain.handle("seat-browser:network", async (_e, wcId) => {
    if (!seatGuest(wcId)) return { error: "not a seat browser tab" };
    return { ok: true, calls: netOf(wcId).map(({ id, at, ...said }) => said) };
  });
  const onThePage = (channel, run) => ipcMain.handle(channel, async (event, wcId, ...said) => {
    if (!isHiveWindow(event.sender)) return { error: "only a Hive window drives a page" };
    const wc = seatGuest(wcId);
    if (!wc) return { error: "not a seat browser tab" };
    try { return await run(wc, ...said); } catch (err) { return { error: String(err && err.message || err) }; }
  });
  onThePage("seat-browser:upload", (wc, files, at) => seatHands.upload(wc, (Array.isArray(files) ? files : []).map(String), at || null));
  onThePage("seat-browser:picture", (wc, wanted) => seatHands.picture(wc, wanted || {}));
  onThePage("seat-browser:pdf", async (wc, named) => {
    const path = seatDownloads.pathFor(`${String(named || wc.getTitle() || "page").replace(/\.pdf$/i, "")}.pdf`);
    await seatHands.pdf(wc, path);
    return { ok: true, download: seatDownloads.made({ path, wcId: wc.id, bytes: statSync(path).size }) };
  });
  onThePage("seat-browser:leave", (wc) => {
    leaving.set(wc.id, Date.now());
    return { ok: true };
  });
  onThePage("seat-browser:window-place", (wc, spot) => pageWindows.place(wc.id, spot));
  onThePage("seat-browser:window-close", (wc) => pageWindows.close(wc.id));
  onThePage("seat-browser:window-shoot", (wc) => pageWindows.shoot(wc.id));
  onThePage("seat-browser:window-run", (wc, code) => pageWindows.run(wc.id, code));
  onThePage("seat-browser:window-step", (wc, way) => pageWindows.step(wc.id, way));
  ipcMain.handle("seat-browser:download-act", async (event, id, what) => {
    if (!isHiveWindow(event.sender)) return { error: "only a Hive window reaches a download" };
    try { return await seatDownloads.act(id, what); } catch (err) { return { error: String(err && err.message || err) }; }
  });
  ipcMain.handle("seat-browser:answer", (event, id, said) => {
    if (!isHiveWindow(event.sender)) return { error: "only a Hive window answers a page" };
    return (seatPasskeys.holds(id) ? seatPasskeys : seatDialogs).answer(id, said || {});
  });
  ipcMain.on("seat-browser:dialog", (event, asked) => {
    if (seatWc.has(event.sender.id)) return seatDialogs.ask(event, asked);
    event.returnValue = { ok: false, text: "" };
  });
  const secretFill = createSecretFill();
  ipcMain.handle("seat-browser:aim", async (event, wcId, spot) => {
    if (!isHiveWindow(event.sender)) return { error: "only a Hive window fills a page" };
    const wc = seatGuest(wcId);
    if (!wc) return { error: "not a seat browser tab" };
    try { return await secretFill.aim(wc, { x: Number(spot?.x), y: Number(spot?.y), mark: String(spot?.mark || ""), by: event.sender.id }); }
    catch (err) { return { error: String(err && err.message || err) }; }
  });
  ipcMain.handle("seat-browser:fill", async (event, job) => {
    if (!isHiveWindow(event.sender)) return { error: "only a Hive window fills a page" };
    try { return await secretFill.type({ mark: String(job?.mark || ""), text: job?.text, long: String(job?.long || ""), hide: job?.hide !== false, code: job?.code === true, by: event.sender.id }); }
    catch { return { error: "the page did not take the value" }; }
  });
  ipcMain.handle("hive:system-sound", async () => {
    if (IS_MAC && systemPreferences.getMediaAccessStatus("screen") === "denied") return { allowed: false, state: "denied" };
    systemSoundUntil = Date.now() + 15000;
    return { allowed: true, state: "armed" };
  });
  ipcMain.handle("hive:microphone", async () => {
    if (!IS_MAC) return { allowed: true, state: "granted" };
    const state = systemPreferences.getMediaAccessStatus("microphone");
    if (state === "granted") return { allowed: true, state };
    if (state === "denied" || state === "restricted") return { allowed: false, state };
    const said = await systemPreferences.askForMediaAccess("microphone").catch(() => false);
    return { allowed: !!said, state: said ? "granted" : "denied" };
  });

  const permissionDeps = { systemPreferences, home: HOME };
  const permissionWatch = macPermissions.createPermissionWatch({
    status: (kind) => macPermissions.permissionStatus(kind, permissionDeps),
    tell: (kind, status) => {
      if (window_ && !window_.isDestroyed()) window_.webContents.send("hive:permission-changed", kind, status);
    }
  });
  const fromMainWindow = (event) => !!window_ && !window_.isDestroyed() && event.sender === window_.webContents;
  ipcMain.handle("hive:sign-in-code", (event) => {
    if (!fromMainWindow(event)) return { code: "" };
    return { code: signInCodeFrom(clipboard.readText()) };
  });
  ipcMain.handle("hive:pick-folder", async (event) => {
    if (!fromMainWindow(event)) return { path: "" };
    const picked = await dialog.showOpenDialog(window_, { properties: ["openDirectory", "createDirectory"] });
    return { path: picked.canceled ? "" : picked.filePaths[0] || "" };
  });
  ipcMain.handle("hive:opened-file", (event, id) => (fromMainWindow(event) ? openFiles.bytesOf(id) : null));
  const finder = finderHere();
  ipcMain.handle("hive:finder", (event) => (fromMainWindow(event) && finder ? finder.now() : null));
  ipcMain.handle("hive:finder-set", (event, what, on, label) => (fromMainWindow(event) && finder ? finder.set(String(what), on === true, String(label || "")) : { ok: false, error: "only the Hive app on a Mac can do this" }));
  ipcMain.handle("hive:permissions", (event) => {
    if (!fromMainWindow(event)) return { error: "only the hive window may ask" };
    return IS_MAC ? { mac: true, now: macPermissions.permissionsNow(permissionDeps) } : { mac: false, now: {} };
  });
  ipcMain.handle("hive:permission-open", async (event, kind) => {
    if (!fromMainWindow(event)) return { error: "only the hive window may ask" };
    if (!IS_MAC || !macPermissions.isPermission(kind)) return { error: "no such permission on this machine" };
    if (kind === "microphone" && macPermissions.permissionStatus(kind, permissionDeps) === "unasked") {
      await systemPreferences.askForMediaAccess("microphone").catch(() => false);
      return { ok: true, status: macPermissions.permissionStatus(kind, permissionDeps) };
    }
    await shell.openExternal(macPermissions.settingsUrlOf(kind)).catch(() => {});
    permissionWatch.watch(kind);
    return { ok: true, status: macPermissions.permissionStatus(kind, permissionDeps) };
  });

  ipcMain.handle("seat-browser:external", (_e, url) => {
    if (/^https?:/.test(String(url || ""))) shell.openExternal(url);
    return { ok: true };
  });
  onThePage("seat-browser:input", (wc, act) => seatHands.act(wc, act || {}));
  const dropQuestions = (guestId) => {
    seatDialogs.drop(guestId);
    seatPasskeys.drop(guestId);
  };
  const keepSeatPage = (guest) => {
    const guestId = guest.id;
    seatWc.add(guestId);
    guest.setWindowOpenHandler(({ url, disposition }) => {
      const blank = !url || url === "about:blank";
      if (blank || (/^https?:/.test(url) && disposition === "new-window")) {
        if (pageWindows.full(guestId)) return { action: "deny" };
        return {
          action: "allow",
          overrideBrowserWindowOptions: { webPreferences: { preload: join(HERE, "main", "seat-preload.js") } },
          createWindow: (options) => {
            const opened = pageWindows.open({ opener: guest, root: pageWindows.rootOf(guestId), url, options });
            keepSeatPage(opened);
            return opened;
          }
        };
      }
      if (/^https?:/.test(url)) tellThePage("seat-browser:popup", pageWindows.rootOf(guestId), url);
      return { action: "deny" };
    });
    guest.on("context-menu", (_event, params) => { if (!seatHands.menuStaysQuiet(guestId)) popEditMenu(guest, params); });
    guest.on("did-start-navigation", (details) => { if (details.isMainFrame && !details.isSameDocument) dropQuestions(guestId); });
    guest.on("render-process-gone", () => dropQuestions(guestId));
    guest.on("will-prevent-unload", (event) => { if (Date.now() - (leaving.get(guestId) || 0) < LEAVE_MS) event.preventDefault(); });
    guest.once("destroyed", () => {
      seatWc.delete(guestId);
      leaving.delete(guestId);
      dropQuestions(guestId);
    });
    try { guest.debugger.attach("1.3"); watchNetwork(guest); } catch {}
  };
  window_.webContents.on("will-attach-webview", (_e, webPreferences, params) => {
    if (!String(params.partition || "").includes("seat-browser")) return;
    webPreferences.preload = join(HERE, "main", "seat-preload.js");
    webPreferences.zoomMode = "isolated";
  });
  window_.webContents.on("did-attach-webview", (_ev, guest) => {
    if (guest.session === pagesSession) return pageGuard.lockPageGuest(guest);
    if (guest.session !== seatBrowser) {
      guest.setWindowOpenHandler(({ url }) => {
        if (/^https?:/.test(url)) shell.openExternal(url);
        return { action: "deny" };
      });
      return;
    }
    keepSeatPage(guest);
  });
  window_.webContents.on("did-start-navigation", (details) => { if (details.isMainFrame && !details.isSameDocument) desk?.lost(); });
  window_.webContents.on("render-process-gone", () => desk?.lost());
  window_.on("resize", saveState);
  window_.on("move", saveState);
  window_.on("close", (e) => {
    saveState();
    if (quitting || !IS_MAC) return;
    e.preventDefault();
    window_.hide();
  });
}

function notify(session) {
  if (!Notification.isSupported()) return;
  console.log(`notice: ${session.name} needs you`);
  const notice = new Notification({
    title: `${session.title || session.name} needs you`,
    body: session.summary || "stopped at a dialog waiting for an answer",
    silent: false
  });
  notice.on("click", () => show(session.name));
  notice.show();
}

let goneTicks = 0;
let spawnedHere = false;

async function keepAServer() {
  if (server || quitting || spawnedHere) return;
  if (await answering()) { goneTicks = 0; return; }
  goneTicks += 1;
  if (goneTicks < GONE_TICKS) return;
  goneTicks = 0;
  console.log("hive: the server this window used went away — starting one here");
  await startServer();
}

async function watch() {
  if (pageNotices) return;
  let data;
  try {
    const r = await fetch(`${BASE}/api/hive`);
    data = await r.json();
  } catch { return; }
  if (pageNotices) return;

  const sessions = data.sessions || [];
  let asking = 0;
  for (const s of sessions) {
    if (s.state === "needs") asking++;
    const previous = before.get(s.name);
    const turned = previous && previous !== "needs";
    const fresh = !previous && !firstRound;
    if (s.state === "needs" && (turned || fresh)) notify(s);
    before.set(s.name, s.state);
  }
  for (const name of [...before.keys()]) {
    if (!sessions.some((s) => s.name === name)) before.delete(name);
  }
  firstRound = false;
  if (app.dock) app.dock.setBadge(badgeText(asking));
}

const GAZE_MS = 1000 / 24;
const cursorWatch = new Map();

function stopCursor(win) {
  const timer = cursorWatch.get(win);
  if (!timer) return;
  clearInterval(timer);
  cursorWatch.delete(win);
}

function watchCursor(win) {
  if (cursorWatch.has(win)) return;
  let said = "";
  const tick = () => {
    if (!win || win.isDestroyed()) return stopCursor(win);
    if (!win.isVisible() || win.isMinimized()) return;
    const at = screen.getCursorScreenPoint();
    const box = win.getContentBounds();
    const point = { x: at.x - box.x, y: at.y - box.y };
    const key = `${point.x},${point.y}`;
    if (key === said) return;
    said = key;
    win.webContents.send("hive:gaze-at", point);
  };
  cursorWatch.set(win, setInterval(tick, GAZE_MS));
  win.once("closed", () => stopCursor(win));
}

function zoomWindow() {
  const focused = BrowserWindow.getFocusedWindow();
  if (focused && !focused.isDestroyed() && !desk?.owns(focused)) return focused;
  return window_ && !window_.isDestroyed() ? window_ : null;
}

function zoomTo(step) {
  const win = zoomWindow();
  if (!win) return;
  win.webContents.setZoomLevel(zoom.nextLevel(win.webContents.getZoomLevel(), step));
}

function finderHere() {
  if (!IS_MAC || !app.isPackaged) return null;
  try {
    const bundle = bundleIdIn(readFileSync(join(bundleOf(process.execPath), "Contents", "Info.plist"), "utf8"));
    return bundle ? createFinder({ bundle, hiveHome: HIVE_HOME, userHome: HOME }) : null;
  } catch {
    return null;
  }
}

function buildMenu() {
  const own = hiveAppMenu({ mac: IS_MAC, name: app.getName(), words: menuSaid, settingsKey, act: menuAct });
  const hive = [
    { label: "Bring to front", click: () => comeForward() },
    ...(otherMac?.remembered() ? [{ label: "This computer", click: backToThisComputer }] : []),
    { type: "separator" },
    { label: "Open in the browser", click: () => shell.openExternal(BASE) },
    { label: "Config file", click: () => shell.openPath(configFile()) },
    { label: "Data folder", click: () => shell.openPath(app.getPath("userData")) }
  ];
  if (!IS_MAC) hive.push({ type: "separator" }, own.updates, own.settings, { type: "separator" }, { role: "quit", label: "Quit" });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(IS_MAC ? [own] : []),
    { role: "editMenu" },
    { label: "View", submenu: zoom.viewMenu(zoomTo) },
    { label: "Hive", submenu: hive },
    { role: "windowMenu" }
  ]));
}

const OPENER = { join: "hiveOpenJoin", seat: "hiveGoTo", prompt: "hiveOpenPromptLink", quick: "hiveTakeQuickChat", files: "hiveOpenFiles" };

let linkWaiting = null;
let booted = false;

function offerLink(link) {
  if (!window_ || window_.isDestroyed()) return Promise.resolve(false);
  const open = OPENER[link.kind];
  const said = JSON.stringify(link.asked);
  return window_.webContents.executeJavaScript(
    `Boolean(window.${open}) && (window.${open}(${said}), true)`
  );
}

function handLink(link) {
  deliverLink({
    asked: link,
    offer: offerLink,
    again: (retry) => setTimeout(retry, LINK_WAIT)
  }).catch(() => {});
}

function openHiveLink(raw) {
  const link = linkOf(raw);
  if (!link) return false;
  if (!app.isReady()) {
    linkWaiting = link;
    return true;
  }
  const solo = link.kind === "seat" && seatWindows.get(link.asked);
  if (solo && !solo.isDestroyed()) {
    show(link.asked);
    return true;
  }
  show();
  handLink(link);
  return true;
}

const openFiles = createOpenFiles({
  hand: (link) => {
    if (!booted) {
      linkWaiting = link;
      return;
    }
    show();
    handLink(link);
  }
});

function linkAmong(argv) {
  return (argv || []).find((one) => String(one).startsWith("hive://")) || "";
}

if (process.env.HIVE_USER_DATA) app.setPath("userData", process.env.HIVE_USER_DATA);
if (!app.requestSingleInstanceLock()) return app.exit(0);
app.on("second-instance", (_event, argv) => {
  const link = linkAmong(argv);
  if (!link || !openHiveLink(link)) show();
});
app.on("open-url", (event, url) => {
  event.preventDefault();
  openHiveLink(url);
});
app.on("open-file", (event, path) => {
  event.preventDefault();
  openFiles.take(path);
});

if (!process.env.HIVE_SANDBOX) app.setAsDefaultProtocolClient(relay.SCHEME);
relay.registerScheme();

let awayWatch = null;

const windowRest = createWindowRest({ windows: () => BrowserWindow.getAllWindows(), unwatched: () => awayWatch?.away() || !BrowserWindow.getFocusedWindow() });

function tellAway(win, away = awayWatch?.away() || false) {
  if (!win || win.isDestroyed()) return;
  win.webContents.send("hive:away", away);
}

app.whenReady().then(async () => {
  pageRoot = jsRootNow();
  relay.serveOverSocket(SOCK, entry.createDoor({ gate, root: () => (pageRoot ? join(pageRoot, "app") : HERE) }));
  relay.wireTerminals({ ipcMain, socketPath: SOCK, gate, elsewhere: (contents) => otherMac?.socketOf(contents) || null });
  startOtherMac();
  const icon = nativeImage.createFromPath(join(HERE, "assets/icon.png"));
  if (app.dock && !icon.isEmpty()) app.dock.setIcon(icon);
  buildMenu();
  startDesk();
  startQuickChat();

  createWindow();
  awayWatch = watchAway({
    power: powerMonitor,
    tell: (away) => {
      desk?.away(away);
      BrowserWindow.getAllWindows().forEach((win) => tellAway(win, away));
      if (away) setImmediate(() => { void windowRest.rest(); });
    }
  });

  try {
    if (!(await startServer())) return bootFailed();

    setBootStep({ type: "step", step: "pod" });
    gate.open();
    if (!straightIn || !spawnedHere || pageRoot !== jsRoot) showBase();
    setBootStep({ type: "ready" });
    if (otherMac.remembered()) otherMac.openAgain().catch(() => false).then((opened) => { if (!opened) show(); });
    booted = true;
    if (linkWaiting) {
      const link = linkWaiting;
      linkWaiting = null;
      handLink(link);
    }
    watch();
    clock = setInterval(() => { watch(); keepAServer(); }, 3000);
  } catch (wrong) {
    sayBroken("failed", `The boot broke.\n\n${wrong.stack || wrong.message}`);
    bootFailed();
  }
});

app.on("activate", () => comeForward());

app.on("before-quit", () => {
  quitting = true;
  clearInterval(clock);
  awayWatch?.stop();
  windowRest.stop();
  desk?.stop();
  quickChat?.stop();
  if (server) { try { server.kill(); } catch {} }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
