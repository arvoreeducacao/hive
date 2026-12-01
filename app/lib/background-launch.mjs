import { execFileSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const LABEL = "dev.hive.background-server";
const UNIT = "hive-server.service";

export function launchPlan(argv, { exists = existsSync } = {}) {
  const at = argv.indexOf("--app");
  const appDir = at >= 0 ? String(argv[at + 1] || "") : "";
  if (!appDir || !exists(join(appDir, "lib", "background-run.mjs"))) return { act: "remove", appDir };
  return { act: "run", appDir };
}

export function removeSelf({ launcher, platform = process.platform, home = homedir(), uid = process.getuid?.() ?? 0, remove = (file) => rmSync(file, { force: true }), run = (command, args) => { try { execFileSync(command, args, { stdio: "ignore" }); } catch {} } }) {
  if (platform === "darwin") {
    remove(join(home, "Library", "LaunchAgents", `${LABEL}.plist`));
    remove(launcher);
    run("launchctl", ["bootout", `gui/${uid}/${LABEL}`]);
    return;
  }
  run("systemctl", ["--user", "disable", UNIT]);
  remove(join(home, ".config", "systemd", "user", UNIT));
  remove(launcher);
  run("systemctl", ["--user", "daemon-reload"]);
  run("systemctl", ["--user", "stop", UNIT]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const plan = launchPlan(process.argv);
  if (plan.act === "remove") {
    console.log(`hive background: the app is gone from ${plan.appDir || "(no path)"}, so the service removes itself`);
    removeSelf({ launcher: fileURLToPath(import.meta.url) });
    process.exit(0);
  }
  const { runInBackground } = await import(pathToFileURL(join(plan.appDir, "lib", "background-run.mjs")).href);
  process.exitCode = await runInBackground({ appDir: plan.appDir });
}
