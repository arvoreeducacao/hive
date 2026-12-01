const SEEN_KEY = "hive.seen";

function readSeen() {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "{}"); }
  catch { return {}; }
}

const seen = readSeen();

const saveSeen = () => localStorage.setItem(SEEN_KEY, JSON.stringify(seen));

const seenOf = (key) => seen[key] || [];

const wasSeen = (key, path) => seenOf(key).includes(path);

const seenTally = (key, files) => files.filter((f) => wasSeen(key, f.path)).length;

const firstToRead = (key, files) => files.find((f) => !f.noise && !wasSeen(key, f.path)) || files.find((f) => !wasSeen(key, f.path)) || null;

const watchers = new Set();

const onSeenFlip = (watcher) => watchers.add(watcher);

function flipSeen(key, path) {
  const list = seen[key] || (seen[key] = []);
  const at = list.indexOf(path);
  if (at >= 0) list.splice(at, 1);
  else list.push(path);
  saveSeen();
  for (const watcher of watchers) watcher(key, path, at < 0);
  return at < 0;
}

function adoptSeen(key, states) {
  const list = seen[key] || (seen[key] = []);
  let changed = false;
  for (const [path, state] of Object.entries(states || {})) {
    const at = list.indexOf(path);
    if (state === "VIEWED" && at < 0) { list.push(path); changed = true; }
    if (state === "DISMISSED" && at >= 0) { list.splice(at, 1); changed = true; }
  }
  if (changed) saveSeen();
  return changed;
}

const lastSeenOf = (key, files) => [...seenOf(key)].reverse().find((path) => files.some((f) => f.path === path)) || "";

function stepThrough(files, path, step) {
  if (!files?.length) return "";
  const at = files.findIndex((f) => f.path === path);
  return files[Math.min(files.length - 1, Math.max(0, at + step))].path;
}

export { adoptSeen, firstToRead, flipSeen, lastSeenOf, onSeenFlip, readSeen, saveSeen, seen, seenOf, seenTally, stepThrough, wasSeen };
