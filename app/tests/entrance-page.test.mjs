import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { app, until, views } from "./dom.mjs";

const world = {};
const asked = [];
const LIVE = { agent: null, github: null, clone: null };
const PROJECTS = [
  { owner: "school", name: "hub", pushedAt: "", team: true, mine: false, here: "" },
  { owner: "ada", name: "Anotações", pushedAt: "2026-12-20T12:00:00Z", team: false, mine: true, here: "" },
  { owner: "ada", name: "site", pushedAt: "2025-01-03T12:00:00Z", team: false, mine: true, here: "/home/ada/site" }
];

const machine = (over = {}) => ({ ok: true, wantsCluster: false, deps: [], aws: { ok: true }, cluster: { ok: true }, gh: { ok: false, detail: "" }, claude: { loggedIn: false, email: "" }, ...over });
const onboarding = (over = {}) => ({ dev: "ada", hub: "", configHub: "", hubLooks: { ok: false, why: "that folder does not exist" }, wantsServer: false, machine: machine(), setup: { ok: false }, server: { wanted: false }, signature: {}, claudeOnServer: {}, ownerKey: "", serverGuide: "", sandbox: false, ...over });

globalThis.fetch = async (url, options = {}) => {
  const path = String(url);
  const body = options.body ? JSON.parse(options.body) : null;
  if (path.startsWith("/api/entrance") || path.startsWith("/api/onboarding/action")) asked.push(body?.action || "look");
  const answer = await (async () => {
    if (path.startsWith("/api/entrance") && body) return world.act(body);
    if (path.startsWith("/api/entrance")) return { finished: false, fresh: true, ...world.live };
    if (path.startsWith("/api/onboarding/action")) return world.onboard(body);
    if (path.startsWith("/api/onboarding")) {
      const hub = new URL(path, "http://hive").searchParams.get("hub");
      return hub ? { ...world.state, hub, hubLooks: world.folder(hub) } : world.state;
    }
    if (path === "/api/macs") return world.mac(body);
    if (path.startsWith("/api/catalog")) return { models: [{ value: "default", label: "Default (recommended)", isDefault: true }, { value: "opus", label: "Opus" }] };
    if (path.startsWith("/api/providers")) return { providers: [] };
    if (path.startsWith("/api/config")) return { config: { avatar: body?.config?.avatar, wear: body?.config?.wear } };
    return {};
  })();
  return { ok: true, status: 200, json: async () => answer, text: async () => JSON.stringify(answer) };
};

const { $ } = await app("core");
await views();
const { closeWelcome, entranceNow, openWelcome, pushedSay, rowsFor, welcomeKeys } = await app("entrance");

