import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..");
export const LOCK = join(HERE, "tools.json");
const CACHE = process.env.HIVE_TOOLS_CACHE || join(homedir(), ".cache", "hive-tools");

export const MAC = "mac-arm64";
export const LINUX = "linux-x64";
export const WINDOWS = "win-x64";
export const TARGETS = [MAC, LINUX, WINDOWS];

const HOSTS = { darwin: "mac", linux: "linux", win32: "win" };
export const hostTarget = () => `${HOSTS[process.platform] || process.platform}-${process.arch}`;

const windowsTarget = (target) => target.startsWith("win-");

export const GIT_LAUNCHER = `#!/bin/sh
case $0 in
  /*/bin/git) here=\${0%/bin/git} ;;
  *) here=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd -P) || exit 1 ;;
esac
export GIT_EXEC_PATH="$here/libexec/git-core"
export GIT_TEMPLATE_DIR="$here/share/git-core/templates"
export GIT_CONFIG_SYSTEM="\${GIT_CONFIG_SYSTEM:-$here/etc/gitconfig}"
if [ -f "$here/ssl/cacert.pem" ] && [ -z "\${GIT_SSL_CAINFO:-}" ]; then export GIT_SSL_CAINFO="$here/ssl/cacert.pem"; fi
exec "$GIT_EXEC_PATH/git" "$@"
`;

const CREDENTIAL_MANAGER = [/\.dll$/, /\.dylib$/, /\.so$/, /^createdump$/, /^git-credential-manager/, /^NOTICE$/, /^uninstall\.sh$/, /^(cs|de|es|fr|it|ja|ko|pl|pt-BR|ru|tr|zh-Hans|zh-Hant)$/];

export const isCredentialManager = (name) => CREDENTIAL_MANAGER.some((one) => one.test(name));

const only = (folder) => join(folder, readdirSync(folder).find((name) => !name.startsWith(".")) || "");

const drop = (folder, names) => {
  for (const name of names) rmSync(join(folder, name), { recursive: true, force: true });
};

const LAY = {
  node(unpacked, into, target) {
    const from = only(unpacked);
    drop(from, ["include", "share", "CHANGELOG.md", "README.md"]);
    renameSync(from, into);
    const npm = windowsTarget(target) ? join(into, "node_modules", "npm") : join(into, "lib", "node_modules", "npm");
    writeFileSync(join(npm, "npmrc"), windowsTarget(target) ? "prefix=${APPDATA}\\npm\n" : "prefix=${HOME}/.local\n");
  },
  git(unpacked, into, target) {
    if (windowsTarget(target)) return renameSync(unpacked, into);
    const core = join(unpacked, "libexec", "git-core");
    drop(core, readdirSync(core).filter(isCredentialManager));
    drop(join(unpacked, "bin"), readdirSync(join(unpacked, "bin")));
    writeFileSync(join(unpacked, "bin", "git"), GIT_LAUNCHER);
    chmodSync(join(unpacked, "bin", "git"), 0o755);
    renameSync(unpacked, into);
  },
  gh(unpacked, into, target) {
    const from = windowsTarget(target) ? unpacked : only(unpacked);
    drop(from, ["share"]);
    renameSync(from, into);
  },
  tmux(unpacked, into) {
    mkdirSync(join(into, "bin"), { recursive: true });
    renameSync(join(unpacked, "tmux"), join(into, "bin", "tmux"));
    chmodSync(join(into, "bin", "tmux"), 0o755);
  }
};

export function toolsId(lock = readFileSync(LOCK), layout = readFileSync(fileURLToPath(import.meta.url))) {
  return createHash("sha256").update(lock).update("\0").update(layout).digest("hex").slice(0, 12);
}

const TERMS = {
  node: "MIT and others, see LICENSE in its folder. Source: https://github.com/nodejs/node",
  git: "GPL-2.0. Source: https://github.com/git/git, built by https://github.com/desktop/dugite-native and https://github.com/git-for-windows/git",
  gh: "MIT. Source: https://github.com/cli/cli",
  tmux: "ISC. Source: https://github.com/tmux/tmux, built by https://github.com/tmux/tmux-builds"
};

export const noticeOf = (tools) => `Programs the Hive carries for a computer that does not have them. Each one is its own project, unchanged, under its own terms.\n\n${tools.map(([name, tool]) => `${name} ${tool.version}: ${TERMS[name]}`).join("\n")}\n`;

