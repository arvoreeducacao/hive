import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync, readlinkSync, chmodSync, statSync, realpathSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

import { HUB_SERVER, PEER_SERVER, codeStamp } from "./mcp-gateway.mjs";
import { hubFacade } from "./hub-facade.mjs";
import { HIVE_INSTRUCTIONS, ceilingOf, peerCalls, toolsFor } from "../peer/peer-tools.mjs";
import { createVaultStore, readVaultBatch, readVaultRef } from "./vault-store.mjs";
import { stateDir } from "../engine/paths.mjs";
import { remoteMcpServers } from "../engine/codex-app-server.mjs";
import { OAuthSignedOut, createOAuthGrantStore, resolveRemoteHeaders } from "./remote-oauth.mjs";

export { readVaultRef };

const HERE = dirname(fileURLToPath(import.meta.url));
const SELF = fileURLToPath(import.meta.url);
const SELF_MTIME_MS = (() => { try { return statSync(SELF).mtimeMs; } catch { return 0; } })();
const SELF_CODE = codeStamp(SELF);
const DEFAULT_PORT = 4671;
const DEFAULT_IDLE_MS = 10 * 60 * 1000;
const REAP_EVERY_MS = 60 * 1000;

export function hubOf(driverDir = HERE, env = process.env) {
  return env.HIVE_HUB || env.HIVE_MCP_HUB || resolve(driverDir, "..", "..");
}

export function loadDotEnv(path, into, { override = false } = {}) {
  if (!existsSync(path)) return into;
  for (const raw of readFileSync(path, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const at = line.indexOf("=");
    const key = line.slice(0, at).trim();
    if (!override && into[key] !== undefined) continue;
    let value = line.slice(at + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    into[key] = value;
  }
  return into;
}

const ENV_REF = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

export function serverUrl(name, url, source = process.env) {
  const key = `HIVE_MCP_URL_${String(name || "").toUpperCase().replace(/[^A-Z0-9]/g, "_")}`;
  const over = String(source?.[key] || "").trim();
  return name && /^https?:\/\//.test(over) ? over : url;
}

export function expandEnv(spec, source) {
  const out = {};
  for (const [key, value] of Object.entries(spec || {})) {
    out[key] = String(value).replace(ENV_REF, (_, name) => source[name] ?? "");
  }
  return out;
}

export function envRefs(spec) {
  const names = new Set();
  for (const value of Object.values(spec || {})) {
    for (const [, name] of String(value).matchAll(ENV_REF)) names.add(name);
  }
  return [...names];
}

const VAULT_REF = /^op:\/\//;

export const isVaultRef = (value) => VAULT_REF.test(String(value ?? "").trim());

export function vaultRefsOf(definitions, source) {
  const refs = new Set();
  for (const definition of Object.values(definitions || {})) {
    for (const key of [...envRefs(definition?.env), ...envRefs(definition?.headers)]) {
      if (isVaultRef(source[key])) refs.add(String(source[key]).trim());
    }
  }
  return [...refs];
}

export function envVaultRefs(source) {
  const refs = new Set();
  for (const value of Object.values(source || {})) {
    if (isVaultRef(value)) refs.add(String(value).trim());
  }
  return refs;
}

export function vaultRequestOf(body, source) {
  const asked = Array.isArray(body?.refs) ? body.refs : null;
  if (!asked || !asked.length) return { error: "mande { refs: [\"op://...\"] }" };
  const refs = [...new Set(asked.map((ref) => String(ref ?? "").trim()))];
  const known = envVaultRefs(source);
  const unknown = refs.filter((ref) => !known.has(ref));
  if (unknown.length) return { error: "o gateway so le referencias que estao no .env do hub", unknown };
  return { refs };
}

export function missingEnvKeys(definition, source) {
  const refs = new Set([...envRefs(definition.env), ...envRefs(definition.headers)]);
  const optional = new Set(definition.optionalEnv || []);
  return [...refs].filter((name) => !optional.has(name) && !String(source[name] ?? "").trim());
}

export function packageVersionOf(definition, hub) {
  const entry = (definition.args || []).find((a) => typeof a === "string" && a.includes("node_modules"));
  if (!entry) return "";
  try {
    const absolute = resolve(hub, entry);
    const target = resolve(dirname(absolute), readlinkSync(absolute));
    const marker = `${target.split("node_modules")[0]}node_modules`;
    const relative = target.slice(marker.length + 1).split("/");
    const scoped = relative[0].startsWith("@") ? relative.slice(0, 2) : relative.slice(0, 1);
    return JSON.parse(readFileSync(join(marker, ...scoped, "package.json"), "utf8")).version || "";
  } catch {
    return "";
  }
}

export function manifestKey(definition, hub) {
  const stamp = JSON.stringify(definition) + "@" + packageVersionOf(definition, hub);
  return createHash("sha1").update(stamp).digest("hex").slice(0, 16);
}

export function resolveToken({ env, tokenFile }) {
  if (env.HIVE_MCP_GATEWAY_TOKEN) return env.HIVE_MCP_GATEWAY_TOKEN;
  if (existsSync(tokenFile)) {
    const saved = readFileSync(tokenFile, "utf8").trim();
    if (saved) return saved;
  }
  const minted = randomBytes(24).toString("hex");
  mkdirSync(dirname(tokenFile), { recursive: true });
  writeFileSync(tokenFile, minted + "\n", { mode: 0o600 });
  chmodSync(tokenFile, 0o600);
  return minted;
}

export function authorize(req, token) {
  if (req.headers.origin) return "origem de navegador recusada";
  const header = req.headers.authorization || "";
  const offered = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!offered || offered !== token) return "credencial invalida";
  return null;
}

export function seatEnvFrom(headers, env) {
  const seat = String(headers["x-hive-seat"] || "").trim();
  if (!seat) return { error: "sem assento: a rota do peer precisa do cabecalho X-Hive-Seat" };
  const home = String(headers["x-hive-state-dir"] || env.HIVE_STATE_DIR || "").trim();
  if (!home) return { error: "sem estado do hive: mande X-Hive-State-Dir ou suba o gateway com HIVE_STATE_DIR" };
  return { env: { ...env, HIVE_SEAT: seat, HIVE_SIDE: String(headers["x-hive-side"] || "local").trim(), HIVE_STATE_DIR: home } };
}

export function buildPeerFacade(seatEnv) {
  const calls = peerCalls(seatEnv);
  const server = new Server({ name: "hive", version: "1.0.0" }, { capabilities: { tools: {} }, instructions: HIVE_INSTRUCTIONS });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: toolsFor(ceilingOf(seatEnv), seatEnv) }));
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const name = String(request.params.name || "");
    const call = Object.hasOwn(calls, name) ? calls[name] : null;
    if (!call) throw new Error(`unknown tool ${request.params.name}`);
    return call(request.params.arguments || {});
  });
  return server;
}

