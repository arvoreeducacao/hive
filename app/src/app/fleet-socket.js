export const FLEET_PATH = "/fleet";

export const FLEET_MOVED = "fleet-moved";

export const HIVE_BEAT = 2500;

export const HIVE_BEAT_PUSHED = 15000;

export const HIVE_ANSWER_MS = 20000;

export const FLEET_RETRY_FIRST = 1000;

export const FLEET_RETRY_CEILING = 30000;

export const askHive = (get, patience = HIVE_ANSWER_MS) => get("/api/hive", { signal: AbortSignal.timeout(patience) });

export function oneAtATime(pull) {
  let running = null;
  let again = false;
  return function ask() {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      try {
        do {
          again = false;
          try { await pull(); } catch {}
        } while (again);
      } finally {
        running = null;
      }
    })();
    return running;
  };
}

export function isFleetMoved(data) {
  if (typeof data !== "string") return false;
  try { return JSON.parse(data)?.type === FLEET_MOVED; } catch { return false; }
}

export const pushReaches = (seat) => seat?.where === "local" && !!seat.structured && seat.kind !== "shell";

export const hiveBeatFor = ({ live, sessions }) => (live && (sessions || []).every(pushReaches) ? HIVE_BEAT_PUSHED : HIVE_BEAT);

export function keepFleetSocket({ open, moved, live = () => {}, wait = setTimeout, first = FLEET_RETRY_FIRST, ceiling = FLEET_RETRY_CEILING }) {
  let socket = null;
  let retry = first;
  let timer = null;
  let up = false;
  let stopped = false;

  const mark = (on) => {
    if (up === on) return;
    up = on;
    live(on);
  };

  const later = () => {
    if (stopped || timer) return;
    timer = wait(dial, retry);
    retry = Math.min(ceiling, retry * 2);
  };

  const drop = (link) => {
    if (socket !== link) return;
    socket = null;
    try { link.close(); } catch {}
    mark(false);
    later();
  };

  function dial() {
    timer = null;
    if (stopped) return;
    let link;
    try { link = open(FLEET_PATH); } catch { return later(); }
    socket = link;
    link.onopen = () => {
      if (socket !== link) return;
      retry = first;
      mark(true);
      moved();
    };
    link.onmessage = (event) => { if (socket === link && isFleetMoved(event?.data)) moved(); };
    link.onclose = () => drop(link);
    link.onerror = () => drop(link);
  }

  dial();

  return {
    get live() { return up; },
    get retry() { return retry; },
    stop() {
      stopped = true;
      const link = socket;
      socket = null;
      try { link?.close(); } catch {}
      mark(false);
    }
  };
}

export function driveHive({ pull, every, open, sessions = () => [], wait = setTimeout }) {
  let beat = HIVE_BEAT;
  let live = false;

  const pace = () => {
    const next = hiveBeatFor({ live, sessions: sessions() });
    if (next === beat) return;
    beat = next;
    every("hive", beat, pullHive, { background: true });
  };

  const pullHive = oneAtATime(async () => {
    await pull();
    pace();
  });

  every("hive", beat, pullHive, { background: true });

  const socket = keepFleetSocket({
    open,
    moved: pullHive,
    live: (on) => {
      live = on;
      pace();
    },
    wait
  });

  return { pull: pullHive, socket, get beat() { return beat; } };
}
