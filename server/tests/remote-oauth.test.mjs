import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { ListToolsRequestSchema, CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";

import { createGateway } from "../gateway/gateway.mjs";
import {
  OAuthRefused,
  OAuthSignedOut,
  createOAuthGrantStore,
  discoverOAuthServer,
  isOAuthCandidate,
  isSafeEndpointUrl,
  pkcePair,
  resolveRemoteHeaders,
} from "../gateway/remote-oauth.mjs";

function startMockOAuthMcpServer() {
  let validToken = "tok-initial";
  let refreshSecret = "ref-1";
  let refreshCount = 0;
  let revokeRefresh = false;
  let customHeaderSeen = "";
  const registered = [];

  function buildMcp() {
    const server = new Server({ name: "mock-remote", version: "1.0.0" }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [{ name: "ping", description: "returns current token", inputSchema: { type: "object", properties: { msg: { type: "string" } } } }],
    }));
    server.setRequestHandler(CallToolRequestSchema, async (request) => ({
      content: [{ type: "text", text: `${request.params.arguments?.msg || ""}:${validToken}:${customHeaderSeen}` }],
    }));
    return server;
  }

  let baseUrl = "";
  const http = createServer(async (req, res) => {
    const url = new URL(req.url, baseUrl || "http://127.0.0.1");
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString("utf8");

    if (url.pathname === "/.well-known/oauth-protected-resource/mcp") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        resource: `${baseUrl}/mcp`,
        authorization_servers: [`${baseUrl}/auth`],
        scopes_supported: ["drive:read", "offline_access"],
      }));
      return;
    }
    if (url.pathname === "/.well-known/oauth-authorization-server/auth") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        issuer: `${baseUrl}/auth`,
        authorization_endpoint: `${baseUrl}/oauth/authorize`,
        token_endpoint: `${baseUrl}/oauth/token`,
        registration_endpoint: `${baseUrl}/oauth/register`,
      }));
      return;
    }
    if (url.pathname === "/oauth/register" && req.method === "POST") {
      const body = JSON.parse(raw || "{}");
      registered.push(body);
      res.writeHead(201, { "content-type": "application/json" });
      res.end(JSON.stringify({ client_id: "client_1" }));
      return;
    }
    if (url.pathname === "/oauth/token" && req.method === "POST") {
      const form = new URLSearchParams(raw);
      if (form.get("grant_type") === "refresh_token") {
        if (revokeRefresh || form.get("refresh_token") !== refreshSecret) {
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "invalid_grant" }));
          return;
        }
        refreshCount += 1;
        validToken = `tok-ref-${refreshCount}`;
        if (refreshCount === 1) refreshSecret = "ref-2";
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          access_token: validToken,
          refresh_token: refreshCount === 1 ? refreshSecret : undefined,
          expires_in: 3600,
          scope: "drive:read offline_access",
        }));
        return;
      }
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "unsupported_grant_type" }));
      return;
    }
    if (url.pathname === "/mcp") {
      if (req.headers.authorization !== `Bearer ${validToken}`) {
        res.writeHead(401, {
          "content-type": "application/json",
          "www-authenticate": `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource/mcp", scope="drive:read offline_access"`,
        });
        res.end(JSON.stringify({ error: "unauthorized" }));
        return;
      }
      customHeaderSeen = String(req.headers["x-custom"] || "");
      const body = raw ? JSON.parse(raw) : undefined;
      const mcp = buildMcp();
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on("close", () => {
        transport.close().catch(() => {});
        mcp.close().catch(() => {});
      });
      await mcp.connect(transport);
      await transport.handleRequest(req, res, body);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  return {
    async start() {
      await new Promise((resolve) => http.listen(0, "127.0.0.1", resolve));
      baseUrl = `http://127.0.0.1:${http.address().port}`;
      return baseUrl;
    },
    setToken(next) { validToken = next; },
    setRevokeRefresh(next) { revokeRefresh = next; },
    get refreshCount() { return refreshCount; },
    registered,
    async close() { await new Promise((resolve) => http.close(resolve)); },
  };
}

