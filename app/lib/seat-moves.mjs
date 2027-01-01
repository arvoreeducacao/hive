import { randomUUID } from "node:crypto";

export const MOVE_WAIT_MS = 12000;

const GOES = { hide: "off", show: "on" };

export function createSeatMoves({ moved = () => {}, waitMs = MOVE_WAIT_MS, mint = randomUUID } = {}) {
  const waiting = new Map();
  let screen = { on: [], off: [] };

  function settle(name, said) {
    const one = waiting.get(name);
    if (!one) return;
    waiting.delete(name);
    clearTimeout(one.timer);
    one.done(said);
  }

  return {
    pending: () => [...waiting.values()].map(({ id, name, to }) => ({ id, name, to })),

    told(places) {
      screen = places;
      for (const { name, to } of [...waiting.values()]) if (places[to]?.includes(name)) settle(name, { ok: true });
    },

    move(name, to) {
      settle(name, { error: "another order for this chat came first" });
      if (screen[to]?.includes(name)) return Promise.resolve({ ok: true });
      return new Promise((done) => {
        const timer = setTimeout(() => settle(name, { error: "the Hive window is not open on your computer" }), waitMs);
        waiting.set(name, { id: mint(), name, to, done, timer });
        moved();
      });
    }
  };
}

export function createSeatOrders({ isSeatName, moves, archive, close }) {
  return async ({ seat, name, where, act } = {}) => {
    const home = where === "cloud" ? "cloud" : "local";
    const asked = String((home === "cloud" && name) || seat || "");
    if (!isSeatName(asked)) return { error: "that is not a seat name" };
    if (Object.hasOwn(GOES, act)) return moves.move(asked, GOES[act]);
    if (act === "archive") {
      await archive(asked, home);
      return { ok: true };
    }
    if (act === "close") return close(asked, home);
    return { error: "that is not something to do with a chat" };
  };
}