export function createGateway(options = {}) {
  const hub = options.hub || hubOf();
  const envFile = options.envFile || join(hub, ".env");
  const baseEnv = { ...process.env, ...(options.env || {}) };
  let envStamp = "";
  let env = baseEnv;
  const log = options.log || ((...a) => console.error("[mcp-gateway]", ...a));
  const vault = createVaultStore({
    readOne: options.vaultRead || readVaultRef,
    readMany: options.vaultReadMany || (options.vaultRead ? null : readVaultBatch),
    log,
  });

  function envFileStamp() {
    try {
      const info = statSync(envFile);
      return `${info.mtimeMs}:${info.size}`;
    } catch {
      return "";
    }
  }

  function refreshEnv() {
    const stamp = envFileStamp();
    if (stamp === envStamp) return false;
    envStamp = stamp;
    env = loadDotEnv(envFile, { ...baseEnv }, { override: true });
    return true;
  }

  refreshEnv();
  const serversFile = options.serversFile || env.HIVE_MCP_SERVERS_FILE || join(hub, ".mcp-servers", "servers.json");
  let definitions = options.definitions || JSON.parse(readFileSync(serversFile, "utf8")).servers;
  const injected = Boolean(options.definitions);

  function reloadDefinitions() {
    if (injected) return { novos: [], removidos: [], mudados: [] };
    let fresh;
    try {
      fresh = JSON.parse(readFileSync(serversFile, "utf8")).servers || {};
    } catch {
      return { novos: [], removidos: [], mudados: [] };
    }
    const before = definitions;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const novos = Object.keys(fresh).filter((name) => !(name in before));
    const removidos = Object.keys(before).filter((name) => !(name in fresh));
    const mudados = Object.keys(fresh).filter((name) => name in before && !same(before[name], fresh[name]));
    definitions = fresh;
    for (const name of [...removidos, ...mudados]) manifests.delete(name);
    return { novos, removidos, mudados };
  }
  const manifestDir = options.manifestDir || join(hub, ".mcp-servers", ".manifest");
  const token = options.token || resolveToken({ env, tokenFile: join(hub, ".mcp-servers", ".token") });
  const idleMs = options.idleMs ?? DEFAULT_IDLE_MS;

  const manifestFile = options.manifestFile || join(hub, "hive.json");
  const mcpJsonFile = options.mcpJsonFile || join(hub, ".mcp.json");
  const oauthStore = options.oauthStore || createOAuthGrantStore(options.stateDir || stateDir(baseEnv));
  const oauthAsk = options.oauthAsk || fetch;
  const upstreams = new Map();
  const manifests = new Map();
  const starting = new Map();
  const remoteUpstreams = new Map();
  const remoteManifests = new Map();
  const remoteStarting = new Map();

  function manifestPath(name) {
    return join(manifestDir, `${name}.${manifestKey(definitions[name], hub)}.json`);
  }

  function readManifest(name) {
    if (manifests.has(name)) return manifests.get(name);
    const path = manifestPath(name);
    if (!existsSync(path)) return null;
    try {
      const parsed = JSON.parse(readFileSync(path, "utf8"));
      manifests.set(name, parsed);
      return parsed;
    } catch {
      return null;
    }
  }

  function writeManifest(name, manifest) {
    manifests.set(name, manifest);
    mkdirSync(manifestDir, { recursive: true });
    writeFileSync(manifestPath(name), JSON.stringify(manifest, null, 2) + "\n");
  }

  function transportFor(definition, resolved, name = "") {
    if (definition.url) {
      return new StreamableHTTPClientTransport(new URL(serverUrl(name, definition.url, env)), {
        requestInit: { headers: resolved.headers },
      });
    }
    return new StdioClientTransport({
      command: definition.command,
      args: definition.args || [],
      env: { ...env, ...resolved.env },
      cwd: hub,
      stderr: "ignore",
    });
  }

  function missingByServer() {
    refreshEnv();
    const out = {};
    for (const [nome, definition] of Object.entries(definitions)) {
      const keys = missingEnvKeys(definition, env);
      if (keys.length) out[nome] = keys;
    }
    return out;
  }

  function forgetVault(refs) {
    const asked = Array.isArray(refs) ? refs.map((ref) => String(ref).trim()) : undefined;
    const forgotten = new Set(vault.forget(asked));
    if (!forgotten.size) return [];
    return Object.entries(definitions)
      .filter(([, definition]) => [...envRefs(definition.env), ...envRefs(definition.headers)].some((key) => forgotten.has(String(env[key] ?? "").trim())))
      .map(([name]) => name);
  }

  function hubRefs() {
    return [...new Set([...envVaultRefs(loadDotEnv(envFile, {}, { override: true })), ...vaultRefsOf(definitions, env)])];
  }

  async function connectUpstream(name, { quiet = false, asks = true } = {}) {
    refreshEnv();
    const definition = definitions[name];
    const faltando = missingEnvKeys(definition, env);
    if (faltando.length) {
      const aviso = `${name} sem credencial: defina ${faltando.join(", ")} em ${envFile}`;
      if (definition.url) throw new Error(aviso);
      log(aviso);
    }
    const source = { ...env };
    const vaulted = [...envRefs(definition.env), ...envRefs(definition.headers)].filter((key) => isVaultRef(source[key]));
    if (vaulted.length) {
      const refs = vaulted.map((key) => String(source[key]).trim());
      const values = await vault.read(refs, { also: hubRefs(), quiet, asks });
      vaulted.forEach((key, at) => { source[key] = values.get(refs[at]); });
    }
    const resolved = { env: expandEnv(definition.env, source), headers: expandEnv(definition.headers, source) };
    const client = new Client({ name: "hive-gateway", version: "1.0.0" }, { capabilities: {} });
    await client.connect(transportFor(definition, resolved, name));
    return client;
  }

  async function ensureUpstream(name, options) {
    const live = upstreams.get(name);
    if (live) {
      live.lastUsed = Date.now();
      return live.client;
    }
    if (starting.has(name)) return starting.get(name);
    const attempt = (async () => {
      const client = await connectUpstream(name, options);
      upstreams.set(name, { client, lastUsed: Date.now() });
      log(`subiu ${name}`);
      scheduleReap();
      return client;
    })();
    starting.set(name, attempt);
    try {
      return await attempt;
    } finally {
      starting.delete(name);
    }
  }

  async function harvest(name, options) {
    const cached = readManifest(name);
    if (cached) return cached;
    const client = await ensureUpstream(name, options);
    const capabilities = client.getServerCapabilities() || {};
    const manifest = {
      serverInfo: client.getServerVersion() || { name, version: "0.0.0" },
      capabilities,
      tools: capabilities.tools ? (await client.listTools()).tools : [],
      prompts: capabilities.prompts ? (await client.listPrompts()).prompts : [],
      resources: capabilities.resources ? (await client.listResources()).resources : [],
    };
    writeManifest(name, manifest);
    log(`catalogou ${name}: ${manifest.tools.length} ferramentas`);
    return manifest;
  }

  async function closeUpstream(name) {
    const live = upstreams.get(name);
    if (!live) return;
    upstreams.delete(name);
    try {
      await live.client.close();
    } catch {}
    log(`dormiu ${name}`);
  }

  let reapTimer = null;

  function activePort() {
    return http.address()?.port || Number(options.port || env.HIVE_MCP_GATEWAY_PORT || DEFAULT_PORT);
  }

  function remoteDefinitionOf(name) {
    if (!existsSync(mcpJsonFile)) return null;
    try {
      const text = readFileSync(mcpJsonFile, "utf8");
      return remoteMcpServers(text, activePort()).find((entry) => entry.name === name) || null;
    } catch {
      return null;
    }
  }

  function nonAuthRemoteHeaders(headers) {
    const out = {};
    for (const [key, value] of Object.entries(resolveRemoteHeaders(headers, env))) {
      if (key.toLowerCase() === "authorization") continue;
      out[key] = value;
    }
    return out;
  }

  function isAuthFailure(error) {
    if (error?.code === 401 || error?.status === 401) return true;
    if (typeof error?.code === "number" && error.code < 0) return false;
    return /\b401\b|\bunauthorized\b|\binvalid_token\b/i.test(String(error?.message || error || ""));
  }

  function isSessionFailure(error) {
    if (error?.code === 404 || error?.status === 404) return true;
    if (typeof error?.code === "number" && error.code < 0) return false;
    return /not connected|session not found|session expired|transport.*closed/i.test(String(error?.message || error || ""));
  }

  async function closeRemoteUpstream(name) {
    remoteManifests.delete(name);
    const live = remoteUpstreams.get(name);
    if (!live) return;
    remoteUpstreams.delete(name);
    try {
      await live.client.close();
    } catch {}
    log(`slept remote ${name}`);
  }

  async function ensureRemoteUpstream(name, { forceRefresh = false } = {}) {
    if (!forceRefresh && remoteStarting.has(name)) return remoteStarting.get(name);
    if (forceRefresh && remoteStarting.has(name)) {
      await remoteStarting.get(name).catch(() => {});
    }
    const spec = remoteDefinitionOf(name);
    if (!spec) throw new Error(`remote server ${name} is not configured`);
    const attempt = (async () => {
      refreshEnv();
      const accessToken = await oauthStore.freshToken(name, spec.url, { forceRefresh, ask: oauthAsk });
      const existing = remoteUpstreams.get(name);
      if (existing && !forceRefresh && existing.token === accessToken) {
        existing.lastUsed = Date.now();
        return existing.client;
      }
      if (existing) {
        remoteUpstreams.delete(name);
        try {
          await existing.client.close();
        } catch {}
      }
      const headers = { ...nonAuthRemoteHeaders(spec.headers), Authorization: `Bearer ${accessToken}` };
      const client = new Client({ name: "hive-gateway", version: "1.0.0" }, { capabilities: {} });
      await client.connect(new StreamableHTTPClientTransport(new URL(spec.url), { requestInit: { headers } }));
      remoteUpstreams.set(name, { client, lastUsed: Date.now(), token: accessToken });
      log(`woke remote ${name}`);
      scheduleReap();
      return client;
    })();
    remoteStarting.set(name, attempt);
    try {
      return await attempt;
    } finally {
      remoteStarting.delete(name);
    }
  }

  async function withRemoteClient(name, fn) {
    try {
      const client = await ensureRemoteUpstream(name);
      return await fn(client);
    } catch (error) {
      if (error instanceof OAuthSignedOut) throw error;
      if (isAuthFailure(error)) {
        await closeRemoteUpstream(name);
        try {
          const freshClient = await ensureRemoteUpstream(name, { forceRefresh: true });
          return await fn(freshClient);
        } catch (retryError) {
          if (retryError instanceof OAuthSignedOut || isAuthFailure(retryError)) {
            const spec = remoteDefinitionOf(name);
            if (spec) oauthStore.markNeedsAuth(name, retryError.message);
            throw new OAuthSignedOut(`${name} needs authorization — run /mcp and click authenticate`);
          }
          throw retryError;
        }
      }
      if (isSessionFailure(error)) {
        await closeRemoteUpstream(name);
        const nextClient = await ensureRemoteUpstream(name);
        return await fn(nextClient);
      }
      throw error;
    }
  }

  async function harvestRemote(name) {
    const spec = remoteDefinitionOf(name);
    if (!spec) throw new Error(`remote server ${name} is not configured`);
    const cached = remoteManifests.get(name);
    if (cached && cached.url === spec.url) return cached.manifest;
    const manifest = await withRemoteClient(name, async (client) => {
      const capabilities = client.getServerCapabilities() || {};
      return {
        serverInfo: client.getServerVersion() || { name, version: "0.0.0" },
        capabilities,
        tools: capabilities.tools ? (await client.listTools()).tools : [],
        prompts: capabilities.prompts ? (await client.listPrompts()).prompts : [],
        resources: capabilities.resources ? (await client.listResources()).resources : [],
      };
    });
    remoteManifests.set(name, { url: spec.url, manifest });
    return manifest;
  }

  function buildRemoteFacade(name, manifest) {
    const declared = {};
    if (manifest.capabilities.tools || manifest.tools.length) declared.tools = {};
    if (manifest.capabilities.prompts) declared.prompts = {};
    if (manifest.capabilities.resources) declared.resources = {};
    const server = new Server(
      { name: `${manifest.serverInfo.name} (hub)`, version: manifest.serverInfo.version },
      { capabilities: declared },
    );
    server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: manifest.tools }));
    server.setRequestHandler(CallToolRequestSchema, async (request) => withRemoteClient(name, (client) => client.callTool(request.params)));
    if (declared.prompts) {
      server.setRequestHandler(ListPromptsRequestSchema, async () => ({ prompts: manifest.prompts }));
      server.setRequestHandler(GetPromptRequestSchema, async (request) => withRemoteClient(name, (client) => client.getPrompt(request.params)));
    }
    if (declared.resources) {
      server.setRequestHandler(ListResourcesRequestSchema, async () => ({ resources: manifest.resources }));
      server.setRequestHandler(ReadResourceRequestSchema, async (request) => withRemoteClient(name, (client) => client.readResource(request.params)));
    }
    return server;
  }

  async function reap(now = Date.now()) {
    for (const [name, live] of [...upstreams]) {
      if (now - live.lastUsed >= idleMs) await closeUpstream(name);
    }
    for (const [name, live] of [...remoteUpstreams]) {
      if (now - live.lastUsed >= idleMs) await closeRemoteUpstream(name);
    }
  }

  function scheduleReap() {
    if (reapTimer || (!upstreams.size && !remoteUpstreams.size)) return;
    reapTimer = setTimeout(async () => {
      reapTimer = null;
      await reap().catch(() => {});
      scheduleReap();
    }, Math.max(1000, Math.min(idleMs, REAP_EVERY_MS)));
    reapTimer.unref?.();
  }

  function buildFacade(name, manifest, options) {
    const declared = {};
    if (manifest.capabilities.tools || manifest.tools.length) declared.tools = {};
    if (manifest.capabilities.prompts) declared.prompts = {};
    if (manifest.capabilities.resources) declared.resources = {};
    const server = new Server(
      { name: `${manifest.serverInfo.name} (hub)`, version: manifest.serverInfo.version },
      { capabilities: declared },
    );
    server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: manifest.tools }));
    server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const client = await ensureUpstream(name, options);
      return client.callTool(request.params);
    });
    if (declared.prompts) {
      server.setRequestHandler(ListPromptsRequestSchema, async () => ({ prompts: manifest.prompts }));
      server.setRequestHandler(GetPromptRequestSchema, async (request) => {
        const client = await ensureUpstream(name);
        return client.getPrompt(request.params);
      });
    }
    if (declared.resources) {
      server.setRequestHandler(ListResourcesRequestSchema, async () => ({ resources: manifest.resources }));
      server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
        const client = await ensureUpstream(name);
        return client.readResource(request.params);
      });
    }
    return server;
  }

  const buildHubFacade = hubFacade({ manifestFile, names: () => Object.keys(definitions), readManifest, missingByServer, harvest, ensureUpstream });

  function reply(res, status, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(status, { "content-type": "application/json", "content-length": Buffer.byteLength(body) });
    res.end(body);
  }

  async function readBody(req) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    if (!chunks.length) return undefined;
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  }

  const http = createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/health") {
      return reply(res, 200, {
        ok: true,
        configurados: Object.keys(definitions).length,
        acordados: [...upstreams.keys()],
        catalogados: Object.keys(definitions).filter((n) => Boolean(readManifest(n))).length,
        hub: `/mcp/${HUB_SERVER}`,
        peer: `/mcp/${PEER_SERVER}`,
        remoteOauth: true,
        pid: process.pid,
        script: SELF,
        scriptMtimeMs: SELF_MTIME_MS,
        codeStamp: SELF_CODE,
        envFile,
        faltando: missingByServer(),
      });
    }
    const denied = authorize(req, token);
    if (denied) return reply(res, 401, { error: denied });
    if (url.pathname === "/reload") {
      let asked;
      try {
        asked = await readBody(req);
      } catch {
        return reply(res, 400, { error: "corpo nao e JSON" });
      }
      const trocou = refreshEnv();
      const servidores = reloadDefinitions();
      const doCofre = forgetVault(asked?.forget);
      const dormem = trocou ? [...upstreams.keys()] : [...new Set([...servidores.removidos, ...servidores.mudados, ...doCofre])].filter((name) => upstreams.has(name));
      await Promise.all(dormem.map(closeUpstream));
      const remoteTargets = trocou || asked?.remote === true
        ? [...new Set([...remoteUpstreams.keys(), ...remoteManifests.keys()])]
        : typeof asked?.remote === "string" && asked.remote.trim()
          ? [asked.remote.trim()]
          : [];
      await Promise.all(remoteTargets.map(closeRemoteUpstream));
      return reply(res, 200, { ok: true, recarregado: trocou, cofre: doCofre.length > 0, servidores, envFile, faltando: missingByServer() });
    }
    if (url.pathname === "/vault/read") {
      if (req.method !== "POST") return reply(res, 405, { error: "use POST" });
      refreshEnv();
      let body;
      try {
        body = await readBody(req);
      } catch {
        return reply(res, 400, { error: "corpo nao e JSON" });
      }
      const request = vaultRequestOf(body, env);
      if (request.error) return reply(res, request.unknown ? 403 : 400, request);
      try {
        const values = await vault.read(request.refs, { also: hubRefs(), fresh: body.fresh === true });
        return reply(res, 200, { values: Object.fromEntries(values) });
      } catch (error) {
        return reply(res, 502, { error: String(error?.message || error) });
      }
    }
    const remoteMatch = /^\/mcp\/remote\/([A-Za-z0-9_.-]+)$/.exec(url.pathname);
    if (remoteMatch) {
      const remoteName = remoteMatch[1];
      if (!remoteDefinitionOf(remoteName)) return reply(res, 404, { error: `remote server ${remoteName} is not configured` });
      try {
        const body = req.method === "POST" ? await readBody(req) : undefined;
        const facade = buildRemoteFacade(remoteName, await harvestRemote(remoteName));
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
        res.on("close", () => {
          transport.close().catch(() => {});
          facade.close().catch(() => {});
        });
        await facade.connect(transport);
        await transport.handleRequest(req, res, body);
      } catch (error) {
        log(`failed remote ${remoteName}: ${error?.message || error}`);
        if (!res.headersSent) reply(res, error instanceof OAuthSignedOut ? 401 : 500, { error: String(error?.message || error) });
      }
      return;
    }
    const match = /^\/mcp\/([A-Za-z0-9_.-]+)$/.exec(url.pathname);
    if (!match) return reply(res, 404, { error: "rota desconhecida" });
    const name = match[1];
    const viaHub = name === HUB_SERVER;
    const viaPeer = name === PEER_SERVER;
    if (!viaHub && !viaPeer && !definitions[name]) return reply(res, 404, { error: `servidor ${name} nao existe` });
    const seat = viaPeer ? seatEnvFrom(req.headers, env) : null;
    if (seat?.error) return reply(res, 400, { error: seat.error });
    const unattended = req.headers["x-hive-unattended"] ? { asks: false } : undefined;
    try {
      const body = req.method === "POST" ? await readBody(req) : undefined;
      const facade = viaHub ? buildHubFacade() : viaPeer ? buildPeerFacade(seat.env) : buildFacade(name, await harvest(name, unattended), unattended);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on("close", () => {
        transport.close().catch(() => {});
        facade.close().catch(() => {});
      });
      await facade.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (error) {
      log(`falhou ${name}: ${error?.message || error}`);
      if (!res.headersSent) reply(res, 500, { error: String(error?.message || error) });
    }
  });

  return {
    token,
    get names() {
      return Object.keys(definitions);
    },
    upstreams,
    envFile,
    currentEnv: () => env,
    missingByServer,
    async reloadEnv() {
      const trocou = refreshEnv();
      if (trocou) await Promise.all([...upstreams.keys()].map(closeUpstream));
      return trocou;
    },
    async reloadDefinitions() {
      const servidores = reloadDefinitions();
      await Promise.all([...servidores.removidos, ...servidores.mudados].filter((name) => upstreams.has(name)).map(closeUpstream));
      return servidores;
    },
    harvest,
    reap,
    ensureUpstream,
    closeUpstream,
    reapArmed: () => reapTimer !== null,
    async warmMissing() {
      const faltando = Object.keys(definitions).filter((nome) => !readManifest(nome));
      for (const nome of faltando) {
        try {
          await harvest(nome, { quiet: true });
        } catch (erro) {
          log(`nao catalogou ${nome}: ${erro?.message || erro}`);
        }
        await closeUpstream(nome);
      }
      return { catalogados: faltando.length };
    },
    async listen(port = DEFAULT_PORT, host = "127.0.0.1") {
      await new Promise((done, fail) => {
        http.once("error", fail);
        http.listen(port, host, () => {
          http.removeListener("error", fail);
          done();
        });
      });
      return http.address();
    },
    async close() {
      if (reapTimer) clearTimeout(reapTimer);
      reapTimer = null;
      await Promise.all([
        ...[...upstreams.keys()].map(closeUpstream),
        ...[...remoteUpstreams.keys()].map(closeRemoteUpstream),
      ]);
      await new Promise((done) => {
        http.close(done);
        http.closeAllConnections();
      });
    },
  };
}

export function invokedAsScript(entry = process.argv[1], self = SELF) {
  try {
    return Boolean(entry) && realpathSync(entry) === realpathSync(self);
  } catch {
    return false;
  }
}

if (invokedAsScript()) {
  const port = Number(process.env.HIVE_MCP_GATEWAY_PORT || DEFAULT_PORT);
  const gateway = createGateway();
  const address = await gateway.listen(port);
  console.error(`[mcp-gateway] 127.0.0.1:${address.port} · ${gateway.names.length} servidores sob demanda · hub ${hubOf()}`);
  gateway
    .warmMissing()
    .then(({ catalogados }) => catalogados && console.error(`[mcp-gateway] catalogo completado em segundo plano: ${catalogados}`))
    .catch(() => {});
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      gateway.close().finally(() => process.exit(0));
    });
  }
}
