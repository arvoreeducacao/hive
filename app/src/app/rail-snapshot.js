const RAIL_SNAPSHOT_KEY = "hive.railSnapshot";

const RAIL_SNAPSHOT_ROWS = 30;

const RAIL_SNAPSHOT_TITLE = 80;

const cleanTitle = (title) => String(title || "").replace(/\s+/g, " ").trim().slice(0, RAIL_SNAPSHOT_TITLE);

function railSnapshotOf(groups) {
  const titles = [];
  for (const group of groups || []) {
    for (const item of group.items || []) {
      const title = cleanTitle(item.title);
      if (title) titles.push(title);
      if (titles.length >= RAIL_SNAPSHOT_ROWS) return titles;
    }
  }
  return titles;
}

function railGhostsOf(saved) {
  let titles;
  try { titles = JSON.parse(saved || "[]"); } catch { return []; }
  if (!Array.isArray(titles)) return [];
  return titles.filter((title) => typeof title === "string").map(cleanTitle).filter(Boolean).slice(0, RAIL_SNAPSHOT_ROWS);
}

function railSnapshotStore(storage) {
  let said = null;
  return {
    keep(groups) {
      const next = JSON.stringify(railSnapshotOf(groups));
      if (next === said) return;
      said = next;
      try { storage.setItem(RAIL_SNAPSHOT_KEY, next); } catch {}
    },
    ghosts() {
      try { return railGhostsOf(storage.getItem(RAIL_SNAPSHOT_KEY)); } catch { return []; }
    }
  };
}

export { RAIL_SNAPSHOT_KEY, RAIL_SNAPSHOT_ROWS, RAIL_SNAPSHOT_TITLE, railGhostsOf, railSnapshotOf, railSnapshotStore };
