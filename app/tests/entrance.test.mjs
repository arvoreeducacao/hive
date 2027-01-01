import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEVICE_PAGE, createEntrance, credentialHelperFor, deviceCodeOf, placesOf, progressOf, projectAsked, projectsFrom, reasonOf } from "../lib/entrance.mjs";

const settled = async (holds) => {
  for (let i = 0; i < 400 && !holds(); i += 1) await new Promise((done) => setTimeout(done, 5));
  assert.ok(holds(), "it never got there");
};

function program() {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.killed = false;
  child.kill = () => { child.killed = true; };
  return child;
}

function world(t, over = {}) {
  const home = mkdtempSync(join(tmpdir(), "hive-entrance-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const ran = [];
  const started = [];
  const provider = [];
  const parts = {
    home,
    env: { PATH: "/usr/bin", GH_TOKEN: "x", GITHUB_TOKEN: "y" },
    shr: async (bin, args) => { ran.push([bin, ...args].join(" ")); return over.shr?.(bin, args) || { ok: true, out: "", error: "" }; },
    start: (bin, args, options) => { const child = program(); started.push({ child, said: [bin, ...args].join(" "), args, options }); return child; },
    which: async () => over.gh || "/opt/homebrew/bin/gh",
    agentLook: over.agentLook || (async () => ({ installed: true, signed: false, email: "" })),
    installAgent: over.installAgent || (async () => ({ ok: true })),
    runProvider: async (action, asked) => { provider.push([action, asked]); return over.runProvider?.(action, asked) || { ok: true }; },
    isAgent: (id) => ["claude", "codex"].includes(id),
    wait: async () => { await new Promise((done) => setTimeout(done, 1)); },
    ...over.parts
  };
  return { home, ran, started, provider, env: parts.env, entrance: createEntrance(parts) };
}

test("the code of github is read out of what its program prints", () => {
  assert.equal(deviceCodeOf("! First copy your one-time code: 7F2K-9QXD"), "7F2K-9QXD");
  assert.equal(deviceCodeOf("nothing yet"), "");
});

test("the download only moves forward, and counts its three parts as one", () => {
  assert.equal(progressOf("Cloning into 'hub'..."), 0);
  assert.equal(progressOf("Receiving objects:  50% (1/2)"), 45);
  assert.equal(progressOf("Receiving objects: 100% (2/2)\rResolving deltas:  40% (1/2)"), 92);
  assert.equal(progressOf("Updating files: 100% (9/9)"), 99, "a hundred is said only when the program ends");
});

test("a dropped connection is told apart from every other failure", () => {
  assert.equal(reasonOf("fatal: unable to access: Could not resolve host: github.com"), "network");
  assert.equal(reasonOf("error connecting to github.com"), "network");
  assert.equal(reasonOf("repository not found"), "other");
  assert.equal(reasonOf(undefined), "other");
});

test("a project is accepted by name or by any of its addresses, and nothing else", () => {
  const site = { owner: "ada", name: "site" };
  for (const said of ["ada/site", "https://github.com/ada/site", "github.com/ada/site.git", "git@github.com:ada/site.git", " ada/site/ "]) assert.deepEqual(projectAsked(said), site, said);
  for (const said of ["", "site", "ada/site/tree", "--upload-pack=x/site", "ada/--config", "https://gitlab.com/ada/site"]) assert.equal(projectAsked(said), null, said);
});

test("the project of the team is the one that carries the file of the hive", () => {
  const read = projectsFrom({ data: { viewer: { login: "ada", repositories: { nodes: [
    { name: "hub", pushedAt: "2026-12-01", owner: { login: "school" }, manifest: { oid: "1" } },
    { name: "notes", pushedAt: "", owner: { login: "ada" }, manifest: null },
    { name: "", owner: { login: "ada" } }, null
  ] } } } });
  assert.equal(read.login, "ada");
  assert.deepEqual(read.list.map(({ name, team, mine }) => [name, team, mine]), [["hub", true, false], ["notes", false, true]]);
  assert.equal(projectsFrom({ errors: [] }), null);
});

test("a project already on the computer is found beside the home or one folder down, never inside the private ones", async (t) => {
  const home = mkdtempSync(join(tmpdir(), "hive-places-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  for (const path of ["work/site/.git", "Documents/secret/.git", "hub/.git"]) mkdirSync(join(home, path), { recursive: true });
  const hereOf = await placesOf(home);
  assert.equal(hereOf("site"), join(home, "work", "site"));
  assert.equal(hereOf("hub"), join(home, "hub"));
  assert.equal(hereOf("secret"), "", "opening that folder makes the system ask the person for permission");
});

test("git asks the github program by name when the hive carries it, because its folder changes with the version", () => {
  assert.equal(credentialHelperFor("/Applications/Hive.app/Contents/Resources/tools/gh/bin/gh"), "!gh auth git-credential");
  assert.equal(credentialHelperFor("/home/a/.hive/tools/0123456789ab/gh/bin/gh"), "!gh auth git-credential");
  assert.equal(credentialHelperFor("/opt/homebrew/bin/gh"), "");
});

test("an account that is already there answers without opening anything", async (t) => {
  const { entrance, provider } = world(t, { agentLook: async () => ({ installed: true, signed: true, email: "ada@example.com" }) });
  await entrance.act("agent-sign-in", { agent: "claude" });
  await settled(() => entrance.look().agent.state === "done");
  assert.equal(entrance.look().agent.email, "ada@example.com");
  assert.deepEqual(provider, []);
});

test("an agent nobody installed is installed first, then signed in, and the window closes at the end", async (t) => {
  let signed = false;
  const installed = [];
  const { entrance, provider } = world(t, {
    agentLook: async () => ({ installed: installed.length > 0, signed, email: signed ? "ada@example.com" : "" }),
    installAgent: async (id) => { installed.push(id); return { ok: true }; },
    runProvider: (action) => (action === "sign-in" ? { ok: true, url: "https://sign.in/here" } : action === "screen" ? { open: true, text: "" } : { ok: true })
  });
  assert.equal((await entrance.act("agent-sign-in", { agent: "codex" })).agent.state, "opening");
  await settled(() => entrance.look().agent.state === "waiting");
  assert.deepEqual(installed, ["codex"]);
  assert.equal(entrance.look().agent.url, "https://sign.in/here");
  signed = true;
  await settled(() => entrance.look().agent.state === "done");
  assert.ok(provider.some(([action]) => action === "close"));
});

test("an agent that did not download says so, with the reason", async (t) => {
  const { entrance } = world(t, { agentLook: async () => ({ installed: false, signed: false }), installAgent: async () => ({ error: "npm error network\nnpm error getaddrinfo ENOTFOUND registry" }) });
  await entrance.act("agent-sign-in", { agent: "codex" });
  await settled(() => entrance.look().agent.state === "failed");
  const { at, reason, why } = entrance.look().agent;
  assert.deepEqual([at, reason, why], ["install", "network", "npm error getaddrinfo ENOTFOUND registry"]);
});

test("a sign-in window that ends before the account is there counts as closed", async (t) => {
  const { entrance } = world(t, { runProvider: (action) => (action === "screen" ? { open: false } : { ok: true, url: "" }) });
  await entrance.act("agent-sign-in", { agent: "claude" });
  await settled(() => entrance.look().agent.state === "failed");
  assert.equal(entrance.look().agent.reason, "closed");
});

test("a cancelled sign-in stays cancelled, whatever the old one answers later", async (t) => {
  let answer;
  const { entrance } = world(t, { agentLook: () => new Promise((done) => { answer = done; }) });
  await entrance.act("agent-sign-in", { agent: "claude" });
  await entrance.act("agent-cancel");
  answer({ installed: true, signed: true, email: "late@example.com" });
  await new Promise((done) => setTimeout(done, 10));
  assert.equal(entrance.look().agent, null);
  assert.match((await entrance.act("agent-sign-in", { agent: "nobody" })).error, /no agent/);
});

test("github shows its code, and the account that comes back is ready for git", async (t) => {
  const { entrance, started, ran, env } = world(t, {
    gh: "/x/tools/gh/bin/gh",
    shr: (bin, args) => {
      const said = [bin, ...args].join(" ");
      if (said === "gh api user --jq .login") return { ok: true, out: "ada\n" };
      if (said === "gh api user") return { ok: true, out: JSON.stringify({ login: "ada", id: 7, name: "Ada" }) };
      return null;
    }
  });
  await entrance.act("github-sign-in");
  const [{ child, said, options }] = started;
  assert.match(said, /^gh auth login --hostname github\.com --git-protocol https --web$/);
  assert.equal("GH_TOKEN" in options.env || "GITHUB_TOKEN" in options.env, false, "a token in the environment makes gh refuse to sign in");
  child.stderr.emit("data", "! First copy your one-time code: 7F2K-");
  assert.equal(entrance.look().github.state, "opening");
  child.stderr.emit("data", "9QXD\n");
  assert.deepEqual([entrance.look().github.state, entrance.look().github.code, entrance.look().github.url], ["waiting", "7F2K-9QXD", DEVICE_PAGE]);
  child.emit("close", 0);
  await settled(() => entrance.look().github.state === "done");
  assert.equal(entrance.look().github.login, "ada");
  assert.ok(ran.some((one) => one.includes("credential.https://github.com.helper !gh auth git-credential")));
  assert.ok(ran.includes("git config --global user.name Ada"));
  assert.ok(ran.includes("git config --global user.email 7+ada@users.noreply.github.com"));
  assert.equal("GH_TOKEN" in env, false, "the old token would win over the account that just signed in");
});

test("github says why it failed: the code expired, or the internet dropped", async (t) => {
  for (const [said, reason] of [["the device code expired", "expired"], ["error connecting to github.com", "network"]]) {
    const { entrance, started } = world(t);
    await entrance.act("github-sign-in");
    started[0].child.stderr.emit("data", said);
    started[0].child.emit("close", 1);
    await settled(() => entrance.look().github.state === "failed");
    assert.equal(entrance.look().github.reason, reason);
  }
});

test("a project downloads into its own folder, and says how far it is", async (t) => {
  const { home, entrance, started } = world(t);
  mkdirSync(join(home, "Hive", "site"), { recursive: true });
  const seen = await entrance.act("clone", { owner: "ada", name: "site" });
  assert.equal(seen.clone.folder, join(home, "Hive", "site-2"), "a folder that exists is never written over");
  const [{ child, args, options }] = started;
  assert.deepEqual(args, ["repo", "clone", "ada/site", seen.clone.folder, "--", "--progress"]);
  assert.equal(options.env.GIT_TERMINAL_PROMPT, "0", "a question nobody can see would hold the download for ever");
  child.stderr.emit("data", "Receiving objects:  50% (1/2)\r");
  assert.equal(entrance.look().clone.percent, 45);
  child.emit("close", 0);
  await settled(() => entrance.look().clone.state === "done");
  assert.equal(entrance.look().clone.percent, 100);
});

test("a download that fails says its last line, not the whole progress, and leaves nothing behind", async (t) => {
  const { entrance, started } = world(t);
  await entrance.act("clone", { owner: "ada", name: "site" });
  const { folder } = entrance.look().clone;
  mkdirSync(folder, { recursive: true });
  started[0].child.stderr.emit("data", "Receiving objects: 3% (1/9)\rReceiving objects: 6% (2/9)\rfatal: Could not resolve host: github.com\n");
  started[0].child.emit("close", 128);
  await settled(() => entrance.look().clone.state === "failed");
  assert.deepEqual([entrance.look().clone.reason, entrance.look().clone.why], ["network", "fatal: Could not resolve host: github.com"]);
  assert.equal(existsSync(folder), false);
});

test("a download asked again while the cancelled one is still leaving never shares its folder", async (t) => {
  const { home, entrance, started } = world(t);
  await entrance.act("clone", { owner: "ada", name: "site" });
  await entrance.act("clone-cancel");
  await entrance.act("clone", { owner: "ada", name: "site" });
  const { folder } = entrance.look().clone;
  assert.notEqual(folder, join(home, "Hive", "site"));
  started[0].child.emit("close", 143);
  await settled(() => !existsSync(join(home, "Hive", "site")));
  assert.equal(existsSync(folder), true, "the old download takes only its own folder with it");
});

test("a download asked again after the cancelled one left gets the plain name back", async (t) => {
  const { home, entrance, started } = world(t);
  await entrance.act("clone", { owner: "ada", name: "site" });
  await entrance.act("clone-cancel");
  started[0].child.emit("close", 143);
  await settled(() => !existsSync(join(home, "Hive", "site")));
  await entrance.act("clone", { owner: "ada", name: "site" });
  assert.equal(entrance.look().clone.folder, join(home, "Hive", "site"));
});

test("two downloads asked at once leave one program running", async (t) => {
  const { entrance, started } = world(t);
  await Promise.all([entrance.act("clone", { owner: "ada", name: "site" }), entrance.act("clone", { owner: "ada", name: "site" })]);
  assert.equal(started.length, 1);
  assert.equal(entrance.look().clone.state, "running");
});

test("cancelling a download stops its program", async (t) => {
  const { entrance, started } = world(t);
  await entrance.act("clone", { owner: "ada", name: "site" });
  await entrance.act("clone-cancel");
  assert.equal(started[0].child.killed, true);
  assert.equal(entrance.look().clone, null);
  assert.match((await entrance.act("clone", { owner: "--x", name: "site" })).error, /not the name of a project/);
  assert.equal(started.length, 1, "a strange name never reaches the program");
});

test("the list of projects says which ones are already here, or why it could not come", async (t) => {
  const answer = { data: { viewer: { login: "ada", repositories: { nodes: [{ name: "site", pushedAt: "", owner: { login: "ada" }, manifest: null }] } } } };
  const good = world(t, { shr: () => ({ ok: true, out: JSON.stringify(answer) }) });
  mkdirSync(join(good.home, "work", "site", ".git"), { recursive: true });
  assert.equal((await good.entrance.act("projects")).projects[0].here, join(good.home, "work", "site"));
  const bad = world(t, { shr: () => ({ ok: false, out: "", error: "error connecting to api.github.com" }) });
  assert.equal((await bad.entrance.act("projects")).reason, "network");
  assert.equal((await bad.entrance.act("dance")).error, "unknown action");
});
