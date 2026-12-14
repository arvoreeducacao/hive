export const FLEET_PATH = "/fleet";

export const FLEET_MOVED = "fleet-moved";

export const FLEET_NUDGE_MS = 75;

export const FLEET_CALM_MS = 1000;

export const FLEET_BURST_WINDOW_MS = 2000;

export const FLEET_BURST_NUDGES = 8;

const TURN_BOUNDARIES = new Set(["started", "exit", "terminated", "slept"]);

const MOVING_NOTES = new Set([
  "started", "exit", "terminated", "slept", "woke",
  "question", "question_answered", "question_failed", "question_dismissed",
  "plan", "plan_approved", "plan_dismissed",
  "title_changed", "mode_changed", "model_changed", "account_changed", "provider_changed",
  "interrupted", "force_stopped", "started_fresh", "rewound"
]);

const SAYS_SOMETHING = new Set(["assistant", "user", "stream_event"]);

export function createTurnWatch() {
  const busy = new Set();
  return function moves(name, event) {
    if (!event || typeof event !== "object" || event.replayed) return false;
    if (event.type === "result") {
      busy.delete(name);
      return true;
    }
    if (event.type === "driver") {
      if (TURN_BOUNDARIES.has(event.subtype)) busy.delete(name);
      return MOVING_NOTES.has(event.subtype);
    }
    if (event.type === "system") return event.subtype === "background_tasks_changed";
    if (!SAYS_SOMETHING.has(event.type) || busy.has(name)) return false;
    busy.add(name);
    return true;
  };
}

export const nudgeLine = (at) => JSON.stringify({ type: FLEET_MOVED, at });

export function createFleetNudges({ invalidate = () => {}, delayMs = FLEET_NUDGE_MS, calmMs = FLEET_CALM_MS, now = Date.now, wait = setTimeout } = {}) {
  const listeners = new Set();
  let armed = null;
  let fired = [];

  const nextDelay = () => {
    const since = now() - FLEET_BURST_WINDOW_MS;
    fired = fired.filter((at) => at > since);
    return fired.length >= FLEET_BURST_NUDGES ? calmMs : delayMs;
  };

  const fire = () => {
    armed = null;
    fired.push(now());
    const line = nudgeLine(now());
    for (const send of [...listeners]) {
      try { send(line); } catch {}
    }
  };

  return {
    moved() {
      invalidate();
      if (armed || !listeners.size) return;
      armed = wait(fire, nextDelay());
      armed?.unref?.();
    },
    listen(send) {
      listeners.add(send);
      return () => listeners.delete(send);
    },
    get listening() { return listeners.size; }
  };
}

export function serveFleetNudges(ws, nudges) {
  const stop = nudges.listen((line) => { if (ws.readyState === 1) ws.send(line); });
  ws.on("close", stop);
  ws.on("error", stop);
  return stop;
}
