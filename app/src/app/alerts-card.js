import { cellOn } from "./cell-on.js";
import { $ } from "./core.js";
import { hoverCard } from "./hover-card.js";
import { closeRelnotes } from "./tour.js";

const HOST = "doctor-panel";
const TRIGGER = '#cell-rail [data-go="alerts"]';

let byHover = false;
let byKeys = false;

const alertsShown = () => !!window.hiveDoctorPanelOn?.();

const closeAlerts = () => window.hiveDoctorPanel?.(false);

const hover = hoverCard({
  shown: alertsShown,
  open: () => {
    byHover = true;
    window.hiveDoctorPanel?.(true);
    byHover = false;
  },
  close: closeAlerts
});

function pressAlerts(keys = false) {
  hover.rest();
  if (alertsShown() && hover.isPinned()) return closeAlerts();
  if (!alertsShown()) window.hiveDoctorPanel?.(true);
  hover.pin();
  byKeys = keys;
  if (keys) document.querySelector(`#${HOST} .dr-card button`)?.focus();
}

function placeCard() {
  const host = $(HOST);
  const at = document.querySelector(TRIGGER)?.getBoundingClientRect();
  if (!host) return;
  if (at?.height) host.style.setProperty("--at", `${Math.round(document.documentElement.clientHeight - at.top - at.height / 2)}px`);
  else host.style.removeProperty("--at");
}

document.addEventListener("hive:alerts-card", () => {
  if (!cellOn()) return;
  hover.rest();
  if (alertsShown()) {
    placeCard();
    hover.pin(!byHover);
    if (!$("relnotes").hidden) closeRelnotes();
    return;
  }
  const back = byKeys;
  byKeys = false;
  hover.pin(false);
  if (back) document.querySelector(TRIGGER)?.focus();
});

document.addEventListener("hive:news-card", () => { if (cellOn() && alertsShown()) closeAlerts(); });

document.addEventListener("pointerover", (ev) => {
  if (cellOn() && ev.pointerType !== "touch" && ev.target.closest?.(`#${HOST}`)) hover.keep();
});

document.addEventListener("pointerout", (ev) => {
  if (!cellOn() || ev.pointerType === "touch" || !ev.target.closest?.(`#${HOST}`)) return;
  if (!ev.relatedTarget?.closest?.(`#${HOST}`)) hover.left();
});

document.addEventListener("pointerdown", (ev) => {
  if (!cellOn() || !alertsShown()) return;
  const path = ev.composedPath();
  if (path.includes($(HOST))) return hover.pin();
  if (!path.some((one) => one.matches?.(TRIGGER))) closeAlerts();
}, true);

window.addEventListener("keydown", (ev) => {
  if (ev.key !== "Escape" || !cellOn() || !alertsShown()) return;
  ev.preventDefault();
  ev.stopPropagation();
  closeAlerts();
}, true);

const alertsHover = { came: hover.came, left: hover.left, press: pressAlerts };

export { alertsHover, alertsShown, pressAlerts };
