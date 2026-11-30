import { execFile as nodeExecFile, spawn as nodeSpawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { rexCliEnv } from "../../server/rex-tmux.mjs";
import {
  HOST_AWAY,
  INSTALL_TIMEOUT,
  LEFT_OUT,
  PROBE_TIMEOUT,
  PUBLIC_KEY,
  RETRY_AFTER,
  RETRY_CEILING,
  ROOT_FOLDER,
  SAFE_HOME,
  TUNNEL_PATIENCE,
  UPLOAD_TIMEOUT,
  freePort,
  hostPathsIn,
  readFacts,
  remoteLayout,
  roomyLookScript,
  serverStamp,
  unpackInstallScript,
  whatTheHostLacks
} from "./ssh-host.mjs";

export const REX_PREFIX = "rex:";
export const DOOR_SESSION = "hive-door";
export const LOG_WINDOW = "server-log";
export const HOSTS_FRESH = 60000;

const LABEL = /^[A-Za-z0-9][A-Za-z0-9._@-]{0,120}$/;
const FINGERPRINT = /^SHA256:[A-Za-z0-9+/]{43}$/;

const quoted = (word) => "'" + String(word).replace(/'/g, "'\\''") + "'";
const lastLine = (text) => String(text || "").split("\n").map((line) => line.trim()).filter(Boolean).pop() || "";
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export const isRexHostId = (id) => String(id || "").startsWith(REX_PREFIX);

export function rexHostIdOf(text) {
  const label = String(text || "").trim().replace(new RegExp("^" + REX_PREFIX), "");
  if (!label) return { ok: false, error: "no Rex host was named" };
  if (!LABEL.test(label)) return { ok: false, error: label + " is not a Rex host name the Hive can carry" };
  return { ok: true, id: REX_PREFIX + label, label };
}

const endpointKey = (endpoint) => String(endpoint || "").trim().toLowerCase().replace(/\/+$/, "");

export function rexHostsOf(text) {
  let held = null;
  try { held = JSON.parse(String(text || "")); } catch { return []; }
  const seen = new Set();
  const reached = new Set();
  const found = [];
  for (const row of Array.isArray(held?.hosts) ? held.hosts : []) {
    const host = row?.host || {};
    const read = rexHostIdOf(host.label);
    if (!read.ok || seen.has(read.id)) continue;
    const endpoints = (Array.isArray(host.endpoints) ? host.endpoints : []).map(String).filter(Boolean);
    const keys = endpoints.map(endpointKey);
    if (keys.some((key) => reached.has(key))) continue;
    seen.add(read.id);
    for (const key of keys) reached.add(key);
    found.push({ id: read.id, label: read.label, endpoint: endpoints[0] || "" });
  }
  return found;
}

export function rexReason(said, label) {
  const text = String(said || "");
  if (/no rex cli|ENOENT/i.test(text)) return "this machine has no rex command — open the Rex app once, or turn Rex off in Settings";
  if (/Host is down|timed out|No route to host|Network is unreachable|unreachable|could not be reached/i.test(text)) {
    return label + " did not answer on the network — the machine may be asleep, off, or on another network";
  }
  if (/no such host|Could not resolve hostname/i.test(text)) return "no machine answers to the name of the Rex host " + label;
  if (/Permission denied|publickey/i.test(text)) return label + " refused this machine's key — Rex reaches it over ssh, so the key has to be accepted there first";
  if (/Host key verification failed|REMOTE HOST IDENTIFICATION HAS CHANGED/i.test(text)) return "ssh does not trust " + label + " yet — connect to it once in the Rex app and settle its key there";
  if (/Connection refused/i.test(text)) return label + " refused the connection — ssh (Remote Login) has to be on there";
  if (/session target .* not found/i.test(text)) return "the Hive's session on " + label + " went away while it was being used";
  if (/no forwards left|exit status 3/i.test(text)) return "the tunnel to " + label + " lost its session in Rex";
  return lastLine(text).replace(/^Error:\s*/, "");
}

export function creationOf(text) {
  const said = String(text || "");
  try {
    const value = JSON.parse(said.slice(said.indexOf("{"), said.lastIndexOf("}") + 1));
    return { windowId: String(value?.window_id || ""), blockId: String(value?.block_ids?.[0] || "") };
  } catch {
    const windowId = (said.match(/"window_id":\s*"([^"]+)"/) || [])[1] || "";
    const blockId = (said.match(/"block:[^"]+"/) || [""])[0].replace(/"/g, "");
    return { windowId, blockId };
  }
}

export function logWindowScript(folder = ROOT_FOLDER) {
  const log = '"$HOME"/' + quoted(folder) + "/server.log";
  return 'mkdir -p "$HOME"/' + quoted(folder) + " && touch " + log + " && exec tail -n 200 -F " + log;
}

export const runArgs = (label, script, session = DOOR_SESSION) => ["-S", label, "run", "-s", session, "--wait", "--json", "--keep-open", "--focus=false", "--shell=none", "--", "/bin/sh", "-c", script];

export const forwardArgs = (label, { localPort, hostPort, session = DOOR_SESSION }) => ["-S", label, "forward", "new", "-L", "127.0.0.1:" + localPort + ":127.0.0.1:" + hostPort, "-s", session];

function fileRunner(exec, env) {
  return (file, args, { timeout = PROBE_TIMEOUT, extraEnv = null } = {}) => new Promise((done) => {
    exec(file, args, { env: extraEnv ? { ...env, ...extraEnv } : env, timeout, maxBuffer: 32 << 20 }, (wrong, out, err) => done({
      ok: !wrong,
      out: String(out || ""),
      error: wrong ? String(err || "").trim() || (wrong.code === "ENOENT" ? "no rex cli" : wrong.killed ? "no answer from the host in time" : String(wrong.message || wrong)) : ""
    }));
  });
}

export function createRexHost({
  asked,
  publicKey,
  serverDir,
  name = "hive",
  hubFolder = "",
  folder = ROOT_FOLDER,
  rexBin = "rex",
  tarBin = "tar",
  exec = nodeExecFile,
  spawn = nodeSpawn,
  env = rexCliEnv(process.env),
  fetchImpl = fetch,
  pickPort = freePort,
  makeTemp = () => mkdtempSync(join(tmpdir(), "hive-rex-host-")),
  wait = sleep,
  now = () => Date.now(),
  retryAfter = RETRY_AFTER,
  tunnelPatience = TUNNEL_PATIENCE,
  log = () => {},
  onUp = () => {},
  onDown = () => {}
} = {}) {
  const host = rexHostIdOf(asked);
  const label = host.ok ? host.label : String(asked || "").trim();
  const key = String(publicKey || "").trim().split(/\s+/).slice(0, 2).join(" ");
  const who = String(name || "hive").replace(/[^A-Za-z0-9._-]/g, "").slice(0, 40) || "hive";
  const runFile = fileRunner(exec, env);
  const rex = (args, options) => runFile(rexBin, ["-S", label, ...args], options);

  let state = { phase: "idle", error: host.ok ? "" : host.error, url: "" };
  let facts = {};
  let stamp = "";
  let port = 0;
  let pinned = "";
  let tunnel = null;
  let connecting = null;
  let failedAt = 0;
  let failures = 0;
  let restartNext = false;
  let leaving = false;

  const step = (phase) => {
    state = { phase, error: "", url: "" };
    log("rex host " + label + ": " + phase);
  };

  async function holdSession() {
    const listed = await rex(["window", "ls", "-s", DOOR_SESSION, "--json"]);
    if (listed.ok) return;
    if (!/not found/i.test(listed.error)) throw new Error(rexReason(listed.error, label) || "rex could not reach " + label);
    const made = await rex(["new", DOOR_SESSION, "--window", LOG_WINDOW, "--shell=none", "--json", "--", "/bin/sh", "-c", logWindowScript(folder)]);
    if (!made.ok && !/exists|duplicate/i.test(made.error)) throw new Error(rexReason(made.error, label) || "rex would not open the Hive's session on " + label);
  }

  async function ask(script, timeout) {
    await holdSession();
    const ran = await runFile(rexBin, runArgs(label, script), { timeout });
    const made = creationOf(ran.out);
    if (!made.blockId) throw new Error(rexReason(ran.error, label) || "rex did not run the Hive's script on " + label);
    try {
      const shown = await rex(["capture", "-s", DOOR_SESSION, "-b", made.blockId, "--trim", "--unwrap"]);
      const seen = readFacts(shown.out);
      if (!Object.keys(seen).length) throw new Error(rexReason(shown.error || ran.error, label) || "the Hive's script on " + label + " said nothing");
      return seen;
    } finally {
      if (made.windowId) await rex(["window", "close", "-s", DOOR_SESSION, made.windowId], { timeout: 15000 });
    }
  }

  async function upload(home) {
    const dir = makeTemp();
    const pack = join(dir, "server.tgz");
    try {
      const packed = await runFile(tarBin, ["-czf", pack, ...[...LEFT_OUT].map((one) => "--exclude=" + one), "-C", serverDir, "."], { timeout: UPLOAD_TIMEOUT, extraEnv: { COPYFILE_DISABLE: "1" } });
      if (!packed.ok) throw new Error("could not pack the server here — " + (lastLine(packed.error) || "tar stopped"));
      const sent = await rex(["cp", "-s", DOOR_SESSION, pack, ":" + remoteLayout(home, folder).pack], { timeout: UPLOAD_TIMEOUT });
      if (!sent.ok) throw new Error("the server files did not reach " + label + " — " + (rexReason(sent.error, label) || "rex cp stopped"));
    } finally {
      try { rmSync(dir, { recursive: true, force: true }); } catch {}
    }
  }

  async function healthy() {
    try {
      const said = await fetchImpl("http://127.0.0.1:" + port + "/health", { signal: AbortSignal.timeout(2000) });
      return !!said.ok;
    } catch {
      return false;
    }
  }

  async function keyBehind() {
    try {
      const said = await fetchImpl("http://127.0.0.1:" + port + "/api/broker", { signal: AbortSignal.timeout(4000) });
      if (!said.ok) return "";
      return String((await said.json())?.fingerprint || "");
    } catch {
      return "";
    }
  }

  function dropTunnel() {
    const going = tunnel;
    tunnel = null;
    if (!going) return;
    try { going.child.kill("SIGINT"); } catch {}
  }

  async function openTunnel(hostPort) {
    if (tunnel && tunnel.hostPort === hostPort && (await healthy())) return;
    dropTunnel();
    if (!port) port = await pickPort();
    let bad = "";
    let gone = false;
    const child = spawn(rexBin, forwardArgs(label, { localPort: port, hostPort }), { stdio: ["ignore", "ignore", "pipe"], env });
    const held = { child, hostPort };
    child.stderr?.on("data", (chunk) => { bad = (bad + chunk).slice(-2000); });
    const over = (why) => {
      if (gone) return;
      gone = true;
      if (tunnel !== held) return;
      tunnel = null;
      if (leaving) return;
      state = { phase: "down", error: rexReason(why || bad, label) || "the Rex tunnel to " + label + " closed", url: "" };
      log("rex host " + label + ": tunnel closed — " + state.error);
      onDown(state.error);
    };
    child.on("error", (wrong) => over(wrong?.code === "ENOENT" ? "no rex cli" : String(wrong?.message || wrong)));
    child.on("close", (code) => over(code === 3 ? "exit status 3" : ""));
    const deadline = now() + tunnelPatience;
    while (now() < deadline) {
      if (gone) {
        const why = rexReason(bad, label);
        if (/address already in use|bind/i.test(bad)) port = 0;
        throw new Error(why || "the Rex tunnel to " + label + " closed before it carried anything");
      }
      if (await healthy()) {
        tunnel = held;
        return;
      }
      await wait(250);
    }
    gone = true;
    try { child.kill("SIGINT"); } catch {}
    restartNext = true;
    throw new Error("the server on " + label + " is running and did not answer through the Rex tunnel");
  }

  async function connect() {
    try {
      if (!host.ok) throw new Error(host.error);
      if (!PUBLIC_KEY.test(key)) throw new Error("this machine has no hive key to hand to the host yet");
      if (!stamp) stamp = serverStamp(serverDir);
      const asking = { folder, key, name: who, stamp, restart: restartNext, hubFolder, door: "port", mux: "rex" };
      restartNext = false;
      step("looking at the host");
      let seen = await ask(roomyLookScript(asking), PROBE_TIMEOUT);
      facts = seen;
      if (!seen.home) throw new Error(label + " did not say where its home folder is");
      if (!SAFE_HOME.test(seen.home)) throw new Error("the home folder on " + label + " (" + seen.home + ") has characters the Hive's scripts cannot carry");
      const installing = seen.ready !== "1";
      const lacking = whatTheHostLacks(seen, { installing, rex: true });
      if (lacking) throw new Error(lacking);
      if (installing) {
        step("copying the server to the host");
        await upload(seen.home);
        step("installing the server on the host");
        seen = { ...seen, ...(await ask(unpackInstallScript(asking), INSTALL_TIMEOUT)) };
        facts = seen;
        if (seen.error) throw new Error(seen.error);
        if (seen.installed !== "1") throw new Error("the install on " + label + " stopped before it finished");
      }
      if (seen.started !== "1") throw new Error("the server did not start on " + label + (seen.log ? " — " + seen.log : ""));
      const hostPort = Number(seen.port) || 0;
      if (hostPort < 1 || hostPort > 65535) throw new Error("the server on " + label + " did not say which port it listens on");
      if (!FINGERPRINT.test(String(seen.key || ""))) throw new Error("the server on " + label + " did not say which key it signs with");
      step("opening the tunnel");
      await openTunnel(hostPort);
      const behind = await keyBehind();
      if (behind !== seen.key) {
        dropTunnel();
        restartNext = true;
        throw new Error("the server behind the Rex tunnel to " + label + " answered with a key it did not start with — the Hive will not talk to it");
      }
      pinned = seen.key;
      failedAt = 0;
      failures = 0;
      state = { phase: "up", error: "", url: "http://127.0.0.1:" + port };
      log("rex host " + label + ": up on " + state.url);
      onUp(state.url);
      return state.url;
    } catch (wrong) {
      failedAt = now();
      failures += 1;
      pinned = "";
      state = { phase: "down", error: String(wrong?.message || wrong), url: "" };
      log("rex host " + label + ": " + state.error);
      return "";
    }
  }

  function begin() {
    if (leaving) return null;
    if (tunnel && state.phase === "up") return null;
    if (connecting) return connecting;
    if (failedAt && now() - failedAt < Math.min(RETRY_CEILING, retryAfter * 2 ** Math.max(0, failures - 1))) return null;
    connecting = connect().finally(() => { connecting = null; });
    return connecting;
  }

  return {
    label,
    target: host.ok ? label : "",
    via: "rex",

    status() {
      return { asked: true, via: "rex", target: host.ok ? label : "", label, phase: state.phase, error: state.error, away: state.phase === "down" && HOST_AWAY.test(state.error), hub: facts.hub === "1", home: facts.home || "", url: state.url, node: facts.node || "", claude: facts.claude === "1", key: pinned };
    },

    key() {
      return state.phase === "up" ? pinned : "";
    },

    paths(text) {
      return hostPathsIn(text, facts.home, folder);
    },

    url() {
      begin();
      return tunnel && state.phase === "up" ? state.url : "";
    },

    async reach(timeout = 0) {
      const going = begin();
      if (going && timeout > 0) {
        let timer = null;
        await Promise.race([going, new Promise((done) => { timer = setTimeout(done, timeout); })]);
        clearTimeout(timer);
      }
      return tunnel && state.phase === "up" ? state.url : "";
    },

    async alive() {
      const held = tunnel;
      if (!held || state.phase !== "up") return false;
      if (await healthy()) return true;
      if (tunnel !== held) return false;
      state = { phase: "down", error: "the Rex tunnel to " + label + " stopped answering — the machine may have gone to sleep", url: "" };
      log("rex host " + label + ": " + state.error);
      onDown(state.error);
      return false;
    },

    again() {
      failedAt = 0;
      failures = 0;
      return begin();
    },

    stop() {
      leaving = true;
      dropTunnel();
      pinned = "";
      state = { phase: "idle", error: "", url: "" };
    }
  };
}
