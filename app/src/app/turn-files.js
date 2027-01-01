import { st } from "./core.js";
import { svConvShow, svConvTimelineBase } from "./conversation-model.js";
import { openDiffTab } from "./side-panel-diff.js";
import { structPool } from "./structured-seats.js";
import { checkpointsOfTurns, pathIn } from "./turn-files-html.js";

const FRESH = 15000;
const SETTLE = 1500;

const turns = new Map();

const seatOf = (name) => (st.data?.sessions || []).find((one) => one.name === name && one.where === "local") || null;

const hasCheckpoints = (s) => !!s && (s.trees || []).some((one) => one?.path);

function repaint(name) {
  const e = structPool.get(name);
  if (e) svConvShow(e);
}

async function pullTurns(name, stamp) {
  const had = turns.get(name);
  const moved = !!had && had.stamp !== stamp;
  if (had?.asking || (had && !moved && Date.now() - had.at < FRESH)) return;
  turns.set(name, { ...(had || {}), asking: true });
  if (moved) setTimeout(() => { const now = turns.get(name); if (now && !now.asking) now.at = 0; repaint(name); }, SETTLE);
  let said = null;
  try { said = await (await fetch(`/api/checkpoints?name=${encodeURIComponent(name)}`)).json(); } catch {}
  const list = Array.isArray(said?.turns) ? said.turns : [];
  const changed = JSON.stringify((had?.list || []).map((one) => [one.ordinal, one.files])) !== JSON.stringify(list.map((one) => [one.ordinal, one.files]));
  turns.set(name, { at: Date.now(), stamp, list, asking: false });
  if (changed) repaint(name);
}

function turnFilesOf(e) {
  const s = seatOf(e.name);
  if (!hasCheckpoints(s)) return null;
  pullTurns(s.name, s.turnSince || "");
  const list = turns.get(s.name)?.list;
  return (asks) => {
    const out = new Map();
    if (!list?.length) return out;
    for (const [at, one] of checkpointsOfTurns(asks, list)) {
      out.set(at, { n: one.ordinal, pathOf: (file) => pathIn(one, file) });
    }
    return out;
  };
}

function filesAct(e, hit) {
  const s = seatOf(e.name);
  const ordinal = Number(hit.dataset.n);
  if (!s || !ordinal) return;
  if (hit.dataset.act === "turn-diff") return void openDiffTab(s.name, { scope: `turn:${ordinal}`, file: hit.dataset.file || "" });
}

svConvTimelineBase({ turnFiles: turnFilesOf, files: filesAct });

export { turnFilesOf };
