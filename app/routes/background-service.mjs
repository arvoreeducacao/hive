import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildWatch, installService, restartService, serviceSupported, servicePaths, uninstallService } from "../lib/background-service.mjs";

const runCommand = (command, args) => new Promise((done, fail) => {
  execFile(command, args, { timeout: 20000 }, (wrong, out, err) => (wrong ? fail(new Error(String(err || wrong.message).trim().split("\n").pop())) : done(String(out || ""))));
});

export function createBackgroundService({ platform = process.platform, home, hiveHome, uid = process.getuid?.() ?? 0, node = process.execPath, appDir, envOf = () => process.env, here = process.env.HIVE_BACKGROUND === "1", run = runCommand, exists = existsSync, read = (file) => { try { return readFileSync(file, "utf8"); } catch { return ""; } }, later = setTimeout, log = () => {} }) {
  const supported = serviceSupported(platform);
  const paths = servicePaths({ home, hiveHome, platform });
  const base = { platform, home, hiveHome, uid, run };

  const state = () => ({ supported, on: supported && exists(paths.unit), here });

  async function turn(on) {
    if (!supported) return { error: "this machine has no background service for the Hive" };
    if (on) {
      await installService({ ...base, node, appDir, env: envOf() });
      log(`background service: installed ${paths.unit}`);
      return { ok: true, ...state() };
    }
    const off = () => uninstallService(base).then(() => log(`background service: removed ${paths.unit}`), (wrong) => log(`background service: could not remove it — ${wrong.message}`));
    if (here) later(off, 300);
    else await off();
    return { ok: true, ...state(), on: false };
  }

  function watchForNewBuild({ every } = {}) {
    if (!here || !supported) return null;
    const stamp = () => `${read(join(appDir, "build.json"))}\n${read(join(hiveHome, "js", "current.json"))}`;
    return buildWatch({ read: stamp, every, onChange: () => {
      log("background service: the app or its js changed, restarting the service");
      restartService(base).catch((wrong) => log(`background service: could not restart — ${wrong.message}`));
    } });
  }

  function register(on, bodyOf) {
    on("GET", "/api/background-service", async (req, res, url, json) => json(state()));
    on("POST", "/api/background-service", async (req, res, url, json) => {
      const body = await bodyOf(req);
      try {
        const done = await turn(body.on === true);
        return done.error ? json(done, 400) : json(done);
      } catch (wrong) {
        return json({ error: String(wrong?.message || wrong) }, 500);
      }
    });
  }

  return { state, turn, watchForNewBuild, register, paths };
}

export function registerBackgroundServiceRoutes(on, context) {
  const service = createBackgroundService(context);
  service.register(on, context.bodyOf);
  service.watchForNewBuild();
  return service;
}
