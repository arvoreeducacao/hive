export const BEING_BORN = ":opening";
export const MAC_FRESH_MS = 15 * 1000;

const BY = "me";
const TITLE_CEILING = 80;

export const BORN_KEY = `i-${BY}-0`;

const saidByMe = (row) => row?.lane === "events" && !row.locked && row.value?.type === "user" && !row.value.from;

export const titleOfMission = (text) => String(text || "").trim().split("\n")[0].replace(/\s+/g, " ").slice(0, TITLE_CEILING);

export function withBorn(rows, born) {
  if (!born || rows.some(saidByMe)) return rows;
  return [{ lane: "intents", by: BY, seq: 0, at: born.at, mine: true, done: true, born: true, intent: { type: "say", text: born.text } }, ...rows];
}

export function keyOfTheFirstWords(nodes) {
  if (nodes.some((node) => node.key === BORN_KEY)) return "";
  return nodes.find((node) => node.kind === "row" && saidByMe(node.row))?.key || "";
}
