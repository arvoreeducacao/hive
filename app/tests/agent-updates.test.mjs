import test from "node:test";
import assert from "node:assert/strict";
import { AGENT_INSTALLS, AGENT_UPDATES, AUTO_UPDATE_RETRY, agentsToAutoUpdate, autoUpdateSaid, behindOf, createAutoUpdater, bundledWithHive, createLatestVersions, homebrewLatestOf, homebrewOf, installPlanOf, needsOwnPrefix, npmPrefixOf, pathWith, tailOfUpdate, updatePlanOf } from "../lib/agent-updates.mjs";

test("every agent the hive updates also has a way to be installed", () => {
  assert.deepEqual(Object.keys(AGENT_INSTALLS).sort(), Object.keys(AGENT_UPDATES).sort());
});

test("a vendor installer runs through bash, and the folder it fills is known", () => {
  const agy = installPlanOf({ id: "antigravity", home: "/home/a" });
  assert.deepEqual(agy.action, { bin: "bash", args: ["-c", "curl -fsSL https://antigravity.google/cli/install.sh | bash"] });
  assert.deepEqual(agy.dirs, ["/home/a/.local/bin"]);
  assert.deepEqual(installPlanOf({ id: "kimi", home: "/home/a/" }).dirs, ["/home/a/.kimi-code/bin"]);
});

test("an npm agent installs with npm on every system", () => {
  const unix = installPlanOf({ id: "codex" });
  assert.equal(unix.command, "npm install -g --allow-scripts=@openai/codex @openai/codex@latest");
  assert.deepEqual(unix.action, { bin: "bash", args: ["-c", unix.command] });
  const windows = installPlanOf({ id: "gemini", windows: true });
  assert.equal(windows.action.bin, "powershell");
  assert.equal(windows.action.args.at(-1), "npm install -g --allow-scripts=@google/gemini-cli @google/gemini-cli@latest");
});

test("an npm agent goes to the person's own folder when npm keeps its programs somewhere it cannot stay", () => {
  assert.equal(needsOwnPrefix({ prefix: "/opt/homebrew", writable: true }), false);
  assert.equal(needsOwnPrefix({ prefix: "/usr/local", writable: false }), true, "node from its own installer keeps this folder for the administrator");
  assert.equal(needsOwnPrefix({ prefix: "/Applications/Hive.app/Contents/Resources/tools/node", writable: true }), true, "the next version of the hive replaces this folder");
  assert.equal(needsOwnPrefix({ prefix: "/home/a/.hive/tools/0123456789ab/node", writable: true }), true);
  assert.equal(needsOwnPrefix({ prefix: "", writable: true }), true);
  const own = installPlanOf({ id: "codex", home: "/home/a", ownPrefix: true });
  assert.equal(own.command, 'npm install -g --prefix "$HOME/.local" --allow-scripts=@openai/codex @openai/codex@latest');
  assert.deepEqual(own.dirs, ["/home/a/.local/bin"]);
  assert.deepEqual(installPlanOf({ id: "kimi", home: "/home/a", ownPrefix: true }), installPlanOf({ id: "kimi", home: "/home/a" }), "only npm has a prefix");
  assert.doesNotMatch(installPlanOf({ id: "codex", windows: true, ownPrefix: true }).command, /--prefix/);
});

test("every agent has an installer on windows too, and its folder comes from the environment", () => {
  const env = { USERPROFILE: "C:\\Users\\a", LOCALAPPDATA: "C:\\Users\\a\\AppData\\Local" };
  for (const id of Object.keys(AGENT_INSTALLS)) assert.ok(installPlanOf({ id, windows: true, env }).action, `${id} has no windows installer`);
  assert.equal(installPlanOf({ id: "cursor", windows: true, env }).action.args.at(-1), "irm 'https://cursor.com/install?win32=true' | iex");
  assert.deepEqual(installPlanOf({ id: "antigravity", windows: true, env }).dirs, ["C:\\Users\\a\\AppData\\Local\\agy\\bin"]);
  assert.deepEqual(installPlanOf({ id: "claude", windows: true, env }).dirs, ["C:\\Users\\a\\.local\\bin"]);
  assert.deepEqual(installPlanOf({ id: "kimi", windows: true, env: {} }).dirs, []);
  assert.equal(installPlanOf({ id: "nobody" }).action, null);
});

