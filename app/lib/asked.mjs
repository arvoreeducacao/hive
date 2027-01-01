export const ASKED_FILE = "asked.json";

export const ASKED_LIFE = 86400000;

export const ASKED_KEPT = 200;

const VERSION = 1;

const usable = (row) => !!row && typeof row === "object" && [row.id, row.to, row.seat].every((one) => typeof one === "string" && one) && Number(row.at) > 0;

export function createAsked({ read = () => "", write = () => {}, now = Date.now } = {}) {
  let rows = null;

  const fresh = () => {
    if (!rows) {
      try { rows = JSON.parse(read() || "{}").asked; } catch { rows = []; }
      if (!Array.isArray(rows)) rows = [];
    }
    rows = rows.filter((row) => usable(row) && now() - row.at < ASKED_LIFE);
    return rows;
  };

  const save = () => write(JSON.stringify({ v: VERSION, asked: rows }));

  return {
    sent({ id, to, agent }) {
      const row = { id: String(id || ""), to: String(to || ""), seat: String(agent || ""), at: now() };
      if (!usable(row)) return false;
      rows = [...fresh().filter((one) => one.id !== row.id), row].slice(-ASKED_KEPT);
      save();
      return true;
    },

    claim(answer) {
      const found = fresh().find((row) => row.id === answer?.id && row.to === answer.from && row.seat === answer.seat);
      if (!found) return false;
      rows = rows.filter((row) => row !== found);
      save();
      return true;
    }
  };
}
