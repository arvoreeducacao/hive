export function createPrReads({ fetch, now = Date.now, soon = setImmediate }) {
  const reading = new Map();
  let waiting = null;

  const covers = (held, talk) => !!held && (held.talk || !talk);

  function nextBatch() {
    if (waiting) return waiting;
    let finish;
    const done = new Promise((resolve) => { finish = resolve; });
    waiting = { keys: new Map(), entries: new Map(), done, finish };
    soon(run);
    return waiting;
  }

  function enqueue(key, talk) {
    const batch = nextBatch();
    const asked = talk || batch.keys.get(key) || false;
    batch.keys.set(key, asked);
    const entry = { talk: asked, outcome: batch.done.then((outcomes) => outcomes.get(key)) };
    batch.entries.set(key, entry);
    reading.set(key, entry);
  }

  async function run() {
    const batch = waiting;
    waiting = null;
    const keys = [...batch.keys.keys()];
    const talk = new Set(keys.filter((key) => batch.keys.get(key)));
    let outcomes;
    try {
      outcomes = await fetch(keys, talk, now());
    } catch (wrong) {
      const error = String(wrong?.message || wrong || "the pull requests could not be read");
      outcomes = new Map(keys.map((key) => [key, { error }]));
    }
    batch.finish(outcomes);
    for (const [key, entry] of batch.entries) if (reading.get(key) === entry) reading.delete(key);
  }

  function read(keys, { talk = false } = {}) {
    const wanted = [...new Set(keys)];
    for (const key of wanted) if (!covers(reading.get(key), talk)) enqueue(key, talk);
    const held = wanted.map((key) => reading.get(key).outcome.then((outcome) => [key, outcome || { error: "the pull request was not read" }]));
    return Promise.all(held).then((pairs) => new Map(pairs));
  }

  return { read, drop: (key) => reading.delete(key) };
}