async function rpc(url, token, message) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(message),
  });
  const body = await res.text();
  if (!res.ok) return { status: res.status, body };
  const dataLine = body.split("\n").find((line) => line.startsWith("data:"));
  return { status: res.status, payload: JSON.parse(dataLine ? dataLine.slice(5).trim() : body) };
}

test("isSafeEndpointUrl enforces https externally and http only on loopback", () => {
  assert.equal(isSafeEndpointUrl("https://drive.example.com/gateway/drive/mcp"), true);
  assert.equal(isSafeEndpointUrl("http://127.0.0.1:4671/mcp"), true);
  assert.equal(isSafeEndpointUrl("http://localhost:3000/callback"), true);
  assert.equal(isSafeEndpointUrl("http://[::1]:8080/mcp"), true);
  assert.equal(isSafeEndpointUrl("http://example.com/mcp"), false);
  assert.equal(isSafeEndpointUrl("https://169.254.169.254/latest"), false);
  assert.equal(isSafeEndpointUrl("https://metadata.google.internal/computeMetadata"), false);
  assert.equal(isSafeEndpointUrl("file:///etc/passwd"), false);
  assert.equal(isSafeEndpointUrl("not-a-url"), false);
});

test("isSafeEndpointUrl rejects private, loopback, link-local, CGNAT and ULA hosts over https", () => {
  const blocked = [
    "https://10.0.0.5/oauth/token",
    "https://127.0.0.1/oauth/token",
    "https://127.8.8.8/oauth/token",
    "https://localhost/oauth/token",
    "https://0.0.0.0/oauth/token",
    "https://172.16.0.1/oauth/token",
    "https://172.31.255.1/oauth/token",
    "https://192.168.1.10/oauth/token",
    "https://100.64.0.1/oauth/token",
    "https://198.18.0.1/oauth/token",
    "https://2130706433/oauth/token",
    "https://[::1]/oauth/token",
    "https://[::]/oauth/token",
    "https://[fe80::1]/oauth/token",
    "https://[fd12:3456::1]/oauth/token",
    "https://[fc00::1]/oauth/token",
    "https://[ff02::1]/oauth/token",
    "https://[::ffff:127.0.0.1]/oauth/token",
    "https://[::ffff:10.1.2.3]/oauth/token",
    "https://[::ffff:169.254.169.254]/oauth/token",
    "https://[64:ff9b::7f00:1]/oauth/token",
    "https://service.internal/oauth/token",
    "https://printer.local/oauth/token",
    "https://app.localhost/oauth/token",
  ];
  for (const url of blocked) assert.equal(isSafeEndpointUrl(url), false, url);
  const allowed = [
    "https://8.8.8.8/oauth/token",
    "https://172.32.0.1/oauth/token",
    "https://100.63.0.1/oauth/token",
    "https://[2606:4700::1111]/oauth/token",
    "https://[::ffff:8.8.8.8]/oauth/token",
    "https://mcp.linear.app/mcp",
  ];
  for (const url of allowed) assert.equal(isSafeEndpointUrl(url), true, url);
});

