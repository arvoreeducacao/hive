const LINK = /\[\[\s*([^\]\n|]{1,160}?)\s*(?:\|[^\]\n]*)?\]\]/g;

export const linkName = (text) => String(text ?? "").trim().replace(/\.md$/i, "").toLowerCase();

export const linksIn = (body) => [...new Set([...String(body ?? "").matchAll(LINK)].map((one) => linkName(one[1])).filter(Boolean))];

const namesOf = (one) => [linkName(one.file), linkName(one.name)].filter(Boolean);

const newest = (one, other) => (Number(other.at) || 0) - (Number(one.at) || 0);

function byName(all) {
  const named = new Map();
  for (const one of all) for (const name of namesOf(one)) if (!named.has(name)) named.set(name, one);
  return named;
}

export function withTitles(body, all) {
  const named = byName(all);
  return String(body ?? "").replace(LINK, (link, name) => named.get(linkName(name))?.title || link);
}

export function linkedMemories(one, all) {
  const others = all.filter((other) => other.file !== one.file);
  const cited = byName(others);
  const ahead = [...new Set((one.links || []).map((name) => cited.get(name)).filter(Boolean))];
  const known = new Set(ahead);
  const mine = new Set(namesOf(one));
  const back = others.filter((other) => !known.has(other) && (other.links || []).some((name) => mine.has(name))).sort(newest);
  return [...ahead, ...back];
}