test("the folder an installer fills joins the PATH once", () => {
  assert.equal(pathWith("/usr/bin:/bin", ["/home/a/.local/bin"]), "/usr/bin:/bin:/home/a/.local/bin");
  assert.equal(pathWith("/usr/bin:/home/a/.local/bin", ["/home/a/.local/bin"]), "/usr/bin:/home/a/.local/bin");
  assert.equal(pathWith("C:\\x", ["C:\\y"], ";"), "C:\\x;C:\\y");
});

test("an agent the native installer put on the machine updates through its own command", () => {
  const codex = updatePlanOf({ id: "codex", path: "/home/a/.local/bin/codex", real: "/home/a/.codex/packages/standalone/releases/0.153.1-x86_64-unknown-linux-musl/bin/codex", binary: "codex" });
  assert.deepEqual(codex.action, { bin: "/home/a/.local/bin/codex", args: ["update"] });
  const opencode = updatePlanOf({ id: "opencode", path: "/home/a/.opencode/bin/opencode", real: "/home/a/.opencode/bin/opencode", binary: "opencode" });
  assert.deepEqual(opencode.action.args, ["upgrade"]);
  const claude = updatePlanOf({ id: "claude", path: "/home/a/.local/bin/claude", real: "/home/a/.local/share/claude/versions/2.1.282", binary: "claude" });
  assert.deepEqual(claude.action.args, ["update"]);
});

test("an npm global install updates with npm, against the prefix that holds it", () => {
  const plan = updatePlanOf({ id: "codex", path: "/usr/local/bin/codex", real: "/usr/local/lib/node_modules/@openai/codex/bin/codex.js", binary: "codex" });
  assert.equal(plan.action.bin, "npm");
  assert.deepEqual(plan.action.args, ["install", "-g", "--prefix", "/usr/local", "--allow-scripts=@openai/codex", "@openai/codex@latest"]);
  assert.equal(npmPrefixOf("/repo/node_modules/x/lib/node_modules/@openai/codex/bin", "@openai/codex"), "");
});

test("an agent whose updater finds its own install gets the click even where the hive cannot tell", () => {
  const codex = updatePlanOf({ id: "codex", path: "/Users/art/.bun/bin/codex", real: "/Users/art/.bun/install/global/node_modules/@openai/codex/bin/codex.js", binary: "codex" });
  assert.deepEqual(codex.action, { bin: "/Users/art/.bun/bin/codex", args: ["update"] });
  const opencode = updatePlanOf({ id: "opencode", path: "/opt/weird/opencode", real: "/opt/weird/opencode", binary: "opencode" });
  assert.deepEqual(opencode.action.args, ["upgrade"]);
});

test("an install the hive cannot prove, of an agent that cannot find its own, stays a command to copy", () => {
  const plan = updatePlanOf({ id: "kiro", path: "/opt/weird/kiro-cli", real: "/opt/weird/kiro-cli", binary: "kiro-cli" });
  assert.equal(plan.action, null);
  assert.equal(plan.command, "kiro-cli update --non-interactive");
});

test("the claude that came inside the hive does not offer an update of its own", () => {
  const real = "/opt/Hive/resources/server/node_modules/@anthropic-ai/claude-agent-sdk-linux-x64/claude";
  assert.equal(bundledWithHive(real), true);
  const plan = updatePlanOf({ id: "claude", path: real, real, binary: "claude" });
  assert.equal(plan.action, null);
  assert.equal(plan.bundled, true);
  assert.equal(bundledWithHive("/home/a/.cache/hive/claude/claude-agent-sdk-linux-x64-0.3.280-1/claude"), true);
});

test("behind means the newest version is higher, not just different", () => {
  assert.equal(behindOf("0.153.1", "0.157.0"), true);
  assert.equal(behindOf("1.18.32", "1.18.32"), false);
  assert.equal(behindOf("2.1.283", "2.1.282"), false);
  assert.equal(behindOf("", "1.0.0"), false);
  assert.equal(behindOf("1.0.0", ""), false);
});

