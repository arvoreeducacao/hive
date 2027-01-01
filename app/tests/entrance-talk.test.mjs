import test from "node:test";
import assert from "node:assert/strict";
import { app } from "./dom.mjs";

const { AGENTS, partOf, talkOf } = await app("entrance-talk");

const base = {
  at: "name", name: "", first: "", dev: "", nameError: "", s: null, live: {}, had: { agent: false, github: false },
  agent: "claude", other: false, agentAsked: false, agentOk: false, agentEmail: "", bare: false,
  githubAsked: false, githubOk: false, githubSkipped: false, githubLogin: "", copied: false,
  projects: null, projectsError: "", found: null, offer: null, browsed: false, answer: "", project: null, rows: [], find: "", pointed: 0, typed: "", folderError: "", setupError: "",
  missing: [], missingPassed: false, serverPassed: false, serverSeen: false, serverShown: "", serverUrl: "", serverError: "",
  model: { value: "", options: [] }, busy: false, pastesAlone: false
};
const ada = { ...base, name: "Ada Lovelace", first: "Ada" };
const talk = (more) => talkOf({ ...ada, ...more });
const words = (seen) => seen.lines.map((line) => [line.strong, line.text, line.code].filter(Boolean).join(" ")).join("\n");
const acts = (seen) => (seen.reply.buttons || []).map((one) => one.act);

test("the first screen asks one thing: the name", () => {
  const seen = talkOf(base);
  assert.equal(seen.opening, true);
  assert.equal(seen.asks, "Hi! What is your name?");
  assert.deepEqual(seen.steps.map((one) => one.state), ["now", "next", "next", "next"]);
});

test("the name comes back in the talk, and Claude is the first thing offered", () => {
  const seen = talk({ at: "agent" });
  assert.match(words(seen), /Ada Lovelace\nNice to meet you, Ada\. I work with your Claude account\./);
  assert.deepEqual(acts(seen), ["agent-sign-in", "agents"]);
  assert.equal(seen.steps[1].label, "Claude");
});

test("another agent takes the place of Claude in the steps and in the talk", () => {
  const seen = talk({ at: "agents", other: true });
  assert.deepEqual(seen.reply.buttons.filter((one) => one.act === "agent-sign-in").map((one) => one.value), Object.keys(AGENTS).filter((id) => id !== "claude"));
  const waiting = talk({ at: "agent-wait", other: true, agent: "codex", agentAsked: true, live: { agent: { id: "codex", state: "waiting", url: "https://sign.in" } } });
  assert.equal(waiting.steps[1].label, "Codex");
  assert.ok(waiting.lines.some((line) => line.kind === "terminal" && line.agent === "codex"));
  assert.equal(waiting.reply.paste, null, "its own terminal takes the code");
});

test("Claude takes the code of the page in a field, unless the app reads it alone", () => {
  const live = { agent: { id: "claude", state: "waiting", url: "https://sign.in" } };
  assert.equal(talk({ at: "agent-wait", agentAsked: true, live }).reply.paste.act, "agent-code");
  assert.equal(talk({ at: "agent-wait", agentAsked: true, live, pastesAlone: true }).reply.paste, null);
});

test("a failure says what happened and always leaves a way on", () => {
  const agent = talk({ at: "agent-failed", agentAsked: true, live: { agent: { id: "claude", state: "failed", at: "sign-in", reason: "network" } } });
  assert.match(words(agent), /Claude did not confirm the sign-in\nThe internet dropped halfway/);
  assert.deepEqual(acts(agent), ["agent-sign-in", "agents", "bare"]);
  const github = talk({ at: "github-failed", agentOk: true, githubAsked: true, live: { github: { state: "failed", reason: "expired" } } });
  assert.match(words(github), /The code expired before you used it/);
  assert.deepEqual(acts(github), ["github-sign-in", "github-skip"]);
  const clone = talk({ at: "clone-failed", project: { name: "site" }, live: { clone: { state: "failed", reason: "other", why: "fatal: no space left" } } });
  assert.match(words(clone), /site did not finish downloading\nfatal: no space left/);
  assert.deepEqual(acts(clone), ["clone-again", "folder"]);
});

test("a computer that already has both accounts is told so, and goes straight to the project", () => {
  const seen = talk({ at: "project-offer", had: { agent: true, github: true }, agentOk: true, agentEmail: "ada@example.com", githubOk: true, githubLogin: "ada", offer: { name: "hub" }, projects: [{ name: "hub" }, { name: "site" }] });
  assert.match(words(seen), /This computer already has your accounts/);
  assert.doesNotMatch(words(seen), /Now GitHub/);
  assert.match(words(seen), /I found hub, the project of your team/);
  assert.deepEqual(acts(seen), ["download", "browse", "folder"]);
});

test("without github the project is a folder of the computer", () => {
  const seen = talk({ at: "project-none", githubSkipped: true });
  assert.match(words(seen), /Not now\nWhich folder will you work in\?/);
  assert.deepEqual(acts(seen), ["folder"]);
  assert.deepEqual(acts(talk({ at: "project-none", githubOk: true, projectsError: "network" })), ["projects", "folder"], "a list that did not come can be asked again");
});

test("the server only shows up in the steps for the person who has one", () => {
  assert.equal(talk({ at: "ready", project: { name: "hub" } }).steps.length, 4);
  const missing = talk({ at: "missing", serverSeen: true, project: { name: "hub" }, missing: [{ name: "kubectl", says: "reaches it", command: "brew install kubectl" }] });
  assert.equal(missing.steps.at(-1).label, "Server");
  assert.ok(missing.lines.some((line) => line.kind === "command" && line.command === "brew install kubectl"));
  const key = talk({ at: "server-key", serverSeen: true, project: { name: "hub" }, s: { ownerKey: "ssh-ed25519 AAAA" } });
  assert.match(words(key), /HIVE_OWNER_KEY="ssh-ed25519 AAAA"/);
  assert.doesNotMatch(words(key), /kubectl|allowed_signers/);
  assert.match(words(talk({ at: "server", serverSeen: true, project: { name: "hub" }, serverShown: "hive.example.com" })), /has not answered yet/);
});

test("the end is the first message, and only a person without an agent gets the door instead", () => {
  const seen = talk({ at: "ready", project: { name: "hub" }, model: { value: "opus", options: [{ value: "opus", label: "Opus" }] } });
  assert.equal(seen.reply.kind, "first");
  assert.equal(seen.reply.model.value, "opus");
  assert.equal(seen.skip, "Go to the Hive");
  const bare = talk({ at: "ready", bare: true, project: { name: "hub" } });
  assert.deepEqual(acts(bare), ["leave", "tour"]);
  assert.equal(bare.skip, "");
});

test("every stop has a part, a way on, and a key of its own", () => {
  const stops = ["agent", "agents", "agent-wait", "agent-failed", "github", "github-wait", "github-failed", "project-look", "project-none", "project-folder", "project-list", "cloning", "clone-failed", "setup-failed", "missing", "server", "server-key", "server-claude", "server-code", "ready"];
  for (const at of stops) {
    const seen = talk({ at, project: { name: "hub" } });
    assert.equal(seen.reply.key, at);
    assert.notEqual(partOf(at), "name", at);
    assert.ok(seen.reply.kind !== "actions" || seen.reply.buttons.length, `${at} leaves the person with nothing to press`);
    const keys = seen.lines.map((line) => line.key);
    assert.equal(new Set(keys).size, keys.length, `${at} repeats a line`);
  }
});
