import { apiGet, every } from "./core.js";
import { netOff, setNet, whenNetMoves } from "./net-state.js";

const BEAT_MS = 4000;

const BEAT_LOST_MS = 1500;

const PATIENCE_MS = 12000;

let known = false;

let asking = null;

function settle(off, since = 0) {
  const first = !known;
  known = true;
  setNet(off, { first, since });
}

async function ask(fresh) {
  try {
    const seen = await apiGet(`/api/internet${fresh ? "?fresh=1" : ""}`, { signal: AbortSignal.timeout(PATIENCE_MS) });
    settle(!!seen?.off, Number(seen?.since) || 0);
  } catch {
    if (navigator.onLine === false) settle(true);
  }
}

function askNet({ fresh = false } = {}) {
  asking ||= ask(fresh).finally(() => { asking = null; });
  return asking;
}

async function askNow() {
  await asking;
  return askNet({ fresh: true });
}

const keepAsking = () => every("internet", netOff() ? BEAT_LOST_MS : BEAT_MS, () => askNet());

whenNetMoves(keepAsking);
window.addEventListener("offline", askNow);
window.addEventListener("online", askNow);
document.addEventListener("visibilitychange", () => { if (!document.hidden) askNet(); });

keepAsking();
askNet();

export { askNow };
