import { ARCHIVED } from "./rooms.mjs";

export const SETTLES_MS = 20000;

const GOES = { hide: "off", show: "screen", archive: ARCHIVED, close: "closed" };

const onScreen = (place) => place !== "" && Number.isFinite(Number(place ?? NaN));

const ARRIVED = {
  off: ({ held }) => held?.place === "",
  screen: ({ held }) => onScreen(held?.place),
  [ARCHIVED]: ({ seat }) => !!seat.closedAt,
  closed: ({ seat }) => !!seat.closedAt
};

export function ordersFor({ seat, held, state, child }) {
  if (seat.closedAt) return [];
  const place = held?.place;
  const moves = child || state === "needs" ? [] : place === "" ? ["show"] : onScreen(place) ? ["hide"] : [];
  return [...moves, "archive", "close"];
}

export function createOrders({ send, painted = () => {}, now = () => Date.now() }) {
  const going = new Map();

  return {
    goingTo(row) {
      const one = going.get(row.seat.id);
      if (!one) return "";
      if (one.took && (ARRIVED[one.room](row) || now() - one.took > SETTLES_MS)) {
        going.delete(row.seat.id);
        return "";
      }
      return one.room;
    },

    async give(id, act) {
      const mine = { room: GOES[act], took: 0 };
      going.set(id, mine);
      painted();
      try {
        const said = await send(id, act);
        if (said?.error) throw new Error(said.error);
        mine.took = now();
      } catch (wrong) {
        if (going.get(id) === mine) going.delete(id);
        throw wrong;
      } finally { painted(); }
    }
  };
}
