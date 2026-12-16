import { createHash, randomBytes } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { renameOverSync } from "../engine/rename-over.mjs";

export const OAUTH_DIR_NAME = "mcp-oauth";
export const OAUTH_FRESH_MARGIN_MS = 60_000;
export const SAFE_SERVER_NAME = /^[A-Za-z0-9_.-]+$/;

const ENV_MARK = /\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-(.*?))?\}/g;
const HAS_ENV_MARK = /\$\{[A-Za-z_][A-Za-z0-9_]*(?::-.*?)?\}/;
const BLOCKED_HOSTS = new Set(["169.254.169.254", "metadata.google.internal"]);
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export class OAuthSignedOut extends Error {}
export class OAuthRefused extends Error {}

export function isValidServerName(name) {
  return typeof name === "string" && SAFE_SERVER_NAME.test(name) && name !== "." && name !== "..";
}

const INTERNAL_HOST_SUFFIXES = [".localhost", ".internal", ".local", ".localdomain"];

function isPrivateIPv4Octets([a, b, c]) {
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && c === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  return false;
}

function expandIPv6(host) {
  const [head, tail = ""] = host.split("::");
  const toGroups = (part) => (part ? part.split(":") : []);
  let groups = toGroups(head);
  if (host.includes("::")) {
    const rest = toGroups(tail);
    groups = [...groups, ...Array(Math.max(0, 8 - groups.length - rest.length)).fill("0"), ...rest];
  }
  const last = groups[groups.length - 1];
  if (last && last.includes(".")) {
    const [a, b, c, d] = last.split(".").map(Number);
    groups.splice(-1, 1, ((a << 8) | b).toString(16), ((c << 8) | d).toString(16));
  }
  return groups.map((group) => parseInt(group || "0", 16));
}

function isPrivateIPv6(host) {
  const groups = expandIPv6(host);
  if (groups.length !== 8 || groups.some((group) => Number.isNaN(group))) return true;
  const embedded = () => [groups[6] >> 8, groups[6] & 255, groups[7] >> 8, groups[7] & 255];
  if (groups.slice(0, 5).every((group) => group === 0) && (groups[5] === 0xffff || groups[5] === 0)) {
    return isPrivateIPv4Octets(embedded());
  }
  if (groups[0] === 0x64 && groups[1] === 0xff9b && groups.slice(2, 6).every((group) => group === 0)) {
    return isPrivateIPv4Octets(embedded());
  }
  if ((groups[0] & 0xfe00) === 0xfc00) return true;
  if ((groups[0] & 0xffc0) === 0xfe80 || (groups[0] & 0xffc0) === 0xfec0) return true;
  if ((groups[0] & 0xff00) === 0xff00) return true;
  return false;
}

