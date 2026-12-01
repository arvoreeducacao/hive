import { esc, phrase, st } from "./core.js";
import { addDrawerBanner, onDrawerAct } from "./composer-drawer.js";
import { composerIcon } from "./composer-icons.js";
import { paintComposer } from "./composer-modes.js";

const shortPr = (key) => String(key).split("/").pop();

const watchOf = (e) => (st.data?.sessions || []).find((one) => one.name === e.name)?.watch || null;

function watchBanner(e) {
  const watch = watchOf(e);
  if (!watch || e.ask || e.planAsk || e.editing) return "";
  const keys = watch.keys || [];
  const what = keys.length === 1 ? phrase("Watching {pr}", { pr: shortPr(keys[0]) }) : phrase("Watching {n} PRs", { n: keys.length });
  const list = keys.length > 1 ? keys.map(shortPr).join(", ") : "";
  const wakes = Number(watch.wakes) || 0;
  const woke = wakes ? phrase(wakes === 1 ? "woke once" : "woke {n} times", { n: wakes }) : "";
  const cap = phrase("Stops on its own after {cap} wake-ups", { cap: Number(watch.cap) || 0 });
  return `<section class="cp-ban cp-watch"><div class="cp-brow"><span class="cp-bi">${composerIcon("eye")}</span>`
    + `<span class="cp-bc cp-watch-say"><span class="cp-bstrong">${esc(what)}</span>${list ? `<span class="cp-watch-list" title="${esc(keys.join("\n"))}">${esc(list)}</span>` : ""}</span>`
    + `<span class="cp-ba">${woke ? `<span class="cp-watch-woke" title="${esc(cap)}">${esc(woke)}</span>` : ""}`
    + `<button type="button" class="cp-watch-stop" data-act="watch-stop"${e.watchStopping ? " disabled" : ""}>${esc(phrase("Stop"))}</button></span></div></section>`;
}

async function stopWatching(e) {
  if (e.watchStopping) return;
  e.watchStopping = true;
  paintComposer(e);
  try {
    const answer = await fetch("/api/pr-watch/stop", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: e.name }) });
    if (answer.ok) {
      const seat = (st.data?.sessions || []).find((one) => one.name === e.name);
      if (seat) delete seat.watch;
    }
  } finally {
    e.watchStopping = false;
    paintComposer(e);
  }
}

addDrawerBanner({ order: 37, html: watchBanner });

onDrawerAct("watch-stop", (e) => stopWatching(e));

export { watchBanner };
