const beats = new Map();

let pace = (name, ms) => ms;

const STUCK_AFTER_BEATS = 8;
const STUCK_AFTER_MS = 30000;

const stuckAfter = (entry) => Math.max(entry.ms * STUCK_AFTER_BEATS, STUCK_AFTER_MS);

const beat = (entry) => {
  if (entry.since && Date.now() - entry.since < stuckAfter(entry)) return;
  const said = entry.fn();
  if (typeof said?.then !== "function") return;
  const mine = Date.now() || 1;
  entry.since = mine;
  const over = () => { if (entry.since === mine) entry.since = 0; };
  said.then(over, over);
};

const arm = (entry) => {
  const ms = pace(entry.name, entry.ms);
  if (!(ms > 0)) return;
  entry.id = setInterval(() => beat(entry), ms);
  entry.id.unref?.();
};

const disarm = (entry) => {
  if (entry.id === undefined) return;
  clearInterval(entry.id);
  entry.id = undefined;
};

export function every(name, ms, fn, { background = false } = {}) {
  stopBeat(name);
  const entry = { name, ms, fn, background, id: undefined, since: 0 };
  beats.set(name, entry);
  if (background || !document.hidden) arm(entry);
}

export function stopBeat(name) {
  const entry = beats.get(name);
  if (!entry) return;
  disarm(entry);
  beats.delete(name);
}

export const beatOn = (name) => beats.has(name);

export function setPace(next) {
  pace = typeof next === "function" ? next : (name, ms) => ms;
  for (const entry of beats.values()) {
    disarm(entry);
    if (entry.background || !document.hidden) arm(entry);
  }
}

document.addEventListener("visibilitychange", () => {
  for (const entry of beats.values()) {
    if (entry.background) continue;
    disarm(entry);
    if (document.hidden) continue;
    beat(entry);
    arm(entry);
  }
});
