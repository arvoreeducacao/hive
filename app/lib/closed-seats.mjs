import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { seatFromArchive, seatIsRestorable, seatKey } from "./fleet.mjs";

export const CLOSED_KEPT = 25;

export const canReopen = (seat) => !!seat && !seat.anon && seat.kind !== "shell" && seatIsRestorable(seat);

export function sameChat(one, other) {
  if (one.id && other.id) return one.id === other.id;
  return seatKey(one.where, one.name) === seatKey(other.where, other.name);
}

function readClosed(file) {
  try {
    const saved = JSON.parse(readFileSync(file, "utf8"));
    return (Array.isArray(saved?.closed) ? saved.closed : []).filter((one) => canReopen(one?.seat)).slice(-CLOSED_KEPT);
  } catch { return []; }
}

export function createClosedSeats({ file, keeps = true, onDrop = () => {}, now = Date.now }) {
  let stack = readClosed(file);

  function save() {
    if (!keeps) return;
    try {
      mkdirSync(dirname(file), { recursive: true });
      const step = `${file}.${process.pid}.tmp`;
      writeFileSync(step, JSON.stringify({ closed: stack }, null, 2));
      renameSync(step, file);
    } catch {}
  }

  return {
    list: () => [...stack],

    note(seat, { archived = false, title = "" } = {}) {
      if (!canReopen(seat)) return false;
      const entry = { seat: seatFromArchive(seat), at: now(), title: String(title || ""), ...(archived ? { archived: true } : {}) };
      const replaced = stack.filter((one) => sameChat(one.seat, seat) && one.seat.name !== seat.name);
      stack = [...stack.filter((one) => !sameChat(one.seat, seat)), entry];
      const dropped = [...replaced, ...stack.slice(0, -CLOSED_KEPT)];
      stack = stack.slice(-CLOSED_KEPT);
      save();
      for (const one of dropped) onDrop(one);
      return true;
    },

    take(comesBack = () => true) {
      if (!stack.length) return null;
      let found = null;
      while (stack.length && !found) {
        const entry = stack.at(-1);
        stack = stack.slice(0, -1);
        if (comesBack(entry)) found = entry;
      }
      save();
      return found;
    }
  };
}
