import { lostNetwork } from "./trouble.mjs";

const KEY = "unsent";
const KEPT = 20;

const pictureKept = ({ bytes, w, h }) => ({ bytes, w, h });
const fileKept = ({ name, type, bytes }) => ({ name, type, bytes });

export function createUnsent(store) {
  let held = {};
  const trying = new Set();
  const save = () => store.set(KEY, held);
  const of = (seat) => held[seat] || [];
  return {
    of,
    trying: (id) => trying.has(id),
    async load() { held = (await store.get(KEY)) || {}; },
    waiting: () => Object.entries(held).flatMap(([seat, list]) => list.filter((one) => one.waits).map((one) => ({ seat, one }))).sort((a, b) => a.one.at - b.one.at),
    add(seat, { id, text, pictures = [], files = [], error = "", at = Date.now(), waits = false }) {
      held[seat] = [...of(seat), { id, text, pictures: pictures.map(pictureKept), files: files.map(fileKept), error, at, ...(waits ? { waits } : {}) }].slice(-KEPT);
      return save();
    },
    take(seat, id) {
      const one = of(seat).find((kept) => kept.id === id);
      if (!one) return null;
      held[seat] = of(seat).filter((kept) => kept !== one);
      if (!held[seat].length) delete held[seat];
      save();
      return one;
    },
    async again(seat, id, send) {
      const one = of(seat).find((kept) => kept.id === id);
      if (!one || trying.has(id)) return false;
      trying.add(id);
      try {
        await send(one);
        this.take(seat, id);
        return true;
      } catch (wrong) {
        one.error = String(wrong?.message || wrong);
        if (!lostNetwork(one.error)) delete one.waits;
        save();
        return false;
      } finally {
        trying.delete(id);
      }
    }
  };
}

export function withUnsent(rows, list) {
  if (!list.length) return rows;
  const mine = list.map((one) => ({ lane: "intents", by: "unsent", seq: one.id, at: one.at, mine: true, done: true, unsent: one, intent: { type: "say", text: one.text } }));
  return [...rows, ...mine].sort((a, b) => (a.at || 0) - (b.at || 0));
}
