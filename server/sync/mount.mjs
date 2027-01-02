import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { PAGE_HOST, PAGE_HOST_POLICY } from "../phone/pages.mjs";

export const SYNC_PREFIX = "/sync";
export const PHONE_PREFIX = "/phone";
export const BODY_CEILING = 8 << 20;
export const CURSORS_CEILING = 1 << 20;
export const PACK_FLOOR = 1 << 10;
export const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".mjs": "text/javascript",
  ".js": "text/javascript",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".css": "text/css",
  ".woff2": "font/woff2"
};

const gzipped = promisify(gzip);

const takesGzip = (headers) => String(headers["accept-encoding"] || "").split(",").some((one) => {
  const [name, ...rest] = one.trim().toLowerCase().split(";");
  return name === "gzip" && !rest.some((part) => /^\s*q=0(\.0*)?\s*$/.test(part));
});

async function packed(request, out) {
  const body = Buffer.from(out.body ?? "");
  if (body.length < PACK_FLOOR || request.method === "HEAD" || !takesGzip(request.headers)) return out;
  return { ...out, headers: { ...out.headers, "content-encoding": "gzip", vary: "accept-encoding" }, body: await gzipped(body) };
}

const here = dirname(fileURLToPath(import.meta.url));
const phoneDir = join(here, "..", "phone");

const PHONE_FILES = {
  "/": join(phoneDir, "index.html"),
  "/index.html": join(phoneDir, "index.html"),
  "/app.js": join(phoneDir, "app.js"),
  "/app-link.mjs": join(phoneDir, "app-link.mjs"),
  "/attached.mjs": join(phoneDir, "attached.mjs"),
  "/shared.mjs": join(phoneDir, "shared.mjs"),
  "/recents.mjs": join(phoneDir, "recents.mjs"),
  "/models.mjs": join(phoneDir, "models.mjs"),
  "/keyboard.mjs": join(phoneDir, "keyboard.mjs"),
  "/offers.mjs": join(phoneDir, "offers.mjs"),
  "/first.js": join(phoneDir, "first.js"),
  "/cell.css": join(phoneDir, "cell.css"),
  "/deck.mjs": join(phoneDir, "deck.mjs"),
  "/calls.mjs": join(phoneDir, "calls.mjs"),
  "/talk.mjs": join(phoneDir, "talk.mjs"),
  "/slack-note.mjs": join(phoneDir, "..", "slack", "slack-note.mjs"),
  "/voicing.mjs": join(phoneDir, "voicing.mjs"),
  "/swipe.mjs": join(phoneDir, "swipe.mjs"),
  "/hold.mjs": join(phoneDir, "hold.mjs"),
  "/lift.mjs": join(phoneDir, "lift.mjs"),
  "/carry.mjs": join(phoneDir, "carry.mjs"),
  "/orders.mjs": join(phoneDir, "orders.mjs"),
  "/quote.mjs": join(phoneDir, "quote.mjs"),
  "/morph.mjs": join(phoneDir, "morph.mjs"),
  "/offline.mjs": join(phoneDir, "offline.mjs"),
  "/offline-stage.mjs": join(phoneDir, "offline-stage.mjs"),
  "/offline-flight.mjs": join(phoneDir, "offline-flight.mjs"),
  "/dress.mjs": join(phoneDir, "dress.mjs"),
  "/figtree-latin.woff2": join(phoneDir, "figtree-latin.woff2"),
  "/figtree-latin-ext.woff2": join(phoneDir, "figtree-latin-ext.woff2"),
  "/sw.js": join(phoneDir, "sw.js"),
  "/manifest.webmanifest": join(phoneDir, "manifest.webmanifest"),
  "/icon.svg": join(phoneDir, "icon.svg"),
  "/icon-180.png": join(phoneDir, "icon-180.png"),
  "/icon-512.png": join(phoneDir, "icon-512.png"),
  "/avatar.mjs": join(phoneDir, "avatar.mjs"),
  "/dictation.mjs": join(phoneDir, "dictation.mjs"),
  "/voice.mjs": join(phoneDir, "voice.mjs"),
  "/turns.mjs": join(phoneDir, "turns.mjs"),
  "/limits.mjs": join(phoneDir, "limits.mjs"),
  "/trouble.mjs": join(phoneDir, "trouble.mjs"),
  "/unsent.mjs": join(phoneDir, "unsent.mjs"),
  "/birth.mjs": join(phoneDir, "birth.mjs"),
  "/stt-sound.mjs": join(phoneDir, "stt-sound.mjs"),
  "/stt-worklet.mjs": join(phoneDir, "stt-worklet.mjs"),
  "/markdown.mjs": join(phoneDir, "markdown.mjs"),
  "/pictures.mjs": join(phoneDir, "pictures.mjs"),
  "/films.mjs": join(phoneDir, "films.mjs"),
  "/pages.mjs": join(phoneDir, "pages.mjs"),
  "/files.mjs": join(phoneDir, "files.mjs"),
  "/file-preview.mjs": join(phoneDir, "file-preview.mjs"),
  "/pdf-pages.mjs": join(phoneDir, "pdf-pages.mjs"),
  "/pdf-6.5.438.min.mjs": join(phoneDir, "pdf-6.5.438.min.mjs"),
  "/pdf-6.5.438.worker.min.mjs": join(phoneDir, "pdf-6.5.438.worker.min.mjs"),
  "/renew.mjs": join(phoneDir, "renew.mjs"),
  "/rooms.mjs": join(phoneDir, "rooms.mjs"),
  "/board.mjs": join(phoneDir, "board.mjs"),
  "/page-shield.mjs": join(phoneDir, "page-shield.mjs"),
  [PAGE_HOST.slice(PHONE_PREFIX.length)]: join(phoneDir, "page-host.html"),
  "/device.mjs": join(here, "device.mjs"),
  "/crypto.mjs": join(here, "crypto.mjs")
};

