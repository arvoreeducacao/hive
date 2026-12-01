import { readPrLinks, readPrRegistry } from "../lib/prs.mjs";
import { PR_WATCH_FAILURES_MAX, PR_WATCH_FIELDS, PR_WATCH_RATE_PAUSE_MS, chatPrKeys, keptSnapshot, newWatch, newsOf, readWatches, snapshotOf, wakeText, watchOf, withoutGone, writeWatches } from "../lib/pr-watch.mjs";

const GH_WAIT = 25000;
const RATE_LIMITED = /rate limit|\b429\b|secondary rate|abuse detection/i;
const NO_LOGIN = "the hive could not tell your GitHub login, so it cannot tell your own comments from others' — check gh auth status";

export function githubPrReader(shr) {
  return async (key) => {
    const [repo, number] = String(key).split("#");
    const said = await shr("gh", ["pr", "view", number, "-R", repo, "--json", PR_WATCH_FIELDS], { timeout: GH_WAIT });
    if (said.ok) {
      try { return { raw: JSON.parse(said.out) }; } catch { return { error: "gh answered something unreadable" }; }
    }
    const error = String(said.error || "").trim();
    if (RATE_LIMITED.test(error)) return { rateLimited: true, error };
    return { error: error.split("\n").filter(Boolean).pop() || "gh did not return this pull request" };
  };
}

export async function chatPrsFromRegistry(name) {
  return chatPrKeys(await readPrRegistry(), await readPrLinks(), name);
}

