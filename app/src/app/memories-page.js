import { besideModel } from "./beside.js";
import { phrase, st } from "./core.js";
import { lucide } from "./lucide.js";
import { mineBeside } from "./memory-beside.js";
import { sentence } from "./sentence.js";

const same = (one, other) => String(one || "").trim().toLowerCase().replace(/[.!]$/, "") === String(other || "").trim().toLowerCase().replace(/[.!]$/, "");

const shortPath = (label) => String(label || "").replace(/^\/(Users|home)\/[^/]+/, "~");

const lostModel = (blocked) => blocked && { title: blocked.head, said: sentence(blocked.say), again: sentence(blocked.retry) };

function mineDetail(detail) {
  if (!detail) return null;
  const one = (st.mem.mine?.memories || []).find((memory) => memory.id === detail.id);
  const folder = shortPath((st.mem.mine?.projects || []).find((project) => project.id === one?.project)?.label);
  return {
    ...detail, beside: one ? mineBeside(one, { folder, type: detail.typeSay }) : null,
    description: same(detail.title, detail.description) ? "" : detail.description,
    lost: detail.broken ? { title: phrase("This memory did not open"), said: "", again: phrase("Try again") } : null
  };
}

function minePage(mine) {
  if (!mine || mine.blocked) return mine && { lost: lostModel(mine.blocked), rows: [] };
  const total = st.mem.mine?.memories?.length || 0;
  return {
    ...mine, lost: null, whole: total ? null : { title: mine.empty.head, said: phrase("Ask a chat to remember something and it shows up here."), go: "" },
    none: total && mine.empty ? { say: mine.empty.head, go: phrase("See all") } : null,
    folders: mine.projects.length > 2 ? mine.projects.map((one) => ({ key: one.key, say: shortPath(one.say), on: one.on })) : [],
    findSay: phrase("Search your memories"),
    detail: mineDetail(mine.detail)
  };
}

function memoriesPageModel(model) {
  return {
    ...model, cell: true,
    title: model.head.title,
    besideSay: phrase("What to see"),
    waitingBeside: model.loading ? besideModel({ tab: "", first: "", sections: [], waiting: true }) : null,
    icons: { x: lucide("x") },
    folderSay: phrase("Folder"), dismissSay: phrase("Close"),
    mine: minePage(model.mine)
  };
}

export { memoriesPageModel, shortPath };
