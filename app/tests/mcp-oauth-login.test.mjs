import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runRemoteMcpOAuthLogin } from "../lib/mcp-oauth-login.mjs";
import { createOAuthGrantStore } from "../../server/gateway/remote-oauth.mjs";

const accessToken = randomBytes(8).toString("hex");
const refreshToken = randomBytes(8).toString("hex");
const gatewayToken = randomBytes(8).toString("hex");

function startMockOAuthProvider() {
  let baseUrl = "";
  const tokenPosts = [];
  const http = createServer(async (req, res) => {
    const url = new URL(req.url, baseUrl || "http://127.0.0.1");
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString("utf8");

    if (url.pathname === "/mcp") {
      res.writeHead(401, {
        "content-type": "application/json",
        "www-authenticate": `Bearer resource_metadata="${baseUrl}/.well-known/oauth-protected-resource/mcp", scope="drive:read offline_access"`,
      });
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }
    if (url.pathname === "/.well-known/oauth-protected-resource/mcp") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        resource: `${baseUrl}/mcp`,
        authorization_servers: [`${baseUrl}`],
        scopes_supported: ["drive:read", "offline_access"],
      }));
      return;
    }
    if (url.pathname === "/.well-known/oauth-authorization-server") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        issuer: baseUrl,
        authorization_endpoint: `${baseUrl}/oauth/authorize`,
        token_endpoint: `${baseUrl}/oauth/token`,
        registration_endpoint: `${baseUrl}/oauth/register`,
      }));
      return;
    }
    if (url.pathname === "/oauth/register" && req.method === "POST") {
      res.writeHead(201, { "content-type": "application/json" });
      res.end(JSON.stringify({ client_id: "dyn_client" }));
      return;
    }
    if (url.pathname === "/oauth/token" && req.method === "POST") {
      const form = new URLSearchParams(raw);
      tokenPosts.push(Object.fromEntries(form.entries()));
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_in: 1800,
        scope: "drive:read offline_access",
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  return {
    async start() {
      await new Promise((resolve) => http.listen(0, "127.0.0.1", resolve));
      baseUrl = `http://127.0.0.1:${http.address().port}`;
      return { baseUrl, port: http.address().port };
    },
    tokenPosts,
    async close() { await new Promise((resolve) => http.close(resolve)); },
  };
}

function startMockGatewayReload() {
  const reloadPosts = [];
  const http = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString("utf8");
    if (req.url === "/reload" && req.method === "POST") {
      reloadPosts.push({ auth: req.headers.authorization, body: JSON.parse(raw || "{}") });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  return {
    async start() {
      await new Promise((resolve) => http.listen(0, "127.0.0.1", resolve));
      return http.address().port;
    },
    reloadPosts,
    async close() { await new Promise((resolve) => http.close(resolve)); },
  };
}

test("runRemoteMcpOAuthLogin completes PKCE flow via loopback callback, saves 0600 grant and reloads gateway", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "mcp-oauth-login-"));
  const hub = join(root, "hub");
  const stateDir = join(root, "state");
  mkdirSync(hub, { recursive: true });
  mkdirSync(stateDir, { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const mock = startMockOAuthProvider();
  const { baseUrl } = await mock.start();
  t.after(() => mock.close());

  const gwMock = startMockGatewayReload();
  const gwPort = await gwMock.start();
  t.after(() => gwMock.close());

  writeFileSync(join(hub, ".mcp.json"), JSON.stringify({
    mcpServers: {
      "team-drive": { type: "http", url: `${baseUrl}/mcp` },
    },
  }));

  const job = { state: "running", url: "", error: "" };
  let openedUrl = "";
  let callbackStatus = 0;

  await runRemoteMcpOAuthLogin({
    serverName: "team-drive",
    hub,
    stateDir,
    job,
    gatewayPort: gwPort,
    ensureGatewayImpl: async () => ({ ok: true, port: gwPort, token: gatewayToken }),
    openUrl: async (authorizeUrl) => {
      openedUrl = authorizeUrl;
      const u = new URL(authorizeUrl);
      const redirectUri = u.searchParams.get("redirect_uri");
      const state = u.searchParams.get("state");
      const res = await fetch(`${redirectUri}?code=auth_code_1&state=${encodeURIComponent(state)}`);
      callbackStatus = res.status;
    },
  });

  assert.equal(callbackStatus, 200);
  assert.equal(job.state, "done");
  assert.equal(job.error, "");
  assert.ok(openedUrl.startsWith(`${baseUrl}/oauth/authorize?`));
  assert.equal(job.completeRedirect, undefined);

  const authParams = new URL(openedUrl).searchParams;
  assert.equal(authParams.get("code_challenge_method"), "S256");
  assert.equal(mock.tokenPosts.length, 1);
  assert.equal(mock.tokenPosts[0].code, "auth_code_1");
  const expectedChallenge = createHash("sha256").update(mock.tokenPosts[0].code_verifier).digest("base64url");
  assert.equal(expectedChallenge, authParams.get("code_challenge"));

  const store = createOAuthGrantStore(stateDir);
  const grant = store.read("team-drive");
  assert.equal(grant.access_token, accessToken);
  assert.equal(grant.refresh_token, refreshToken);
  assert.equal(grant.needs_auth, false);
  assert.equal(statSync(store.grantPath("team-drive")).mode & 0o777, 0o600);

  assert.deepEqual(gwMock.reloadPosts, [{ auth: `Bearer ${gatewayToken}`, body: { remote: "team-drive" } }]);
});

