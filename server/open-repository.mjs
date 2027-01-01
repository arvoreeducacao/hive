import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { devNull, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

const PROBE_WAIT = 10000;

const SIGN_IN_ASKED = /could not read Username|terminal prompts disabled/i;

const NOBODYS_HOME = join(tmpdir(), `hive-nobody-${randomUUID()}`);

const WINDOWS_DRIVE = /^[A-Za-z]:[\\/]/;

const SCP_LIKE = /^(?:[^@/\\:]+@)?([^/\\:]+):(.+)$/;

export function addressForAStranger(remote) {
  const url = String(remote || "").trim();
  if (!url) return { kind: "unknown", url: "" };
  const scheme = url.match(/^([a-z][a-z0-9+.-]*):\/\//i)?.[1]?.toLowerCase() || "";
  if (scheme === "file") return { kind: "here", url: "" };
  if (scheme) {
    let parsed;
    try { parsed = new URL(url); } catch { return { kind: "unknown", url: "" }; }
    if (!parsed.hostname) return { kind: "unknown", url: "" };
    if (scheme === "http" || scheme === "https") return { kind: "network", url: `${scheme}://${parsed.host}${parsed.pathname}` };
    if (/ssh$/.test(scheme)) return { kind: "network", url: `https://${parsed.hostname}${parsed.pathname}` };
    return { kind: "unknown", url: "" };
  }
  if (WINDOWS_DRIVE.test(url)) return { kind: "here", url: "" };
  const scp = url.match(SCP_LIKE);
  if (scp) return { kind: "network", url: `https://${scp[1]}/${scp[2].replace(/^\/+/, "")}` };
  return { kind: "here", url: "" };
}

async function howThisMachineReachesTheNetwork() {
  try {
    const { stdout } = await run("git", ["config", "--global", "--get-regexp", "^http\\.(proxy|ssl[a-z]+)$"], { cwd: tmpdir() });
    return stdout
      .split("\n")
      .filter(Boolean)
      .flatMap((line) => ["-c", line.replace(" ", "=")]);
  } catch {
    return [];
  }
}

export async function askAsAStranger(url) {
  try {
    await run("git", [...await howThisMachineReachesTheNetwork(), "-c", "credential.helper=", "-c", "http.extraHeader=", "ls-remote", url, "HEAD"], {
      cwd: tmpdir(),
      timeout: PROBE_WAIT,
      env: {
        ...process.env,
        HOME: NOBODYS_HOME,
        XDG_CONFIG_HOME: NOBODYS_HOME,
        GIT_CONFIG_GLOBAL: devNull,
        LC_ALL: "C",
        LANGUAGE: "C",
        GIT_TERMINAL_PROMPT: "0",
        GIT_ASKPASS: "",
        GCM_INTERACTIVE: "never"
      }
    });
    return "open";
  } catch (wrong) {
    if (wrong?.killed) return "silent";
    return SIGN_IN_ASKED.test(String(wrong?.stderr || "")) ? "closed" : "unknown";
  }
}

export function createGate({ ask = askAsAStranger, now = Date.now, remember = 60 * 60 * 1000 } = {}) {
  const open = new Map();
  return {
    pass() {
      const asked = new Map();
      const silent = new Set();
      const look = async (remote) => {
        const { kind, url } = addressForAStranger(remote);
        if (kind === "here") return "closed";
        if (kind === "unknown") return "unknown";
        if (now() - (open.get(url) ?? -Infinity) < remember) return "open";
        const host = new URL(url).host;
        if (!asked.has(url)) asked.set(url, silent.has(host) ? "silent" : await ask(url));
        const answer = asked.get(url);
        if (answer === "silent") {
          silent.add(host);
          return "unknown";
        }
        if (answer === "open") open.set(url, now());
        else open.delete(url);
        return answer;
      };
      return async (remotes) => {
        if (!remotes.length) return "unknown";
        for (const remote of remotes) {
          const answer = await look(remote);
          if (answer !== "closed") return answer;
        }
        return "closed";
      };
    }
  };
}

export async function whyItStaysHere(remotes, gate) {
  const answer = await gate.pass()(remotes);
  if (answer === "closed") return "";
  return answer === "open"
    ? "the repository is public, and this only goes to a private one"
    : "nobody could tell whether the repository is private, so it waits for the next time";
}
