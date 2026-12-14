import { $, phrase, raycastOn } from "./core.js";
import { setRailMin } from "./new-chat.js";

const PULL = 96;
const CLICK_SLOP = 4;

const edge = document.createElement("div");
edge.id = "rail-edge";
edge.hidden = true;
edge.setAttribute("role", "separator");
edge.setAttribute("aria-orientation", "vertical");
$("rail-toggle").after(edge);

let drag = null;

const shell = () => $("shell");
const folded = () => shell().classList.contains("rail-min");

function sayEdge() {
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
  if (was) shell().classList.toggle("rail-min", was.folded);
  sayEdge();
}

edge.addEventListener("pointerdown", (ev) => {
  if (ev.button !== 0) return;
  ev.preventDefault();
  edge.setPointerCapture?.(ev.pointerId);
  drag = { id: ev.pointerId, x: ev.clientX, folded: folded(), moved: false };
  document.body.classList.add("rail-edge-dragging");
});

edge.addEventListener("pointermove", (ev) => {
  if (!drag || ev.pointerId !== drag.id) return;
  const dx = ev.clientX - drag.x;
  if (Math.abs(dx) > CLICK_SLOP) drag.moved = true;
  shell().classList.toggle("rail-min", drag.folded ? dx < PULL : dx <= -PULL);
});

edge.addEventListener("pointerup", (ev) => {
  if (!drag || ev.pointerId !== drag.id) return;
  setRailMin(endDrag().moved ? folded() : false);
  sayEdge();
});

edge.addEventListener("pointercancel", (ev) => { if (drag && ev.pointerId === drag.id) rollBack(); });

edge.addEventListener("lostpointercapture", (ev) => { if (drag && ev.pointerId === drag.id) rollBack(); });

window.addEventListener("blur", () => { if (drag) rollBack(); });

$("rail-toggle").addEventListener("click", () => sayEdge());

const placeEdge = () => { edge.hidden = !raycastOn(); };

document.addEventListener("hive:experience", placeEdge);

placeEdge();
sayEdge();
