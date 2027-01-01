import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { WebSocketServer } from "ws";
import { Device, memoryStore } from "../sync/device.mjs";
import { localFetch } from "../sync/mount.mjs";
import { fileStore } from "../sync/store.mjs";
import { HiveHost } from "./host.mjs";
import { checkProof, createOnce } from "./proof.mjs";
import { AUTH, GRANT, ROUTES, SCOPES, SESSION_METHOD, descriptorOf } from "./protocol.mjs";

export const TOKEN_LASTS_MS = 60 * 60 * 1000;
export const TICKET_LASTS_MS = 60 * 1000;
export const TICKETS_HELD = 1000;
export const IDLE_MS = 5 * 60 * 1000;
export const SILENCE_MS = 2 * 60 * 1000;
export const FORM_CEILING = 16 << 10;
export const FRAME_CEILING = 64 << 20;
export const REVOKED_CLOSE = 4401;
const FALLBACK_NAME = "chat app";
const SESSION_ID = /^[a-f0-9]{24}$/;
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const CLOSABLE = (code) => code === 1000 || (code >= 1001 && code <= 1014 && ![1004, 1005, 1006].includes(code)) || (code >= 3000 && code <= 4999);

const JSON_HEAD = { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" };

const refusal = (why, { reason = "invalid_credential", ended = "" } = {}) => ({
  status: 401,
  headers: { ...JSON_HEAD, "www-authenticate": "DPoP" },
  body: {
    _tag: "EnvironmentAuthInvalidError",
    code: "auth_invalid",
    reason,
    ...(why ? { dpopFailureReason: why } : {}),
    ...(ended ? { credentialFailureReason: ended } : {}),
    traceId: randomBytes(8).toString("hex")
  }
});

const REVOKED = () => refusal("", { ended: "session_revoked" });
const EXPIRED = () => refusal("", { ended: "session_expired" });
const said = (body) => ({ status: 200, headers: JSON_HEAD, body });

export function originsOf(host, ownUrl) {
  const mine = ownUrl ? new URL(ownUrl) : null;
  if (mine && mine.host !== host && !LOOPBACK.test(host)) return [mine.origin];
  return [...new Set([...(mine ? [mine.origin] : []), `https://${host}`, `http://${host}`])];
}

function readForm(request) {
  return new Promise((resolve, reject) => {
    const pieces = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size <= FORM_CEILING) pieces.push(chunk);
    });
    request.on("end", () => (size > FORM_CEILING ? reject(new Error("that form is too big")) : resolve(new URLSearchParams(Buffer.concat(pieces).toString("utf8")))));
    request.on("error", reject);
  });
}

function readExactly(request, size) {
  return new Promise((resolve, reject) => {
    const pieces = [];
    let read = 0;
    request.on("data", (chunk) => {
      read += chunk.length;
      if (read <= size) return pieces.push(chunk);
      request.pause();
      resolve(null);
    });
    request.on("end", () => resolve(read === size ? Buffer.concat(pieces) : null));
    request.on("close", () => resolve(null));
    request.on("error", reject);
  });
}

