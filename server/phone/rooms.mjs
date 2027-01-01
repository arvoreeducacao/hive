export const ARCHIVED = "archived";

const spotOf = (held) => (held?.place ? Number(held.place) : NaN);

export function placeOf(held, kids = []) {
  if (held?.place === ARCHIVED) return ARCHIVED;
  const spots = [held, ...kids].map(spotOf).filter(Number.isFinite);
  if (spots.length) return Math.min(...spots);
  return held?.place === "" ? "" : null;
}

export function roomOf({ seat, state, place, stray, going }) {
  if (going) return going;
  if (state === "needs") return "screen";
  if (seat.closedAt) return place === ARCHIVED ? "archived" : "closed";
  if (Number.isFinite(place)) return "screen";
  if (place === "" || place === ARCHIVED) return "off";
  if (state === "asleep") return "seen";
  return stray ? "off" : "screen";
}

export const screenTold = (rows) => rows.some((one) => !one.child && !one.seat.closedAt && one.place !== null);

export const byPlace = (a, b) => (a.place ?? Infinity) - (b.place ?? Infinity) || b.summary.at - a.summary.at;
