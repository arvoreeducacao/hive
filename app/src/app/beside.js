import { cellOn } from "./cell-on.js";
import { phrase } from "./core.js";
import { lucide } from "./lucide.js";

const ROOM = globalThis.matchMedia?.("(min-width: 1440px)");

const MOST = 6;

const ICONS = {
  memory: lucide("library"), chat: lucide("hexagon"), done: lucide("check"), refused: lucide("x"), open: lucide("circleDashed"),
  pr: lucide("pr"), merged: lucide("merge"), prClosed: lucide("prClosed")
};

const besideFits = () => cellOn() && !!ROOM?.matches;

function part(key, title, rows, { count = rows.length, most = MOST } = {}) {
  if (!rows.length) return null;
  const left = rows.length - most;
  return { key, title, count: count > 1 ? String(count) : "", rows, most: left > 1 ? most : rows.length, more: left > 1 ? phrase("Show {n} more", { n: left }) : "" };
}

function besideModel({ tab, first, sections, waiting = false }) {
  const parts = sections.filter(Boolean);
  const wide = besideFits();
  return {
    wide, waiting, sections: parts, say: phrase("Details"),
    on: !wide && tab === "details" ? "details" : "main",
    tabs: wide ? null : [{ key: "main", say: first }, { key: "details", say: phrase("Details") }]
  };
}

ROOM?.addEventListener?.("change", () => document.dispatchEvent(new CustomEvent("hive:beside")));

export { ICONS as BESIDE_ICONS, besideFits, besideModel, part };
