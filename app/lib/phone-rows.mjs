const MOMENTS_APART_MS = 60_000;

const goesInARow = (one) => one.kind === "phone" && !one.waiting && !one.hosted;

const cameBeforeTheMark = (one) => typeof one.via !== "string";

function rowOf(rows, one) {
  if (one.via) return rows.find((row) => row.keys.includes(one.via));
  if (!cameBeforeTheMark(one)) return undefined;
  return rows.find((row) => row.keys.length === 1 && cameBeforeTheMark(row) && row.person === one.person && row.name !== one.name && one.pairedAt - row.pairedAt < MOMENTS_APART_MS);
}

export function onePerPhone(devices) {
  const phones = devices.filter(goesInARow).sort((a, b) => a.pairedAt - b.pairedAt);
  const rows = [];
  for (const one of phones) {
    const row = rowOf(rows, one);
    if (!row) {
      rows.push({ ...one, keys: [one.fingerprint] });
      continue;
    }
    row.keys.push(one.fingerprint);
    row.app = one.name;
    row.online = !!(row.online || one.online);
    row.lastSeen = Math.max(row.lastSeen || 0, one.lastSeen || 0);
  }
  const rowAt = new Map(rows.map((row) => [row.fingerprint, row]));
  return devices.flatMap((one) => (goesInARow(one) ? rowAt.get(one.fingerprint) || [] : [one]));
}

export const keysOfPhone = (devices, fingerprint) => onePerPhone(devices).find((one) => one.keys?.includes(fingerprint))?.keys || [fingerprint];
