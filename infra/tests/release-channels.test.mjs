import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = new URL("../..", import.meta.url).pathname;
const hasJq = spawnSync("jq", ["--version"]).status === 0;
const skip = !hasJq && "the fake gh filters with jq, and this runner has none";

const FAKE_GH = `#!/usr/bin/env node
const { readFileSync, writeFileSync, appendFileSync } = require("node:fs");
const { spawnSync } = require("node:child_process");
const state = process.env.FAKE_GH_STATE;
const args = process.argv.slice(2);
appendFileSync(process.env.FAKE_GH_LOG, JSON.stringify(args) + "\\n");
const releases = JSON.parse(readFileSync(state, "utf8"));
const save = () => writeFileSync(state, JSON.stringify(releases));
const flag = (name) => { const at = args.indexOf(name); return at < 0 ? undefined : args[at + 1]; };
const valued = (name) => { const hit = args.find((one) => one.startsWith(name + "=")); return hit ? hit.slice(name.length + 1) : undefined; };
const jq = (data, program) => {
  const out = spawnSync("jq", ["-r", program], { input: JSON.stringify(data), encoding: "utf8" });
  if (out.status !== 0) { process.stderr.write(out.stderr); process.exit(1); }
  process.stdout.write(out.stdout);
};
const newest = () => releases.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
if (args[0] === "release" && args[1] === "list") {
  let rows = newest();
  if (args.includes("--exclude-drafts")) rows = rows.filter((r) => !r.draft);
  rows = rows.slice(0, Number(flag("--limit") || 30));
  jq(rows.map((r) => ({ tagName: r.tagName, isPrerelease: r.isPrerelease, isLatest: !!r.isLatest, createdAt: r.createdAt })), flag("--jq"));
} else if (args[0] === "api") {
  jq(newest().map((r) => ({ tag_name: r.tagName, prerelease: r.isPrerelease, draft: !!r.draft, assets: (r.assets || []).map((name) => ({ name })) })), flag("--jq"));
} else if (args[0] === "release" && args[1] === "create") {
  releases.push({ tagName: args[2], isPrerelease: valued("--prerelease") === "true", isLatest: false, createdAt: "2026-10-28T23:59:59Z", assets: [] });
  save();
} else if (args[0] === "release" && args[1] === "upload") {
  const r = releases.find((one) => one.tagName === args[2]);
  r.assets.push(...args.slice(5).map((path) => path.split("/").pop()));
  save();
} else if (args[0] === "release" && args[1] === "delete") {
  releases.splice(releases.findIndex((one) => one.tagName === args[2]), 1);
  save();
}
`;

const stamp = (day, hour) => `2026-10-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00Z`;

function stage(releases) {
  const root = mkdtempSync(join(tmpdir(), "hive-release-channels-"));
  const work = join(root, "repo");
  mkdirSync(join(work, "infra/scripts"), { recursive: true });
  mkdirSync(join(work, "app"), { recursive: true });
  for (const name of ["publish-release.sh", "release-number.sh"]) {
    copyFileSync(join(REPO, "infra/scripts", name), join(work, "infra/scripts", name));
    chmodSync(join(work, "infra/scripts", name), 0o755);
  }
  writeFileSync(join(work, "infra/scripts/release-notes.mjs"), "console.log('notes');\n");
  writeFileSync(join(work, "app/a.txt"), "one\n");
  const git = (...rest) => spawnSync("git", rest, { cwd: work, encoding: "utf8" });
  git("init", "-q");
  git("-c", "user.name=t", "-c", "user.email=t@t", "add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "one");
  const bin = join(root, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "gh"), FAKE_GH);
  chmodSync(join(bin, "gh"), 0o755);
  writeFileSync(join(root, "asset.zip"), "zip");
  const state = join(root, "state.json");
  writeFileSync(state, JSON.stringify(releases));
  const log = join(root, "log.ndjson");
  writeFileSync(log, "");
  const run = (env) => spawnSync("bash", ["infra/scripts/publish-release.sh", join(root, "asset.zip")], {
    cwd: work,
    encoding: "utf8",
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, GITHUB_REPOSITORY: "acme/hive", FAKE_GH_STATE: state, FAKE_GH_LOG: log, RUNNER_TEMP: root, ...env }
  });
  const after = () => JSON.parse(readFileSync(state, "utf8"));
  const calls = () => readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
  return { run, after, calls };
}

const stable = (n, extra = {}) => ({ tagName: `hive-2026.10.${String(n).padStart(2, "0")}-${String(n).padStart(8, "a")}`, isPrerelease: false, createdAt: stamp(n, 10), assets: ["Hive-arm64.zip"], ...extra });
const nightly = (n, extra = {}) => ({ tagName: `hive-nightly-2026.10.${String(n).padStart(2, "0")}-${String(n).padStart(8, "b")}`, isPrerelease: true, createdAt: stamp(n, 12), assets: ["Hive-arm64.zip"], ...extra });

