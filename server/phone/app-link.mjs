export const APP_READY_MESSAGE = "hive-app-ready";
export const APP_CODE_MESSAGE = "hive-app-code";
export const APP_ASKS_EVENT = "hive-app-asks-code";
export const TRIAL_CALL_EVENT = "toolsapptrialcallready";
export const OPENS_MESSAGE = "tools-app-opens";
export const OPENED_MESSAGE = "tools-app-opened";
export const OPEN_EVENT = "toolsappopen";
const CODE_LASTS_MS = 60000;
const TRIAL_CALL_VERSION = 1;

export function trialCall(host = globalThis) {
  const found = host.toolsAppTrialCall;
  return found?.version === TRIAL_CALL_VERSION && typeof found.ring === "function" ? found : null;
}

export async function ringForTrial(host = globalThis) {
  try {
    const heard = await trialCall(host)?.ring();
    return heard === "rings" || heard === "deaf" ? heard : "failed";
  } catch {
    return "failed";
  }
}

function askedOf(address, here) {
  try {
    const url = new URL(address);
    return url.origin === here.origin && url.pathname === here.pathname ? url.searchParams : null;
  } catch {
    return null;
  }
}

export function openHere(open, host = globalThis) {
  if (typeof host.ReactNativeWebView?.postMessage !== "function") return;
  const tell = (message) => host.ReactNativeWebView.postMessage(JSON.stringify(message));
  host.addEventListener(OPEN_EVENT, ({ detail }) => {
    const asked = askedOf(detail?.url, host.location);
    if (asked && open(asked, { files: Number(detail.files) || 0 })) tell({ type: OPENED_MESSAGE, url: detail.url });
  });
  tell({ type: OPENS_MESSAGE });
}

export function linkApp({ host = globalThis, deviceOf }) {
  let asking = false;
  const tell = (message) => {
    if (typeof host.ReactNativeWebView?.postMessage !== "function") return false;
    host.ReactNativeWebView.postMessage(JSON.stringify(message));
    return true;
  };
  host.addEventListener(APP_ASKS_EVENT, async () => {
    const device = deviceOf();
    if (asking || !device?.paired || typeof host.ReactNativeWebView?.postMessage !== "function") return;
    asking = true;
    try {
      const { code, expiresAt } = await device.call("POST", "/pair/open", { kind: "phone", ttlMs: CODE_LASTS_MS });
      tell({ type: APP_CODE_MESSAGE, code, expiresAt, audience: device.audience });
    } catch (wrong) {
      tell({ type: APP_CODE_MESSAGE, error: String(wrong?.message || wrong) });
    } finally { asking = false; }
  });
  return {
    ready() {
      const device = deviceOf();
      return device?.paired ? tell({ type: APP_READY_MESSAGE, audience: device.audience }) : false;
    }
  };
}
