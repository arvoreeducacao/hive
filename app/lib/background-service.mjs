import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const SERVICE_LABEL = "dev.hive.background-server";
export const SYSTEMD_UNIT = "hive-server.service";
export const SERVICE_ENV_KEYS = ["PATH", "HIVE_HOME", "HIVE_SOCK"];

export const serviceSupported = (platform = process.platform) => platform === "darwin" || platform === "linux";

export function servicePaths({ home, hiveHome, platform = process.platform }) {
  return {
    unit: platform === "darwin" ? join(home, "Library", "LaunchAgents", `${SERVICE_LABEL}.plist`) : join(home, ".config", "systemd", "user", SYSTEMD_UNIT),
    launcher: join(hiveHome, "background", "launch.mjs"),
    log: join(hiveHome, "logs", "background-server.log")
  };
}

export function serviceEnv(env = {}) {
  return Object.fromEntries(SERVICE_ENV_KEYS.filter((key) => env[key]).map((key) => [key, String(env[key])]));
}

const xml = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function plistFor({ node, launcher, appDir, env, log }) {
  const args = [node, launcher, "--app", appDir].map((one) => `    <string>${xml(one)}</string>`).join("\n");
  const vars = Object.entries(serviceEnv(env)).map(([key, value]) => `    <key>${xml(key)}</key>\n    <string>${xml(value)}</string>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${SERVICE_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${args}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
${vars}
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>ThrottleInterval</key>
  <integer>30</integer>
  <key>StandardOutPath</key>
  <string>${xml(log)}</string>
  <key>StandardErrorPath</key>
  <string>${xml(log)}</string>
</dict>
</plist>
`;
}

const quoted = (text) => `"${String(text).replace(/(["\\])/g, "\\$1")}"`;

export function unitFor({ node, launcher, appDir, env, log }) {
  return [
    "[Unit]",
    "Description=Hive server in the background",
    "",
    "[Service]",
    `ExecStart=${[node, launcher, "--app", appDir].map(quoted).join(" ")}`,
    ...Object.entries(serviceEnv(env)).map(([key, value]) => `Environment=${quoted(`${key}=${value}`)}`),
    "Restart=on-failure",
    "RestartSec=30",
    `StandardOutput=append:${log}`,
    `StandardError=append:${log}`,
    "",
    "[Install]",
    "WantedBy=default.target",
    ""
  ].join("\n");
}

export function serviceCommands({ platform = process.platform, uid, unit }) {
  if (platform === "darwin") {
    const target = `gui/${uid}`;
    const job = `${target}/${SERVICE_LABEL}`;
    return { start: [["launchctl", ["bootstrap", target, unit]]], beforeRemove: [], afterRemove: [["launchctl", ["bootout", job]]], restart: [["launchctl", ["kickstart", "-k", job]]] };
  }
  return {
    start: [["systemctl", ["--user", "daemon-reload"]], ["systemctl", ["--user", "enable", "--now", SYSTEMD_UNIT]]],
    beforeRemove: [["systemctl", ["--user", "disable", SYSTEMD_UNIT]]],
    afterRemove: [["systemctl", ["--user", "daemon-reload"]], ["systemctl", ["--user", "stop", SYSTEMD_UNIT]]],
    restart: [["systemctl", ["--user", "restart", SYSTEMD_UNIT]]]
  };
}

const realFs = {
  exists: existsSync,
  mkdir: (dir) => mkdirSync(dir, { recursive: true }),
  write: (file, text) => writeFileSync(file, text, { mode: 0o644 }),
  copy: (from, to) => copyFileSync(from, to),
  remove: (file) => rmSync(file, { force: true })
};

export async function installService({ platform = process.platform, home, hiveHome, uid, node, appDir, env, run, fs = realFs }) {
  const paths = servicePaths({ home, hiveHome, platform });
  const commands = serviceCommands({ platform, uid, unit: paths.unit });
  if (fs.exists(paths.unit)) await uninstallService({ platform, home, hiveHome, uid, run, fs });
  for (const dir of [dirname(paths.unit), dirname(paths.launcher), dirname(paths.log)]) fs.mkdir(dir);
  fs.copy(join(appDir, "lib", "background-launch.mjs"), paths.launcher);
  fs.write(paths.unit, (platform === "darwin" ? plistFor : unitFor)({ node, launcher: paths.launcher, appDir, env, log: paths.log }));
  for (const [command, args] of commands.start) await run(command, args);
  return paths;
}

export async function uninstallService({ platform = process.platform, home, hiveHome, uid, run, fs = realFs }) {
  const paths = servicePaths({ home, hiveHome, platform });
  const commands = serviceCommands({ platform, uid, unit: paths.unit });
  for (const [command, args] of commands.beforeRemove) await run(command, args).catch(() => {});
  fs.remove(paths.unit);
  fs.remove(paths.launcher);
  for (const [command, args] of commands.afterRemove) await run(command, args).catch(() => {});
  return paths;
}

export async function restartService({ platform = process.platform, home, hiveHome, uid, run }) {
  const { unit } = servicePaths({ home, hiveHome, platform });
  for (const [command, args] of serviceCommands({ platform, uid, unit }).restart) await run(command, args);
}

export function buildWatch({ read, every = 60000, later = setInterval, onChange }) {
  const seen = read();
  const timer = later(() => { if (read() !== seen) onChange(); }, every);
  timer?.unref?.();
  return timer;
}
