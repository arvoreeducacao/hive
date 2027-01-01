import { phrase, st } from "./core.js";
import { lucide } from "./lucide.js";
import { ago, bytes } from "./pod.js";
import { sentence } from "./sentence.js";
import { worktreeGroups, wtMatches } from "./worktrees.js";

const HOURS = [1, 3, 6, 24];

const several = (n, one, many, more = {}) => phrase(n === 1 ? one : many, { n, ...more });

function heldBy(row) {
  return [
    row.seat ? phrase("in use by {seat}", { seat: row.seat }) : "",
    row.unread ? phrase("git could not read it") : "",
    row.loose ? several(row.loose, "{n} file nobody committed", "{n} files nobody committed") : "",
    row.ahead ? several(row.ahead, "{n} commit nobody pushed", "{n} commits nobody pushed") : "",
    row.locked ? phrase("locked on purpose") : ""
  ];
}

function rowModel(row) {
  const head = row.branch || row.head;
  const when = row.gone ? phrase("The folder is already gone") : row.touched ? phrase("Touched {when} ago", { when: ago(new Date(row.touched).toISOString()) }) : "";
  return {
    key: row.path, path: row.path, head, live: !!row.seat,
    said: sentence([when, ...heldBy(row)].filter(Boolean).join(" · ")),
    size: row.gone ? "" : row.bytes === null ? phrase("measuring…") : bytes(row.bytes),
    busy: st.wtBusy === row.path,
    copySay: phrase("Copy the path of {name}", { name: head }), dropSay: phrase("Delete {name}", { name: head })
  };
}

const sizeOr = (n) => (st.wt.sized ? bytes(n) : "…");

function offers() {
  const { sweep, stale, idleBytes, staleBytes } = st.wt;
  const kept = phrase("Only the folder goes. The branch and its commits stay.");
  const hours = HOURS.map((n) => ({ key: String(n), on: n === st.wtHours, say: several(n, "Idle after 1 hour", "Idle after {n} hours") }));
  return [
    sweep
      ? { key: "sweep", title: several(sweep, "1 idle worktree holds {size}", "{n} idle worktrees hold {size}", { size: sizeOr(idleBytes) }), said: kept, go: phrase("Delete the idle ones"), hours, hoursSay: phrase("idle after") }
      : { key: "sweep", title: phrase("No idle worktree to delete"), said: phrase("One in use, or with work nobody pushed, always stays."), go: "", hours, hoursSay: phrase("idle after") },
    ...(stale && stale !== sweep ? [{ key: "stale", title: several(stale, "1 untouched for more than 3 days holds {size}", "{n} untouched for more than 3 days hold {size}", { size: sizeOr(staleBytes) }), said: "", go: phrase("Delete only these"), hours: null }] : [])
  ];
}

function worktreesPageModel(trouble = "") {
  const base = { cell: true, title: "Worktrees", icons: { copy: lucide("copy"), drop: lucide("trash"), again: lucide("refresh") }, waiting: "", lost: null, empty: null, summary: "", offers: [], groups: [], none: "", query: st.wtQuery, findSay: phrase("Search a branch, a repo or a path"), againSay: phrase("Refresh"), measuring: false };
  if (trouble) return { ...base, lost: { title: phrase("The worktrees did not load"), said: phrase("The server did not answer while asking the repos."), again: phrase("Try again") } };
  if (!st.wt) return { ...base, waiting: phrase("asking every repo which worktrees it is holding…") };
  const rows = st.wt.trees || [];
  if (!rows.length) return { ...base, empty: { title: phrase("No worktree here"), said: phrase("Each repository has a single folder on this computer.") } };
  const shown = rows.filter(wtMatches);
  return {
    ...base, measuring: !!st.wt.measuring,
    summary: several(rows.length, "1 on this computer, {size}", "{n} on this computer, {size}", { size: st.wt.sized ? bytes(st.wt.bytes) : phrase("measuring…") }),
    offers: offers(),
    groups: worktreeGroups(shown).map((group) => ({ key: group.repo, repo: group.repo, said: `${group.rows.length} · ${bytes(group.bytes)}`, rows: group.rows.map(rowModel) })),
    none: shown.length ? "" : phrase("No branch, repo or path by that name.")
  };
}

export { worktreesPageModel };
