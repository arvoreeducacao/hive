import { cellOn } from "./cell-on.js";
import { forgetHeights, knowHeights } from "./cell-scroll.js";
import { sizeAtOnce } from "./cell-sizes.js";
import { justShown } from "./cell-still.js";
import { svConvRestore } from "./conversation-model.js";

const NEAR = 24;

const ABOVE = 2;

function rowsInSight(e) {
  const rows = [...e.scroll.children];
  if (e.atBottom) return rows.filter((el) => !el.hidden).slice(-NEAR);
  const at = (e.convRows || []).findIndex((row) => row.key === e.tlPos?.key);
  return at < 0 ? [] : rows.slice(Math.max(0, at - ABOVE), at + NEAR).filter((el) => !el.hidden);
}

function comesBack(e) {
  if (!cellOn() || !e?.scroll?.isConnected) return;
  justShown(e);
  const seen = rowsInSight(e);
  forgetHeights(e, seen);
  sizeAtOnce(seen);
  svConvRestore(e);
  knowHeights(e);
}

export { comesBack };
