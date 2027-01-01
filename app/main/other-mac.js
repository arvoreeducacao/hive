const { join } = require("node:path");
const { HOME_URL, doorPage } = require("./other-mac-door.js");
const { macIn, macPage, serveOneMac } = require("./relay.js");

const MAC_ID = /^[a-f0-9]{12}$/;
const SIZE = { width: 1280, height: 860 };
const LEAST = { width: 960, height: 620 };
const LIGHTS = { x: 16, y: 15 };
const KNOWN_FOR_MS = 1000;

function readKept(read) {
  try {
    const { open, bounds } = JSON.parse(read());
    const fits = bounds && Object.values(bounds).every(Number.isFinite) && bounds.width >= LEAST.width && bounds.height >= LEAST.height;
    return { open: MAC_ID.test(open) ? open : "", bounds: fits ? bounds : null };
  } catch { return { open: "", bounds: null }; }
}

function createOtherMac({ read, write, ask, language, tone = () => "dark", makeWindow, sessionFor, openExternal, guard = () => {}, dress = () => {}, onOpen = () => {}, onClosed = () => {}, goHome = () => {}, now = Date.now }) {
  const kept = readKept(read);
  let shown = null;
  let known = { at: 0, macs: [] };

  const keep = (more) => write(JSON.stringify(Object.assign(kept, more)));

  async function macs() {
    if (now() - known.at < KNOWN_FOR_MS) return known.macs;
    const said = await ask("/api/macs").catch(() => null);
    known = { at: now(), macs: Array.isArray(said?.macs) ? said.macs : [] };
    return known.macs;
  }

  const macOf = async (id) => (await macs()).find((one) => one.id === id) || null;

  async function doorOf(one, request) {
    const mac = await macOf(one.id);
    one.socket = mac?.socket || "";
    if (mac?.state === "up") return null;
    const asksThePage = request.method === "GET" && new URL(request.url).pathname === "/";
    if (!asksThePage) return new Response("the other computer is not here now", { status: 503 });
    return new Response(doorPage({ name: mac?.name || one.name, state: mac ? mac.state : "gone", check: mac?.check, language: language(), tone: tone() }), {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }
    });
  }

  function make(id, name) {
    const one = { id, name, socket: "", win: null };
    const session = sessionFor(id);
    serveOneMac(session, { id, socketPath: () => one.socket, door: (request) => doorOf(one, request) });
    guard(session, () => one.win?.webContents);
    const win = makeWindow({ ...SIZE, ...(kept.bounds || {}), minWidth: LEAST.width, minHeight: LEAST.height, title: name }, session, LIGHTS);
    one.win = win;
    const place = () => { if (!win.isDestroyed() && !win.isFullScreen() && !win.isMinimized()) keep({ bounds: win.getNormalBounds() }); };
    win.on("close", place);
    win.on("closed", () => {
      if (shown !== one) return;
      shown = null;
      onClosed(id);
    });
    win.webContents.on("will-navigate", (event) => {
      if (macIn(event.url) === id) return;
      event.preventDefault();
      if (event.url === HOME_URL) goHome();
    });
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:/.test(url)) openExternal(url);
      return { action: "deny" };
    });
    win.webContents.on("page-title-updated", (event) => { event.preventDefault(); });
    dress(win);
    win.loadURL(macPage(id));
    return one;
  }

  const front = () => {
    if (!shown || shown.win.isDestroyed()) return false;
    if (shown.win.isMinimized()) shown.win.restore();
    shown.win.show();
    shown.win.focus();
    return true;
  };

  async function open(id) {
    if (!MAC_ID.test(String(id))) return { error: "that computer is not here" };
    if (shown?.id === id && front()) return { ok: true };
    known.at = 0;
    const mac = await macOf(id);
    if (!mac) return { error: "that computer is not here" };
    const before = shown;
    shown = make(id, mac.name);
    if (before && !before.win.isDestroyed()) before.win.destroy();
    keep({ open: id });
    onOpen(id);
    return { ok: true };
  }

  return {
    open,
    front,
    remembered: () => kept.open,
    async openAgain() {
      if (!kept.open) return false;
      const said = await open(kept.open);
      if (said.error) keep({ open: "" });
      return !said.error;
    },
    leave() {
      keep({ open: "" });
      if (shown && !shown.win.isDestroyed()) shown.win.close();
    },
    windowOf: () => (shown && !shown.win.isDestroyed() ? shown.win : null),
    socketOf(contents) {
      if (!shown || shown.win.isDestroyed() || shown.win.webContents !== contents) return null;
      const one = shown;
      return () => one.socket;
    }
  };
}

const partitionOf = (id) => `persist:other-mac-${id}`;

const preloadOf = (here) => join(here, "main", "other-mac-preload.js");

module.exports = { LEAST, LIGHTS, SIZE, createOtherMac, partitionOf, preloadOf, readKept };
