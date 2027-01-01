import { phrase, st } from "./core.js";
import { render } from "./arrange.js";

const TURN_RUNNING = new Set(["working", "needs", "stalled", "spawning", "starting"]);
const VIEWPORT_LINGER = 5000;

const restingSince = new Map();
const lettingGo = new WeakSet();

const turnRunning = (name) => {
  const seat = st.data.sessions.find((one) => one.name === name);
  return TURN_RUNNING.has(seat?.raw ?? seat?.state);
};

function viewportOutlivedTheTurn(name, tabs, { driving = false, lookAgain, now = Date.now() } = {}) {
  if (driving || turnRunning(name) || !tabs.some((tab) => tab.viewport)) {
    restingSince.delete(name);
    return false;
  }
  if (!restingSince.has(name)) {
    restingSince.set(name, now);
    if (lookAgain) setTimeout(lookAgain, VIEWPORT_LINGER + 50);
  }
  return now - restingSince.get(name) >= VIEWPORT_LINGER;
}

async function fitToPane(frame, tab) {
  const held = tab?.viewport;
  if (!held || !frame || !window.seatBrowser || lettingGo.has(held)) return false;
  lettingGo.add(held);
  let said = null;
  try { said = await window.seatBrowser.emulate(frame.getWebContentsId(), null); } catch (err) { said = { error: String(err?.message || err) }; }
  lettingGo.delete(held);
  if (said?.error) return false;
  if (tab.viewport === held) tab.viewport = null;
  render();
  return true;
}

const viewportSize = (viewport) => (viewport ? `${viewport.width}\u00d7${viewport.height}` : "");

const viewportHint = (viewport) => phrase("The AI set this page to {size}. Click to fit it to the pane.", { size: viewportSize(viewport) });

export { VIEWPORT_LINGER, fitToPane, turnRunning, viewportHint, viewportOutlivedTheTurn, viewportSize };
