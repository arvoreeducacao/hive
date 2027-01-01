import { detached, hidden, shelvedAway, soloSeat } from "./blocks.js";
import { apiPost, st } from "./core.js";

let told = "";

const isChat = (key) => !key.includes(":");

function placesOnScreen() {
  const on = [...new Set([...st.blocks.flatMap((block) => block.keys), ...detached])].filter(isChat);
  const shown = new Set(on);
  const away = (one) => !shown.has(one.name) && !!(one.by || one.of || hidden.has(one.name) || shelvedAway(one.name));
  const live = new Set(st.data.sessions.map((one) => one.name));
  const archived = (st.data.archived || []).map((one) => one.name).filter((name) => !live.has(name)).sort();
  return { on, off: st.data.sessions.filter(away).map((one) => one.name).sort(), archived };
}

function tellOnScreen() {
  if (soloSeat || !st.seatsKnown) return false;
  const places = placesOnScreen();
  const said = JSON.stringify(places);
  if (said === told) return false;
  told = said;
  apiPost("/api/on-screen", places).catch(() => { if (told === said) told = ""; });
  return true;
}

export { placesOnScreen, tellOnScreen };
