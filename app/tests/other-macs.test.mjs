import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocketServer } from "ws";
import { addressIn, codeIn, createOtherMacs } from "../lib/other-macs.mjs";
import { createPhoneBridge } from "../lib/phone-bridge.mjs";
import { createScreenHost } from "../lib/screen-host.mjs";
import { newIdentity } from "../../server/identity.mjs";
import { refusalHead } from "../../server/server.mjs";
import { createSyncBroker } from "../../server/sync/broker.mjs";
import { rawOfSsh } from "../../server/sync/crypto.mjs";
import { Device } from "../../server/sync/device.mjs";
import { isSyncPath, serveSync } from "../../server/sync/mount.mjs";

const waitFor = async (check, what, ms = 10000) => {
  const started = Date.now();
  while (!(await check())) {
    if (Date.now() - started > ms) throw new Error(`waited too long for ${what}`);
    await new Promise((done) => setTimeout(done, 20));
  }
};

const listen = (server, ...at) => new Promise((ready) => server.listen(...at, ready));

const PICTURE = randomBytes(3 << 20);

async function stage(t, { on = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), "hm-"));
  const pod = newIdentity("pod");
  const mini = newIdentity("mini");
  const sync = createSyncBroker({
    dataDir: join(root, "broker"), audience: pod.fingerprint, owner: "ana",
    trusted: (fingerprint) => (fingerprint === mini.fingerprint ? { signer: rawOfSsh(mini.publicSsh), name: "mini", kind: "mac" } : null)
  });
  const door = createServer((request, response) => {
    const url = new URL(request.url, "http://sync");
    if (isSyncPath(url.pathname)) return serveSync(sync, request, response, url);
    response.writeHead(404).end();
  });
  const sockets = new WebSocketServer({ noServer: true });
  const relayed = [];
  door.on("upgrade", async (request, socket, head) => {
    const url = new URL(request.url, "http://sync");
    const ticket = await sync.admitLink({ query: url.search.slice(1), headers: request.headers });
    if (!ticket.ok) return void socket.end(refusalHead(ticket));
    sockets.handleUpgrade(request, socket, head, (live) => {
      live.on("message", (data) => relayed.push(Buffer.from(data)));
      sync.joinLink(live, ticket);
    });
  });
  await listen(door, 0, "127.0.0.1");
  const url = `http://127.0.0.1:${door.address().port}`;

  const app = createServer((request, response) => {
    if (request.url === "/picture") return void response.writeHead(200).end(PICTURE);
    const pieces = [];
    request.on("data", (piece) => pieces.push(piece));
    request.on("end", () => response.writeHead(200).end(`mini heard ${request.method} ${request.url} ${Buffer.concat(pieces).length}`));
  });
  const appSocket = join(root, "mini.sock");
  await listen(app, appSocket);

  const it = { root, url, sync, relayed, on, macs: null };
  const home = join(root, "mini-home");
  for (const dir of ["events", "sock", "shots"]) mkdirSync(join(home, dir), { recursive: true });
  it.host = createScreenHost({ socketPath: () => appSocket, allowed: async () => it.on });
  it.bridge = createPhoneBridge({
    screens: it.host, home, identity: mini, door: async () => ({ url, audience: pod.fingerprint }), enabled: async () => true,
    seats: async () => [], machineName: () => "mini"
  });
  await it.bridge.tick();
  it.code = async () => (await it.bridge.openCode({ kind: "screen", ttlMs: 60000 })).code;
  it.asking = async () => (await it.bridge.devices()).devices.find((one) => one.kind === "screen");
  it.laptop = (dir = "laptop") => createOtherMacs({ home: join(root, dir), machineName: () => "laptop" });
  it.macs = it.laptop();
  t.after(async () => {
    it.macs.stop();
    it.bridge.stop();
    sync.close();
    door.closeAllConnections();
    door.close();
    app.closeAllConnections();
    app.close();
    rmSync(root, { recursive: true, force: true });
  });
  return it;
}

const ask = (socketPath, path, body = null) => new Promise((done, fail) => {
  const request = httpRequest({ socketPath, path, method: body ? "POST" : "GET", agent: false }, (response) => {
    const pieces = [];
    response.on("data", (piece) => pieces.push(piece));
    response.on("end", () => done(Buffer.concat(pieces)));
  });
  request.on("error", fail);
  request.end(body || undefined);
});

async function letIn(it, mac) {
  await waitFor(() => it.macs.list()[0]?.state === "waiting", "the laptop to be asked who it is");
  const asking = await it.asking();
  assert.equal(asking.waiting, true);
  assert.equal(asking.check, it.macs.list()[0].check, "both screens have to show the same code");
  assert.deepEqual(await it.bridge.allow(asking.fingerprint, asking.check), { allowed: true });
  it.macs.again(mac.id);
  await waitFor(() => it.macs.list()[0].state === "up", "the link");
}

