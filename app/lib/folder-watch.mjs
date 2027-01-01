export const FIRST_LOOK_MS = 10 * 60_000;

export const LOOK_AGAIN_MS = 6 * 3600_000;

export const RETRY_MS = 15 * 60_000;

export function lookDue({ lastAt = 0, failed = false, bornAt = 0, now = Date.now() } = {}) {
  if (!lastAt) return now - bornAt >= FIRST_LOOK_MS;
  return now - lastAt >= (failed ? RETRY_MS : LOOK_AGAIN_MS);
}

export function outOfTheWay([bin, args], platform = process.platform) {
  return platform === "win32" ? [bin, args] : ["nice", ["-n", "19", bin, ...args]];
}
