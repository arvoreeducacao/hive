export const APP_READY_MESSAGE = "hive-app-ready";
export const APP_CODE_MESSAGE = "hive-app-code";
export const APP_ASKS_EVENT = "hive-app-asks-code";
const CODE_LASTS_MS = 60000;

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
