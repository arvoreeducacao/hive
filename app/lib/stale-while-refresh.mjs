const CATCH_UP_TRIES = 3;

export function createStaleWhileRefresh({ load, freshFor = 0, maxKeys = Infinity, now = Date.now }) {
  const entries = new Map();

  const keep = (key, entry) => {
    entries.delete(key);
    entries.set(key, entry);
    while (entries.size > maxKeys) entries.delete(entries.keys().next().value);
    return entry;
  };

  const entryOf = (key) => keep(key, entries.get(key) || {
    has: false, value: undefined, at: 0, error: null, epoch: 0, outdated: false, running: null, runningEpoch: 0, queued: null
  });

  const snapshot = (entry) => ({ value: entry.value, error: entry.error, at: entry.at, has: entry.has, refreshing: !!entry.running });

  function start(key, entry) {
    if (entry.running && entry.runningEpoch === entry.epoch) return entry.running;
    if (entry.running) {
      entry.queued ||= entry.running.then(() => {
        entry.queued = null;
        return start(key, entry);
      });
      return entry.queued;
    }
    const epoch = entry.epoch;
    let loading;
    try { loading = Promise.resolve(load(key)); } catch (error) { loading = Promise.reject(error); }
    entry.runningEpoch = epoch;
    entry.running = loading
      .then(
        (value) => { Object.assign(entry, { has: true, value, at: now(), error: null, outdated: entry.epoch !== epoch }); },
        (error) => { entry.error = error; }
      )
      .then(() => {
        entry.running = null;
        return snapshot(entry);
      });
    return entry.running;
  }

  async function freshest(key, entry) {
    let said = await start(key, entry);
    for (let tries = 0; entry.outdated && tries < CATCH_UP_TRIES; tries++) said = await (entry.queued || entry.running || start(key, entry));
    return said;
  }

  function read(key, { wait = false, freshFor: window = freshFor } = {}) {
    const entry = entryOf(key);
    if (!entry.has || entry.outdated) return freshest(key, entry);
    if (now() - entry.at < window) return Promise.resolve(snapshot(entry));
    const refreshing = start(key, entry);
    return wait ? refreshing : Promise.resolve(snapshot(entry));
  }

  function invalidate(key) {
    const entry = entries.get(key);
    if (!entry) return;
    entry.epoch += 1;
    entry.outdated = true;
    start(key, entry);
  }

  function set(key, value) {
    Object.assign(entryOf(key), { has: true, value, at: now(), error: null, outdated: false });
  }

  return { read, invalidate, set };
}
