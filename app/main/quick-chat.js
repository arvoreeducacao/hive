const { acceleratorOf } = require("./app-menu.js");
const { LINK_WAIT, deliverLink } = require("./deeplink.js");

const AROUND = 44;
const WIDE = 720 + 2 * AROUND;
const HIGH = 560;
const DOWN = 0.24;
const LEAVES_WITHIN = 320;
const WARMS_AFTER = 1500;
const ANSWERS_WITHIN = 45000;
const STOLEN_WITHIN = 300;
const TAKES_BACK_AFTER = 60;
const TEXT_MAX = 200000;
const FILES_MAX = 100;
const GOES_AWAY = new Set(["KeyW", "KeyQ", "KeyM", "KeyH"]);

function boundsOn(display, zoom = 1) {
  const { x, y, width, height } = display.workArea;
  const wide = Math.min(Math.round(WIDE * zoom), width);
  const top = Math.round(y + height * DOWN - AROUND * zoom);
  return { x: Math.round(x + (width - wide) / 2), y: top, width: wide, height: Math.min(Math.round(HIGH * zoom), y + height - top) };
}

function cleanFile(raw) {
  const path = typeof raw?.path === "string" ? raw.path : "";
  if (!path) return null;
  return { path, name: String(raw.name || ""), type: String(raw.type || ""), size: Number(raw.size) || 0, kind: raw.kind === "image" ? "image" : "file" };
}

function cleanSaid(raw) {
  return {
    text: String(raw?.text || "").slice(0, TEXT_MAX),
    files: (Array.isArray(raw?.files) ? raw.files : []).slice(0, FILES_MAX).map(cleanFile).filter(Boolean),
    behind: !!raw?.behind
  };
}

function createQuickChat({ BrowserWindow, screen, globalShortcut, page, preload, ownerOf, awake, openHive, offer, wait = setTimeout, now = Date.now }) {
  let win = null;
  let worn = "";
  let ready = false;
  let owed = false;
  let shown = false;
  let leaving = 0;
  let picking = false;
  let face = null;
  let asked = "null";
  let held = "";
  let taken = "";
  let shared = false;
  let pressedAt = 0;
  let seq = 0;
  let visit = 0;
  let warming = 0;
  const answers = new Map();

  const alive = () => !!win && !win.isDestroyed();
  const tell = (channel, said) => { if (alive() && ready) win.webContents.send(channel, said); };

  function letGo() {
    if (held) globalShortcut.unregister(held);
    held = "";
  }

  function hold(binding) {
    letGo();
    shared = false;
    if (!binding) return "";
    const accelerator = acceleratorOf(binding, true);
    if (!accelerator) return "unfit";
    const owner = ownerOf(binding);
    if (owner) return owner;
    let mine = false;
    try { mine = globalShortcut.register(accelerator, pressed); } catch {}
    if (!mine) return "app";
    held = accelerator;
    return "";
  }

  function born() {
    const made = new BrowserWindow({
      ...boundsOn(screen.getPrimaryDisplay()),
      type: "panel",
      title: "Hive",
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: "#00000000",
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: false }
    });
    made.excludedFromShownWindowsMenu = true;
    made.setAlwaysOnTop(true, "floating");
    made.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    made.on("blur", () => { if (made === win && !picking) blurred(); });
    made.on("closed", () => { if (made === win) forget(); });
    made.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    made.webContents.on("will-navigate", (event) => event.preventDefault());
    made.webContents.on("render-process-gone", () => { if (made === win) discard(); });
    made.webContents.on("did-fail-load", (_event, _code, _why, _url, whole) => { if (whole && made === win) discard(); });
    made.webContents.on("before-input-event", (event, input) => {
      if (!input.meta || !GOES_AWAY.has(input.code)) return;
      event.preventDefault();
      if (input.type === "keyDown") close();
    });
    worn = page();
    made.loadURL(worn).catch(() => {});
    return made;
  }

  function forget() {
    win = null;
    ready = false;
    owed = false;
    shown = false;
    picking = false;
    clearTimeout(leaving);
    leaving = 0;
  }

  function discard() {
    const gone = win;
    forget();
    if (gone && !gone.isDestroyed()) gone.destroy();
  }

  function warm() {
    clearTimeout(warming);
    if (alive() && !shown && worn !== page()) discard();
    if (!alive()) win = born();
  }

  function open() {
    warm();
    if (!ready) {
      owed = true;
      return;
    }
    owed = false;
    clearTimeout(leaving);
    leaving = 0;
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    win.setBounds(boundsOn(display, win.webContents.getZoomFactor()), false);
    shown = true;
    tell("quick-chat:enter", ++visit);
    win.show();
    win.focus();
  }

  function hide(from = visit) {
    if (!shown || from !== visit) return;
    clearTimeout(leaving);
    leaving = 0;
    shown = false;
    if (alive()) win.hide();
  }

  function close() {
    owed = false;
    if (!shown || leaving) return;
    leaving = wait(hide, LEAVES_WITHIN, visit);
    tell("quick-chat:leave");
  }

  function blurred() {
    if (!shown || leaving || now() - pressedAt > STOLEN_WITHIN) return close();
    pressedAt = 0;
    shared = true;
    return wait(() => { if (shown && !leaving && alive()) win.focus(); }, TAKES_BACK_AFTER);
  }

  function pressed() {
    pressedAt = now();
    toggle();
  }

  function toggle() {
    if (shown && !leaving) return close();
    return open();
  }

  function answered(id) {
    return new Promise((done) => {
      const late = wait(() => { answers.delete(id); done({ ok: false, unheard: true }); }, ANSWERS_WITHIN);
      answers.set(id, (said) => { clearTimeout(late); answers.delete(id); done(said); });
    });
  }

  async function send(raw) {
    const said = { ...cleanSaid(raw), id: ++seq };
    if (!said.text.trim() && !said.files.length) return { ok: false };
    if (!said.behind || !awake()) openHive();
    const answer = answered(said.id);
    const heard = await deliverLink({ asked: said, offer, again: (retry) => wait(retry, LINK_WAIT) });
    if (!heard) answers.get(said.id)?.({ ok: false, unheard: true });
    const how = await answer;
    if (!how.ok && !how.kept && !said.behind) open();
    return how;
  }

  const does = {
    ready() {
      ready = true;
      tell("quick-chat:face", face);
      if (owed) open();
    },
    gone: hide,
    leave: close,
    picking(on) {
      picking = !!on;
      if (!picking && shown && alive()) win.focus();
    },
    send
  };

  return {
    wear(said) {
      face = said?.face || null;
      tell("quick-chat:face", face);
      const wanted = JSON.stringify(said?.key || null);
      if (wanted !== asked || taken) taken = hold(said?.key || null);
      asked = wanted;
      clearTimeout(warming);
      if (held) warming = wait(warm, WARMS_AFTER);
      return { taken: taken || (shared ? "shared" : "") };
    },
    toggle,
    answer(id, how) { answers.get(Number(id))?.({ ok: !!how?.ok, kept: !!how?.kept, error: String(how?.error || "") }); },
    said(sender, what, more) {
      if (!alive() || sender !== win.webContents || !Object.hasOwn(does, what)) return undefined;
      return does[what](more);
    },
    owns: (one) => !!one && one === win,
    stop() {
      clearTimeout(warming);
      letGo();
      discard();
    }
  };
}

module.exports = { AROUND, HIGH, WIDE, boundsOn, cleanSaid, createQuickChat };
