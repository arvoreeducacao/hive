import { internetIsOff, pluggedIn } from "../../server/engine/internet.mjs";

export const UP_FOR_MS = 8000;
export const DOWN_FOR_MS = 1500;

export function createInternet({ off = internetIsOff, plugged = pluggedIn, now = () => Date.now() } = {}) {
  let everUp = false;
  let since = 0;
  let seenAt = 0;
  let looking = null;

  async function look() {
    const gone = await off().catch(() => false);
    if (!gone) everUp = true;
    const lost = gone && (everUp || !plugged());
    since = lost ? since || now() : 0;
    seenAt = now();
  }

  return async function read({ fresh = false } = {}) {
    const rests = since ? DOWN_FOR_MS : UP_FOR_MS;
    if (fresh || !seenAt || now() - seenAt >= rests) {
      looking ||= look().finally(() => { looking = null; });
      await looking;
    }
    return { off: !!since, since };
  };
}