export function createRemoteApp({ dir, sync, audience, ownUrl = () => "", version = "0.0.0", now = () => Date.now(), log = () => {}, idleMs = IDLE_MS, silenceMs = SILENCE_MS }) {
  const descriptor = descriptorOf({ audience, version });
  const once = createOnce({ now });
  const tickets = new Map();
  const hosts = new Map();
  const links = new Map();
  const sockets = new WebSocketServer({ noServer: true, maxPayload: FRAME_CEILING });
  const fetchImpl = localFetch(sync);
  const placeOf = (id) => join(dir, id);
  const linksOf = (id) => links.get(id) ?? links.set(id, new Map()).get(id);

  const inside = (fingerprint) => {
    const held = sync.state.devices.find((one) => one.fingerprint === fingerprint);
    return !!held && !held.revokedAt;
  };

  const urlsOf = (request, path) => originsOf(String(request.headers.host || "").toLowerCase(), ownUrl()).map((origin) => origin + path);

  async function sessionOf(id) {
    if (!SESSION_ID.test(id) || !existsSync(placeOf(id))) return null;
    const session = await fileStore(placeOf(id)).get("session");
    if (!session?.secret || !session.thumbprint) return null;
    if (inside(session.fingerprint)) return { ...session, id };
    forget(id);
    return null;
  }

  const sealOf = (session, text) => createHmac("sha256", Buffer.from(session.secret, "base64url")).update(text).digest();

  function tokenFor(session) {
    const text = `${session.id}.${(now() + TOKEN_LASTS_MS).toString(36)}`;
    return `${text}.${sealOf(session, text).toString("base64url")}`;
  }

  async function readToken(token) {
    const [id = "", until = "", seal = "", extra] = String(token || "").split(".");
    if (extra !== undefined) return null;
    const session = await sessionOf(id);
    if (!session) return null;
    const wanted = sealOf(session, `${id}.${until}`);
    const given = Buffer.from(seal, "base64url");
    if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null;
    return { session, expiresAt: parseInt(until, 36) };
  }

  const tokenAnswer = (session) => said({
    access_token: tokenFor(session),
    issued_token_type: GRANT.accessToken,
    token_type: "DPoP",
    expires_in: Math.floor(TOKEN_LASTS_MS / 1000),
    scope: SCOPES.join(" ")
  });

  async function comeIn(request, form, proof) {
    const device = await Device.create({ name: String(form.get("client_label") || "").trim() || FALLBACK_NAME, store: memoryStore(), fetchImpl });
    let answer;
    try {
      answer = await device.pair("http://sync/sync", String(form.get("subject_token") || ""), { hosted: true });
    } catch (wrong) {
      log(`remote app: a code was refused: ${wrong.message}`);
      return refusal("");
    }
    if (answer.kind !== "phone") {
      sync.revoke(device.fingerprint);
      return refusal("");
    }
    if (!once.take(proof.once)) {
      sync.revoke(device.fingerprint);
      return refusal("replay");
    }
    const id = randomBytes(12).toString("hex");
    const store = fileStore(placeOf(id));
    const session = {
      fingerprint: device.fingerprint,
      thumbprint: proof.thumbprint,
      secret: randomBytes(32).toString("base64url"),
      language: String(request.headers["accept-language"] || "").slice(0, 40),
      pairedAt: now()
    };
    await store.set("session", session);
    device.store = store;
    await device.persist();
    log(`remote app: ${device.name} came in (${device.fingerprint})`);
    return tokenAnswer({ ...session, id });
  }

  async function exchange(request) {
    const form = await readForm(request);
    const kind = form.get("subject_token_type");
    if (form.get("grant_type") !== GRANT.exchange || (kind !== GRANT.code && kind !== GRANT.accessToken)) return refusal("");
    const proof = checkProof({ proof: request.headers.dpop, method: "POST", urls: urlsOf(request, ROUTES.token), now: now() });
    if (!proof.ok) return refusal(proof.why);
    if (kind === GRANT.code) return once.knows(proof.once) ? refusal("replay") : comeIn(request, form, proof);
    const held = await readToken(form.get("subject_token"));
    if (!held) return REVOKED();
    if (held.session.thumbprint !== proof.thumbprint) return refusal("key_mismatch");
    if (!once.take(proof.once)) return refusal("replay");
    return tokenAnswer(held.session);
  }

  async function vouch(request, path) {
    const [scheme, token] = String(request.headers.authorization || "").split(" ");
    if (!token) return { refused: refusal("", { reason: "missing_credential" }) };
    if (scheme.toLowerCase() !== "dpop") return { refused: refusal("invalid_proof") };
    const held = await readToken(token);
    if (!held) return { refused: REVOKED() };
    const proof = checkProof({ proof: request.headers.dpop, method: request.method, urls: urlsOf(request, path), token, thumbprint: held.session.thumbprint, now: now() });
    if (!proof.ok) return { refused: refusal(proof.why) };
    if (!once.take(proof.once)) return { refused: refusal("replay") };
    if (!(held.expiresAt > now())) return { refused: EXPIRED() };
    return held;
  }

  async function sessionAnswer(request) {
    if (!request.headers.authorization) return said({ authenticated: false, auth: AUTH });
    const held = await vouch(request, ROUTES.session);
    if (held.refused) return held.refused;
    return said({ authenticated: true, auth: AUTH, scopes: SCOPES, sessionMethod: SESSION_METHOD, expiresAt: new Date(held.expiresAt).toISOString() });
  }

  async function ticketAnswer(request) {
    const held = await vouch(request, ROUTES.ticket);
    if (held.refused) return held.refused;
    for (const [key, one] of tickets) if (one.expiresAt <= now()) tickets.delete(key);
    while (tickets.size >= TICKETS_HELD) tickets.delete(tickets.keys().next().value);
    const ticket = randomBytes(24).toString("base64url");
    const expiresAt = now() + TICKET_LASTS_MS;
    tickets.set(ticket, { id: held.session.id, expiresAt });
    return said({ ticket, expiresAt: new Date(expiresAt).toISOString() });
  }

  async function hostFor(session) {
    const known = hosts.get(session.id);
    if (known) return known;
    const opening = (async () => {
      const store = fileStore(placeOf(session.id));
      const device = await Device.restore({ name: FALLBACK_NAME, store, fetchImpl });
      if (!device) throw new Error("that device lost its keys");
      const host = new HiveHost({ device, store, descriptor, language: session.language, links: linksOf(session.id), now, log, onRevoked: () => forget(session.id) });
      await host.start();
      return { host, live: new Set(), rest: null };
    })();
    hosts.set(session.id, opening);
    opening.catch(() => hosts.delete(session.id));
    return opening;
  }

  function putToRest(id) {
    const opening = hosts.get(id);
    hosts.delete(id);
    opening?.then((held) => {
      clearTimeout(held.rest);
      held.host.stop();
      for (const live of held.live) live.close(1012, "the Hive closed this door");
    }).catch(() => {});
  }

  function forget(id) {
    hosts.get(id)?.then((held) => { for (const live of held.live) live.close(REVOKED_CLOSE, "this device was taken out"); }).catch(() => {});
    putToRest(id);
    links.delete(id);
    rmSync(placeOf(id), { recursive: true, force: true });
  }

  function restSoon(id, held) {
    if (held.live.size || !hosts.has(id)) return;
    clearTimeout(held.rest);
    held.rest = setTimeout(() => putToRest(id), idleMs);
    held.rest.unref?.();
  }

  function attach(id, held, live) {
    clearTimeout(held.rest);
    held.live.add(live);
    let heardAt = Date.now();
    const peer = held.host.accept({
      deliver: (frame) => { if (live.readyState === live.OPEN) live.send(JSON.stringify(frame)); },
      close: (code, reason) => live.close(CLOSABLE(code) ? code : 1000, reason)
    });
    const silence = setInterval(() => { if (Date.now() - heardAt > silenceMs) live.terminate(); }, Math.max(20, silenceMs / 4));
    silence.unref?.();
    live.on("message", (data) => {
      heardAt = Date.now();
      let frame;
      try { frame = JSON.parse(data.toString("utf8")); } catch { return; }
      for (const one of Array.isArray(frame) ? frame : [frame]) if (one && typeof one === "object") peer.receive(one);
    });
    live.on("error", () => live.terminate());
    live.on("close", () => {
      clearInterval(silence);
      peer.closed();
      held.live.delete(live);
      restSoon(id, held);
    });
  }

  const answers = {
    [`GET ${ROUTES.descriptor}`]: () => said(descriptor),
    [`POST ${ROUTES.token}`]: exchange,
    [`GET ${ROUTES.session}`]: sessionAnswer,
    [`POST ${ROUTES.ticket}`]: ticketAnswer
  };

  async function behindLink(key, work) {
    const [id] = [...links].find(([, mine]) => mine.get(key)?.expiresAt > now()) ?? [];
    const session = id ? await sessionOf(id) : null;
    const held = session ? await hostFor(session) : null;
    if (!held) return null;
    try { return await work(held.host); } finally { restSoon(id, held); }
  }

  async function takePicture(request, response, key) {
    const status = await behindLink(key, async (host) => {
      const size = host.sizeTaken(key);
      if (size === 0) return 404;
      const bytes = await readExactly(request, size);
      return bytes !== null && host.takeUpload(key, bytes) ? 200 : 400;
    }) ?? 404;
    if (status === 200) {
      response.writeHead(200, JSON_HEAD);
      response.end(JSON.stringify({ ok: true }));
      return;
    }
    response.writeHead(status, { ...JSON_HEAD, connection: "close" });
    response.end(JSON.stringify({ error: "that picture was not taken" }), () => { if (!request.complete) request.destroy(); });
  }

  async function openPicture(response, key) {
    const found = await behindLink(key, (host) => host.openPicture(key).catch(() => null));
    if (found) {
      response.writeHead(200, { "content-type": found.mime, "content-length": found.bytes.length, "cache-control": "private, max-age=2400", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "referrer-policy": "no-referrer" });
      response.end(Buffer.from(found.bytes));
      return;
    }
    response.writeHead(404, JSON_HEAD);
    response.end(JSON.stringify({ error: "no such picture" }));
  }

  function takes(request, pathname) {
    return pathname === ROUTES.descriptor || pathname === ROUTES.token || pathname === ROUTES.session || pathname === ROUTES.ticket
      || pathname.startsWith(ROUTES.pictures) || pathname.startsWith(ROUTES.uploads) || /^dpop /i.test(String(request.headers.authorization || ""));
  }

  async function serve(request, response, pathname) {
    try {
      if (request.method === "GET" && pathname.startsWith(ROUTES.pictures)) return await openPicture(response, pathname.slice(ROUTES.pictures.length));
      if (request.method === "POST" && pathname.startsWith(ROUTES.uploads)) return await takePicture(request, response, pathname.slice(ROUTES.uploads.length));
      const answer = answers[`${request.method} ${pathname}`];
      const out = answer ? await answer(request) : { status: 503, headers: JSON_HEAD, body: { error: "the Hive does not serve this" } };
      response.writeHead(out.status, out.headers);
      response.end(JSON.stringify(out.body));
    } catch (wrong) {
      log(`remote app: ${pathname} stumbled: ${wrong.message}`);
      if (!response.headersSent) response.writeHead(500, JSON_HEAD);
      response.end(JSON.stringify({ error: "the hive stumbled on that one" }));
    }
  }

  async function admit(request, url) {
    const key = String(url.searchParams.get("wsTicket") || "");
    const ticket = tickets.get(key);
    tickets.delete(key);
    if (!ticket || ticket.expiresAt <= now()) return null;
    const session = await sessionOf(ticket.id);
    if (!session) return null;
    const proof = checkProof({ proof: url.searchParams.get("dpop"), method: "GET", urls: urlsOf(request, ROUTES.socket), token: key, thumbprint: session.thumbprint, now: now() });
    return proof.ok && once.take(proof.once) ? session : null;
  }

  async function upgrade(request, socket, head, url) {
    socket.on("error", () => socket.destroy());
    try {
      const session = await admit(request, url);
      if (!session) {
        socket.end("HTTP/1.1 401 Unauthorized\r\nconnection: close\r\ncontent-length: 0\r\n\r\n");
        return;
      }
      const held = await hostFor(session);
      restSoon(session.id, held);
      if (socket.destroyed) return;
      sockets.handleUpgrade(request, socket, head, (live) => attach(session.id, held, live));
    } catch (wrong) {
      log(`remote app: a socket did not open: ${wrong.message}`);
      socket.destroy();
    }
  }

  function tidy() {
    if (!existsSync(dir)) return;
    for (const id of readdirSync(dir)) if (SESSION_ID.test(id)) void sessionOf(id).then((session) => { if (session) sync.markHosted(session.fingerprint); });
  }

  tidy();

  return {
    takes,
    serve,
    upgrade,
    get open() { return hosts.size; },
    close() {
      for (const id of [...hosts.keys()]) putToRest(id);
      for (const live of sockets.clients) live.terminate();
    }
  };
}