test("a nightly build goes out as a prerelease tagged hive-nightly, and never as the latest", { skip }, () => {
  const { run, after, calls } = stage([stable(1, { isLatest: true }), stable(2)]);
  const done = run({ CHANNEL: "nightly", LATEST: "true" });
  assert.equal(done.status, 0, done.stderr);
  const create = calls().find((args) => args[1] === "create");
  assert.match(create[2], /^hive-nightly-\d{4}\.\d{2}\.\d{2}-[0-9a-f]{8}$/);
  assert.ok(create.includes("--prerelease=true"));
  assert.ok(create.includes("--latest=false"), "a nightly can never become the release everyone downloads");
  assert.match(create[create.indexOf("--title") + 1], /^Hive Nightly \d+$/);
  assert.equal(calls().some((args) => args[1] === "edit"), false);
  assert.equal(after().filter((r) => r.isPrerelease).length, 1);
});

test("a stable build keeps going out the way it always has, whatever nightlies are above it", { skip }, () => {
  const nightlies = Array.from({ length: 12 }, (_, at) => nightly(at + 13));
  const { run, after, calls } = stage([stable(1), stable(2, { isLatest: true }), ...nightlies]);
  const done = run({ LATEST: "true" });
  assert.equal(done.status, 0, done.stderr);
  assert.doesNotMatch(done.stdout, /a newer commit is already released/, "a nightly is not a newer stable");
  const create = calls().find((args) => args[1] === "create");
  assert.match(create[2], /^hive-\d{4}\.\d{2}\.\d{2}-[0-9a-f]{8}$/);
  assert.ok(create.includes("--prerelease=false"));
  assert.match(create[create.indexOf("--title") + 1], /^Hive \d+$/);
  assert.ok(calls().some((args) => args[1] === "edit" && args.includes("--latest")));
  assert.equal(after().filter((r) => r.isPrerelease).length, 12, "a stable build trims stable releases only");
});

test("trimming keeps ten of each channel, and the newest Mac build of each channel survives", { skip }, () => {
  const stables = Array.from({ length: 12 }, (_, at) => stable(at + 1, { assets: at === 0 ? ["Hive-arm64.zip"] : ["Hive.ipa"] }));
  const nightlies = Array.from({ length: 12 }, (_, at) => nightly(at + 13));
  const { run, after } = stage([...stables, ...nightlies]);
  assert.equal(run({ CHANNEL: "nightly" }).status, 0);
  const left = after();
  assert.equal(left.filter((r) => r.isPrerelease).length, 10, "the new nightly plus the nine newest before it");
  assert.equal(left.filter((r) => !r.isPrerelease).length, 12, "a nightly build never deletes a stable release");
  assert.equal(run({}).status, 0);
  const tidy = after();
  const kept = tidy.filter((r) => !r.isPrerelease).map((r) => r.tagName);
  assert.ok(kept.includes(stables[0].tagName), "the only stable Mac build stays, even with newer nightly Mac builds above it");
  assert.equal(kept.length, 11, "the ten newest stable releases, plus the one still carrying the Mac build");
});

test("a channel the script does not know stops the build before it publishes anything", { skip }, () => {
  const { run, calls } = stage([stable(1)]);
  const done = run({ CHANNEL: "beta" });
  assert.equal(done.status, 2);
  assert.match(done.stderr, /CHANNEL is stable or nightly/);
  assert.equal(calls().length, 0);
});

test("a release somebody asked to keep is never trimmed, however old it is", { skip }, () => {
  const stables = Array.from({ length: 14 }, (_, at) => stable(at + 1, { assets: ["Hive-arm64.zip"] }));
  const { run, after } = stage(stables);
  assert.equal(run({ KEEP_RELEASES: `hive-2020.01.01-deadbeef ${stables[0].tagName}` }).status, 0);
  const kept = after().map((one) => one.tagName);
  assert.ok(kept.includes(stables[0].tagName), "the release that was asked to stay is gone");
  assert.ok(!kept.includes(stables[1].tagName), "the one beside it stayed too, so nothing was trimmed at all");
});

test("a build made in one repository can publish in another", { skip }, () => {
  const { run, calls } = stage([stable(1)]);
  assert.equal(run({ RELEASE_REPO: "acme/open-hive" }).status, 0);
  const asked = calls().filter((args) => args.includes("-R")).map((args) => args[args.indexOf("-R") + 1]);
  assert.ok(asked.length > 3);
  assert.deepEqual([...new Set(asked)], ["acme/open-hive"], "part of the release went to the repository that only built it");
});

test("the number of a release only grows, and starts above every one that was out before the history was joined", { skip }, () => {
  const { run, calls } = stage([stable(1)]);
  assert.equal(run({}).status, 0);
  const create = calls().find((args) => args[1] === "create");
  assert.equal(create[create.indexOf("--title") + 1], "Hive 2001", "the app refuses a number lower than its own, so a lower one reaches nobody");
});
