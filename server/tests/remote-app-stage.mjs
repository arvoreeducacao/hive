import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { newIdentity } from "../identity.mjs";
import { createRemoteApp } from "../remote-app/door.mjs";
import { GRANT, ROUTES } from "../remote-app/protocol.mjs";
import { createSyncBroker } from "../sync/broker.mjs";
import { rawOfSsh } from "../sync/crypto.mjs";
import { Device, memoryStore } from "../sync/device.mjs";
import { localFetch } from "../sync/mount.mjs";

export const PROVIDERS = {
  defaultAgent: "claude",
  agents: [
    { id: "claude", label: "Claude", ready: true, accounts: [{ name: "work", loggedIn: true }, { name: "spare", loggedIn: true }] },
    { id: "codex", label: "Codex", ready: false, why: "Sign in first.", accounts: [] }
  ],
  models: {
    claude: [
      { value: "default", label: "Default", resolved: "claude-opus-5-6[1m]", efforts: [], isDefault: true },
      { value: "opus", label: "Opus", resolved: "claude-opus-5-6[1m]", efforts: ["low", "high"], defaultEffort: "high" }
    ],
    codex: []
  }
};

export async function until(check, label = "a condition", ms = 4000) {
  const deadline = Date.now() + ms;
  for (;;) {
    const found = await check();
    if (found) return found;
    if (Date.now() > deadline) throw new Error(`waited too long for ${label}`);
    await new Promise((done) => setTimeout(done, 10));
  }
}

const coded = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