test("the newest version is asked once an hour, and an agent with no package is never asked", async () => {
  let asked = 0;
  let clock = 0;
  const latestOf = createLatestVersions({
    now: () => clock,
    fetchImpl: async (url) => { asked += 1; assert.match(url, /registry\.npmjs\.org\/@openai%2Fcodex\/latest$/); return { ok: true, json: async () => ({ version: "0.157.0" }) }; },
  });
  assert.equal(await latestOf("codex"), "0.157.0");
  assert.equal(await latestOf("codex"), "0.157.0");
  assert.equal(asked, 1);
  clock = 3600001;
  await latestOf("codex");
  assert.equal(asked, 2);
  assert.equal(await latestOf("kiro"), "");
  assert.equal(asked, 2);
});

test("a registry that does not answer leaves the version unknown instead of failing", async () => {
  const latestOf = createLatestVersions({ fetchImpl: async () => { throw new Error("offline"); } });
  assert.equal(await latestOf("opencode"), "");
});

test("what an updater printed reaches the screen without its spinner", () => {
  const raw = "│\n●  From 1.18.30 → 1.18.32\n\u001b[?25l│\n◒  Upgrading\u001b[999D\u001b[J◐  Upgrading.\u001b[999D\u001b[J◇  Upgrade complete\n\u001b[?25h│\n└  Done";
  assert.equal(tailOfUpdate(raw), "●  From 1.18.30 → 1.18.32\n◇  Upgrade complete\n└  Done");
});

test("an updater that asks before installing is told the answer up front", () => {
  const kiro = updatePlanOf({ id: "kiro", path: "/home/a/.local/bin/kiro-cli", real: "/home/a/.local/bin/kiro-cli", binary: "kiro-cli" });
  assert.deepEqual(kiro.action.args, ["update", "--non-interactive"]);
  const kimi = updatePlanOf({ id: "kimi", path: "/home/a/.kimi-code/bin/kimi", real: "/home/a/.kimi-code/bin/kimi", binary: "kimi" });
  assert.deepEqual(kimi.action.args, ["upgrade", "--yes"]);
});

test("an agent Homebrew installed updates with brew, cask or formula", () => {
  const codex = updatePlanOf({ id: "codex", path: "/opt/homebrew/bin/codex", real: "/opt/homebrew/Caskroom/codex/0.153.4/codex-aarch64-apple-darwin", binary: "codex" });
  assert.deepEqual(codex.action, { bin: "brew", args: ["upgrade", "--cask", "codex"] });
  assert.equal(codex.command, "brew upgrade --cask codex");
  const claude = updatePlanOf({ id: "claude", path: "/opt/homebrew/bin/claude", real: "/opt/homebrew/Caskroom/claude-code/2.1.270/claude", binary: "claude" });
  assert.deepEqual(claude.action.args, ["upgrade", "--cask", "claude-code"]);
  const opencode = updatePlanOf({ id: "opencode", path: "/usr/local/bin/opencode", real: "/usr/local/Cellar/opencode/1.18.30/bin/opencode", binary: "opencode" });
  assert.deepEqual(opencode.action.args, ["upgrade", "opencode"]);
});

test("npm globals under a Homebrew node stay npm's, not brew's", () => {
  const plan = updatePlanOf({ id: "codex", path: "/opt/homebrew/bin/codex", real: "/opt/homebrew/Cellar/node/22.1.0/lib/node_modules/@openai/codex/bin/codex.js", binary: "codex" });
  assert.equal(plan.action.bin, "npm");
  assert.equal(homebrewOf("/opt/homebrew/Cellar/node/22.1.0/bin/node"), null);
});

test("an agent from Homebrew is compared with what brew can deliver, not with npm", async () => {
  const asked = [];
  const latestOf = createLatestVersions({
    fetchImpl: async () => { throw new Error("npm must not be asked"); },
    runBrew: async (args) => { asked.push(args.join(" ")); return JSON.stringify({ casks: [{ version: "0.156.0,build7" }] }); },
  });
  const plan = { brew: { kind: "cask", name: "codex" } };
  assert.equal(await latestOf("codex", plan), "0.156.0");
  assert.equal(await latestOf("codex", plan), "0.156.0");
  assert.deepEqual(asked, ["info --json=v2 --cask codex"]);
  assert.equal(homebrewLatestOf(JSON.stringify({ formulae: [{ versions: { stable: "1.18.32" } }] }), { kind: "formula" }), "1.18.32");
  assert.equal(homebrewLatestOf("not json", { kind: "cask" }), "");
});