export const phoneFiles = () => Object.keys(PHONE_FILES);
export const NAMED_BY_VERSION = /^\/phone\/pdf-\d[\w.-]*\.mjs$/;

export const BUILD_HEADER = "x-hive-page";
const BUILD_SLOT = '<meta name="hive-build" content="">';
let builtOnce = "";

export function phoneBuild() {
  if (builtOnce) return builtOnce;
  const hash = createHash("sha256");
  for (const file of new Set(Object.values(PHONE_FILES))) hash.update(file.slice(here.length)).update(readFileSync(file));
  builtOnce = hash.digest("hex").slice(0, 16);
  return builtOnce;
}

const withBuild = (html) => html.toString("utf8").replace(BUILD_SLOT, `<meta name="hive-build" content="${phoneBuild()}">`);

export function phoneFile(pathname) {
  const rel = pathname === PHONE_PREFIX ? "/" : pathname.slice(PHONE_PREFIX.length);
  const file = PHONE_FILES[rel];
  if (!file || !existsSync(file) || !statSync(file).isFile()) return null;
  return { file, type: TYPES[extname(file)] || "application/octet-stream" };
}

function readBody(request, ceiling = BODY_CEILING) {
  return new Promise((resolve, reject) => {
    const pieces = [];
    let size = 0;
    request.on("data", (chunk) => { size += chunk.length; if (size <= ceiling) pieces.push(chunk); });
    request.on("end", () => (size > ceiling ? reject(new Error("that body is too big")) : resolve(Buffer.concat(pieces).toString("utf8"))));
    request.on("error", reject);
  });
}

export function isSyncPath(pathname) {
  return pathname === SYNC_PREFIX || pathname.startsWith(`${SYNC_PREFIX}/`) || pathname === PHONE_PREFIX || pathname.startsWith(`${PHONE_PREFIX}/`);
}

