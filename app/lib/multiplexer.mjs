import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { parse as parseJsonc } from "jsonc-parser";

export { findOnPath, installLauncher, launcherScript } from "../../server/rex-launcher.mjs";

export const MULTIPLEXER_CHOICES = ["tmux", "rex"];
export const MULTIPLEXER_DEFAULT = "tmux";

function multiplexerChoice(raw) {
  const asked = String(raw ?? "").trim().toLowerCase();
  return MULTIPLEXER_CHOICES.includes(asked) ? asked : "";
}

export function cleanMultiplexer(raw, where, problems) {
  if (raw === undefined) return MULTIPLEXER_DEFAULT;
  const choice = multiplexerChoice(raw);
  if (choice) return choice;
  problems.push(`${where}: multiplexer should be "tmux" or "rex"`);
  return MULTIPLEXER_DEFAULT;
}

export function multiplexerSetting(configFile, read = readFileSync) {
  try {
    const value = parseJsonc(read(configFile, "utf8"), [], { allowTrailingComma: true });
    return multiplexerChoice(value?.multiplexer) || MULTIPLEXER_DEFAULT;
  } catch {
    return MULTIPLEXER_DEFAULT;
  }
}

export function rexSeatsHeld({ rex, session, env = process.env, run = execFileSync }) {
  if (!rex || !session) return 0;
  try {
    const out = run(rex, ["window", "ls", "--autostart=false", "-s", session, "--json"], { env, timeout: 3000, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const windows = JSON.parse(out || "{}").windows || [];
    return windows.filter((window) => window.label && window.label !== "hub").length;
  } catch {
    return 0;
  }
}

export function chooseMultiplexer({ asked = MULTIPLEXER_DEFAULT, rex = "", held = 0, platform = process.platform }) {
  if (platform === "win32") return { kind: "native", why: "windows keeps seats in its own room", held: 0 };
  if (asked === "rex") return rex ? { kind: "rex", why: "rex is on in Settings, Experimental", held: 0 } : { kind: "tmux", why: "rex is on in Settings, but rex is not installed", held: 0 };
  if (rex && held > 0) return { kind: "rex", why: `rex is off in Settings, but it still holds ${held} window(s) of this hive; close them and restart to go back to tmux`, held };
  return { kind: "tmux", why: "rex is off in Settings, Experimental", held: 0 };
}
