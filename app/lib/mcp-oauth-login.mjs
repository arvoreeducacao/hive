import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { remoteMcpServers } from "../../server/engine/codex-app-server.mjs";
import { loadDotEnv } from "../../server/gateway/gateway.mjs";
import { DEFAULT_PORT, ensureGateway } from "../../server/gateway/mcp-gateway.mjs";
import {
  buildAuthorizeUrl,
  createOAuthGrantStore,
  discoverOAuthServer,
  exchangeAuthorizationCode,
  isSafeEndpointUrl,
  isValidServerName,
  pkcePair,
  registerOAuthClient,
  resolveRemoteHeaders,
} from "../../server/gateway/remote-oauth.mjs";

const LOGIN_PAGE_STYLE =
  "body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;background:#fafdff;color:#053b4b}main{max-width:380px;padding:24px;text-align:center}h1{margin:0 0 8px;font-size:20px}p{margin:0;color:#45717d}";

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

function callbackPage(title, detail) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Hive MCP</title><style>${LOGIN_PAGE_STYLE}</style></head><body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(detail)}</p></main></body></html>`;
}

function statesMatch(received, expected) {
  const left = Buffer.from(String(received || ""), "utf8");
  const right = Buffer.from(String(expected || ""), "utf8");
  return left.length > 0 && left.length === right.length && timingSafeEqual(left, right);
}

function nonAuthHeaders(headers) {
  const out = {};
  for (const [name, value] of Object.entries(headers || {})) {
    if (name.toLowerCase() === "authorization") continue;
    out[name] = value;
  }
  return out;
}

export async function runRemoteMcpOAuthLogin({
  serverName,
  hub,
  stateDir,
  job,
  gatewayPort = Number(process.env.HIVE_MCP_GATEWAY_PORT || DEFAULT_PORT),
  openUrl,
  ask = fetch,
  ensureGatewayImpl = ensureGateway,
  waitMs = 300000,
}) {
  let callback = null;
  let timer = null;
  try {
    if (!isValidServerName(serverName)) {
      throw new Error(`invalid MCP server name: ${String(serverName || "")}`);
    }
    const mcpPath = join(hub, ".mcp.json");
    const mcpJson = existsSync(mcpPath) ? readFileSync(mcpPath, "utf8") : "";
    const spec = remoteMcpServers(mcpJson, gatewayPort).find((entry) => entry.name === serverName);
    if (!spec) {
      throw new Error(`server ${serverName} is not a remote HTTP server in .mcp.json`);
    }
    if (!isSafeEndpointUrl(spec.url)) {
      throw new Error(`server ${serverName} has an invalid or unsafe URL`);
    }

    const env = loadDotEnv(join(hub, ".env"), { ...process.env }, { override: true });
    const headers = nonAuthHeaders(resolveRemoteHeaders(spec.headers, env));

    callback = createServer();
    await new Promise((resolve, reject) => {
      callback.once("error", reject);
      callback.listen(0, "127.0.0.1", () => {
        callback.removeListener("error", reject);
        resolve();
      });
    });

    const address = callback.address();
    const redirectUri = `http://127.0.0.1:${address.port}/callback`;

    const discovery = await discoverOAuthServer(spec.url, { headers, ask });
    const { clientId, clientSecret } = await registerOAuthClient({
      registrationEndpoint: discovery.registrationEndpoint,
      redirectUri,
      scope: discovery.scope,
      ask,
    });

    const { verifier, challenge } = pkcePair();
    const state = randomBytes(24).toString("base64url");
    const authorizeUrl = buildAuthorizeUrl({
      authorizationEndpoint: discovery.authorizationEndpoint,
      clientId,
      redirectUri,
      challenge,
      state,
      scope: discovery.scope,
      resource: discovery.resource,
    });

    let settled = false;
    let resolveCode;
    let rejectCode;
    const codePromise = new Promise((resolve, reject) => {
      resolveCode = resolve;
      rejectCode = reject;
    });

    function parseCallback(rawUrl) {
      let parsed;
      try {
        parsed = new URL(String(rawUrl || "").trim(), redirectUri);
      } catch {
        throw new Error("invalid callback URL");
      }
      const receivedState = parsed.searchParams.get("state") || "";
      if (!statesMatch(receivedState, state)) {
        throw new Error("OAuth state mismatch");
      }
      const oauthError = parsed.searchParams.get("error");
      if (oauthError) {
        return { error: `OAuth sign-in refused: ${parsed.searchParams.get("error_description") || oauthError}` };
      }
      const code = parsed.searchParams.get("code") || "";
      if (!code) {
        throw new Error("OAuth callback had no authorization code");
      }
      return { code };
    }

    function settleOutcome(outcome) {
      if (settled) return;
      settled = true;
      if (outcome.error) {
        rejectCode(new Error(outcome.error));
        return;
      }
      resolveCode(outcome.code);
    }

    function completeFromCallbackUrl(rawUrl) {
      const outcome = parseCallback(rawUrl);
      settleOutcome(outcome);
      if (outcome.error) throw new Error(outcome.error);
    }

    callback.on("request", (req, res) => {
      const reqUrl = new URL(req.url || "/", redirectUri);
      if (reqUrl.pathname !== "/callback") {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8", connection: "close" });
        res.end("Not found");
        return;
      }
      try {
        const outcome = parseCallback(req.url || "/");
        if (outcome.error) {
          const html = callbackPage("Sign-in was not completed", outcome.error);
          res.writeHead(400, { "content-type": "text/html; charset=utf-8", connection: "close" });
          res.end(html, () => settleOutcome(outcome));
          return;
        }
        const html = callbackPage(
          `Signed in to ${serverName}`,
          "You can close this tab and return to the Hive.",
        );
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", connection: "close" });
        res.end(html, () => settleOutcome(outcome));
      } catch (error) {
        const html = callbackPage(
          "Sign-in was not completed",
          String(error?.message || error),
        );
        res.writeHead(400, { "content-type": "text/html; charset=utf-8", connection: "close" });
        res.end(html);
      }
    });

    job.completeRedirect = async (raw) => completeFromCallbackUrl(raw);
    job.url = authorizeUrl;
    if (typeof openUrl === "function") {
      Promise.resolve(openUrl(authorizeUrl)).catch(() => {});
    }

    const code = await Promise.race([
      codePromise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("OAuth sign-in timed out")), waitMs);
      }),
    ]);

    const tokenGrant = await exchangeAuthorizationCode({
      tokenEndpoint: discovery.tokenEndpoint,
      clientId,
      clientSecret,
      redirectUri,
      code,
      verifier,
      resource: discovery.resource,
      scope: discovery.scope,
      ask,
    });

    const store = createOAuthGrantStore(stateDir);
    store.write(serverName, {
      server: serverName,
      url: spec.url,
      issuer: discovery.issuer,
      resource: discovery.resource,
      token_endpoint: discovery.tokenEndpoint,
      client_id: clientId,
      client_secret: clientSecret,
      access_token: tokenGrant.access_token,
      refresh_token: tokenGrant.refresh_token,
      expires_at: tokenGrant.expires_at,
      scope: tokenGrant.scope,
      needs_auth: false,
      auth_error: "",
      updated_at: Date.now(),
    });

    const gw = await ensureGatewayImpl({ hub, port: gatewayPort }).catch(() => ({ ok: false }));
    if (gw?.ok && gw.token) {
      await ask(`http://127.0.0.1:${gw.port}/reload`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${gw.token}`,
        },
        body: JSON.stringify({ remote: serverName }),
        signal: AbortSignal.timeout(5000),
      }).catch(() => {});
    }

    job.state = "done";
    job.error = "";
    return { ok: true };
  } catch (error) {
    job.state = "failed";
    job.error = String(error?.message || error).slice(0, 200);
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
    if (job && "completeRedirect" in job) delete job.completeRedirect;
    if (callback) {
      try { callback.closeAllConnections?.(); } catch {}
      try { callback.close(); } catch {}
    }
  }
}
