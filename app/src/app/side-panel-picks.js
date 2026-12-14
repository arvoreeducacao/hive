function pickedRange(tabs, anchor, end) {
  const from = tabs.indexOf(anchor);
  const to = tabs.indexOf(end);
  if (from < 0 || to < 0 || from === to) return [];
  return tabs.slice(Math.min(from, to), Math.max(from, to) + 1);
}

function movedTabs(tabs, moving, target) {
  const carried = new Set(moving);
  const first = tabs.findIndex((id) => carried.has(id));
  const at = tabs.indexOf(target);
  if (carried.has(target) || first < 0 || at < 0) return tabs;
  const kept = tabs.filter((id) => !carried.has(id));
  kept.splice(kept.indexOf(target) + Number(first < at), 0, ...tabs.filter((id) => carried.has(id)));
  return kept;
}

function steppedTabs(tabs, moving, step) {
  const carried = new Set(moving);
  const places = tabs.flatMap((id, at) => (carried.has(id) ? [at] : []));
  if (!places.length) return tabs;
  const neighbour = step < 0 ? tabs[places[0] - 1] : tabs[places.at(-1) + 1];
  return neighbour ? movedTabs(tabs, moving, neighbour) : tabs;
}

export { movedTabs, pickedRange, steppedTabs };
