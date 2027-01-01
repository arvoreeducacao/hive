import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LINUX, LOCK, MAC, WINDOWS } from "./fetch-tools.mjs";

export const NODE_MAJOR = 22;
export const SETTLED_MS = 5 * 24 * 60 * 60 * 1000;

const FROM_GITHUB = {
  git: [
    { repo: "desktop/dugite-native", names: { [MAC]: /macOS-arm64\.tar\.gz$/, [LINUX]: /ubuntu-x64\.tar\.gz$/ } },
    { repo: "git-for-windows/git", names: { [WINDOWS]: /^PortableGit-.*-64-bit\.7z\.exe$/ } }
  ],
  gh: [{ repo: "cli/cli", names: { [MAC]: /_macOS_arm64\.zip$/, [LINUX]: /_linux_amd64\.tar\.gz$/, [WINDOWS]: /_windows_amd64\.zip$/ } }],
  tmux: [{ repo: "tmux/tmux-builds", names: { [MAC]: /-macos-arm64\.tar\.gz$/, [LINUX]: /-linux-x86_64\.tar\.gz$/ } }]
};

const NODE_FILES = { [MAC]: "darwin-arm64.tar.gz", [LINUX]: "linux-x64.tar.gz", [WINDOWS]: "win-x64.zip" };

const settled = (date, now) => now - Date.parse(date) >= SETTLED_MS;

const plain = (tag) => String(tag).replace(/^v/, "");

export function newestRelease(releases, now) {
  return releases
    .filter((one) => !one.draft && !one.prerelease && settled(one.published_at, now))
    .sort((one, other) => Date.parse(other.published_at) - Date.parse(one.published_at))[0] || null;
}

export function buildsOf(release, names) {
  const builds = {};
  for (const [target, name] of Object.entries(names)) {
    const asset = release.assets.find((one) => name.test(one.name));
    const sha256 = /^sha256:([0-9a-f]{64})$/.exec(asset?.digest || "")?.[1];
    if (!sha256) throw new Error(`${release.tag_name} has no ${target} build with a checksum`);
    builds[target] = { url: asset.browser_download_url, sha256 };
  }
  return builds;
}

export function newestNode(index, now) {
  return index.find((one) => one.version.startsWith(`v${NODE_MAJOR}.`) && settled(one.date, now))?.version || "";
}

export function nodeBuilds(version, sums) {
  const builds = {};
  for (const [target, end] of Object.entries(NODE_FILES)) {
    const name = `node-${version}-${end}`;
    const sha256 = sums.split("\n").map((line) => line.trim().split(/\s+/)).find(([, file]) => file === name)?.[0];
    if (!/^[0-9a-f]{64}$/.test(sha256 || "")) throw new Error(`node ${version} names no checksum for ${name}`);
    builds[target] = { url: `https://nodejs.org/dist/${version}/${name}`, sha256 };
  }
  return builds;
}

async function read(url, as = "json") {
  const headers = url.startsWith("https://api.github.com/") && process.env.GH_TOKEN ? { authorization: `Bearer ${process.env.GH_TOKEN}` } : {};
  const said = await fetch(url, { headers, signal: AbortSignal.timeout(60000) });
  if (!said.ok) throw new Error(`${url} answered ${said.status}`);
  return said[as]();
}

export async function newestTools(held, { now = Date.now(), readUrl = read } = {}) {
  const node = async () => {
    const version = newestNode(await readUrl("https://nodejs.org/dist/index.json"), now);
    return version ? { version: plain(version), builds: nodeBuilds(version, await readUrl(`https://nodejs.org/dist/${version}/SHASUMS256.txt`, "text")) } : held.node;
  };
  const fromGithub = async (tool, places) => {
    const found = await Promise.all(places.map(async ({ repo, names }) => ({ names, release: newestRelease(await readUrl(`https://api.github.com/repos/${repo}/releases?per_page=20`), now) })));
    const builds = {};
    for (const { names, release } of found) {
      const kept = () => Object.fromEntries(Object.keys(names).map((target) => [target, held[tool].builds[target]]));
      Object.assign(builds, release ? buildsOf(release, names) : kept());
    }
    const named = found.find((one) => one.release);
    return { version: named ? plain(named.release.tag_name) : held[tool].version, builds };
  };
  const tools = Object.entries(FROM_GITHUB);
  const [nodeNow, ...rest] = await Promise.all([node(), ...tools.map(([tool, places]) => fromGithub(tool, places))]);
  return { node: nodeNow, ...Object.fromEntries(tools.map(([tool], at) => [tool, rest[at]])) };
}

export const changesIn = (held, next) => Object.keys(next)
  .filter((tool) => JSON.stringify(held[tool]) !== JSON.stringify(next[tool]))
  .map((tool) => (held[tool]?.version === next[tool].version ? `${tool} (another build of ${next[tool].version})` : `${tool} ${held[tool]?.version || "none"} to ${next[tool].version}`));

async function sumsHold(held, next) {
  const known = new Set(Object.values(held).flatMap((tool) => Object.values(tool.builds).map((one) => one.sha256)));
  const fresh = Object.values(next).flatMap((tool) => Object.values(tool.builds)).filter((one) => !known.has(one.sha256));
  await Promise.all(fresh.map(async ({ url, sha256 }) => {
    const sum = createHash("sha256").update(Buffer.from(await read(url, "arrayBuffer"))).digest("hex");
    if (sum !== sha256) throw new Error(`${url} does not match its own checksum: ${sha256} promised, ${sum} came`);
  }));
}

export async function takeNewest({ file = LOCK, newest = newestTools, check = sumsHold } = {}) {
  const held = JSON.parse(readFileSync(file, "utf8"));
  const next = await newest(held);
  const changes = changesIn(held, next);
  if (!changes.length) return changes;
  await check(held, next);
  writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  return changes;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  console.log((await takeNewest()).join(", ") || "every tool is already the newest one that settled");
}