export function createPrWatchDomain({ home, readPr, prsOf = chatPrsFromRegistry, me = async () => "", deliverSay, liveSessions = async () => [], knownSeats = () => [], githubPausedUntil = () => 0, invalidate = () => {}, now = Date.now, log = () => {} }) {
  let running = false;
  let pausedUntil = 0;

  const all = () => readWatches(home);

  const save = (watches) => { writeWatches(home, watches); invalidate(); };

  const paused = (at) => at < Math.max(pausedUntil, Number(githubPausedUntil()) || 0);

  function pause(at) {
    pausedUntil = at + PR_WATCH_RATE_PAUSE_MS;
    log(`pr-watch: GitHub rate limit, paused until ${new Date(pausedUntil).toISOString()}`);
  }

  async function look(key, login) {
    if (!login) return { error: NO_LOGIN };
    try { return (await readPr(key)) || { error: "nothing came back" }; } catch (wrong) { return { error: String(wrong?.message || wrong) }; }
  }

  async function keysOf(name) {
    try { return await prsOf(name); } catch { return []; }
  }

  async function start(name) {
    const seat = (await liveSessions()).find((one) => one.name === name);
    if (!seat) return { error: "that chat is not alive here, so there is nothing to watch for it" };
    if (seat.where !== "local") return { error: "only a chat on this machine can watch its pull requests for now" };
    const login = await me();
    if (!login) return { error: NO_LOGIN };
    const at = now();
    const watch = all()[name] || newWatch(at);
    let limited = paused(at);
    for (const key of await keysOf(name)) {
      if (watch.prs[key] || watch.left.includes(key)) continue;
      const read = limited ? { rateLimited: true } : await look(key, login);
      if (read.rateLimited) {
        if (!limited) pause(at);
        limited = true;
        watch.prs[key] = { snapshot: null, failures: 0 };
        continue;
      }
      if (!read.raw) { watch.prs[key] = { snapshot: null, failures: 1 }; continue; }
      const snapshot = snapshotOf(read.raw, login);
      if (snapshot.state === "open") watch.prs[key] = { snapshot, failures: 0 };
      else watch.left.push(key);
    }
    const latest = all();
    latest[name] = watch;
    save(latest);
    log(`pr-watch: ${name} watching ${Object.keys(watch.prs).join(", ") || "no open pull request yet"}`);
    return { watch: watchOf(watch) };
  }

  function stop(name) {
    const watches = all();
    if (!watches[name]) return { error: "this chat is not watching its pull requests" };
    delete watches[name];
    save(watches);
    log(`pr-watch: ${name} stopped`);
    return { ok: true };
  }

  async function stepOf(name, watch, login) {
    const listed = await keysOf(name);
    const keys = [...new Set([...Object.keys(watch.prs), ...listed.filter((key) => !watch.left.includes(key))])];
    const prs = {};
    const left = [...watch.left];
    const news = [];
    let failedOut = "";
    let settled = 0;
    const reads = await Promise.all(keys.map((key) => look(key, login)));
    if (reads.some((read) => read.rateLimited)) return { limited: true };
    for (const [at, key] of keys.entries()) {
      const held = watch.prs[key] || { snapshot: null, failures: 0 };
      const read = reads[at];
      if (!read.raw) {
        prs[key] = { ...held, failures: held.failures + 1 };
        if (held.failures + 1 >= PR_WATCH_FAILURES_MAX) failedOut = key;
        continue;
      }
      const after = snapshotOf(read.raw, login);
      if (held.snapshot) for (const one of newsOf(held.snapshot, after)) news.push({ key, ...one });
      if (after.state === "open") prs[key] = { snapshot: keptSnapshot(held.snapshot, after), failures: 0 };
      else {
        left.push(key);
        if (held.snapshot) settled += 1;
      }
    }
    return { prs, left, news, failedOut, settledNow: settled > 0 && !Object.keys(prs).length };
  }

  function endReason(step, wakes, cap) {
    if (step.failedOut) return `${step.failedOut} failed ${PR_WATCH_FAILURES_MAX} reads in a row`;
    if (wakes >= cap) return `it woke the chat ${cap} times`;
    if (step.settledNow) return "no pull request is left open";
    return "";
  }

  async function tick(at = now()) {
    if (running) return [];
    running = true;
    const woke = [];
    try {
      const alive = new Set((await liveSessions()).map((one) => one.name));
      const known = new Set(knownSeats());
      const watches = all();
      const kept = withoutGone(watches, alive, known);
      const gone = Object.keys(watches).filter((name) => !kept[name]);
      if (gone.length) {
        save(withoutGone(all(), alive, known));
        log(`pr-watch: ${gone.join(", ")} gone, watch dropped`);
      }
      const watching = Object.entries(kept).filter(([name]) => alive.has(name));
      if (!watching.length || paused(at)) return woke;
      const login = await me();
      for (const [name, watch] of watching) {
        const step = await stepOf(name, watch, login);
        if (step.limited) { pause(at); break; }
        let wakes = watch.wakes;
        if (step.news.length) {
          const sent = await deliverSay(name, "", "", wakeText(step.news, wakes + 1, watch.cap));
          if (!sent?.ok) { log(`pr-watch: ${name} did not take the wake (${sent?.error || "no reason"})`); continue; }
          wakes += 1;
          woke.push({ name, news: step.news });
        }
        const latest = all();
        if (latest[name]?.since !== watch.since) continue;
        const ended = endReason(step, wakes, watch.cap);
        const next = { ...latest[name], wakes, prs: step.prs, left: step.left };
        if (!ended && JSON.stringify(next) === JSON.stringify(latest[name])) continue;
        if (ended) delete latest[name];
        else latest[name] = next;
        save(latest);
        if (ended) log(`pr-watch: ${name} ended, ${ended}`);
      }
    } finally { running = false; }
    return woke;
  }

  function register(on, bodyOf) {
    const nameOf = (asked) => String(asked?.name || "").trim();

    on("GET", "/api/pr-watch", async (req, res, url, json) => {
      const watches = Object.fromEntries(Object.entries(all()).map(([name, watch]) => [name, watchOf(watch)]));
      return json({ watches, now: now() });
    });

    on("POST", "/api/pr-watch", async (req, res, url, json) => {
      const asked = await bodyOf(req);
      if (typeof asked?.on !== "boolean") return json({ error: "on should be true or false" }, 400);
      const done = asked.on ? await start(nameOf(asked)) : stop(nameOf(asked));
      return done.error ? json(done, 400) : json(done);
    });

    on("POST", "/api/pr-watch/stop", async (req, res, url, json) => {
      const done = stop(nameOf(await bodyOf(req)));
      return done.error ? json(done, 400) : json(done);
    });
  }

  return { all, start, stop, tick, register };
}

export function registerPrWatchRoutes(on, context) {
  const domain = createPrWatchDomain(context);
  domain.register(on, context.bodyOf);
  return domain;
}