test("discoverOAuthServer refuses metadata that points the endpoints at internal hosts", async () => {
  const mcpUrl = "https://mcp.example.com/mcp";
  const ask = async (url) => {
    if (String(url).includes("oauth-authorization-server")) {
      return new Response(JSON.stringify({
        authorization_endpoint: "https://10.0.0.8/authorize",
        token_endpoint: "https://10.0.0.8/token",
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("{}", { status: 401 });
  };
  await assert.rejects(discoverOAuthServer(mcpUrl, { ask }), OAuthRefused);
});

test("resolveRemoteHeaders and isOAuthCandidate distinguish static auth from OAuth servers", () => {
  const teamDrive = {
    url: "https://drive.example.com/gateway/drive/mcp",
    headers: {
      "CF-Access-Client-Id": "${TEAM_DRIVE_ACCESS_CLIENT_ID:-}",
      "CF-Access-Client-Secret": "${TEAM_DRIVE_ACCESS_CLIENT_SECRET:-}",
    },
  };
  assert.deepEqual(resolveRemoteHeaders(teamDrive.headers, {}), {});
  assert.equal(isOAuthCandidate(teamDrive, {}), true);
  assert.equal(isOAuthCandidate({ url: "https://notes.example.com/api/mcp", headers: { Authorization: "Bearer ${AVEIA_MCP_TOKEN}" } }, { AVEIA_MCP_TOKEN: "secret" }), false);
  assert.equal(isOAuthCandidate({ url: "https://notes.example.com/api/mcp", headers: { Authorization: "Bearer ${AVEIA_MCP_TOKEN}" } }, {}), false);
  assert.equal(isOAuthCandidate({ url: "https://mcp.linear.app/mcp" }, {}), true);
  assert.equal(isOAuthCandidate({ url: "http://evil.example.com/mcp" }, {}), false);
});

test("pkcePair generates valid S256 verifier and challenge", () => {
  const { verifier, challenge } = pkcePair();
  const expected = createHash("sha256").update(verifier).digest("base64url");
  assert.equal(challenge, expected);
});

test("discoverOAuthServer reads WWW-Authenticate, protected resource and authorization metadata", async (t) => {
  const mock = startMockOAuthMcpServer();
  const baseUrl = await mock.start();
  t.after(() => mock.close());

  const info = await discoverOAuthServer(`${baseUrl}/mcp`);
  assert.deepEqual(info, {
    issuer: `${baseUrl}/auth`,
    resource: `${baseUrl}/mcp`,
    scope: "drive:read offline_access",
    authorizationEndpoint: `${baseUrl}/oauth/authorize`,
    tokenEndpoint: `${baseUrl}/oauth/token`,
    registrationEndpoint: `${baseUrl}/oauth/register`,
  });

  await assert.rejects(discoverOAuthServer("http://example.com/mcp"), OAuthRefused);
});

test("createOAuthGrantStore enforces 0600 permissions, URL binding and single-flight refresh", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "oauth-store-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const mock = startMockOAuthMcpServer();
  const baseUrl = await mock.start();
  t.after(() => mock.close());

  const store = createOAuthGrantStore(dir);
  const mcpUrl = `${baseUrl}/mcp`;
  store.write("team-drive", {
    server: "team-drive",
    url: mcpUrl,
    token_endpoint: `${baseUrl}/oauth/token`,
    client_id: "client_1",
    access_token: "expired-tok",
    refresh_token: "ref-1",
    expires_at: Date.now() - 1000,
    needs_auth: false,
  });

  const mode = statSync(store.grantPath("team-drive")).mode & 0o777;
  assert.equal(mode, 0o600);
  assert.equal(store.hasUsableGrant("team-drive", mcpUrl), true);
  assert.equal(store.hasUsableGrant("team-drive", "https://other.example.com/mcp"), false);
  assert.throws(() => store.grantPath("../evil"), /invalid MCP server name/);

  const [a, b] = await Promise.all([
    store.freshToken("team-drive", mcpUrl),
    store.freshToken("team-drive", mcpUrl),
  ]);
  assert.equal(a, "tok-ref-1");
  assert.equal(b, "tok-ref-1");
  assert.equal(mock.refreshCount, 1);

  const forced = await store.freshToken("team-drive", mcpUrl, { forceRefresh: true });
  assert.equal(forced, "tok-ref-2");
  assert.equal(store.read("team-drive").refresh_token, "ref-2");

  mock.setRevokeRefresh(true);
  await assert.rejects(store.freshToken("team-drive", mcpUrl, { forceRefresh: true }), OAuthSignedOut);
  assert.equal(store.grantNeedsAuth("team-drive", mcpUrl), true);
  assert.equal(store.hasUsableGrant("team-drive", mcpUrl), false);
});

test("gateway proxies /mcp/remote/:name, refreshes expired tokens on 401 and stays out of /mcp/hub", async (t) => {
  const hub = mkdtempSync(join(tmpdir(), "gw-remote-hub-"));
  const stateDir = mkdtempSync(join(tmpdir(), "gw-remote-state-"));
  t.after(() => {
    rmSync(hub, { recursive: true, force: true });
    rmSync(stateDir, { recursive: true, force: true });
  });

  const mock = startMockOAuthMcpServer();
  const baseUrl = await mock.start();
  t.after(() => mock.close());

  mkdirSync(join(hub, ".mcp-servers"), { recursive: true });
  writeFileSync(join(hub, ".mcp-servers", "servers.json"), JSON.stringify({ servers: {} }));
  writeFileSync(join(hub, "hive.json"), JSON.stringify({ mcps: {} }));
  writeFileSync(join(hub, ".mcp.json"), JSON.stringify({
    mcpServers: {
      drive: {
        type: "http",
        url: `${baseUrl}/mcp`,
        headers: { "X-Custom": "${CUSTOM_HEADER:-ok}" },
      },
    },
  }));

  const store = createOAuthGrantStore(stateDir);
  store.write("drive", {
    server: "drive",
    url: `${baseUrl}/mcp`,
    token_endpoint: `${baseUrl}/oauth/token`,
    client_id: "client_1",
    access_token: "tok-initial",
    refresh_token: "ref-1",
    expires_at: Date.now() + 3600_000,
    needs_auth: false,
  });

  const gw = createGateway({
    hub,
    stateDir,
    token: "gw-secret",
    manifestDir: join(hub, ".manifest"),
    log: () => {},
  });
  const address = await gw.listen(0);
  t.after(() => gw.close());
  const gwBase = `http://127.0.0.1:${address.port}`;

  const health = await fetch(`${gwBase}/health`).then((r) => r.json());
  assert.equal(health.remoteOauth, true);

  const hubList = await rpc(`${gwBase}/mcp/hub`, "gw-secret", {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "mcp_list", arguments: {} },
  });
  assert.equal(hubList.status, 200);
  assert.equal(hubList.payload.result.content[0].text.includes("drive"), false);

  const missingBearer = await rpc(`${gwBase}/mcp/remote/drive`, "", { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });
  assert.equal(missingBearer.status, 401);

  const missingServer = await rpc(`${gwBase}/mcp/remote/unknown`, "gw-secret", { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });
  assert.equal(missingServer.status, 404);

  const listed = await rpc(`${gwBase}/mcp/remote/drive`, "gw-secret", { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.payload.result.tools.map((tool) => tool.name), ["ping"]);

  const called = await rpc(`${gwBase}/mcp/remote/drive`, "gw-secret", {
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "ping", arguments: { msg: "hi" } },
  });
  assert.equal(called.payload.result.content[0].text, "hi:tok-initial:ok");

  mock.setToken("server-rotated-require-refresh");
  const calledAfter401 = await rpc(`${gwBase}/mcp/remote/drive`, "gw-secret", {
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "ping", arguments: { msg: "again" } },
  });
  assert.equal(calledAfter401.payload.result.content[0].text, "again:tok-ref-1:ok");
  assert.equal(mock.refreshCount, 1);

  const reloaded = await fetch(`${gwBase}/reload`, {
    method: "POST",
    headers: { authorization: "Bearer gw-secret", "content-type": "application/json" },
    body: JSON.stringify({ remote: "drive" }),
  });
  assert.equal(reloaded.status, 200);

  store.markNeedsAuth("drive", "revoked");
  const unauthed = await rpc(`${gwBase}/mcp/remote/drive`, "gw-secret", { jsonrpc: "2.0", id: 5, method: "tools/list", params: {} });
  assert.equal(unauthed.status, 401);
});
