import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildsOf, changesIn, newestNode, newestRelease, newestTools, nodeBuilds, SETTLED_MS, takeNewest } from "../scripts/bump-tools.mjs";
import { carryTools } from "../scripts/carry-tools.mjs";
import { GIT_LAUNCHER, isCredentialManager, LINUX, LOCK, MAC, noticeOf, TARGETS, toolsId, WINDOWS } from "../scripts/fetch-tools.mjs";

const HERE = new URL("..", import.meta.url).pathname;
const lock = JSON.parse(readFileSync(LOCK, "utf8"));
const NOW = Date.parse("2026-12-28T12:00:00Z");
const daysAgo = (days) => new Date(NOW - days * 86400000).toISOString();
const SUM = "a".repeat(64);

test("the lock names every program for every system, over https and with its checksum", () => {
  assert.deepEqual(Object.keys(lock), ["node", "git", "gh", "tmux"]);
  for (const [name, tool] of Object.entries(lock)) {
    const targets = name === "tmux" ? [MAC, LINUX] : TARGETS;
    assert.deepEqual(Object.keys(tool.builds).sort(), [...targets].sort(), name);
    for (const { url, sha256 } of Object.values(tool.builds)) {
      assert.match(url, /^https:\/\/(nodejs\.org|github\.com)\//);
      assert.match(sha256, /^[0-9a-f]{64}$/);
    }
  }
  assert.match(noticeOf(Object.entries(lock)), /git .*GPL-2\.0\. Source: https:/);
});

test("a build of each system carries the programs before it packs the app", () => {
  const release = readFileSync(join(HERE, "..", ".github", "workflows", "release.yml"), "utf8");
  const jobs = release.split(/^(?= {2}[a-z][\w-]*:$)/m).filter((job) => job.includes("npm run package-release"));
  assert.equal(jobs.length, 3, "one build for each system");
  for (const job of jobs) {
    const carries = job.indexOf("node infra/scripts/carry-tools.mjs");
    assert.ok(carries > 0 && carries < job.indexOf("npm run package-release"), job.split(":")[0].trim());
  }
});

test("the newest release is the last one that has been out for some days", () => {
  const releases = [
    { tag_name: "v3", published_at: daysAgo(1) },
    { tag_name: "v2.1-rc", published_at: daysAgo(8), prerelease: true },
    { tag_name: "v1", published_at: daysAgo(60) },
    { tag_name: "v2", published_at: daysAgo(9) }
  ];
  assert.equal(newestRelease(releases, NOW).tag_name, "v2");
  assert.equal(newestRelease([releases[0]], NOW), null);
  assert.ok(SETTLED_MS >= 3 * 86400000);
  assert.equal(newestNode([{ version: "v26.1.0", date: daysAgo(30) }, { version: "v22.9.0", date: daysAgo(1) }, { version: "v22.8.0", date: daysAgo(20) }], NOW), "v22.8.0");
});

test("a build without a checksum is refused", () => {
  const release = (digest) => ({ tag_name: "v2", assets: [{ name: "gh_2_macOS_arm64.zip", browser_download_url: "https://github.com/x", digest }] });
  assert.deepEqual(buildsOf(release(`sha256:${SUM}`), { [MAC]: /_macOS_arm64\.zip$/ }), { [MAC]: { url: "https://github.com/x", sha256: SUM } });
  assert.throws(() => buildsOf(release(""), { [MAC]: /_macOS_arm64\.zip$/ }), /checksum/);
  assert.throws(() => buildsOf(release(`sha256:${SUM}`), { [WINDOWS]: /_windows_amd64\.zip$/ }), /checksum/);
  assert.throws(() => nodeBuilds("v22.8.0", `${SUM}  node-v22.8.0-darwin-arm64.tar.gz`), /linux-x64/);
});

test("a place with nothing settled keeps the build of the lock", async () => {
  const readUrl = async (url) => (url.endsWith("index.json") ? [] : []);
  assert.deepEqual(changesIn(lock, await newestTools(lock, { now: NOW, readUrl })), []);
});

function room() {
  const at = mkdtempSync(join(tmpdir(), "hive-lock-"));
  const file = join(at, "tools.json");
  const held = { gh: { version: "1", builds: { [MAC]: { url: "https://github.com/1", sha256: SUM } } } };
  const next = { gh: { version: "2", builds: { [MAC]: { url: "https://github.com/2", sha256: "b".repeat(64) } } } };
  writeFileSync(file, JSON.stringify(held));
  return { at, file, held, next, read: () => JSON.parse(readFileSync(file, "utf8")) };
}

test("a newer program enters the lock only when the file matches its checksum", async () => {
  const { at, file, held, next, read } = room();
  try {
    await assert.rejects(takeNewest({ file, newest: async () => next, check: async () => { throw new Error("another file"); } }), /another file/);
    assert.deepEqual(read(), held);
    assert.deepEqual(await takeNewest({ file, newest: async () => next, check: async () => {} }), ["gh 1 to 2"]);
    assert.deepEqual(read(), next);
  } finally {
    rmSync(at, { recursive: true, force: true });
  }
});

test("a build never stops because of a newer program: it goes back to the ones that already worked", async () => {
  const { at, file, held, next, read } = room();
  const warned = [];
  const warn = (text) => warned.push(text);
  const take = () => takeNewest({ file, newest: async () => next, check: async () => {} });
  const carry = async () => {
    if (read().gh.version === "2") throw new Error("it does not open");
    return { tools: ["gh 1"], said: {} };
  };
  try {
    assert.deepEqual(await carryTools({ file, take, carry, warn }), { changes: [], tools: ["gh 1"], said: {} });
    assert.deepEqual(read(), held);
    assert.match(warned[0], /it does not open/);
    const away = await carryTools({ file, take: async () => { throw new Error("no answer"); }, carry, warn });
    assert.deepEqual(away.tools, ["gh 1"]);
    await assert.rejects(carryTools({ file, take: async () => [], carry: async () => { throw new Error("broken"); }, warn }), /broken/);
  } finally {
    rmSync(at, { recursive: true, force: true });
  }
});

test("another lock or another layout is another set of programs", () => {
  assert.match(toolsId("one", "layout"), /^[0-9a-f]{12}$/);
  assert.notEqual(toolsId("one", "layout"), toolsId("two", "layout"));
  assert.notEqual(toolsId("one", "layout"), toolsId("one", "another layout"));
});

test("git leaves the credential manager out and keeps itself whole", () => {
  for (const name of ["git-credential-manager", "Avalonia.dll", "libSkiaSharp.dylib", "libcoreclr.so", "createdump", "pt-BR"]) assert.equal(isCredentialManager(name), true, name);
  for (const name of ["git", "git-remote-https", "git-lfs", "git-credential-osxkeychain", "git-credential-store", "mergetools"]) assert.equal(isCredentialManager(name), false, name);
});

test("the git that ships finds its own pieces from wherever the app is, and respects what the person set", { skip: process.platform === "win32" }, () => {
  const at = mkdtempSync(join(tmpdir(), "hive git "));
  try {
    for (const folder of ["bin", "libexec/git-core", "ssl"]) mkdirSync(join(at, folder), { recursive: true });
    writeFileSync(join(at, "bin", "git"), GIT_LAUNCHER);
    writeFileSync(join(at, "libexec", "git-core", "git"), '#!/bin/sh\nprintf "%s|%s|%s|%s|%s" "$GIT_EXEC_PATH" "$GIT_CONFIG_SYSTEM" "$GIT_SSL_CAINFO" "$1" "$2"\n');
    writeFileSync(join(at, "ssl", "cacert.pem"), "");
    for (const file of ["bin/git", "libexec/git-core/git"]) chmodSync(join(at, file), 0o755);
    const run = (file, env = {}, cwd = "/") => execFileSync(file, ["log", "two words"], { cwd, env: { PATH: "/usr/bin:/bin", ...env }, encoding: "utf8" });
    const [exec, config, ca, ...args] = run(join(at, "bin", "git")).split("|");
    assert.deepEqual([exec, config, ca, args], [join(at, "libexec/git-core"), join(at, "etc/gitconfig"), join(at, "ssl/cacert.pem"), ["log", "two words"]]);
    assert.equal(run(join(at, "bin", "git"), { GIT_SSL_CAINFO: "/mine.pem", GIT_CONFIG_SYSTEM: "/mine" }).split("|").slice(1, 3).join(), "/mine,/mine.pem");
    assert.ok(run("./git", {}, join(at, "bin")).split("|")[0].endsWith("/libexec/git-core"));
  } finally {
    rmSync(at, { recursive: true, force: true });
  }
});
