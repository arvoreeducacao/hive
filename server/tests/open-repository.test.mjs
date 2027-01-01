import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addressForAStranger, askAsAStranger, createGate, whyItStaysHere } from "../open-repository.mjs";

const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

function checkout(root, name, branch, origin) {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  execFileSync("git", ["init", "-q", "-b", "main", dir], { stdio: "ignore" });
  git(dir, "config", "user.email", "seat@hive");
  git(dir, "config", "user.name", "seat");
  git(dir, "remote", "add", "origin", origin);
  writeFileSync(join(dir, "a.txt"), "one");
  git(dir, "add", "-A");
  git(dir, "commit", "-qm", "one");
  git(dir, "checkout", "-qb", branch);
  return dir;
}

function bareRemote(root, name) {
  const remote = join(root, name);
  mkdirSync(remote, { recursive: true });
  execFileSync("git", ["init", "--bare", "-q", remote], { stdio: "ignore" });
  return remote;
}

async function gitOverHttp(root) {
  const code = `
    const { createServer } = require("node:http");
    const { readFile } = require("node:fs");
    createServer((req, res) => {
      const path = decodeURIComponent(req.url.split("?")[0]);
      if (path.startsWith("/closed.git")) { res.writeHead(401, { "www-authenticate": 'Basic realm="git"' }); return res.end(); }
      if (path.startsWith("/broken.git")) { res.writeHead(500); return res.end(); }
      readFile(${JSON.stringify(root)} + path, (wrong, data) => { res.writeHead(wrong ? 404 : 200); res.end(data); });
    }).listen(0, "127.0.0.1", function () { console.log(this.address().port); });
  `;
  const child = spawn(process.execPath, ["-e", code], { stdio: ["ignore", "pipe", "inherit"] });
  const port = await new Promise((done) => child.stdout.once("data", (said) => done(Number(String(said).trim()))));
  return { url: `http://127.0.0.1:${port}`, stop: () => child.kill() };
}

test("every way of writing a remote becomes the address a stranger would open, with no account in it", () => {
  const network = (url) => ({ kind: "network", url });
  assert.deepEqual(addressForAStranger("https://github.com/acme/hive.git"), network("https://github.com/acme/hive.git"));
  assert.deepEqual(addressForAStranger("https://somebody:word@github.com/acme/hive"), network("https://github.com/acme/hive"));
  assert.deepEqual(addressForAStranger("git@github.com:acme/hive.git"), network("https://github.com/acme/hive.git"));
  assert.deepEqual(addressForAStranger("ssh://git@github.com:22/acme/hive.git"), network("https://github.com/acme/hive.git"));
  for (const path of ["/srv/git/hive.git", "../hive.git", "file:///srv/git/hive.git", "C:\\git\\hive.git"]) {
    assert.equal(addressForAStranger(path).kind, "here", path);
  }
  for (const odd of ["", "git://example.com/hive.git", "ext::sh -c x"]) {
    assert.notEqual(addressForAStranger(odd).kind, "here", odd);
  }
});

test("a repository that answers a stranger is open, one that asks for a sign-in is closed, and a failure is neither", async () => {
  const root = mkdtempSync(join(tmpdir(), "hive-open-"));
  const dir = checkout(root, "work", "side", bareRemote(root, "open.git"));
  git(dir, "push", "-q", "origin", "main", "side");
  git(join(root, "open.git"), "update-server-info");
  const web = await gitOverHttp(root);
  try {
    assert.equal(await askAsAStranger(`${web.url}/open.git`), "open");
    assert.equal(await askAsAStranger(`${web.url}/closed.git`), "closed");
    assert.equal(await askAsAStranger(`${web.url}/broken.git`), "unknown");
  } finally {
    web.stop();
  }
  assert.equal(await askAsAStranger(`${web.url}/open.git`), "unknown", "a server that is gone was taken for a closed one");
});

test("every push address has to be closed, a closed answer is never kept for the next pass, and a silent host is asked once", async () => {
  const asked = [];
  const answers = { "https://a.example/one": "closed", "https://a.example/two": "open" };
  const gate = createGate({ ask: (url) => { asked.push(url); return answers[url] || "silent"; } });
  const first = gate.pass();
  assert.equal(await first(["https://a.example/one"]), "closed");
  assert.equal(await first(["https://a.example/one", "https://a.example/two"]), "open");
  assert.equal(await first([]), "unknown", "a checkout with no address was let through");
  assert.equal(asked.length, 2, "one pass asked the same address twice");

  answers["https://a.example/one"] = "open";
  assert.equal(await gate.pass()(["https://a.example/one"]), "open", "a repository that was opened kept receiving pushes");

  asked.length = 0;
  const slow = gate.pass();
  assert.equal(await slow(["https://b.example/one"]), "unknown");
  assert.equal(await slow(["https://b.example/two"]), "unknown");
  assert.deepEqual(asked, ["https://b.example/one"], "a host that does not answer held the pass more than once");
});

test("the account of this machine is not what answers", async () => {
  const root = mkdtempSync(join(tmpdir(), "hive-open-"));
  const web = await gitOverHttp(root);
  const home = join(root, "home");
  mkdirSync(home);
  writeFileSync(join(home, ".gitconfig"), `[credential]\n\thelper = "!touch ${join(root, "asked")}; echo username=me; echo password=word"\n`);
  const before = { HOME: process.env.HOME, GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL };
  process.env.HOME = home;
  delete process.env.GIT_CONFIG_GLOBAL;
  try {
    assert.equal(await askAsAStranger(`${web.url}/closed.git`), "closed");
    assert.equal(existsSync(join(root, "asked")), false, "the question went out with this machine's own sign-in");
  } finally {
    process.env.HOME = before.HOME;
    if (before.GIT_CONFIG_GLOBAL !== undefined) process.env.GIT_CONFIG_GLOBAL = before.GIT_CONFIG_GLOBAL;
    web.stop();
  }
});

test("whoever writes to a shared repository is told why the push waited", async () => {
  const page = ["https://example.com/acme/pages.git"];
  assert.equal(await whyItStaysHere(page, createGate({ ask: async () => "closed" })), "");
  assert.match(await whyItStaysHere(page, createGate({ ask: async () => "open" })), /public/);
  assert.match(await whyItStaysHere(page, createGate({ ask: async () => "unknown" })), /next time/);
  assert.match(await whyItStaysHere([], createGate({ ask: async () => "closed" })), /next time/);
});
