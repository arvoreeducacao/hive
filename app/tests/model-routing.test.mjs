import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ROUTES_KEPT_FOR, awsEnvOf, awsProfilesOf, awsTrouble, runAws, keyAsWritten, keyFromAws, noteRoute, pinRoute, pinnedIn, readRoutes, routerKeyHolder, routesFile, withRoutes } from "../lib/model-routing.mjs";
import { registerRoutingRoutes } from "../routes/routing.mjs";

const home = () => mkdtempSync(join(tmpdir(), "hive-routing-"));

test("each decision is kept per chat with its source, probability and reason, and the chat row carries it", () => {
  const dir = home();
  try {
    noteRoute(dir, "crm-audio", "spawn", { model: "sonnet", source: "router", probability: 0.8612, reason: "routine mission with a clear spec" }, { now: 10 });
    noteRoute(dir, "crm-audio", "turn", { effort: "medium", source: "rule", reason: "short routine message" }, { now: 20 });
    const kept = JSON.parse(readFileSync(routesFile(dir), "utf8"))["crm-audio"];
    assert.deepEqual(kept.spawn, { source: "router", reason: "routine mission with a clear spec", at: 10, model: "sonnet", probability: 0.86 });
    assert.equal(kept.turn.effort, "medium");
    const [row, other] = withRoutes([{ name: "crm-audio" }, { name: "other" }], readRoutes(dir));
    assert.equal(row.route.spawn.model, "sonnet");
    assert.equal(row.route.turn.source, "rule");
    assert.equal(other.route, undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a pin is kept next to the decisions and old chats are dropped after two weeks", () => {
  const dir = home();
  try {
    noteRoute(dir, "old", "turn", { effort: "high", source: "router" }, { now: 1 });
    pinRoute(dir, "mine", "the person picked the effort", { now: ROUTES_KEPT_FOR + 10 });
    assert.equal(pinnedIn(readRoutes(dir), "mine"), true);
    noteRoute(dir, "mine", "turn", { effort: "medium", source: "rule" }, { now: ROUTES_KEPT_FOR + 20 });
    const all = readRoutes(dir);
    assert.equal(all.old, undefined);
    assert.equal(all.mine.pinned, "the person picked the effort");
    assert.equal(noteRoute(dir, "Not A Seat!", "turn", {}), null);
    assert.equal(noteRoute(dir, "mine", "elsewhere", {}), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the key comes from the environment first, then from the hub .env, as a 1Password reference", async () => {
  assert.equal(await keyAsWritten({ env: { HIVE_ROUTER_AI_GATEWAY_API_KEY: " from-env " }, hub: "/nowhere" }), "from-env");
  const text = "A=1\nHIVE_ROUTER_AI_GATEWAY_API_KEY=\"op://Employee/hub-env/HIVE_ROUTER_AI_GATEWAY_API_KEY\"\n";
  assert.equal(await keyAsWritten({ env: {}, hub: "/hub", readText: async () => text }), "op://Employee/hub-env/HIVE_ROUTER_AI_GATEWAY_API_KEY");
  assert.equal(await keyAsWritten({ env: {}, hub: "/hub", readText: async () => { throw new Error("no file"); } }), "");
});

test("the key never makes a caller wait: it answers empty while 1Password is read, then holds the value", async () => {
  let release = null;
  let reads = 0;
  const holder = routerKeyHolder({ written: async () => "op://x", resolve: () => { reads += 1; return new Promise((done) => { release = done; }); } });
  assert.equal(holder.now(), "");
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(holder.now(), "", "still reading, still empty, no second read");
  assert.equal(reads, 1);
  release({ value: "the-key" });
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(holder.now(), "the-key");
});

test("a key that cannot be read is tried again only after a while, and says why", async () => {
  let clock = 0;
  let reads = 0;
  const holder = routerKeyHolder({ written: async () => "", resolve: async () => { reads += 1; return {}; }, now: () => clock, retryMs: 100 });
  holder.now();
  await new Promise((done) => setTimeout(done, 5));
  assert.match(holder.why(), /no HIVE_ROUTER_AI_GATEWAY_API_KEY/);
  holder.now();
  assert.equal(reads, 0);
  clock = 150;
  const failing = routerKeyHolder({ written: async () => "op://x", resolve: async () => { reads += 1; return { error: "locked" }; }, now: () => clock, retryMs: 100 });
  failing.now();
  await new Promise((done) => setTimeout(done, 5));
  assert.match(failing.why(), /locked/);
  failing.now();
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(reads, 1);
});

function routes({ on = true, key = "k", ask }) {
  const dir = home();
  const handlers = new Map();
  registerRoutingRoutes((method, path, handler) => handlers.set(`${method} ${path}`, handler), {
    bodyOf: async (req) => req.body,
    HIVE_HOME: dir,
    isSeatName: (name) => /^[a-z0-9-]+$/.test(name),
    routingOn: async () => on,
    routerKey: () => key,
    ask,
    now: () => 5
  });
  const call = async (path, body) => {
    let said = null;
    let status = 200;
    await handlers.get(`POST ${path}`)({ body }, null, null, (value, code = 200) => { said = value; status = code; });
    return { said, status };
  };
  return { dir, call, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test("the turn door routes, records and honours a pin made through the pin door", async () => {
  const door = routes({ ask: async () => ({ answers: [{ type: "predicate", name: "hardTask", probability: 0.95 }] }) });
  try {
    const hard = await door.call("/api/route/turn", { seat: "crm", text: "Plan the new pipeline across repos." });
    assert.equal(hard.said.effort, "xhigh");
    assert.equal(readRoutes(door.dir).crm.turn.effort, "xhigh");
    await door.call("/api/route/pin", { seat: "crm", reason: "the person typed /effort" });
    const pinned = await door.call("/api/route/turn", { seat: "crm", text: "Plan again." });
    assert.equal(pinned.said.source, "pinned");
    assert.equal(pinned.said.effort, "");
    assert.equal((await door.call("/api/route/turn", { seat: "Bad Name", text: "x" })).status, 400);
  } finally {
    door.done();
  }
});

test("with routing off the doors answer with no change and the subagent keeps the parent model", async () => {
  const door = routes({ on: false, ask: async () => { throw new Error("not asked"); } });
  try {
    assert.equal((await door.call("/api/route/turn", { seat: "crm", text: "ok" })).said.source, "off");
    const sub = await door.call("/api/route/subagent", { seat: "crm", input: { subagent_type: "Explore" } });
    assert.equal(sub.said.model, "");
    assert.equal(readRoutes(door.dir).crm.subagent, undefined);
  } finally {
    door.done();
  }
});

test("the subagent door sends explore to Haiku and records it for the chat details", async () => {
  const door = routes({ ask: async () => ({ error: "timeout" }) });
  try {
    const said = await door.call("/api/route/subagent", { seat: "crm", input: { subagent_type: "Explore", prompt: "find x" }, agents: [] });
    assert.equal(said.said.model, "haiku");
    assert.equal(readRoutes(door.dir).crm.subagent.model, "haiku");
  } finally {
    door.done();
  }
});

test("the steer door decides whether a queued message enters the active turn and records it", async () => {
  const door = routes({ ask: async () => ({ answers: [{ type: "predicate", name: "steerCurrentTurn", probability: 0.91 }] }) });
  try {
    const said = await door.call("/api/route/steer", { seat: "crm", text: "looks like 2 badges overlap", images: 1, context: "Task: polish the badge" });
    assert.equal(said.status, 200);
    assert.equal(said.said.steer, true);
    assert.equal(said.said.action, "steer");
    assert.equal(readRoutes(door.dir).crm.steer.action, "steer");
    assert.equal(readRoutes(door.dir).crm.steer.probability, 0.91);
    assert.equal((await door.call("/api/route/steer", { seat: "Bad Name", text: "x" })).status, 400);
  } finally {
    door.done();
  }
});

test("with no key written down, the key is read from the AWS secret the team names with the hub's own AWS login", async () => {
  const asked = [];
  const said = await keyFromAws({
    run: async (cmd, args) => {
      asked.push([cmd, ...args]);
      return args.includes("missing") ? { ok: false, error: "The config profile (missing) could not be found" } : { ok: true, out: "the-key\n" };
    },
    profiles: ["missing", "team-sso"],
    secret: "team/keys/router",
    region: "us-east-1"
  });
  assert.deepEqual(said, { value: "the-key" });
  assert.deepEqual(asked[1], ["aws", "secretsmanager", "get-secret-value", "--secret-id", "team/keys/router", "--region", "us-east-1", "--query", "SecretString", "--output", "text", "--profile", "team-sso"]);
  const env = "MYSQL_AWS_PROFILE=acme-db\nIDENTITY_POSTGRESQL_AWS_PROFILE=\"acme-db\"\nSLACK_TOKEN=op://Employee/hub-env/SLACK_TOKEN\n";
  assert.deepEqual(awsProfilesOf({ envText: env, hiveProfile: "acme-prd" }), ["acme-db", "acme-prd"]);
  assert.deepEqual(awsProfilesOf({}), []);
});

test("with no AWS secret named, nothing is asked of AWS", async () => {
  let asked = false;
  assert.deepEqual(await keyFromAws({ run: async () => { asked = true; return { ok: true, out: "k" }; } }), { error: "no AWS secret is named for the key" });
  assert.equal(asked, false);
});

test("an AWS failure is said plainly, and a key that cannot be read leaves the holder empty with that reason", async () => {
  const expired = await keyFromAws({ run: async () => ({ ok: false, error: "\nError when retrieving token from sso: Token has expired and refresh failed\n" }), profiles: ["team-sso"], secret: "s" });
  assert.equal(expired.error, "the AWS login expired or is missing (aws sso login)");
  assert.equal(expired.value, undefined);
  assert.equal(awsTrouble("An error occurred (AccessDeniedException) when calling the GetSecretValue operation"), "this AWS login may not read the key");
  assert.equal(awsTrouble("spawn aws ENOENT"), "the aws command is not installed");
  assert.match((await keyFromAws({ run: async () => { throw new Error("spawn aws ENOENT"); }, secret: "s" })).error, /not installed/);
  const missingThenExpired = await keyFromAws({ run: async (cmd, args) => (args.includes("a") ? { ok: false, error: "The config profile (a) could not be found" } : { ok: false, error: "Token has expired" }), profiles: ["a", "b"] , secret: "s" });
  assert.equal(missingThenExpired.error, "the AWS login expired or is missing (aws sso login)", "a real reason wins over a profile that is not here");
  const refused = routerKeyHolder({ written: async () => "", resolve: async () => ({}), fromCloud: async () => expired });
  refused.now();
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(refused.now(), "");
  assert.equal(refused.why(), "no router key: the AWS login expired or is missing (aws sso login)");
});

test("a key the gateway refuses is forgotten and read again at once", async () => {
  let reads = 0;
  const holder = routerKeyHolder({ written: async () => "", resolve: async () => ({}), fromCloud: async () => { reads += 1; return { value: `key-${reads}` }; } });
  holder.now();
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(holder.now(), "key-1");
  holder.forget();
  assert.match(holder.why(), /refused/);
  assert.equal(holder.now(), "");
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(holder.now(), "key-2");
});

test("a key written down wins over the AWS secret, which is then not asked", async () => {
  let cloudAsked = false;
  const holder = routerKeyHolder({ written: async () => "op://x", resolve: async () => ({ value: "from-1password" }), fromCloud: async () => { cloudAsked = true; return { value: "from-aws" }; } });
  holder.now();
  await new Promise((done) => setTimeout(done, 5));
  assert.equal(holder.now(), "from-1password");
  assert.equal(cloudAsked, false);
});

test("aws runs with the profile it is told and never an inherited or empty AWS_PROFILE", async () => {
  assert.deepEqual(awsEnvOf({ PATH: "/bin", AWS_PROFILE: "someone-else", HOME: "/h", EMPTY: undefined }), { PATH: "/bin", HOME: "/h" });
  let seen = null;
  const said = await runAws("aws", ["sts"], { env: { PATH: "/bin", AWS_PROFILE: "undefined" }, run: (cmd, args, options, done) => { seen = options; done(null, "out", ""); } });
  assert.deepEqual(said, { ok: true, out: "out", error: "" });
  assert.equal(seen.env.AWS_PROFILE, undefined);
  assert.equal(seen.timeout, 20000);
  const failed = await runAws("aws", [], { run: (cmd, args, options, done) => done(new Error("exit 255"), "", "Token has expired") });
  assert.deepEqual(failed, { ok: false, out: "", error: "Token has expired" });
});
