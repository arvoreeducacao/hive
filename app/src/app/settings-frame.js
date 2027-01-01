import { cellOn } from "./cell-on.js";
import { $ } from "./core.js";
import { closeHelp, openHelp } from "./themes.js";

let guest = "";

let places = {};

const settingsOn = () => $("help").classList.contains("on");

const shownGuest = () => Object.keys(places).find((id) => places[id].shown()) || "";

const settingsGuest = () => (cellOn() ? shownGuest() : "");

function markNav(id) {
  for (const tab of $("pref-nav").querySelectorAll("button")) {
    if (tab.dataset.cellPlace === id) tab.setAttribute("aria-current", "true");
    else tab.removeAttribute("aria-current");
  }
}

function keepSettingsAround() {
  if (!cellOn()) { guest = ""; return; }
  const now = shownGuest();
  if (now && !settingsOn()) {
    if (guest === now) { guest = ""; places[now].close(); return; }
    openHelp();
  }
  if (now) markNav(now);
  else if (guest && settingsOn()) closeHelp();
  guest = now;
}

async function backToSettings() {
  const id = shownGuest();
  if (!cellOn() || !id) return true;
  guest = "";
  await places[id].close();
  if (!places[id].shown()) return true;
  guest = id;
  markNav(id);
  return false;
}

function frameSettings(held) {
  places = held;
  $("pref-nav").addEventListener("click", (ev) => { if (ev.target.closest("button[data-pane]")) backToSettings(); });
  $("help").addEventListener("input", (ev) => { if (["pref-find", "pref-search"].includes(ev.target.id)) backToSettings(); });
}

export { frameSettings, keepSettingsAround, settingsGuest };
