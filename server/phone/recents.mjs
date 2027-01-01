export const RECENTS_MESSAGE = "tools-app-recents";
export const RECENTS_KEPT = 30;

const MINUTE = 60_000;

const STATES = { working: "works", needs: "waits" };

export function recentChats(rows) {
  return rows
    .filter((one) => !one.child && !one.seat.closedAt && one.held?.title)
    .map((one) => ({ id: one.seat.id, title: one.held.title, at: one.summary.at || 0, ...(STATES[one.state] ? { state: STATES[one.state] } : {}) }))
    .sort((a, b) => b.at - a.at)
    .slice(0, RECENTS_KEPT)
    .map((one) => ({ ...one, at: one.at - (one.at % MINUTE) }));
}

export function createRecents(host = globalThis) {
  let told = "";
  return (items) => {
    if (typeof host.ReactNativeWebView?.postMessage !== "function") return;
    const said = JSON.stringify({ type: RECENTS_MESSAGE, items });
    if (said === told) return;
    told = said;
    host.ReactNativeWebView.postMessage(said);
  };
}
