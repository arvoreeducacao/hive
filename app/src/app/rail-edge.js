import { cellOn } from "./cell-on.js";
import { $, phrase, raycastOn } from "./core.js";
import { setRailMin } from "./new-chat.js";

const PULL = 96;
const CLICK_SLOP = 4;
const WIDE_KEY = "hive-rail-wide";
const WIDE = { least: 208, usual: 288, most: 440 };
const FOLD_UNDER = 150;
const STEP = 16;

const edge = document.createElement("div");
edge.id = "rail-edge";
edge.hidden = true;
edge.setAttribute("role", "separator");
edge.setAttribute("aria-orientation", "vertical");
$("rail-toggle").after(edge);

let drag = null;

let wide = WIDE.usual;

const shell = () => $("shell");
const folded = () => shell().classList.contains("rail-min");

const fits = (px) => Math.round(Math.min(WIDE.most, Math.max(WIDE.least, px)));

function wear(px) {
  wide = fits(px);
  if (wide === WIDE.usual) document.body.style.removeProperty("--k-side");
  else document.body.style.setProperty("--k-side", `${wide}px`);
}

function keepWide() {
  try { localStorage.setItem(WIDE_KEY, wide === WIDE.usual ? "" : String(wide)); } catch {}
}

function resize(px) {
  wear(px);
  keepWide();
  sayEdge();
}

function sayWidth() {
  edge.removeAttribute("title");
  edge.tabIndex = 0;
  edge.setAttribute("aria-label", phrase("Sidebar width"));
  for (const [name, value] of [["valuemin", 0], ["valuemax", WIDE.most], ["valuenow", folded() ? 0 : wide]]) edge.setAttribute(`aria-${name}`, String(value));
}

function sayEdge() {
  if (cellOn()) return sayWidth();
  edge.removeAttribute("tabindex");
  const said = phrase(folded() ? "Drag or click to show the sidebar" : "Drag left to hide the sidebar");
  edge.title = said;
  edge.setAttribute("aria-label", said);
}

function endDrag() {
  const was = drag;
  drag = null;
  document.body.classList.remove("rail-edge-dragging");
  return was;
}

function rollBack() {
  const was = endDrag();
  if (was) {
    shell().classList.toggle("rail-min", was.folded);
    wear(was.wide);
  }
  sayEdge();
}

function pullWide(dx) {
  const px = (drag.folded ? 0 : drag.wide) + dx;
  shell().classList.toggle("rail-min", px < FOLD_UNDER);
  if (px >= FOLD_UNDER) wear(px);
}

edge.addEventListener("pointerdown", (ev) => {
  if (ev.button !== 0) return;
  ev.preventDefault();
  edge.setPointerCapture?.(ev.pointerId);
  drag = { id: ev.pointerId, x: ev.clientX, folded: folded(), wide, moved: false };
  document.body.classList.add("rail-edge-dragging");
});

edge.addEventListener("pointermove", (ev) => {
  if (!drag || ev.pointerId !== drag.id) return;
  const dx = ev.clientX - drag.x;
  if (Math.abs(dx) > CLICK_SLOP) drag.moved = true;
  if (cellOn()) return drag.moved ? pullWide(dx) : undefined;
  shell().classList.toggle("rail-min", drag.folded ? dx < PULL : dx <= -PULL);
});

edge.addEventListener("pointerup", (ev) => {
  if (!drag || ev.pointerId !== drag.id) return;
  const was = endDrag();
  setRailMin(was.moved ? folded() : false);
  if (folded()) wear(was.wide);
  keepWide();
  sayEdge();
});

edge.addEventListener("dblclick", () => { if (cellOn()) resize(WIDE.usual); });

edge.addEventListener("keydown", (ev) => {
  const by = { ArrowLeft: -STEP, ArrowRight: STEP }[ev.key];
  if (!cellOn() || !by || folded()) return;
  ev.preventDefault();
  resize(wide + by);
});

edge.addEventListener("pointercancel", (ev) => { if (drag && ev.pointerId === drag.id) rollBack(); });

edge.addEventListener("lostpointercapture", (ev) => { if (drag && ev.pointerId === drag.id) rollBack(); });

window.addEventListener("blur", () => { if (drag) rollBack(); });

$("rail-toggle").addEventListener("click", () => sayEdge());

const placeEdge = () => {
  edge.hidden = !raycastOn();
  sayEdge();
};

document.addEventListener("hive:experience", placeEdge);

document.addEventListener("hive:look", sayEdge);

try { wear(Number(localStorage.getItem(WIDE_KEY)) || WIDE.usual); } catch {}
placeEdge();