const agent = (over = {}) => ({ id: "claude", enabled: true, installed: true, behind: true, canUpdate: true, updating: false, version: "2.1.300", latest: "2.1.326", ...over });

test("the hive updates on its own only an agent that is on, installed, behind and that it knows how to update", () => {
  const list = [
    agent(),
    agent({ id: "codex", enabled: false }),
    agent({ id: "kiro", canUpdate: false }),
    agent({ id: "kimi", behind: false }),
    agent({ id: "cursor", installed: false }),
    agent({ id: "gemini", updating: true }),
  ];
  assert.deepEqual(agentsToAutoUpdate(list).map((one) => one.id), ["claude"]);
  assert.deepEqual(agentsToAutoUpdate(undefined), []);
});

test("a version the hive already tried waits hours before another try, and a newer one goes at once", () => {
  const now = 10 * AUTO_UPDATE_RETRY;
  const tried = { claude: { latest: "2.1.326", at: now - 60000, error: "EACCES" } };
  assert.deepEqual(agentsToAutoUpdate([agent()], tried, now), []);
  assert.equal(agentsToAutoUpdate([agent()], tried, now + AUTO_UPDATE_RETRY).length, 1);
  assert.equal(agentsToAutoUpdate([agent({ latest: "2.1.327" })], tried, now).length, 1);
});

test("a failed try on its own is told only while that same version is the newest", () => {
  const tried = { claude: { latest: "2.1.326", at: 0, error: "EACCES" }, codex: { latest: "0.1.0", at: 0, error: "" } };
  assert.equal(autoUpdateSaid(tried, "claude", "2.1.326"), "EACCES");
  assert.equal(autoUpdateSaid(tried, "claude", "2.1.327"), "");
  assert.equal(autoUpdateSaid(tried, "codex", "0.1.0"), "");
  assert.equal(autoUpdateSaid(tried, "kiro", "1.0.0"), "");
});

test("the updater runs the same update the button runs, one agent after the other, and remembers what failed", async () => {
  const ran = [];
  const list = [agent(), agent({ id: "codex", version: "0.150.0", latest: "0.156.0" })];
  const updater = createAutoUpdater({
    wanted: async () => true,
    providers: async () => list,
    update: async (id) => { ran.push(id); return id === "codex" ? { error: "EACCES: permission denied" } : { ok: true, after: "2.1.326" }; },
    now: () => 0,
  });
  assert.deepEqual(await updater.run(), [{ id: "claude", error: "", after: "2.1.326" }, { id: "codex", error: "EACCES: permission denied", after: "" }]);
  assert.deepEqual(ran, ["claude", "codex"]);
  assert.equal(updater.said("codex", "0.156.0"), "EACCES: permission denied");
  assert.equal(updater.said("claude", "2.1.326"), "");
  assert.deepEqual(await updater.run(), [], "the same versions are not tried again within the hour");
});

test("the updater does nothing when it is turned off, and a run never overlaps the one before", async () => {
  let asked = 0;
  const off = createAutoUpdater({ wanted: async () => false, providers: async () => { asked += 1; return [agent()]; }, update: async () => ({ ok: true }) });
  assert.deepEqual(await off.run(), []);
  assert.equal(asked, 0);

  let release;
  const held = new Promise((resolve) => { release = resolve; });
  let updates = 0;
  const slow = createAutoUpdater({ wanted: async () => true, providers: async () => [agent()], update: async () => { updates += 1; await held; return { ok: true, after: "2.1.326" }; } });
  const first = slow.run();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(await slow.run(), []);
  release();
  assert.equal((await first).length, 1);
  assert.equal(updates, 1);
});

test("an update that throws is recorded as a failure instead of stopping the round", async () => {
  const updater = createAutoUpdater({
    wanted: async () => true,
    providers: async () => [agent({ id: "kimi" }), agent()],
    update: (id) => { if (id === "kimi") throw new Error("kimi upgrade exploded"); return { ok: true, after: "2.1.326" }; },
    now: () => 0,
  });
  const done = await updater.run();
  assert.deepEqual(done.map((one) => [one.id, one.error]), [["kimi", "kimi upgrade exploded"], ["claude", ""]]);
});