export function newSigner() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const { kty, crv, x, y } = publicKey.export({ format: "jwk" });
  const jwk = { kty, crv, x, y };
  return {
    jwk,
    prove({ method, url, token = "", at = Date.now(), jti = randomUUID(), header = {} }) {
      const body = {
        htm: method,
        htu: url,
        jti,
        iat: Math.floor(at / 1000),
        ...(token ? { ath: createHash("sha256").update(token).digest("base64url") } : {})
      };
      const signed = `${coded({ typ: "dpop+jwt", alg: "ES256", jwk, ...header })}.${coded(body)}`;
      return `${signed}.${sign("sha256", Buffer.from(signed), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
    }
  };
}

export function appOn(url, { signer = newSigner(), language = "" } = {}) {
  const heads = language ? { "accept-language": language } : {};
  const app = {
    signer,
    token: "",
    prove: (given) => signer.prove(given),
    async exchange(fields, headers) {
      const form = { grant_type: GRANT.exchange, subject_token_type: GRANT.code, requested_token_type: GRANT.accessToken, client_label: "iPhone", ...fields };
      const response = await fetch(`${url}${ROUTES.token}`, {
        method: "POST",
        headers: { ...heads, ...(headers ?? { dpop: signer.prove({ method: "POST", url: `${url}${ROUTES.token}` }) }) },
        body: new URLSearchParams(form)
      });
      const body = await response.json();
      if (response.ok) app.token = body.access_token;
      return { status: response.status, body };
    },
    comeIn: (code) => app.exchange({ subject_token: code }),
    renew: (token = app.token) => app.exchange({ subject_token: token, subject_token_type: GRANT.accessToken }),
    async call(method, path, headers) {
      const response = await fetch(`${url}${path}`, { method, headers: headers ?? { authorization: `DPoP ${app.token}`, dpop: signer.prove({ method, url: `${url}${path}`, token: app.token }) } });
      return { status: response.status, body: await response.json().catch(() => null) };
    },
    async ticket() {
      const said = await app.call("POST", ROUTES.ticket);
      if (said.status !== 200) throw new Error(`no ticket: ${JSON.stringify(said.body)}`);
      return said.body.ticket;
    },
    dial(ticket, { by = signer } = {}) {
      const query = new URLSearchParams({ wsTicket: ticket, dpop: by.prove({ method: "GET", url: `${url}${ROUTES.socket}`, token: ticket }) });
      return new WebSocket(`${url.replace(/^http/, "ws")}${ROUTES.socket}?${query}`, { headers: heads });
    },
    async open() {
      const live = app.dial(await app.ticket());
      await new Promise((done, fail) => { live.once("open", done); live.once("error", fail); });
      return talkOver(live);
    }
  };
  return app;
}

function talkOver(live) {
  let last = 0;
  const waiting = new Map();
  const closed = new Promise((done) => live.once("close", (code) => done(code)));
  live.on("message", (data) => {
    const frame = JSON.parse(data.toString("utf8"));
    const held = waiting.get(frame.requestId);
    if (frame._tag === "Pong") waiting.get("ping")?.exit();
    if (frame._tag === "Chunk") held?.values.push(...frame.values);
    if (frame._tag === "Exit") held?.exit(frame.exit);
  });
  const ask = (tag, payload) => {
    const id = String(++last);
    const held = { values: [] };
    held.ended = new Promise((done) => { held.exit = done; });
    waiting.set(id, held);
    live.send(JSON.stringify({ _tag: "Request", id, tag, payload, headers: [] }));
    return { ...held, id, values: held.values };
  };
  return {
    live,
    closed,
    close: () => live.close(),
    async call(tag, payload = {}) {
      const exit = await ask(tag, payload).ended;
      if (exit._tag === "Success") return exit.value;
      const cause = exit.cause[0];
      throw Object.assign(new Error(cause.error?.message ?? cause.defect?.message ?? cause._tag), { cause });
    },
    watch(tag, payload = {}) {
      const held = ask(tag, payload);
      return { values: held.values, ended: held.ended, stop: () => live.send(JSON.stringify({ _tag: "Interrupt", requestId: held.id })) };
    },
    ping() {
      const back = new Promise((exit) => waiting.set("ping", { exit }));
      live.send(JSON.stringify({ _tag: "Ping" }));
      return back;
    }
  };
}

export async function computerOn({ fetchImpl, host, identity }) {
  const mac = await Device.fromIdentity({ name: "MacBook", secret: identity.secret, publicSsh: identity.publicSsh, store: memoryStore(), fetchImpl, lean: true });
  await mac.enroll(host, { kind: "mac" });
  const behaviour = { refuse: "", onBirth: () => ({ error: "no room" }) };
  const heard = [];
  const births = [];
  let queue = Promise.resolve();

  async function takeIntent({ seat, value, entry }) {
    heard.push(value);
    const ok = !behaviour.refuse;
    await mac.write(seat, { type: "intent-done", n: entry.n, ok, error: behaviour.refuse, echo: String(value.text || value.op || value.type || "").slice(0, 200) });
    if (!ok) return;
    if (value.type === "say") await mac.write(seat, { type: "user", text: value.text, from: "" });
    if (value.type === "answer") await mac.write(seat, { type: "question-closed", id: value.id });
    if (value.type === "interrupt") await mac.write(seat, { type: "note", subtype: "interrupted" });
    if (value.op === "setModel") await mac.write(seat, { type: "note", subtype: "model_changed", model: value.model });
    if (value.op === "setEffort") await mac.write(seat, { type: "note", subtype: "effort_changed", level: value.level });
  }

  mac.listen((note) => {
    if (note.kind === "intent") queue = queue.then(() => takeIntent(note));
    if (note.kind === "ask") mac.answerAsk({ id: note.id, from: String(note.from) }, PROVIDERS).catch(() => {});
    if (note.kind === "birth") {
      births.push(note.mission);
      queue = queue.then(async () => mac.answerBirth({ id: note.id, from: String(note.from) }, await behaviour.onBirth(note.mission)));
    }
    if (note.kind === "roster") queue = queue.then(async () => { await mac.refreshPeople(); await mac.welcomeMates(); });
  });

  return {
    mac,
    heard,
    births,
    behaviour,
    code: async (given) => (await mac.openCode(given)).code,
    async openSeat(id = "queue", title = "The CRM queue") {
      await mac.openSeat({ id, title });
      await mac.write(id, { type: "system", agent: "claude", model: "opus", effort: "high" });
      await mac.write(id, { type: "user", text: "Read the queue", from: "" });
      await mac.write(id, { type: "tool", name: "Bash", target: "List the queue" });
      await mac.write(id, { type: "assistant", text: "I found three contacts." });
      await mac.write(id, { type: "result", cost: 0, turns: 1, error: "" });
    },
    async stop() {
      mac.stream?.stop();
      await queue;
    }
  };
}

export async function openStage({ now, ownUrl, idleMs, silenceMs, language } = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), "hive-remote-app-"));
  const pod = newIdentity("pod");
  const identity = newIdentity("mac");
  const logs = [];
  const sync = createSyncBroker({
    dataDir,
    audience: pod.fingerprint,
    owner: "jonas",
    trusted: (fingerprint) => (fingerprint === identity.fingerprint ? { signer: rawOfSsh(identity.publicSsh), name: "MacBook", kind: "mac" } : null)
  });
  const dir = join(dataDir, "apps");
  const doorOf = () => createRemoteApp({ dir, sync, audience: pod.fingerprint, now, ownUrl, idleMs, silenceMs, log: (line) => logs.push(line) });
  let door = doorOf();
  const http = createServer((request, response) => door.serve(request, response, new URL(request.url, "http://door").pathname));
  http.on("upgrade", (request, socket, head) => door.upgrade(request, socket, head, new URL(request.url, "http://door")));
  await new Promise((ready) => http.listen(0, "127.0.0.1", ready));
  const url = `http://127.0.0.1:${http.address().port}`;
  const computer = await computerOn({ fetchImpl: localFetch(sync), host: "http://sync/sync", identity });
  if (language) await computer.mac.setProfile({ language });
  return {
    url,
    dir,
    sync,
    logs,
    computer,
    get door() { return door; },
    restartDoor() {
      door.close();
      door = doorOf();
    },
    async pairedApp(given) {
      const app = appOn(url, given);
      const said = await app.comeIn(await computer.code());
      if (said.status !== 200) throw new Error(JSON.stringify(said.body));
      return app;
    },
    async close() {
      door.close();
      http.closeAllConnections();
      await new Promise((done) => http.close(done));
      await computer.stop();
      sync.close();
      rmSync(dataDir, { recursive: true, force: true });
    }
  };
}
