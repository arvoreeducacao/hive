import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { connect } from "node:net";

import { createScreen, screenPathOf, upgradeHead, viewerPath } from "../screen.mjs";

const TICKET = "a".repeat(43);
const HANDSHAKE = Buffer.from("the sample nonce").toString("base64");

function listen(server) {
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done(server.address().port)));
}

async function fakeNovnc() {
  const seen = [];
  const upgraded = new Set();
  const server = createServer((request, response) => {
    seen.push({ method: request.method, url: request.url, host: request.headers.host });
    response.writeHead(200, { "content-type": "text/html", "set-cookie": "x=1" });
    response.end("<title>noVNC</title>");
  });
  server.on("upgrade", (request, socket) => {
    seen.push({ upgrade: request.url, host: request.headers.host, handshake: request.headers["sec-websocket-key"] });
    upgraded.add(socket);
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n");
    socket.on("data", (chunk) => socket.write(`echo:${chunk}`));
  });
  const port = await listen(server);
  return { port, seen, close: () => { for (const one of upgraded) one.destroy(); server.closeAllConnections(); server.close(); } };
}

async function front(screen) {
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://door");
    screen.serve(request, response, url.pathname, url.search);
  });
  server.on("upgrade", (request, socket, head) => screen.upgrade(request, socket, head, new URL(request.url, "http://door").pathname));
  const port = await listen(server);
  return { port, close: () => { server.closeAllConnections(); server.close(); } };
}

test("a screen path carries a ticket and the rest of the address", () => {
  assert.deepEqual(screenPathOf(`/screen/${TICKET}/app/ui.js`), { ticket: TICKET, rest: "/app/ui.js" });
  assert.deepEqual(screenPathOf(`/screen/${TICKET}`), { ticket: TICKET, rest: "/" });
  assert.equal(screenPathOf("/screen/short/vnc.html"), null);
  assert.equal(screenPathOf("/api/screen"), null);
});

test("the viewer connects back through the same ticket", () => {
  const path = viewerPath(TICKET);
  assert.ok(path.startsWith(`/screen/${TICKET}/vnc.html?`));
  const asked = new URLSearchParams(path.split("?")[1]);
  assert.equal(asked.get("path"), `screen/${TICKET}/websockify`);
  assert.equal(asked.get("autoconnect"), "1");
});

test("the upgrade goes to the screen's own host", () => {
  const head = upgradeHead({ rawHeaders: ["Host", "hive-agent-x.example", "Upgrade", "websocket"] }, "/websockify");
  assert.match(head, /^GET \/websockify HTTP\/1\.1\r\n/);
  assert.match(head, /Upgrade: websocket\r\n/);
  assert.match(head, /Host: 127\.0\.0\.1\r\n\r\n$/);
  assert.doesNotMatch(head, /hive-agent-x/);
});

test("a computer with nothing on the screen port has no screen", async () => {
  const probe = createServer();
  const port = await listen(probe);
  probe.close();
  const screen = createScreen({ port });
  assert.deepEqual(await screen.open("jonas"), { error: "this computer has no screen" });
  assert.equal(screen.held, 0);
});

test("an opened ticket serves the viewer and nothing else does", async () => {
  const novnc = await fakeNovnc();
  let clock = 1000;
  const screen = createScreen({ port: novnc.port, now: () => clock, ttlMs: 5000, mint: () => TICKET });
  const door = await front(screen);
  try {
    const opened = await screen.open("jonas");
    assert.equal(opened.path, viewerPath(TICKET));
    assert.equal(opened.until, 6000);

    const page = await fetch(`http://127.0.0.1:${door.port}/screen/${TICKET}/vnc.html?a=1`);
    assert.equal(page.status, 200);
    assert.equal(await page.text(), "<title>noVNC</title>");
    assert.equal(page.headers.get("cache-control"), "no-store");
    assert.equal(page.headers.get("set-cookie"), null);
    assert.deepEqual(novnc.seen.at(-1), { method: "GET", url: "/vnc.html?a=1", host: "127.0.0.1" });

    const wrong = await fetch(`http://127.0.0.1:${door.port}/screen/${"b".repeat(43)}/vnc.html`);
    assert.equal(wrong.status, 404);
    const posted = await fetch(`http://127.0.0.1:${door.port}/screen/${TICKET}/vnc.html`, { method: "POST" });
    assert.equal(posted.status, 404);

    clock = 7000;
    const late = await fetch(`http://127.0.0.1:${door.port}/screen/${TICKET}/vnc.html`);
    assert.equal(late.status, 404);
    assert.equal(screen.held, 0);
  } finally {
    door.close();
    novnc.close();
  }
});

function rawUpgrade(port, path) {
  return new Promise((done, fail) => {
    const socket = connect({ host: "127.0.0.1", port });
    let got = "";
    socket.on("data", (chunk) => {
      got += chunk;
      if (got.includes("\r\n\r\n") && !got.includes("echo:")) socket.write("ping");
      if (got.includes("echo:ping")) { socket.destroy(); done(got); }
    });
    socket.on("close", () => done(got));
    socket.on("error", fail);
    socket.write(`GET ${path} HTTP/1.1\r\nHost: door\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${HANDSHAKE}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
  });
}

test("the websocket of a good ticket reaches the screen, any other is dropped", async () => {
  const novnc = await fakeNovnc();
  const screen = createScreen({ port: novnc.port, mint: () => TICKET });
  const door = await front(screen);
  try {
    await screen.open("jonas");
    const through = await rawUpgrade(door.port, `/screen/${TICKET}/websockify`);
    assert.match(through, /^HTTP\/1\.1 101/);
    assert.match(through, /echo:ping/);
    const seen = novnc.seen.find((one) => one.upgrade);
    assert.deepEqual(seen, { upgrade: "/websockify", host: "127.0.0.1", handshake: HANDSHAKE });

    assert.equal(await rawUpgrade(door.port, `/screen/${"c".repeat(43)}/websockify`), "");
    assert.equal(await rawUpgrade(door.port, `/screen/${TICKET}/other`), "");
  } finally {
    door.close();
    novnc.close();
  }
});

test("the websocket closes when its ticket runs out", async () => {
  const novnc = await fakeNovnc();
  const started = Date.now();
  const screen = createScreen({ port: novnc.port, ttlMs: 300, mint: () => TICKET });
  const door = await front(screen);
  try {
    await screen.open("jonas");
    const closed = await new Promise((done, fail) => {
      const socket = connect({ host: "127.0.0.1", port: door.port });
      socket.resume();
      socket.on("close", () => done(Date.now() - started));
      socket.on("error", fail);
      socket.write(`GET /screen/${TICKET}/websockify HTTP/1.1\r\nHost: door\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${HANDSHAKE}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
    });
    assert.ok(closed >= 250 && closed < 3000, `closed after ${closed} ms`);
  } finally {
    door.close();
    novnc.close();
  }
});