const sumOf = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function download({ url, sha256 }) {
  const kept = join(CACHE, `${sha256}-${url.split("/").pop()}`);
  if (existsSync(kept) && sumOf(readFileSync(kept)) === sha256) return kept;
  const said = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(600000) });
  if (!said.ok) throw new Error(`${url} answered ${said.status}`);
  const bytes = Buffer.from(await said.arrayBuffer());
  const sum = sumOf(bytes);
  if (sum !== sha256) throw new Error(`${url} is not the file the lock names: expected ${sha256}, got ${sum}`);
  mkdirSync(CACHE, { recursive: true });
  const half = `${kept}.${process.pid}`;
  writeFileSync(half, bytes);
  renameSync(half, kept);
  return kept;
}

const systemTar = () => (process.platform === "win32" ? join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar");

function unpack(file, into) {
  mkdirSync(into, { recursive: true });
  if (!file.endsWith(".7z.exe")) return execFileSync(systemTar(), ["-xf", file, "-C", into], { stdio: ["ignore", "ignore", "inherit"] });
  if (process.platform !== "win32") throw new Error(`${file} opens only on Windows`);
  const runs = join(dirname(into), "git-package.exe");
  cpSync(file, runs);
  return execFileSync(runs, ["-y", `-o${into}`], { stdio: ["ignore", "ignore", "inherit"] });
}

export async function fetchTools({ target = hostTarget(), out = join(REPO, "app", ".tools", target), lock = JSON.parse(readFileSync(LOCK, "utf8")) } = {}) {
  if (!TARGETS.includes(target)) throw new Error(`no tools for ${target} — the lock has ${TARGETS.join(", ")}`);
  const wanted = Object.entries(lock).filter(([, tool]) => tool.builds[target]);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const room = mkdtempSync(join(dirname(out), "unpack-"));
  try {
    const files = await Promise.all(wanted.map(([, tool]) => download(tool.builds[target])));
    wanted.forEach(([name], at) => {
      const unpacked = join(room, name);
      unpack(files[at], unpacked);
      LAY[name](unpacked, join(out, name), target);
    });
    writeFileSync(join(out, "NOTICE.txt"), noticeOf(wanted));
    writeFileSync(join(out, "id"), `${toolsId()}\n`);
  } finally {
    rmSync(room, { recursive: true, force: true });
  }
  return { out, tools: wanted.map(([name, tool]) => `${name} ${tool.version}`) };
}

const PROGRAMS = {
  unix: { node: "node/bin/node", git: "git/bin/git", gh: "gh/bin/gh", tmux: "tmux/bin/tmux" },
  win: { node: "node/node.exe", git: "git/cmd/git.exe", gh: "gh/bin/gh.exe" }
};

export function proveTools({ out, target = hostTarget() }) {
  const programs = PROGRAMS[windowsTarget(target) ? "win" : "unix"];
  const home = mkdtempSync(join(tmpdir(), "hive-tools-"));
  const env = windowsTarget(target)
    ? { SystemRoot: process.env.SystemRoot, APPDATA: join(home, "AppData"), USERPROFILE: home, TEMP: home, PATH: join(process.env.SystemRoot, "System32") }
    : { HOME: home, PATH: "/usr/bin:/bin" };
  const run = (tool, args, more = {}) => execFileSync(join(out, programs[tool]), args, { env: { ...env, ...more }, encoding: "utf8", timeout: 120000, stdio: ["ignore", "pipe", "pipe"] }).trim();
  try {
    const said = { node: run("node", ["--version"]), git: run("git", ["--version"]), gh: run("gh", ["--version"]).split("\n")[0] };
    if (programs.tmux) said.tmux = run("tmux", ["-V"]);
    run("git", ["clone", "--quiet", "--depth", "1", "https://github.com/octocat/Hello-World", join(home, "clone")]);
    if (!existsSync(join(home, "clone", "README"))) throw new Error("the git that ships did not bring a repository");
    if (windowsTarget(target)) said.bash = execFileSync(join(out, "git", "bin", "bash.exe"), ["-c", "echo $BASH_VERSION"], { env, encoding: "utf8" }).trim();
    return said;
  } finally {
    rmSync(home, { recursive: true, force: true, maxRetries: 5 });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const target = process.argv[2] || hostTarget();
  const { out, tools } = await fetchTools({ target });
  console.log(`${out}: ${tools.join(", ")}`);
  if (target === hostTarget()) console.log(JSON.stringify(proveTools({ out })));
}
