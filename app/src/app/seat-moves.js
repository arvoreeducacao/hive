import { bringSeatIn, hideSeat, soloSeat } from "./blocks.js";
import { st } from "./core.js";
import { closeTile, reclaimSeat } from "./focus-navigation.js";
import { tellOnScreen } from "./on-screen.js";
import { seatSection, unsettleSeats, wakeSeats } from "./seat-marks.js";

const TAKEN_KEPT = 50;
const taken = new Set();

function keepTaken(id) {
  taken.add(id);
  if (taken.size > TAKEN_KEPT) taken.delete(taken.values().next().value);
}

function takeOff(name) {
  if (st.open === name) closeTile();
  reclaimSeat(name);
  hideSeat(name, "works");
}

function putBack(name) {
  const section = seatSection(name);
  if (section === "snoozed") wakeSeats([name]);
  if (section === "settled") unsettleSeats([name]);
  bringSeatIn(name);
}

export function takeSeatMoves(moves = []) {
  if (soloSeat) return;
  const fresh = moves.filter((one) => !taken.has(one.id));
  if (!fresh.length) return;
  for (const { id, name, to } of fresh) {
    keepTaken(id);
    if (to === "off") takeOff(name);
    else putBack(name);
  }
  tellOnScreen();
}
