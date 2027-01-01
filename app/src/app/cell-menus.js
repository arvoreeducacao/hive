import { cellOn } from "./cell-on.js";
import { phrase } from "./core.js";

const FIRST = ["finish", "rename", "pin", "settle", "snooze"];

const HERE = ["beside", "browser", "phone", "pr", "thread", "branch", "connect"];

const SAID = { close: "Close this chat…", phone: "Open the emulator here" };

const GONE = new Set(["fold", "cockpit"]);

export function shortSeatRows(rows) {
  if (!cellOn()) return rows;
  const live = rows.filter((row) => !row.sep && !GONE.has(row.id)).map((row) => (row.id in SAID ? { ...row, label: phrase(SAID[row.id]) } : row));
  const pick = (ids) => ids.map((id) => live.find((row) => row.id === id)).filter(Boolean);
  const first = pick(FIRST);
  const here = pick(HERE);
  const close = pick(["close"]);
  const shown = new Set([...first, ...here, ...close]);
  const rest = live.filter((row) => !shown.has(row));
  const more = rest.length ? [{ sep: true }, { icon: "i-more", label: phrase("More"), sub: rest }] : [];
  return [...first, { sep: true }, ...here, ...more, { sep: true }, ...close];
}
