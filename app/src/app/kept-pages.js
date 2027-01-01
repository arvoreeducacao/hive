const KEY = "hive.web.tabs";

const HEARD_KEY = "hive.web.heard";

const CHATS_KEPT = 100;

const ADDRESS_ROOM = 16384;

const GONE_FOR_GOOD = 7 * 24 * 60 * 60 * 1000;

const OPENS = /^(?:https?|file):\/\//i;

const written = new Map();

const opens = (url) => typeof url === "string" && url.length <= ADDRESS_ROOM && OPENS.test(url);

const isPlain = (value) => !!value && typeof value === "object" && !Array.isArray(value);

const placeIn = (urls, at) => (Number.isInteger(at) && at >= 0 && at < urls.length ? at : -1);

function cleanEntry(raw) {
  const said = Array.isArray(raw) ? { urls: raw.map((one) => one?.url) } : raw;
  if (!isPlain(said) || !Array.isArray(said.urls)) return null;
  const urls = said.urls.filter(opens);
  if (!urls.length) return null;
  const whole = urls.length === said.urls.length;
  return {
    urls,
    active: Math.max(0, whole ? placeIn(urls, said.active) : 0),
    driven: whole ? placeIn(urls, said.driven) : -1,
    ...(Number.isFinite(said.gone) ? { gone: said.gone } : {})
  };
}

function readAll() {
  const all = {};
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
    if (!isPlain(raw)) return all;
    for (const [name, one] of Object.entries(raw)) {
      const entry = cleanEntry(one);
      if (entry) all[name] = entry;
    }
  } catch {}
  return all;
}

function save(all) {
  const names = Object.keys(all);
  for (const old of names.slice(0, Math.max(0, names.length - CHATS_KEPT))) delete all[old];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch {}
}

function entryOf(web, driven) {
  const pages = web.tabs.filter((tab) => tab.kind === "web" && opens(tab.url));
  if (!pages.length) return null;
  const seen = web.tabs.slice(0, web.active + 1).filter((tab) => pages.includes(tab)).length - 1;
  return { urls: pages.map((tab) => tab.url), active: Math.max(0, seen), driven: pages.findIndex((tab) => tab.id === driven) };
}

function keepPages(name, web, driven = "") {
  if (!name || name.startsWith("draft:")) return;
  const entry = entryOf(web, driven);
  const said = JSON.stringify(entry);
  if (written.get(name) === said) return;
  written.set(name, said);
  const all = readAll();
  if (!entry && !all[name]) return;
  delete all[name];
  if (entry) all[name] = entry;
  save(all);
}

function forgetPages(name) {
  written.delete(name);
  const all = readAll();
  if (!all[name]) return;
  delete all[name];
  save(all);
}

const pagesKept = (name) => readAll()[name] || null;

const chatsWithPages = () => Object.keys(readAll());

function sweepPages(alive, closed, now = Date.now()) {
  const all = readAll();
  let moved = false;
  for (const [name, entry] of Object.entries(all)) {
    if (alive.has(name)) {
      if (!entry.gone) continue;
      delete entry.gone;
    } else if (closed.has(name) || now - (entry.gone || now) > GONE_FOR_GOOD) {
      delete all[name];
      written.delete(name);
    } else if (entry.gone) continue;
    else entry.gone = now;
    moved = true;
  }
  if (moved) save(all);
}

function lastHeard() {
  try { return Number(localStorage.getItem(HEARD_KEY)) || 0; } catch { return 0; }
}

function noteHeard(seq) {
  if (!(seq > lastHeard())) return;
  try { localStorage.setItem(HEARD_KEY, String(seq)); } catch {}
}

function dressDown() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch {}
  if (raw && raw !== JSON.stringify(readAll())) save(readAll());
}

dressDown();

export { chatsWithPages, forgetPages, keepPages, lastHeard, noteHeard, pagesKept, sweepPages };
