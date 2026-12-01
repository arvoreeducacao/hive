import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SERVICE_LABEL, buildWatch, installService, plistFor, servicePaths, unitFor, uninstallService } from "../lib/background-service.mjs";
import { launchPlan, removeSelf } from "../lib/background-launch.mjs";
import { ANOTHER_HIVE_OWNS_THE_SOCKET, githubToken, runInBackground } from "../lib/background-run.mjs";
import { createBackgroundService } from "../routes/background-service.mjs";

const SECRET_ENV = {
  PATH: "/opt/homebrew/bin:/usr/bin:/bin", HIVE_HOME: "/Users/someone/.hive", HIVE_SOCK: "/Users/someone/.hive/hive.sock",
  GH_TOKEN: "ghp_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", GITHUB_TOKEN: "ghp_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", ANTHROPIC_API_KEY: "sk-ant-cccccccc", AWS_SECRET_ACCESS_KEY: "dddddddd", HOME: "/Users/someone"
};
const LEAKS = /ghp_|sk-ant-|dddddddd|TOKEN|API_KEY|SECRET/;

function machine() {
  const home = mkdtempSync(join(tmpdir(), "hive-bg-"));
  const hiveHome = join(home, ".hive");
  const appDir = join(home, "Hive.app", "Contents", "Resources", "app");
  mkdirSync(join(appDir, "lib"), { recursive: true });
  writeFileSync(join(appDir, "lib", "background-launch.mjs"), "export {};\n");
  writeFileSync(join(appDir, "lib", "background-run.mjs"), "export {};\n");
  const ran = [];
  const run = async (command, args) => { ran.push([command, ...args].join(" ")); return ""; };
  return { home, hiveHome, appDir, ran, run };
}

test("the plist and the systemd unit carry PATH, the Hive home, the socket and the log, and no token or key", () => {
  const plist = plistFor({ node: "/opt/homebrew/bin/node", launcher: "/Users/someone/.hive/background/launch.mjs", appDir: "/Applications/Hive.app/Contents/Resources/app", env: SECRET_ENV, log: "/Users/someone/.hive/logs/background-server.log" });
  assert.doesNotMatch(plist, LEAKS);
  assert.deepEqual([...plist.matchAll(/<key>(PATH|HIVE_HOME|HIVE_SOCK|HOME)<\/key>/g)].map((m) => m[1]), ["PATH", "HIVE_HOME", "HIVE_SOCK"]);
  assert.match(plist, new RegExp(`<string>${SERVICE_LABEL}</string>`));
  assert.match(plist, /<key>StandardOutPath<\/key>\s*<string>\/Users\/someone\/\.hive\/logs\/background-server\.log<\/string>/);
  assert.match(plist, /<string>--app<\/string>\s*<string>\/Applications\/Hive\.app\/Contents\/Resources\/app<\/string>/, "the app path is recorded for the check at start");
  const unit = unitFor({ node: "/usr/bin/node", launcher: "/home/someone/.hive/background/launch.mjs", appDir: "/opt/Hive/resources/app", env: SECRET_ENV, log: "/home/someone/.hive/logs/background-server.log" });
  assert.doesNotMatch(unit, LEAKS);
  assert.equal(unit.match(/^Environment=/gm).length, 3);
});

test("turning it on writes the unit and a launcher outside the app, then starts it; off removes both before the bootout", async () => {
  const m = machine();
  const paths = await installService({ platform: "darwin", home: m.home, hiveHome: m.hiveHome, uid: 501, node: "/usr/local/bin/node", appDir: m.appDir, env: SECRET_ENV, run: m.run });
  assert.equal(paths.unit, join(m.home, "Library", "LaunchAgents", `${SERVICE_LABEL}.plist`));
  assert.ok(existsSync(paths.unit) && existsSync(paths.launcher));
  assert.ok(!paths.launcher.startsWith(m.appDir), "the launcher survives the app being deleted");
  assert.doesNotMatch(readFileSync(paths.unit, "utf8"), LEAKS);
  assert.deepEqual(m.ran, [`launchctl bootstrap gui/501 ${paths.unit}`]);
  await uninstallService({ platform: "darwin", home: m.home, hiveHome: m.hiveHome, uid: 501, run: async (command, args) => { m.ran.push([command, ...args].join(" ")); assert.equal(existsSync(paths.unit), false, "the plist is gone before the job is booted out"); } });
  assert.equal(existsSync(paths.launcher), false);
  assert.equal(m.ran.at(-1), `launchctl bootout gui/501/${SERVICE_LABEL}`);

  const linux = machine();
  await installService({ platform: "linux", home: linux.home, hiveHome: linux.hiveHome, uid: 1000, node: "/usr/bin/node", appDir: linux.appDir, env: SECRET_ENV, run: linux.run });
  assert.deepEqual(linux.ran, ["systemctl --user daemon-reload", "systemctl --user enable --now hive-server.service"]);
});

