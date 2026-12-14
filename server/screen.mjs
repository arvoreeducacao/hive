import { randomBytes } from "node:crypto";
import { connect } from "node:net";
import { request as httpRequest } from "node:http";

export const SCREEN_PORT = 6080;
export const SCREEN_TICKET_MS = 12 * 60 * 60 * 1000;
export const SCREEN_TICKETS_KEPT = 16;
export const SCREEN_PATH = /^\/screen\/([A-Za-z0-9_-]{43})(\/[^?#]*)?$/;
const PASSED_HEADERS = ["content-type", "content-length", "last-modified", "etag"];

export function screenPathOf(pathname) {
  const hit = SCREEN_PATH.exec(String(pathname || ""));
  if (!hit) return null;
  return { ticket: hit[1], rest: hit[2] || "/" };
}

export function viewerPath(ticket) {
  const asked = new URLSearchParams({ autoconnect: "1", resize: "scale", reconnect: "1", path: `screen/${ticket}/websockify` });
  return `/screen/${ticket}/vnc.html?${asked.toString()}`;
}

export function upgradeHead(request, rest) {
  const lines = [`GET ${rest} HTTP/1.1`];
  const raw = request.rawHeaders || [];
  for (let at = 0; at + 1 < raw.length; at += 2) {
    const name = String(raw[at]);
    if (name.toLowerCase() === "host") continue;
    lines.push(`${name}: ${raw[at + 1]}`);
  }
  lines.push("Host: 127.0.0.1");
  return `${lines.join("\r\n")}\r\n\r\n`;
}

export function createScreen({
  host = "127.0.0.1",
  port = Number(process.env.HIVE_NOVNC_PORT) || SCREEN_PORT,
  now = () => Date.now(),
  ttlMs = SCREEN_TICKET_MS,
  connectImpl = connect,
  requestImpl = httpRequest,
  mint = () => randomBytes(32).toString("base64url"),
  log = () => {}
} = {}) {
  const tickets = new Map();

  function sweep() {
    const at = now();
    for (const [ticket, held] of tickets) if (held.until <= at) tickets.delete(ticket);
    while (tickets.size > SCREEN_TICKETS_KEPT) tickets.delete(tickets.keys().next().value);
  }

  function alive(ticket) {
    const held = tickets.get(ticket);
    if (!held) return null;
    if (held.until > now()) return held;
    tickets.delete(ticket);
    return null;
  }

  const valid = (ticket) => !!alive(ticket);

  function present({ timeoutMs = 1500 } = {}) {
    return new Promise((done) => {
      const probe = connectImpl({ host, port });
      const finish = (yes) => { try { probe.destroy(); } catch {} done(yes); };
      probe.setTimeout?.(timeoutMs, () => finish(false));
      probe.once("connect", () => finish(true));
      probe.once("error", () => finish(false));
    });
  }

  async function open(device) {
    if (!(await present())) return { error: "this computer has no screen" };
    sweep();
    const ticket = mint();
    const until = now() + ttlMs;
    tickets.set(ticket, { until, device: String(device || "") });
    log(`server: ${device || "someone"} opened the screen`);
    return { path: viewerPath(ticket), until };
  }

  function serve(request, response, pathname, search = "") {
    const asked = screenPathOf(pathname);
    if (!asked || !valid(asked.ticket) || !["GET", "HEAD"].includes(request.method)) {
      response.writeHead(404, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "no such screen" }));
      return;
    }
    const outward = requestImpl({ host, port, method: request.method, path: `${asked.rest}${search}`, headers: { host: "127.0.0.1" } }, (back) => {
      const headers = { "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" };
      for (const name of PASSED_HEADERS) if (back.headers[name]) headers[name] = back.headers[name];
      response.writeHead(back.statusCode || 502, headers);
      back.pipe(response);
    });
    outward.on("error", () => {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      response.writeHead(502, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: "the screen did not answer" }));
    });
    outward.end();
  }

  function upgrade(request, socket, head, pathname) {
    const asked = screenPathOf(pathname);
    const held = asked && asked.rest === "/websockify" ? alive(asked.ticket) : null;
    if (!held) {
      socket.destroy();
      return;
    }
    const inward = connectImpl({ host, port });
    let deadline = null;
    const drop = () => {
      if (deadline) { clearTimeout(deadline); deadline = null; }
      try { socket.destroy(); } catch {}
      try { inward.destroy(); } catch {}
    };
    deadline = setTimeout(drop, Math.max(0, held.until - now()));
    inward.once("connect", () => {
      inward.write(upgradeHead(request, "/websockify"));
      if (head?.length) inward.write(head);
      socket.pipe(inward);
      inward.pipe(socket);
    });
    inward.on("error", drop);
    socket.on("error", drop);
    inward.on("close", drop);
    socket.on("close", drop);
  }

  return { open, serve, upgrade, valid, present, get held() { return tickets.size; } };
}
