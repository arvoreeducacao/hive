import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const IS_WINDOWS = process.platform === "win32";

export function asTheSystemWritesIt(p) {
  if (!IS_WINDOWS || !p) return p;
  const unix = p.match(/^\/([A-Za-z])\/(.*)$/);
  return unix ? `${unix[1].toUpperCase()}:/${unix[2]}` : p;
}

export const HOME = homedir();
export const HIVE_HOME = process.env.HIVE_HOME || join(HOME, ".hive");
export const SANDBOX = !!process.env.HIVE_SANDBOX;
export const HIVE_ENV_CONFIG = join(HIVE_HOME, "config");

export const DEFAULT_CONTAINER = "workspace";

const GITHUB_REPO_HOME = /^https?:\/\/github\.com\/([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/;

export function repoOfManifest(manifest) {
  const publish = manifest?.build?.publish;
  if (publish?.owner && publish?.repo) return `${publish.owner}/${publish.repo}`;
  const found = GITHUB_REPO_HOME.exec(String(manifest?.homepage || ""));
  return found ? `${found[1]}/${found[2]}` : "";
}

export function releaseRepoOfBuild(here = dirname(fileURLToPath(import.meta.url))) {
  try {
    return repoOfManifest(JSON.parse(readFileSync(join(here, "..", "package.json"), "utf8")));
  } catch {
    return "";
  }
}

export let NS, CONTAINER, AWS_PROFILE, CLUSTER, RELEASE_REPO, DOOR_DOMAIN, HUB_FOLDER, REPO_FOLDER;
export let DEPLOYMENT_DIR, EXPECTED_REPOS, REPOS_OWNER, POKERS, EXTENSIONS_REPO;
export let HUB, DEV, POD, STS, SECRET_NAME, ENV_FILE, POD_HUB, WHATSAPP_DIR;

export function sshHostAsked(env = process.env, config = {}) {
  return String(env.HIVE_SERVER_SSH ?? config.HIVE_SERVER_SSH ?? "").trim();
}

export function urlServerIsWanted(env = process.env, config = {}) {
  const asked = env.HIVE_WANTS_SERVER ?? config.HIVE_WANTS_SERVER;
  if (asked === "0" || asked === "false") return false;
  if (asked === "1" || asked === "true") return true;
  return !!(env.HIVE_SERVER_URL || config.HIVE_SERVER_URL);
}

export function serverIsWanted(env = process.env, config = {}) {
  const asked = env.HIVE_WANTS_SERVER ?? config.HIVE_WANTS_SERVER;
  if (asked === "0" || asked === "false") return false;
  if (asked === "1" || asked === "true") return true;
  return !!(env.HIVE_SERVER_URL || config.HIVE_SERVER_URL || sshHostAsked(env, config));
}

export function clusterIsWanted(env = process.env, config = {}) {
  const asked = env.HIVE_WANTS_CLUSTER ?? config.HIVE_WANTS_CLUSTER;
  if (asked === "0" || asked === "false") return false;
  if (asked === "1" || asked === "true") return true;
  return !!(env.HIVE_POD || config.HIVE_POD);
}

export function hiveLines(text) {
  const env = {};
  for (const line of String(text || "").split("\n")) {
    const m = line.match(/^\s*(HIVE_[A-Z_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "").trim();
  }
  return env;
}

export function readHiveEnvConfig() {
  if (!existsSync(HIVE_ENV_CONFIG)) return {};
  return hiveLines(readFileSync(HIVE_ENV_CONFIG, "utf8"));
}

export function withHub(text, hub) {
  const lines = String(text || "").split("\n").filter((line) => !/^\s*HIVE_HUB=/.test(line));
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return [...lines, `HIVE_HUB=${hub}`, ""].join("\n");
}

export const SHIPPED_DEPLOYMENTS = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "dist", "deployments");

const DEPLOYMENT_FOLDER = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

export const DEPLOYMENT_KEYS = Object.freeze([
  "HIVE_DOOR_DOMAIN", "HIVE_NAMESPACE", "HIVE_POD_CONTAINER",
  "HIVE_AWS_PROFILE", "HIVE_CLUSTER", "HIVE_RELEASE_REPO", "HIVE_REPOS_OWNER", "HIVE_EXPECTED_REPOS",
  "HIVE_POKERS", "HIVE_INTERNAL_DOMAINS", "HIVE_APP_PACKAGES", "HIVE_WHATSAPP_DIR"
]);

function readDefaults(file) {
  try { return existsSync(file) ? hiveLines(readFileSync(file, "utf8")) : null; } catch { return null; }
}

const hasDefaults = (folder) => existsSync(join(folder, "hive.defaults"));

function deploymentOfTheHub(hub) {
  try {
    return readdirSync(hub, { withFileTypes: true })
      .filter((one) => one.isDirectory() && DEPLOYMENT_FOLDER.test(one.name))
      .map((one) => join(hub, one.name))
      .sort()
      .find((folder) => hasDefaults(folder) && !existsSync(join(folder, ".git"))) || "";
  } catch {
    return "";
  }
}

export function deploymentPlaces({ hub = "", repo = "", dir = "" } = {}) {
  const folder = String(dir || "");
  if (!DEPLOYMENT_FOLDER.test(folder)) return [];
  const named = hub ? join(hub, folder) : "";
  const inTheHub = named && !hasDefaults(named) ? deploymentOfTheHub(hub) || named : named;
  return [inTheHub, repo ? join(repo, folder) : ""].filter(Boolean);
}

export function deploymentDefaults(config = {}, { shipped = SHIPPED_DEPLOYMENTS } = {}) {
  const dir = String(config.HIVE_DEPLOYMENT_DIR || "");
  if (!DEPLOYMENT_FOLDER.test(dir)) return {};
  const places = [join(shipped, dir), ...deploymentPlaces({ hub: config.HIVE_HUB, repo: config.HIVE_REPO, dir })];
  const found = places.map((folder) => readDefaults(join(folder, "hive.defaults"))).find(Boolean) || {};
  return Object.fromEntries(DEPLOYMENT_KEYS.filter((key) => found[key]).map((key) => [key, found[key]]));
}

export function deploymentScriptIn({ repo = "", hub = "", dir = "", name = "", exists = existsSync } = {}) {
  if (!name) return "";
  const places = deploymentPlaces({ hub, repo, dir }).map((folder) => join(folder, "scripts", name));
  return places.find((place) => exists(place)) || places[0] || "";
}

export const withDeploymentDefaults = (config = {}, options) => ({ ...deploymentDefaults(config, options), ...config });

export function loadConfig() {
  const file = withDeploymentDefaults(readHiveEnvConfig());
  const pick = (k) => (SANDBOX && k !== "HIVE_HUB" ? "" : process.env[k]) || file[k] || "";
  NS = pick("HIVE_NAMESPACE");
  CONTAINER = pick("HIVE_POD_CONTAINER") || DEFAULT_CONTAINER;
  AWS_PROFILE = pick("HIVE_AWS_PROFILE");
  CLUSTER = pick("HIVE_CLUSTER");
  RELEASE_REPO = pick("HIVE_RELEASE_REPO") || releaseRepoOfBuild();
  DOOR_DOMAIN = pick("HIVE_DOOR_DOMAIN");
  DEPLOYMENT_DIR = pick("HIVE_DEPLOYMENT_DIR");
  REPOS_OWNER = pick("HIVE_REPOS_OWNER");
  EXTENSIONS_REPO = pick("HIVE_EXTENSIONS_REPO") || (REPOS_OWNER ? `${REPOS_OWNER}/hive-extensions` : "");
  EXPECTED_REPOS = pick("HIVE_EXPECTED_REPOS").split(",").map((one) => one.trim()).filter(Boolean);
  POKERS = pick("HIVE_POKERS").split(",").map((one) => one.trim()).filter(Boolean);
  DEV = pick("HIVE_DEV");
  HUB = asTheSystemWritesIt(pick("HIVE_HUB"));
  HUB_FOLDER = pick("HIVE_HUB_FOLDER") || (HUB ? basename(HUB) : "");
  REPO_FOLDER = pick("HIVE_REPO_FOLDER") || basename(pick("HIVE_REPO") || "");
  POD = pick("HIVE_POD");
  STS = POD ? POD.replace(/-\d+$/, "") : "";
  SECRET_NAME = STS ? `${STS}-env` : "";
  ENV_FILE = HUB ? join(HUB, ".env") : "";
  WHATSAPP_DIR = pick("HIVE_WHATSAPP_DIR").replace(/^~(?=$|\/)/, homedir());
  POD_HUB = HUB_FOLDER ? `/workspace/repos/${HUB_FOLDER}` : "/workspace/repos";
}
loadConfig();
