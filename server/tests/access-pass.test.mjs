import { test } from "node:test";
import assert from "node:assert/strict";

import { WebSocketServer } from "ws";

import { createAccessPass } from "../access-pass.mjs";
import { createPeers } from "../peers.mjs";
import { newIdentity } from "../identity.mjs";

const env = { HIVE_ACCESS_CLIENT_ID: "id.access", HIVE_ACCESS_CLIENT_SECRET: "shh" };
const ownUrl = () => "https://hive-jonas.example.com";
const PASS = { "CF-Access-Client-Id": "id.access", "CF-Access-Client-Secret": "shh" };

test("a teammate's server under the same domain gets the pass", () => {
  const pass = createAccessPass({ env, ownUrl });
  assert.deepEqual(pass.headersFor("https://hive-vini.example.com/api/peer-panel"), PASS);
  assert.deepEqual(pass.headersFor("wss://hive-vini.example.com/stream?key=a"), PASS);
});

test("a server anywhere else never sees the pass", () => {
  const pass = createAccessPass({ env, ownUrl });
  assert.deepEqual(pass.headersFor("https://hive.example.com/api/invites/redeem"), {});
  assert.deepEqual(pass.headersFor("https://example.com.elsewhere.test/x"), {});
  assert.deepEqual(pass.headersFor("http://hive-vini.example.com/health"), {});
  assert.deepEqual(pass.headersFor("not a url"), {});
});

test("another host of the same company is not a teammate's server", () => {
  const pass = createAccessPass({ env, ownUrl });
  assert.deepEqual(pass.headersFor("https://desk.example.com/gateway"), {});
  assert.deepEqual(pass.headersFor("https://hivex.example.com/"), {});
  assert.deepEqual(pass.headersFor("https://hive-.example.com/"), {});
  assert.deepEqual(pass.headersFor("https://hive-vini.other.example.com/"), {});
});

test("a server whose own address has no family prefix sends the pass nowhere", () => {
  const pass = createAccessPass({ env, ownUrl: () => "https://hive.example.org" });
  assert.deepEqual(pass.headersFor("https://hive-vini.example.com"), {});
  assert.deepEqual(pass.headersFor("https://other.example.com"), {});
});

test("without the token or its own address the server sends nothing extra", () => {
  assert.deepEqual(createAccessPass({ env: {}, ownUrl }).headersFor("https://hive-vini.example.com"), {});
  assert.deepEqual(createAccessPass({ env, ownUrl: () => "" }).headersFor("https://hive-vini.example.com"), {});
});

test("fetch through the pass keeps the caller's own headers", async () => {
  const seen = [];
  const fetchImpl = async (url, init) => { seen.push({ url, init }); return { ok: true }; };
  const through = createAccessPass({ env, ownUrl }).fetchThrough(fetchImpl);

  await through("https://hive-vini.example.com/api/say", { method: "POST", headers: { "x-hive-key": "k" } });
  await through("https://elsewhere.example.com/x", { method: "GET" });

  assert.deepEqual(seen[0].init.headers, { ...PASS, "x-hive-key": "k" });
  assert.equal(seen[0].init.method, "POST");
  assert.deepEqual(seen[1].init, { method: "GET" });
});

test("a peer's live stream carries the pass the server hands it", async () => {
  const heard = [];
  const wss = new WebSocketServer({ port: 0, host: "127.0.0.1" });
  await new Promise((done) => wss.on("listening", done));
  wss.on("connection", (_socket, request) => heard.push(request.headers["cf-access-client-id"]));

  const them = newIdentity();
  const peers = createPeers({
    identity: newIdentity(),
    read: () => JSON.stringify({ peers: [{ fingerprint: them.fingerprint, url: `http://127.0.0.1:${wss.address().port}`, name: "vini" }] }),
    write: () => {},
    streamHeaders: () => ({ "CF-Access-Client-Id": "id.access" })
  });
  peers.listen(them.fingerprint);
  for (let i = 0; i < 50 && !heard.length; i++) await new Promise((r) => setTimeout(r, 20));
  peers.stop();
  wss.close();

  assert.deepEqual(heard, ["id.access"]);
});