test("the link, the bare address and the typed code are all read", () => {
  assert.deepEqual(addressIn("https://hive.example.com/#code=ab12cd34"), { address: "https://hive.example.com", code: "AB12CD34" });
  assert.deepEqual(addressIn("look: https://hive.example.com/x?code=AB12-CD34 bye"), { address: "https://hive.example.com", code: "AB12CD34" });
  assert.deepEqual(addressIn("Hive.Example.com"), { address: "https://hive.example.com", code: "" });
  assert.deepEqual(addressIn("not an address"), { address: "", code: "" });
  assert.equal(codeIn(" ab12-cd34 "), "AB12CD34");
});

test("a laptop opens the whole hive of the mini only after the mini allows it, and the server in the middle reads nothing", async (t) => {
  const it = await stage(t);
  const said = await it.macs.pair({ address: `${it.url}/#code=${await it.code()}` });
  assert.equal(said.error, undefined);
  assert.equal(said.mac.name, "mini");
  await letIn(it, said.mac);

  assert.equal((await it.asking()).online, true, "the mini does not show that the laptop is in");

  const { socket } = it.macs.list()[0];
  assert.equal(String(await ask(socket, "/the-roses")), "mini heard GET /the-roses 0");
  assert.equal(String(await ask(socket, "/send", PICTURE)), `mini heard POST /send ${PICTURE.length}`);
  const many = await Promise.all(Array.from({ length: 6 }, () => ask(socket, "/picture")));
  for (const one of many) assert.ok(one.equals(PICTURE), "a picture came back different");
  const middle = Buffer.concat(it.relayed);
  assert.equal(middle.includes("the-roses"), false, "the server saw an address of the hive");
  assert.equal(middle.includes(PICTURE.subarray(0, 24)), false, "the server saw a picture");
});

test("removing the laptop on the mini cuts what is open, and it does not come back", async (t) => {
  const it = await stage(t);
  const { mac } = await it.macs.pair({ address: it.url, code: await it.code() });
  await letIn(it, mac);
  assert.equal(it.host.open.length, 1);
  const asking = await it.asking();
  await it.bridge.revoke(asking.fingerprint);
  await waitFor(() => it.macs.list()[0].state === "gone", "the laptop to learn it was removed");
  assert.equal(it.host.open.length, 0);
  await assert.rejects(ask(it.macs.list()[0].socket, "/"));
});

test("a mini that stopped taking other computers says so, and nothing opens", async (t) => {
  const it = await stage(t);
  const { mac } = await it.macs.pair({ address: it.url, code: await it.code() });
  await letIn(it, mac);
  it.on = false;
  it.host.stop();
  await waitFor(() => it.macs.list()[0].state === "off", "the laptop to hear that the switch is off");
  assert.equal(it.host.open.length, 0);
});

test("the laptop keeps the mini after it restarts, in files only the person reads, and forgets it when asked", async (t) => {
  const it = await stage(t);
  const { mac } = await it.macs.pair({ address: it.url, code: await it.code() });
  await letIn(it, mac);
  it.macs.stop();
  it.macs = it.laptop();
  await it.macs.start();
  await waitFor(() => it.macs.list()[0]?.state === "up", "the link after the restart");
  assert.equal(it.macs.list()[0].id, mac.id);
  assert.deepEqual(it.macs.forget(mac.id), { forgotten: true });
  assert.deepEqual(it.macs.list(), []);
  assert.equal(existsSync(join(it.root, "laptop", "macs", mac.id)), false);
});

test("what does not connect says why", async (t) => {
  const it = await stage(t);
  assert.equal((await it.macs.pair({ address: "somewhere" })).reason, "address");
  assert.equal((await it.macs.pair({ address: "http://hive.example.com/#code=AB12CD34" })).reason, "address", "a server without https is refused");
  assert.equal((await it.macs.pair({ address: it.url })).reason, "no-code");
  assert.equal((await it.macs.pair({ address: it.url, code: "ZZZZZZZZ" })).reason, "wrong-code");
  const phoneCode = (await it.bridge.openCode()).code;
  assert.equal((await it.macs.pair({ address: it.url, code: phoneCode })).reason, "not-a-computer");
  assert.equal((await it.macs.pair({ address: "http://127.0.0.1:1/#code=AB12CD34" })).reason, "network");
  assert.deepEqual(it.macs.list(), []);
});

test("the key of the laptop opens nothing else on the server", async (t) => {
  const it = await stage(t);
  const { mac } = await it.macs.pair({ address: it.url, code: await it.code() });
  const kept = join(it.root, "laptop", "macs", mac.id);
  assert.ok(JSON.parse(readFileSync(join(kept, "mac.json"), "utf8")).signer);
  const { fileStore } = await import("../../server/sync/store.mjs");
  const laptop = await Device.restore({ name: "laptop", store: fileStore(kept) });
  await assert.rejects(laptop.call("GET", "/roster"), /only opens the screen/);
  await assert.rejects(laptop.call("POST", "/pair/open", { kind: "screen" }), /only opens the screen/);
});
