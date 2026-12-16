import { existsSync } from "node:fs";
import { win32 } from "node:path";

import { bashOnWindows, gitBashOf } from "../../server/git-bash.mjs";

export { bashOnWindows, gitBashOf };

const { join } = win32;

export const NATIVE = "native";

export const asPosixPath = (path) => String(path || "").replace(/\\/g, "/");

export function windowsRoot(env = process.env) {
  return env.SystemRoot || env.windir || "C:\\Windows";
}

export const NO_BASH = "this fix is a shell script and this machine has no Git Bash — install Git for Windows and run the check again";

export function fixArgv(fix, { platform = process.platform, env = process.env, exists = existsSync } = {}) {
  const command = String(fix?.command || "");
  if (platform !== "win32") return { exe: "bash", args: ["-c", command] };
  if (fix?.shell === NATIVE) return { exe: join(windowsRoot(env), "System32", "cmd.exe"), args: ["/d", "/s", "/c", command] };
  const bash = gitBashOf(env, exists);
  if (!bash) return { error: NO_BASH };
  return { exe: bash, args: ["-c", `PATH="/usr/bin:/bin:$PATH"; ${command}`] };
}