test("a service whose app was uninstalled boots itself out, removes its plist and launcher, and exits", () => {
  const m = machine();
  assert.deepEqual(launchPlan(["node", "launch.mjs", "--app", m.appDir]), { act: "run", appDir: m.appDir });
  assert.equal(launchPlan(["node", "launch.mjs", "--app", join(m.home, "Trash", "Hive.app")]).act, "remove");
  assert.equal(launchPlan(["node", "launch.mjs"]).act, "remove");
  const removed = [];
  const ran = [];
  removeSelf({ platform: "darwin", home: "/Users/someone", uid: 501, launcher: "/Users/someone/.hive/background/launch.mjs", remove: (file) => removed.push(file), run: (command, args) => ran.push([command, ...args].join(" ")) });
  assert.deepEqual(removed, [`/Users/someone/Library/LaunchAgents/${SERVICE_LABEL}.plist`, "/Users/someone/.hive/background/launch.mjs"]);
  assert.deepEqual(ran, [`launchctl bootout gui/501/${SERVICE_LABEL}`]);
  const linuxRan = [];
  removeSelf({ platform: "linux", home: "/home/someone", uid: 1000, launcher: "/home/someone/.hive/background/launch.mjs", remove: () => {}, run: (command, args) => linuxRan.push(args.join(" ")) });
  assert.deepEqual(linuxRan, ["--user disable hive-server.service", "--user daemon-reload", "--user stop hive-server.service"]);
});

test("the background server fetches the GitHub token itself at start, and waits while the app's own server holds the socket", async () => {
  const asked = [];
  const say = async (shell, args) => { asked.push(args.join(" ")); return args[1] === "gh auth token" ? "gho_eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee" : ""; };
  assert.equal(await githubToken({ shell: "/bin/zsh", say }), "gho_eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee");
  assert.equal(asked.at(-1), "-lc gh auth token", "the login shell variable first, then gh, which reads the Keychain");

  const answers = [true, true, false, false];
  const starts = [];
  const codes = [ANOTHER_HIVE_OWNS_THE_SOCKET, 1];
  const waits = [];
  const code = await runInBackground({
    appDir: "/Applications/Hive.app/Contents/Resources/app",
    env: { HIVE_SOCK: "/tmp/hive.sock", HIVE_HOME: "/tmp/hive", PATH: "/usr/bin" },
    answers: async () => answers.shift() ?? false,
    token: async () => "ghp_ffffffffffffffffffffffffffffffffffff",
    serverDir: () => "/Applications/Hive.app/Contents/Resources/app",
    start: async (asked) => { starts.push(asked); return codes.shift(); },
    wait: async (ms) => { waits.push(ms); },
    log: () => {}
  });
  assert.equal(code, 1, "a crash goes back to launchd, which starts it again");
  assert.equal(starts.length, 2, "a server that found the socket taken waits and tries again");
  assert.equal(waits.filter((ms) => ms === 15000).length, 2, "it waited while the app's server answered");
  assert.equal(starts[0].env.GH_TOKEN, "ghp_ffffffffffffffffffffffffffffffffffff");
  assert.equal(starts[0].env.HIVE_BACKGROUND, "1");
});

test("the route turns the service on without a token in the plist, and off from inside the service only after answering", async () => {
  const m = machine();
  const later = [];
  const service = createBackgroundService({ platform: "darwin", home: m.home, hiveHome: m.hiveHome, uid: 501, node: "/usr/local/bin/node", appDir: m.appDir, envOf: () => SECRET_ENV, here: false, run: m.run, later: (fn) => later.push(fn) });
  assert.deepEqual(service.state(), { supported: true, on: false, here: false });
  const on = await service.turn(true);
  assert.equal(on.on, true);
  assert.doesNotMatch(readFileSync(service.paths.unit, "utf8"), LEAKS);
  const inside = createBackgroundService({ platform: "darwin", home: m.home, hiveHome: m.hiveHome, uid: 501, appDir: m.appDir, here: true, run: m.run, later: (fn) => later.push(fn) });
  const off = await inside.turn(false);
  assert.equal(off.on, false);
  assert.equal(existsSync(service.paths.unit), true, "the reply goes out first");
  await later[0]();
  assert.equal(existsSync(service.paths.unit), false);
  assert.match((await createBackgroundService({ platform: "win32", home: m.home, hiveHome: m.hiveHome, appDir: m.appDir, run: m.run }).turn(true)).error, /no background service/);
});

test("a new app or a new js package restarts the service, so it never keeps running the old code", () => {
  let stamp = "build 1";
  let tick = null;
  let changes = 0;
  buildWatch({ read: () => stamp, later: (fn) => { tick = fn; return { unref() {} }; }, onChange: () => { changes += 1; } });
  tick();
  assert.equal(changes, 0);
  stamp = "build 2";
  tick();
  assert.equal(changes, 1);
  assert.equal(servicePaths({ home: "/h", hiveHome: "/h/.hive", platform: "linux" }).unit, "/h/.config/systemd/user/hive-server.service");
});

test("a window keeps a server: when the one it found goes away it starts its own, and a start that found the socket taken does not stop it from trying again", () => {
  const main = readFileSync(fileURLToPath(new URL("../main.js", import.meta.url)), "utf8");
  const keep = main.slice(main.indexOf("async function keepAServer() {"), main.indexOf("async function watch() {"));
  assert.match(keep, /if \(server \|\| quitting \|\| spawnedHere\) return;/);
  assert.match(keep, /if \(await answering\(\)\) \{ goneTicks = 0; return; \}/);
  assert.match(keep, /await startServer\(\);/);
  assert.match(main, /if \(code === ANOTHER_HIVE_OWNS_THE_PORT\) spawnedHere = false;\n\s+if \(code === ANOTHER_HIVE_OWNS_THE_PORT\) return;/);
  assert.match(main, /clock = setInterval\(\(\) => \{ watch\(\); keepAServer\(\); \}, 3000\);/);
});
