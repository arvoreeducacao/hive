const { readFile } = require("node:fs/promises");
const { extname, join } = require("node:path");

const TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2"
};

const ELSEWHERE = {
  "/": "app.html",
  "/assets/doctor-core.mjs": "doctor/doctor-core.mjs",
  "/vendor/xterm.css": "node_modules/@xterm/xterm/css/xterm.css",
  "/vendor/xterm.mjs": "node_modules/@xterm/xterm/lib/xterm.mjs",
  "/vendor/addon-fit.mjs": "node_modules/@xterm/addon-fit/lib/addon-fit.mjs",
  "/vendor/addon-web-links.mjs": "node_modules/@xterm/addon-web-links/lib/addon-web-links.mjs"
};

const ASSET = /^\/assets\/[\w./-]+$/;

const PAPER = /^#[0-9a-f]{6}$/i;

const TONES = ["light", "dark", "system"];

function pageFile(path) {
  if (Object.hasOwn(ELSEWHERE, path)) return ELSEWHERE[path];
  if (!ASSET.test(path) || path.split("/").includes("..")) return "";
  return path.slice(1);
}

function createGate() {
  let isOpen = false;
  let letIn;
  const opened = new Promise((done) => { letIn = done; });
  return {
    opened,
    isOpen: () => isOpen,
    open() {
      isOpen = true;
      letIn();
    }
  };
}

function createDoor({ gate, root, read = readFile }) {
  return async (request) => {
    if (gate.isOpen()) return null;
    const file = request.method === "GET" ? pageFile(new URL(request.url).pathname) : "";
    if (file) {
      try {
        return new Response(await read(join(root(), file)), {
          headers: { "content-type": TYPES[extname(file)] || "application/octet-stream", "cache-control": "no-cache" }
        });
      } catch {}
    }
    await gate.opened;
    return null;
  };
}

function lightsOf(spot) {
  const x = Number(spot?.x);
  const y = Number(spot?.y);
  return spot && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function readEntry(said) {
  if (said?.look !== "cell" || !PAPER.test(String(said.paper || ""))) return null;
  return {
    look: "cell",
    paper: said.paper,
    clear: said.clear === true,
    tone: TONES.includes(said.tone) ? said.tone : "system",
    lights: lightsOf(said.lights)
  };
}

function savedEntry(text) {
  try { return readEntry(JSON.parse(text)); } catch { return null; }
}

const DRAWN_WITHIN_MS = 400;

const DRAWN_IN_ITS_FONT = `(async () => {
  const frame = () => new Promise((done) => requestAnimationFrame(done));
  await frame();
  await document.fonts.ready;
  await frame();
  await frame();
  return true;
})()`;

function onceDrawn(win, within = DRAWN_WITHIN_MS) {
  const drawn = win.webContents.mainFrame.executeJavaScript(DRAWN_IN_ITS_FONT).catch(() => false);
  return Promise.race([drawn, new Promise((done) => setTimeout(done, within, false))]);
}

module.exports = { ELSEWHERE, createDoor, createGate, lightsOf, onceDrawn, pageFile, readEntry, savedEntry };
