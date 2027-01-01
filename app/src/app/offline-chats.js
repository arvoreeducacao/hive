import { addPlaceholder } from "./composer-actions.js";
import { repaintComposers } from "./composer-modes.js";
import { svConvShow, svConvShowTail } from "./conversation-model.js";
import { phrase } from "./core.js";
import { netOff, waitsForNet, whenNetMoves } from "./net-state.js";
import { structPool } from "./structured-seats.js";

const LEAVES_AFTER_MS = 1000;

const SEEN_FOR_MS = 2600;

const markedAs = (e, state) => (e.conv?.blocks || []).filter((one) => one.kind === "bubble" && one.net === state);

function turnMarks(was, now) {
  for (const e of structPool.values()) {
    const marked = markedAs(e, was);
    for (const one of marked) one.net = now;
    if (marked.length) svConvShow(e);
  }
}

function letGo() {
  setTimeout(() => {
    if (netOff()) return;
    turnMarks("waits", "went");
    setTimeout(() => turnMarks("went", ""), SEEN_FOR_MS);
  }, LEAVES_AFTER_MS);
}

whenNetMoves(({ off }) => {
  for (const e of structPool.values()) if (e.conv && e.turnOpen) svConvShowTail(e);
  repaintComposers();
  if (!off) letGo();
});

addPlaceholder((e) => (waitsForNet(e) ? phrase("Write now, I send it later") : ""));