test("runRemoteMcpOAuthLogin rejects mismatched state and completes via job.completeRedirect", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "mcp-oauth-redirect-"));
  const hub = join(root, "hub");
  const stateDir = join(root, "state");
  mkdirSync(hub, { recursive: true });
  mkdirSync(stateDir, { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const mock = startMockOAuthProvider();
  const { baseUrl } = await mock.start();
  t.after(() => mock.close());

  const gwMock = startMockGatewayReload();
  const gwPort = await gwMock.start();
  t.after(() => gwMock.close());

  writeFileSync(join(hub, ".mcp.json"), JSON.stringify({
    mcpServers: {
      notes: { type: "http", url: `${baseUrl}/mcp` },
    },
  }));

  const job = { state: "running", url: "", error: "" };
  let mismatchError = null;

  await runRemoteMcpOAuthLogin({
    serverName: "notes",
    hub,
    stateDir,
    job,
    gatewayPort: gwPort,
    ensureGatewayImpl: async () => ({ ok: true, port: gwPort, token: gatewayToken }),
    openUrl: async (authorizeUrl) => {
      const u = new URL(authorizeUrl);
      const redirectUri = u.searchParams.get("redirect_uri");
      const state = u.searchParams.get("state");
      try {
        await job.completeRedirect(`${redirectUri}?code=bad&state=wrong-state`);
      } catch (err) {
        mismatchError = err;
      }
      await job.completeRedirect(`${redirectUri}?code=manual_code&state=${encodeURIComponent(state)}`);
    },
  });

  assert.match(mismatchError?.message || "", /state mismatch/);
  assert.equal(job.state, "done");
  assert.equal(mock.tokenPosts[0].code, "manual_code");
});

test("runRemoteMcpOAuthLogin returns HTTP 400 and fails without storing a grant when callback carries error=access_denied", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "mcp-oauth-denied-"));
  const hub = join(root, "hub");
  const stateDir = join(root, "state");
  mkdirSync(hub, { recursive: true });
  mkdirSync(stateDir, { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const mock = startMockOAuthProvider();
  const { baseUrl } = await mock.start();
  t.after(() => mock.close());

  writeFileSync(join(hub, ".mcp.json"), JSON.stringify({
    mcpServers: {
      "team-drive": { type: "http", url: `${baseUrl}/mcp` },
    },
  }));

  const job = { state: "running", url: "", error: "" };
  let callbackStatus = 0;
  let callbackBody = "";
  let openDone = Promise.resolve();

  await assert.rejects(
    runRemoteMcpOAuthLogin({
      serverName: "team-drive",
      hub,
      stateDir,
      job,
      openUrl: (authorizeUrl) => {
        openDone = (async () => {
          const u = new URL(authorizeUrl);
          const redirectUri = u.searchParams.get("redirect_uri");
          const state = u.searchParams.get("state");
          const res = await fetch(`${redirectUri}?error=access_denied&error_description=User%20denied&state=${encodeURIComponent(state)}`);
          callbackStatus = res.status;
          callbackBody = await res.text();
        })();
        return openDone;
      },
    }),
    /OAuth sign-in refused: User denied/,
  );

  await openDone;
  assert.equal(callbackStatus, 400);
  assert.match(callbackBody, /Sign-in was not completed/);
  assert.equal(job.state, "failed");
  assert.match(job.error, /OAuth sign-in refused: User denied/);
  assert.equal(createOAuthGrantStore(stateDir).read("team-drive"), null);
});