export function isPrivateHost(rawHost) {
  const host = String(rawHost || "").toLowerCase().replace(/\.+$/, "").replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (BLOCKED_HOSTS.has(host) || host === "localhost") return true;
  if (INTERNAL_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  if (isIPv4(host)) return isPrivateIPv4Octets(host.split(".").map(Number));
  if (isIPv6(host)) return isPrivateIPv6(host);
  return false;
}

export function isSafeEndpointUrl(raw) {
  let url;
  try {
    url = new URL(String(raw || "").trim());
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase().replace(/\.+$/, "");
  if (url.protocol === "https:") return !isPrivateHost(host);
  if (url.protocol === "http:") return LOOPBACK_HOSTS.has(host);
  return false;
}

export function resolveRemoteHeaders(headers, env = process.env) {
  const out = {};
  for (const [name, raw] of Object.entries(headers || {})) {
    const text = String(raw ?? "");
    const value = text.replace(ENV_MARK, (_, key, fallback = "") => env[key] || fallback);
    if (HAS_ENV_MARK.test(text) && !value) continue;
    out[name] = value;
  }
  return out;
}

export function isOAuthCandidate(server, env = process.env) {
  if (!isSafeEndpointUrl(server?.url)) return false;
  const headers = resolveRemoteHeaders(server?.headers, env);
  return !Object.entries(headers).some(
    ([name, value]) => name.toLowerCase() === "authorization" && String(value || "").trim() !== "",
  );
}

export function pkcePair(random = randomBytes) {
  const verifier = random(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

export function parseWwwAuthenticate(header) {
  const text = String(header || "");
  if (!/^Bearer\b/i.test(text.trim())) return { resourceMetadata: "", scope: "" };
  const params = {};
  const re = /([A-Za-z_][A-Za-z0-9_-]*)\s*=\s*(?:"([^"]*)"|([^\s,]+))/g;
  let match;
  while ((match = re.exec(text)) !== null) {
    params[match[1].toLowerCase()] = match[2] ?? match[3] ?? "";
  }
  return {
    resourceMetadata: String(params.resource_metadata || "").trim(),
    scope: String(params.scope || "").trim(),
  };
}

async function readJsonSafe(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

function uniqueSafeUrls(candidates) {
  const seen = new Set();
  const out = [];
  for (const candidate of candidates) {
    const clean = String(candidate || "").trim();
    if (!clean || seen.has(clean) || !isSafeEndpointUrl(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function nonAuthHeaders(headers) {
  const out = {};
  for (const [name, value] of Object.entries(headers || {})) {
    if (name.toLowerCase() === "authorization") continue;
    out[name] = value;
  }
  return out;
}

async function fetchJsonCandidate(url, { headers = {}, ask = fetch, timeoutMs = 15000 } = {}) {
  try {
    const response = await ask(url, {
      method: "GET",
      headers: { Accept: "application/json", ...headers },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;
    const data = await readJsonSafe(response);
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

export async function discoverOAuthServer(mcpUrl, { headers = {}, ask = fetch, timeoutMs = 15000 } = {}) {
  if (!isSafeEndpointUrl(mcpUrl)) {
    throw new OAuthRefused("invalid or unsafe MCP server URL");
  }
  const cleanHeaders = nonAuthHeaders(headers);
  let wwwAuth = { resourceMetadata: "", scope: "" };
  try {
    const probe = await ask(mcpUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...cleanHeaders,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "Hive", version: "1.0.0" },
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const rawHeader = probe?.headers?.get?.("www-authenticate") || "";
    if (rawHeader) wwwAuth = parseWwwAuthenticate(rawHeader);
  } catch {}

  const target = new URL(mcpUrl);
  const targetPath = target.pathname === "/" ? "" : target.pathname.replace(/\/+$/, "");
  const prmCandidates = uniqueSafeUrls([
    wwwAuth.resourceMetadata,
    `${target.origin}/.well-known/oauth-protected-resource${targetPath}`,
    `${target.origin}/.well-known/oauth-protected-resource`,
  ]);

  let prm = null;
  for (const candidate of prmCandidates) {
    const sameOrigin = new URL(candidate).origin === target.origin;
    const found = await fetchJsonCandidate(candidate, {
      headers: sameOrigin ? cleanHeaders : {},
      ask,
      timeoutMs,
    });
    if (found && (Array.isArray(found.authorization_servers) || found.resource)) {
      prm = found;
      break;
    }
  }

  const issuer = String(prm?.authorization_servers?.[0] || target.origin).trim();
  const resource = String(prm?.resource || mcpUrl).trim();
  const prmScopes = Array.isArray(prm?.scopes_supported)
    ? prm.scopes_supported.map((item) => String(item || "").trim()).filter(Boolean).join(" ")
    : "";

  if (!isSafeEndpointUrl(issuer)) {
    throw new OAuthRefused("OAuth issuer URL is invalid or unsafe");
  }

  const issuerUrl = new URL(issuer);
  const issuerPath = issuerUrl.pathname === "/" ? "" : issuerUrl.pathname.replace(/\/+$/, "");
  const issuerBase = `${issuerUrl.origin}${issuerPath}`;
  const asCandidates = uniqueSafeUrls(
    issuerPath
      ? [
          `${issuerUrl.origin}/.well-known/oauth-authorization-server${issuerPath}`,
          `${issuerUrl.origin}/.well-known/openid-configuration${issuerPath}`,
          `${issuerBase}/.well-known/oauth-authorization-server`,
          `${issuerBase}/.well-known/openid-configuration`,
        ]
      : [
          `${issuerUrl.origin}/.well-known/oauth-authorization-server`,
          `${issuerUrl.origin}/.well-known/openid-configuration`,
        ],
  );

  let metadata = null;
  for (const candidate of asCandidates) {
    const sameOrigin = new URL(candidate).origin === target.origin;
    const found = await fetchJsonCandidate(candidate, {
      headers: sameOrigin ? cleanHeaders : {},
      ask,
      timeoutMs,
    });
    if (found && typeof found.authorization_endpoint === "string" && typeof found.token_endpoint === "string") {
      metadata = found;
      break;
    }
  }

  if (!metadata) {
    throw new OAuthRefused(`could not discover OAuth metadata for ${mcpUrl}`);
  }

  const authorizationEndpoint = String(metadata.authorization_endpoint || "").trim();
  const tokenEndpoint = String(metadata.token_endpoint || "").trim();
  const registrationEndpoint = String(metadata.registration_endpoint || "").trim();

  if (!isSafeEndpointUrl(authorizationEndpoint) || !isSafeEndpointUrl(tokenEndpoint)) {
    throw new OAuthRefused("OAuth endpoints are missing or unsafe");
  }
  if (registrationEndpoint && !isSafeEndpointUrl(registrationEndpoint)) {
    throw new OAuthRefused("OAuth registration endpoint is unsafe");
  }

  return {
    issuer,
    resource,
    scope: wwwAuth.scope || prmScopes || "",
    authorizationEndpoint,
    tokenEndpoint,
    registrationEndpoint,
  };
}

export async function registerOAuthClient({
  registrationEndpoint,
  redirectUri,
  scope = "",
  clientName = "Hive",
  ask = fetch,
  timeoutMs = 15000,
}) {
  if (!registrationEndpoint || !isSafeEndpointUrl(registrationEndpoint)) {
    throw new OAuthRefused("OAuth server does not offer dynamic client registration");
  }
  const payload = {
    client_name: clientName,
    redirect_uris: [redirectUri],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
  if (scope) payload.scope = scope;
  const response = await ask(registrationEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await readJsonSafe(response);
  if (!response.ok || typeof data.client_id !== "string" || !data.client_id) {
    throw new OAuthRefused(`OAuth client registration failed: ${data.error_description || data.error || response.status}`);
  }
  return {
    clientId: data.client_id,
    clientSecret: typeof data.client_secret === "string" ? data.client_secret : "",
  };
}

export function buildAuthorizeUrl({
  authorizationEndpoint,
  clientId,
  redirectUri,
  challenge,
  state,
  scope = "",
  resource = "",
}) {
  const url = new URL(authorizationEndpoint);
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
  });
  if (scope) params.set("scope", scope);
  if (resource) params.set("resource", resource);
  url.search = params.toString();
  return url.toString();
}

function normalizeTokenGrant(data, fallbackScope, now) {
  if (typeof data.access_token !== "string" || !data.access_token) {
    throw new OAuthRefused("OAuth token endpoint returned no access_token");
  }
  const expiresIn = Number(data.expires_in);
  const seconds = Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 900;
  return {
    access_token: data.access_token,
    refresh_token: typeof data.refresh_token === "string" ? data.refresh_token : "",
    expires_at: now + seconds * 1000,
    scope: typeof data.scope === "string" ? data.scope : fallbackScope,
  };
}

async function postToken(tokenEndpoint, params, { ask, timeoutMs }) {
  const response = await ask(tokenEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(params).toString(),
    signal: AbortSignal.timeout(timeoutMs),
  });
  return { response, data: await readJsonSafe(response) };
}

export async function exchangeAuthorizationCode({
  tokenEndpoint,
  clientId,
  clientSecret = "",
  redirectUri,
  code,
  verifier,
  resource = "",
  scope = "",
  ask = fetch,
  now = Date.now(),
  timeoutMs = 15000,
}) {
  if (!isSafeEndpointUrl(tokenEndpoint)) {
    throw new OAuthRefused("OAuth token endpoint is unsafe");
  }
  const params = {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    client_id: clientId,
    code_verifier: verifier,
  };
  if (clientSecret) params.client_secret = clientSecret;
  if (resource) params.resource = resource;
  const { response, data } = await postToken(tokenEndpoint, params, { ask, timeoutMs });
  if (!response.ok) {
    throw new OAuthRefused(`OAuth token exchange failed: ${data.error_description || data.error || response.status}`);
  }
  return normalizeTokenGrant(data, scope, now);
}

export async function refreshOAuthGrant(grant, { ask = fetch, now = Date.now(), timeoutMs = 15000 } = {}) {
  if (!grant?.refresh_token || !grant?.token_endpoint) {
    throw new OAuthSignedOut("OAuth grant has no refresh token — sign in again");
  }
  if (!isSafeEndpointUrl(grant.token_endpoint)) {
    throw new OAuthSignedOut("OAuth token endpoint is unsafe");
  }
  const params = {
    grant_type: "refresh_token",
    refresh_token: grant.refresh_token,
    client_id: grant.client_id,
  };
  if (grant.client_secret) params.client_secret = grant.client_secret;
  if (grant.resource) params.resource = grant.resource;
  let response;
  let data;
  try {
    ({ response, data } = await postToken(grant.token_endpoint, params, { ask, timeoutMs }));
  } catch (error) {
    throw new OAuthRefused(`OAuth refresh request failed: ${String(error?.message || error)}`);
  }
  if (!response.ok) {
    const detail = data.error_description || data.error || `HTTP ${response.status}`;
    if (response.status === 400 || response.status === 401 || data.error === "invalid_grant") {
      throw new OAuthSignedOut(`OAuth refresh refused: ${detail}`);
    }
    throw new OAuthRefused(`OAuth refresh failed: ${detail}`);
  }
  const next = normalizeTokenGrant(data, grant.scope || "", now);
  return {
    ...next,
    refresh_token: next.refresh_token || grant.refresh_token,
  };
}

export function createOAuthGrantStore(baseStateDir) {
  const dir = join(baseStateDir, OAUTH_DIR_NAME);
  const refreshing = new Map();

  function grantPath(name) {
    if (!isValidServerName(name)) {
      throw new Error(`invalid MCP server name: ${String(name || "")}`);
    }
    return join(dir, `${name}.json`);
  }

  function read(name) {
    const file = grantPath(name);
    if (!existsSync(file)) return null;
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8"));
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }

  function write(name, grant) {
    const file = grantPath(name);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    try { chmodSync(dir, 0o700); } catch {}
    const temp = `${file}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`;
    writeFileSync(temp, JSON.stringify(grant, null, 2) + "\n", { mode: 0o600 });
    try { chmodSync(temp, 0o600); } catch {}
    renameOverSync(temp, file);
    try { chmodSync(file, 0o600); } catch {}
    return grant;
  }

  function markNeedsAuth(name, error = "") {
    const existing = read(name);
    if (!existing) return null;
    return write(name, {
      ...existing,
      needs_auth: true,
      auth_error: String(error || "").slice(0, 200),
      updated_at: Date.now(),
    });
  }

  function remove(name) {
    const file = grantPath(name);
    if (existsSync(file)) rmSync(file, { force: true });
  }

  function hasUsableGrant(name, expectedUrl, now = Date.now()) {
    const grant = read(name);
    if (!grant || grant.url !== expectedUrl || grant.needs_auth) return false;
    const validAccess = Boolean(grant.access_token) && Number(grant.expires_at) > now + OAUTH_FRESH_MARGIN_MS;
    return validAccess || Boolean(grant.refresh_token);
  }

  function grantNeedsAuth(name, expectedUrl) {
    const grant = read(name);
    return Boolean(grant && grant.url === expectedUrl && grant.needs_auth === true);
  }

  async function freshToken(name, expectedUrl, { forceRefresh = false, ask = fetch, now = () => Date.now() } = {}) {
    const grant = read(name);
    if (!grant || grant.url !== expectedUrl || grant.needs_auth) {
      throw new OAuthSignedOut(`${name} needs authorization`);
    }
    if (!forceRefresh && grant.access_token && Number(grant.expires_at) > now() + OAUTH_FRESH_MARGIN_MS) {
      return grant.access_token;
    }
    if (refreshing.has(name)) return refreshing.get(name);
    const run = (async () => {
      const current = read(name);
      if (!current || current.url !== expectedUrl || current.needs_auth) {
        throw new OAuthSignedOut(`${name} needs authorization`);
      }
      if (!forceRefresh && current.access_token && Number(current.expires_at) > now() + OAUTH_FRESH_MARGIN_MS) {
        return current.access_token;
      }
      try {
        const refreshed = await refreshOAuthGrant(current, { ask, now: now() });
        const saved = write(name, {
          ...current,
          ...refreshed,
          needs_auth: false,
          auth_error: "",
          updated_at: now(),
        });
        return saved.access_token;
      } catch (error) {
        if (error instanceof OAuthSignedOut) markNeedsAuth(name, error.message);
        throw error;
      }
    })();
    refreshing.set(name, run);
    try {
      return await run;
    } finally {
      refreshing.delete(name);
    }
  }

  return {
    dir,
    grantPath,
    read,
    write,
    markNeedsAuth,
    remove,
    hasUsableGrant,
    grantNeedsAuth,
    freshToken,
  };
}