export async function serveSync(broker, request, response, url, { log = () => {} } = {}) {
  if (url.pathname === PHONE_PREFIX || url.pathname.startsWith(`${PHONE_PREFIX}/`)) {
    if (request.method !== "GET" && request.method !== "HEAD") { response.writeHead(405); response.end(); return true; }
    const found = phoneFile(url.pathname);
    if (!found) { response.writeHead(404, { "content-type": "application/json" }); response.end(JSON.stringify({ error: "no such route" })); return true; }
    const headers = { "content-type": found.type, "cache-control": "no-store", "x-content-type-options": "nosniff" };
    if (url.pathname === PAGE_HOST) Object.assign(headers, { "content-security-policy": PAGE_HOST_POLICY, "referrer-policy": "no-referrer" });
    else if (found.type.startsWith("text/html")) headers["content-security-policy"] = "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; manifest-src 'self'; worker-src 'self'";
    const sent = readFileSync(found.file);
    if (NAMED_BY_VERSION.test(url.pathname)) {
      const out = await packed(request, { headers: { ...headers, "cache-control": "public, max-age=31536000, immutable" }, body: sent });
      response.writeHead(200, out.headers);
      response.end(request.method === "HEAD" ? undefined : out.body);
      return true;
    }
    response.writeHead(200, headers);
    response.end(request.method === "HEAD" ? undefined : found.type.startsWith("text/html") ? withBuild(sent) : sent);
    return true;
  }
  const path = url.pathname === SYNC_PREFIX ? "/" : url.pathname.slice(SYNC_PREFIX.length);
  const query = url.search.slice(1);
  if (path === "/stream" && (request.method === "GET" || request.method === "POST")) {
    let cursors = "";
    if (request.method === "POST") {
      try {
        cursors = await readBody(request, CURSORS_CEILING);
      } catch (wrong) {
        response.writeHead(413, { "content-type": "application/json", connection: "close" });
        response.end(JSON.stringify({ error: wrong.message }));
        return true;
      }
    }
    const sink = {
      head: (status, headers) => response.writeHead(status, { ...headers, [BUILD_HEADER]: phoneBuild() }),
      write: (text) => response.write(text),
      end: () => response.end(),
      onClose: (cb) => { request.on("close", cb); response.on("close", cb); response.on("error", cb); }
    };
    await broker.stream({ path, method: request.method, query, headers: request.headers, body: cursors }, sink);
    return true;
  }
  let body = "";
  try {
    if (request.method !== "GET" && request.method !== "HEAD") body = await readBody(request);
  } catch (wrong) {
    response.writeHead(413, { "content-type": "application/json", connection: "close" });
    response.end(JSON.stringify({ error: wrong.message }));
    return true;
  }
  let out;
  try {
    out = await broker.answer({ method: request.method, path, query, headers: request.headers, body });
  } catch (wrong) {
    log(`sync: ${path} stumbled: ${wrong.message}`);
    out = { status: 500, headers: { "content-type": "application/json" }, body: JSON.stringify({ error: "the hive stumbled on that one" }) };
  }
  const sent = await packed(request, out);
  response.writeHead(sent.status, { ...sent.headers, [BUILD_HEADER]: phoneBuild() });
  response.end(sent.body);
  return true;
}

export function localFetch(broker) {
  const encoder = new TextEncoder();
  return async (url, init = {}) => {
    const parsed = new URL(String(url), "http://sync");
    const path = parsed.pathname.startsWith(SYNC_PREFIX) ? parsed.pathname.slice(SYNC_PREFIX.length) || "/" : parsed.pathname;
    const query = parsed.search.slice(1);
    const headers = {};
    for (const [key, value] of Object.entries(init.headers || {})) headers[key.toLowerCase()] = value;
    const method = String(init.method || "GET").toUpperCase();
    if (path === "/stream" && (method === "GET" || method === "POST")) {
      let status = 200;
      let heads = {};
      const closers = [];
      let ready;
      let controller = null;
      const opened = new Promise((done) => { ready = done; });
      const stream = new ReadableStream({
        start(given) {
          controller = given;
          const sink = {
            head: (code, given) => { status = code; heads = given; ready(); },
            write: (text) => { try { controller.enqueue(encoder.encode(text)); } catch {} },
            end: () => { try { controller.close(); } catch {} },
            onClose: (cb) => closers.push(cb)
          };
          broker.stream({ path, method, query, headers, body: init.body ? String(init.body) : "" }, sink);
        },
        cancel() { for (const cb of closers) cb(); }
      });
      init.signal?.addEventListener("abort", () => { for (const cb of closers) cb(); try { controller?.error(new Error("the stream was closed by this side")); } catch {} });
      await opened;
      return new Response(stream, { status, headers: heads });
    }
    const out = await broker.answer({ method, path, query, headers, body: init.body ? String(init.body) : "" });
    return new Response(out.body, { status: out.status, headers: out.headers });
  };
}
