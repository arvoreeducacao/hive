export const CAME_BACK_MS = 8000;
export const STILL_MS = 4000;
export const TRIED_KEY = "hive-phone-renewed";

export function createRenewal({ own, kept, busy, onList, reload, now = () => Date.now() }) {
  let wanted = "";
  let backAt = -Infinity;
  let touchedAt = -Infinity;

  const triedAlready = () => { try { return kept.getItem(TRIED_KEY) === wanted; } catch { return true; } };

  function settle() {
    if (!wanted || busy() || triedAlready()) return false;
    const at = now();
    const justBack = at - backAt < CAME_BACK_MS && touchedAt < backAt;
    const quietList = onList() && at - touchedAt >= STILL_MS;
    if (!justBack && !quietList) return false;
    try { kept.setItem(TRIED_KEY, wanted); } catch { return false; }
    reload();
    return true;
  }

  return {
    heard(build) {
      wanted = own && build && build !== own ? build : "";
      return settle();
    },
    cameBack() { backAt = now(); },
    touched() { touchedAt = now(); },
    settle
  };
}