const host = $("welcome");
const opened = [];
window.open = (url) => { opened.push(url); return null; };
const at = (name) => until(() => entranceNow().at === name).then(() => assert.equal(entranceNow().at, name));
const press = (act, value) => {
  const button = [...host.querySelectorAll(`[data-en="${act}"]`)].find((one) => value === undefined || one.dataset.value === value);
  assert.ok(button, `no button for ${act}`);
  button.click();
};
const send = (id, text) => {
  const input = $(id);
  assert.ok(input, `no field ${id}`);
  input.value = text;
  input.closest("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
};
const words = () => host.querySelector(".en-talk")?.textContent || "";
const signedIn = () => onboarding({ machine: machine({ claude: { loggedIn: true, email: "ada@example.com" }, gh: { ok: true, detail: "ada" } }) });

beforeEach(() => {
  closeWelcome();
  asked.length = 0;
  opened.length = 0;
  Object.assign(world, {
    live: { ...LIVE },
    state: onboarding(),
    folder: () => ({ ok: true, instructions: true }),
    act: async ({ action }) => (action === "projects" ? { ok: true, projects: PROJECTS } : { ok: true, ...world.live }),
    onboard: async ({ action, hub }) => {
      if (action !== "setup") return { ok: true };
      world.state = { ...world.state, hub, configHub: hub, setup: { ok: true } };
      return { ok: true };
    }
  });
});

test("the first opening goes from the name to the first message in one talk", async () => {
  openWelcome();
  assert.equal(host.hidden, false);
  assert.ok($("en-name"));
  send("en-name", "  Ada   Lovelace ");
  await at("agent");
  assert.match(words(), /Ada Lovelace/);
  world.act = async ({ action }) => {
    if (action === "agent-sign-in") world.live = { ...world.live, agent: { id: "claude", state: "done", email: "ada@example.com" } };
    if (action === "github-sign-in") world.live = { ...world.live, github: { state: "done", login: "ada" } };
    if (action === "clone") world.live = { ...world.live, clone: { state: "done", folder: "/home/ada/Hive/hub", name: "hub" } };
    return action === "projects" ? { ok: true, projects: PROJECTS } : { ok: true, ...world.live };
  };
  press("agent-sign-in", "claude");
  await at("github");
  press("github-sign-in");
  await at("project-offer");
  assert.match(words(), /I found hub, the project of your team/);
  press("download");
  await at("ready");
  assert.match(words(), /All set, Ada\. What shall we do first\?/);
  assert.ok(asked.includes("setup") && asked.includes("finish"));
  await until(() => $("en-model"));
  assert.deepEqual([...$("en-model").options].map((one) => one.value), ["default", "opus"]);
});

test("an empty name asks again instead of moving on", async () => {
  openWelcome();
  send("en-name", "   ");
  assert.equal(entranceNow().at, "name");
  assert.equal($("en-name").getAttribute("aria-invalid"), "true");
  assert.match($("en-name-error").textContent, /Write your name/);
});

test("a computer that already has both accounts skips them", async () => {
  world.state = signedIn();
  openWelcome();
  send("en-name", "Ada");
  await at("project-offer");
  assert.match(words(), /This computer already has your accounts/);
  assert.equal(asked.includes("agent-sign-in"), false);
});

test("a look at the server while the download is starting does not call it a failure", async () => {
  world.state = signedIn();
  let start;
  const act = world.act;
  world.act = (body) => (body.action === "clone" ? new Promise((done) => { start = done; }) : act(body));
  openWelcome();
  send("en-name", "Ada");
  await at("project-offer");
  press("download");
  await at("cloning");
  await new Promise((done) => setTimeout(done, 1300));
  assert.equal(entranceNow().at, "cloning", "the server had not heard of the download yet");
  world.live = { ...world.live, clone: { state: "running", percent: 40, name: "hub", folder: "/x" } };
  start({ ok: true, ...world.live });
  await until(() => /40%/.test(words()));
  assert.match(words(), /40%/);
});

test("a cancelled wait does not come back when its answer arrives late", async () => {
  let answer;
  world.act = ({ action }) => (action === "agent-sign-in" ? new Promise((done) => { answer = done; }) : Promise.resolve({ ok: true, ...LIVE }));
  openWelcome();
  send("en-name", "Ada");
  await at("agent");
  press("agent-sign-in", "claude");
  await at("agent-wait");
  welcomeKeys({ key: "Escape", target: host, preventDefault() {} });
  assert.equal(entranceNow().at, "agent");
  answer({ ok: true, agent: { id: "claude", state: "done", email: "late@example.com" }, github: null, clone: null });
  await new Promise((done) => setTimeout(done, 30));
  assert.equal(entranceNow().at, "agent");
  assert.ok(asked.includes("agent-cancel"));
});

test("the list of projects is searched without accents and answers to the arrows", async () => {
  world.state = signedIn();
  openWelcome();
  send("en-name", "Ada");
  await at("project-offer");
  press("browse");
  await at("project-list");
  assert.deepEqual(rowsFor("anotacoes").map((one) => one.name), ["Anotações"]);
  assert.deepEqual(rowsFor("https://github.com/grace/compiler.git").map((one) => one.key), ["grace/compiler"], "an address that is not on the list can still be downloaded");
  assert.deepEqual(rowsFor("nothing like this"), []);
  const find = $("en-find");
  welcomeKeys({ key: "ArrowUp", target: find, preventDefault() {} });
  assert.equal(entranceNow().pointed, 2, "up from the first goes to the last");
  welcomeKeys({ key: "Enter", target: find, preventDefault() {} });
  await at("ready");
  assert.equal(entranceNow().project.path, "/home/ada/site", "a project already on the computer is used where it is");
  assert.equal(asked.includes("clone"), false);
});

test("without github the person writes the folder, and a wrong one is said on the spot", async () => {
  world.state = onboarding({ machine: machine({ claude: { loggedIn: true, email: "" } }) });
  world.folder = (hub) => (hub === "/home/ada/work" ? { ok: true } : { ok: false, why: "that folder does not exist" });
  openWelcome();
  send("en-name", "Ada");
  await at("github");
  press("github-skip");
  await at("project-none");
  press("folder");
  await at("project-folder");
  send("en-folder", "work");
  assert.match($("en-field-error").textContent, /Write the whole path/);
  send("en-folder", "/home/ada/nowhere");
  await until(() => /does not exist/.test($("en-field-error")?.textContent || ""));
  assert.match($("en-field-error").textContent, /does not exist/);
  send("en-folder", "/home/ada/work");
  await at("ready");
  assert.equal(entranceNow().project.name, "work");
});

test("a setup the server refuses says why and can be tried again", async () => {
  world.state = signedIn();
  world.act = async ({ action }) => (action === "projects" ? { ok: true, projects: [PROJECTS[2]].map((one) => ({ ...one, team: true })) } : { ok: true, ...LIVE });
  const setup = world.onboard;
  world.onboard = async (body) => (body.action === "setup" ? { error: "missing dependencies: tmux" } : { ok: true });
  openWelcome();
  send("en-name", "Ada");
  await at("project-found");
  press("use-found");
  await at("setup-failed");
  assert.match(words(), /missing dependencies: tmux/);
  world.onboard = setup;
  press("setup-again");
  await at("ready");
});

test("a computer that is already set up keeps its short name, however the person writes theirs", async () => {
  world.state = { ...signedIn(), hub: "/home/ada/hub", configHub: "/home/ada/hub", hubLooks: { ok: true, instructions: true }, setup: { ok: true, config: true, key: true } };
  const sent = [];
  const setup = world.onboard;
  world.onboard = async (body) => { sent.push(body); return setup(body); };
  openWelcome();
  send("en-name", "Ada Lovelace");
  await at("project-found");
  assert.equal(entranceNow().dev, "ada");
  press("folder");
  await at("project-folder");
  send("en-folder", "/home/ada/other");
  await at("ready");
  assert.deepEqual(sent.find((one) => one.action === "setup"), { action: "setup", name: "ada", hub: "/home/ada/other" });
});

test("the server and the missing programs only stop the person who has them, and both can be passed", async () => {
  world.state = { ...signedIn(), hub: "/home/ada/hub", configHub: "/home/ada/hub", hubLooks: { ok: true, instructions: true }, setup: { ok: true }, wantsServer: true, server: { wanted: true, answers: false, url: "https://hive.example.com", error: "" } };
  world.state.machine.deps = [{ name: "tmux", ok: false, needed: true, why: "every session lives in a tmux window", install: "brew install tmux" }, { name: "kubectl", ok: false, needed: false, why: "", install: "" }];
  openWelcome();
  send("en-name", "Ada");
  await at("project-found");
  press("use-found");
  await at("missing");
  assert.match(words(), /brew install tmux/);
  assert.doesNotMatch(words(), /kubectl/);
  press("pass-missing");
  await at("server");
  assert.match(words(), /hive\.example\.com/);
  press("pass-server");
  await at("ready");
});

test("skipping leaves at once and stops what was waiting", async () => {
  openWelcome();
  send("en-name", "Ada");
  await at("agent");
  world.act = async () => ({ ok: true, ...LIVE, agent: { id: "claude", state: "waiting", url: "https://sign.in" } });
  press("agent-sign-in", "claude");
  await at("agent-wait");
  press("skip");
  assert.equal(host.hidden, true);
  assert.ok(asked.includes("agent-cancel"));
});

test("how long ago a project moved is said in words", () => {
  const now = Date.parse("2026-12-28T15:00:00");
  assert.equal(pushedSay("2026-12-28T09:00:00", now), "today");
  assert.equal(pushedSay("2026-12-27T23:00:00", now), "yesterday");
  assert.equal(pushedSay("2026-12-25T10:00:00", now), "3 days ago");
  assert.equal(pushedSay("2026-11-02T10:00:00", now), "November 2");
  assert.equal(pushedSay("2025-01-03T10:00:00", now), "January 3, 2025");
  assert.equal(pushedSay("", now), "");
});

test("someone who already uses the Hive on another computer opens it from the first screen", async () => {
  const asks = [];
  const shown = [];
  world.mac = (body) => {
    asks.push(body);
    if (!body.code) return { error: "the code has eight letters", reason: "no-code" };
    return body.code === "KRQ7F2MJ" ? { mac: { id: "aaaaaaaaaaaa", name: "mini", state: "waiting" } } : { error: "that code is wrong or expired", reason: "wrong-code" };
  };
  openWelcome();
  assert.equal(host.querySelector('[data-en="mac"]'), null, "a browser has no window to open another computer in");
  closeWelcome();
  window.hiveOtherMac = { open: async (id) => { shown.push(id); return { ok: true }; } };
  try {
    openWelcome();
    press("mac");
    await at("mac");
    send("en-mac", "https://hive.example.com/");
    await at("mac-code");
    assert.match(words(), /hive\.example\.com/);
    send("en-mac-code", "ZZZZZZZZ");
    await until(() => entranceNow().macError);
    assert.match(host.textContent, /That code does not work any more/);
    send("en-mac-code", "KRQ7F2MJ");
    await at("mac-open");
    assert.deepEqual(shown, ["aaaaaaaaaaaa"]);
    assert.deepEqual(asks.at(-1), { address: "https://hive.example.com/", code: "KRQ7F2MJ" });
    press("mac-show");
    assert.equal(shown.length, 2);
    window.hiveOtherMac.open = async () => { throw new Error("no window"); };
    press("mac-show");
    await until(() => /Its window did not open/.test(host.textContent));
    press("mac-leave");
    await at("name");
    assert.ok($("en-name"), "this computer can still be set up");
  } finally {
    delete window.hiveOtherMac;
  }
});
