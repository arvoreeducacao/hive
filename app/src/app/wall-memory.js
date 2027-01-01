import { cellOn } from "./cell-on.js";
import { $, st } from "./core.js";
import { wallShapeFrom, wallShapeOf } from "./waiting.js";

const WALL_KEY = "hive.wallShape";

const rememberedWall = () => {
  try { return wallShapeFrom(localStorage.getItem(WALL_KEY)); } catch { return []; }
};

function rememberWall() {
  const frame = $("canvas").getBoundingClientRect();
  if (!cellOn() || !st.seatsKnown || !frame.width || !frame.height) return;
  const shape = wallShapeOf(frame, [...$("canvas").querySelectorAll(":scope > .tile")].map((one) => one.getBoundingClientRect()));
  try { localStorage.setItem(WALL_KEY, JSON.stringify(shape)); } catch {}
}

document.addEventListener("visibilitychange", () => { if (document.hidden) rememberWall(); });

window.addEventListener("pagehide", rememberWall);

export { rememberWall, rememberedWall, WALL_KEY };
