import { besideModel } from "./beside.js";
import { phrase, st } from "./core.js";
import { lucide } from "./lucide.js";
import { changeBeside, mineBeside, teamBeside } from "./memory-beside.js";
import { sentence } from "./sentence.js";

const ALL = "all";

const TAB_ORDER = ["mine", "team", "history"];

const FILTER_SAYS = { all: "All of them", candidates: "For the team", personal: "Only yours", none: "Not sorted" };

const WHO_SAYS = { personal: "Only me", team: "Team" };

const same = (one, other) => String(one || "").trim().toLowerCase().replace(/[.!]$/, "") === String(other || "").trim().toLowerCase().replace(/[.!]$/, "");

const shortPath = (label) => String(label || "").replace(/^\/(Users|home)\/[^/]+/, "~");

const whoIsItFor = (scope) => ["personal", "team"].map((key) => ({ key, say: phrase(WHO_SAYS[key]), on: scope === key }));

const lostModel = (blocked) => blocked && { title: blocked.head, said: sentence(blocked.say), again: sentence(blocked.retry) };

const nothing = (empty) => empty && { ...empty, title: empty.head, said: empty.say, go: empty.button };

function mineDetail(detail) {
  if (!detail) return null;
  const one = (st.mem.mine?.memories || []).find((memory) => memory.id === detail.id);
  const folder = shortPath((st.mem.mine?.projects || []).find((project) => project.id === one?.project)?.label);
  return {
    ...detail, beside: one ? mineBeside(one, { folder, type: detail.typeSay }) : null,
    description: same(detail.title, detail.description) ? "" : detail.description,
    lost: detail.broken ? { title: phrase("This memory did not open"), said: "", again: phrase("Try again") } : null,
    who: whoIsItFor(detail.scope), whoSay: phrase("Who it is for"),
    noServer: detail.scope === "team" ? detail.noServer : ""
  };
}

function classifyPage(classify) {
  if (!classify) return null;
  const { n = 0, done = 0 } = st.mem.classify || {};
  if (classify.busy) return { ...classify, title: phrase("Claude is reading {n} memories", { n }), say: done && done < n ? phrase("{done} of {n} read", { done, n }) : "" };
  return {
    ...classify, title: phrase("Who each memory is for"), saveSay: phrase("Save"),
    head: phrase("This is what Claude suggests. Change what you want and save."),
    rows: classify.rows.map((row) => ({ ...row, reason: sentence(row.reason || row.description), who: whoIsItFor(row.scope) }))
  };
}

function minePage(mine) {
  if (!mine || mine.blocked) return mine && { lost: lostModel(mine.blocked), rows: [] };
  const total = st.mem.mine?.memories?.length || 0;
  const loose = mine.classifySay ? mine.unscoped : 0;
  return {
    ...mine, lost: null, whole: total ? null : { title: mine.empty.head, said: phrase("Ask a chat to remember something and it shows up here."), go: "" },
    none: total && mine.empty ? { say: mine.empty.head, go: phrase("See all") } : null,
    folders: mine.projects.length > 2 ? mine.projects.map((one) => ({ key: one.key, say: shortPath(one.say), on: one.on })) : [],
    filters: mine.filters.filter((one) => one.n || one.on || one.key === ALL).map((one) => ({ ...one, say: `${phrase(FILTER_SAYS[one.key])} (${one.n})` })).sort((a, b) => Number(b.key === ALL) - Number(a.key === ALL)),
    findSay: phrase("Search your memories"),
    canChoose: st.mem.mine?.team !== "no-server",
    choosing: st.mem.chosen.length > 0,
    sortSay: loose ? phrase("Sort {n} with Claude", { n: loose }) : "",
    sortHint: phrase("Claude suggests which ones are for the team and which are only yours"),
    detail: mineDetail(mine.detail), classify: classifyPage(mine.classify)
  };
}

function sharedPage(shared, state) {
  if (!shared?.blocked) return null;
  if (state === "no-server") return { lost: null, whole: { title: shared.blocked.head, said: shared.blocked.say, go: "" }, rows: [] };
  return { lost: lostModel(shared.blocked), rows: [] };
}

function historyPage(history) {
  if (!history || history.blocked) return sharedPage(history, st.mem.history?.state);
  return {
    ...history, lost: null, whole: nothing(history.empty),
    rows: history.rows.map((row) => ({ ...row, said: sentence([row.changeSay, row.meta.split(" · ").slice(0, 2).join(", ")].join(" · ")) })),
    detail: history.detail && { ...history.detail, beside: changeBeside(st.mem.history.history.find((one) => one.id === history.detail.id)), said: sentence(`${history.detail.changeSay} ${history.detail.who}`), notes: [history.detail.audit, history.detail.via, history.detail.undoes].filter(Boolean) }
  };
}

function teamPage(team) {
  if (!team || team.blocked) return sharedPage(team, st.mem.team?.state);
  const total = st.mem.team?.memories?.length || 0;
  const picked = team.detail && st.mem.team.memories.find((one) => one.file === team.detail.file);
  return {
    ...team, lost: null, whole: total ? null : nothing(team.empty), none: total && team.empty ? { say: team.empty.head, go: "" } : null,
    findSay: phrase("Search the team's memories"),
    detail: team.detail && { ...team.detail, description: same(team.detail.name, team.detail.description) ? "" : team.detail.description, beside: teamBeside(picked, { type: team.detail.typeSay }), dropNote: phrase("The History tab can undo it.") }
  };
}

function memoriesPageModel(model) {
  return {
    ...model, cell: true,
    title: model.head.title,
    besideSay: phrase("What to see"),
    waitingBeside: model.loading ? besideModel({ tab: "", first: "", sections: [], waiting: true }) : null,
    icons: { x: lucide("x") },
    tabs: TAB_ORDER.map((key) => model.head.tabs.find((one) => one.key === key)),
    folderSay: phrase("Folder"), filterSay: phrase("Show"), dismissSay: phrase("Close"),
    mine: minePage(model.mine), history: historyPage(model.history), team: teamPage(model.team)
  };
}

export { memoriesPageModel, shortPath };
