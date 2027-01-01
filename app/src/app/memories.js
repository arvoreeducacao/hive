import { withTitles } from "/assets/memory-links.mjs";
import { $, phrase, renderMarkdown, screenOpens, solidMounts, st } from "./core.js";
import { releaseKeyboard } from "./focus-navigation.js";
import { keyHint } from "./leader-key.js";
import { ago, ask } from "./pod.js";
import { cellOn } from "./cell-on.js";
import { memoriesPageModel } from "./memories-page.js";

const ALL = "all";

const TABS = ["mine", "history", "team"];

const FILTERS = ["candidates", "personal", "none", ALL];

const SCOPES = ["team", "personal"];

const CLASSIFY_CHUNK = 120;

const AUDIT_SILENT = "audit did not answer";

const AUDIT_IMPORTED = "imported from the hub folder";

const TYPE_SAY = { user: "about the person", feedback: "correction", project: "project", reference: "reference" };

const typeSay = (type) => (TYPE_SAY[type] ? phrase(TYPE_SAY[type]) : type);

const fresh = () => ({
  tab: "mine",
  mine: null, project: ALL, filter: ALL, query: "", pick: "", detail: {}, chosen: [], held: {}, broken: {},
  classify: null, undo: null, notice: null, error: null, busy: "",
  side: "main", chats: {},
  history: null, pickEntry: "", historyBusy: "", historyError: null,
  team: null, pickTeam: "", teamQuery: "", teamEdit: null, teamConfirm: "", teamBusy: "", importing: false
});

st.mem = fresh();

const memoriesOnScreen = () => !$("memories").hidden;

const folded = (text) => String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const scopeSay = (scope) => (scope === "team" ? phrase("Team") : scope === "personal" ? phrase("Personal") : phrase("no scope"));

const nextScope = (scope) => (scope === "team" ? "personal" : "team");

const isCandidate = (one) => one.scope === "team";

function inFilter(one, filter) {
  if (filter === "candidates") return isCandidate(one);
  if (filter === "personal") return one.scope === "personal";
  if (filter === "none") return !one.scope;
  return true;
}

function matches(one, query) {
  const words = folded(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = folded(`${one.title} ${one.name} ${one.description} ${one.hook} ${one.file} ${one.text || one.body || ""}`);
  return words.every((word) => hay.includes(word));
}

function shownMine(memories, { project = ALL, filter = ALL, query = "" } = {}) {
  return (memories || [])
    .filter((one) => project === ALL || one.project === project)
    .filter((one) => inFilter(one, filter))
    .filter((one) => matches(one, query))
    .sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0) || a.name.localeCompare(b.name));
}

function filterCounts(memories, project = ALL) {
  const pool = (memories || []).filter((one) => project === ALL || one.project === project);
  return Object.fromEntries(FILTERS.map((key) => [key, pool.filter((one) => inFilter(one, key)).length]));
}

const PROBLEM_SAY = {
  secret: "{file} looks like it has a {what}",
  exists: "{file} already exists in the team memory",
  "file-name": "{file}: use only lowercase letters without accents, digits and hyphens in the name",
  "no-frontmatter": "{file} has no frontmatter between --- lines",
  name: "{file}: the name in the frontmatter must be {want}",
  "no-description": "{file} has no description",
  type: "{file}: the type must be user, feedback, project or reference",
  empty: "{file} has an empty body",
  "index-line": "{file}: the {what} of its line in MEMORY.md is too long or breaks the line",
  "index-lines": "MEMORY.md would have {what} lines; Claude Code reads only the first 200",
  "index-bytes": "MEMORY.md would have {what} bytes; Claude Code reads only the first 25000"
};

const SECRET_SAY = { "AWS key": "AWS key", "GitHub token": "GitHub token", "Slack token": "Slack token", "API key": "API key", "private key": "private key", "user secret": "user secret" };

function problemSay(problem) {
  const pattern = PROBLEM_SAY[problem?.kind];
  if (!pattern) return phrase("{file} did not pass the check", { file: problem?.file || "" });
  return phrase(pattern, { file: problem.file || "", what: problem.kind === "secret" ? phrase(SECRET_SAY[problem.what] || "secret") : problem.what || "", want: problem.want || "" });
}

const heldSay = (reason) => (reason === AUDIT_SILENT ? phrase("audit did not answer") : String(reason || ""));

const whenSay = (at) => (Number(at) ? phrase("{when} ago", { when: ago(new Date(Number(at)).toISOString()) }) : "");

const NO_SERVER_SAY = () => phrase("Team memory needs a Hive server. Until one is set up, every memory stays on this machine.");

function teamSay(said) {
  const body = said?.body || {};
  const why = String(body.why || "").trim();
  if (body.state === "no-server") return NO_SERVER_SAY();
  if (body.state === "rate") return phrase("The server refused: too many team memory changes from this server in the last 24 hours. Try again later.");
  if (body.state === "changed") return phrase("That memory changed after this entry. Undo the newer change first.");
  if (body.state === "gone") return phrase("That team memory is no longer there.");
  if (body.state === "exists") return phrase("The team memory already has a file with this name. Rename the memory, or edit the team's one.");
  if (body.state === "blocked") return (body.problems || []).map(problemSay).join(" · ") || phrase("The team memory rules refused it.");
  return why ? phrase("The Hive server did not answer: {why}", { why }) : phrase("The Hive server did not answer. Try again in a moment.");
}

async function getJson(path) {
  try {
    const r = await fetch(path);
    let body = {};
    try { body = await r.json(); } catch {}
    return { ok: r.ok, status: r.status ?? 200, body: body || {} };
  } catch {
    return { ok: false, status: 0, body: {} };
  }
}

async function send(path, payload = {}) {
  try {
    const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    let body = {};
    try { body = await r.json(); } catch {}
    return { ok: r.ok, status: r.status ?? 200, body: body || {} };
  } catch {
    return { ok: false, status: 0, body: { state: "down" } };
  }
}

const errorModel = (error) => (!error ? null : typeof error === "string" ? { head: error, lines: [] } : { head: error.head || "", lines: error.lines || [] });

const mineList = () => st.mem.mine?.memories || [];

const projectLabel = (id) => (st.mem.mine?.projects || []).find((one) => one.id === id)?.label || id;

function headModel() {
  return {
    title: phrase("Memories"),
    tabs: TABS.map((key) => ({ key, say: phrase({ mine: "Mine", history: "History", team: "The team's" }[key]), on: st.mem.tab === key, n: key === "team" && st.mem.team?.memories ? String(st.mem.team.memories.length) : "" })),
    key: keyHint("memories"),
    closeSay: phrase("close")
  };
}

function rowOfMine(one) {
  return {
    key: one.id, id: one.id,
    name: one.title || one.name,
    description: one.description || one.hook || "",
    scope: one.scope || "none",
    scopeSay: scopeSay(one.scope),
    scopeHint: one.scope ? phrase("click to make it {scope}", { scope: scopeSay(nextScope(one.scope)) }) : phrase("click to mark it as team"),
    project: st.mem.project === ALL ? projectLabel(one.project) : "",
    held: st.mem.held[one.id] !== undefined ? phrase("held by the audit") : "",
    chosen: st.mem.chosen.includes(one.id),
    here: one.id === st.mem.pick,
    busy: st.mem.busy === one.id
  };
}

function detailOfMine(one) {
  if (!one) return null;
  const full = st.mem.detail[one.id];
  const body = full?.body ?? "";
  return {
    key: one.id, id: one.id,
    title: one.title || one.name,
    crumb: [projectLabel(one.project), typeSay(one.type), one.file].filter(Boolean).join(" · "),
    file: one.file, typeSay: one.type ? typeSay(one.type) : "", when: Number(one.at) ? phrase("changed {when}", { when: whenSay(one.at) }) : "",
    description: one.description,
    html: body ? renderMarkdown(withTitles(body, mineList().filter((other) => other.project === one.project))) : "",
    loading: !full,
    broken: !full && !!st.mem.broken[one.id],
    scope: one.scope || "none",
    scopes: SCOPES.map((key) => ({ key, say: scopeSay(key), on: one.scope === key })),
    scopeLabel: phrase("Scope"),
    held: st.mem.held[one.id] !== undefined ? phrase("The audit held it: {reason}", { reason: heldSay(st.mem.held[one.id]) }) : "",
    canSend: st.mem.mine?.team !== "no-server",
    noServer: st.mem.mine?.team === "no-server" ? NO_SERVER_SAY() : "",
    busy: st.mem.busy === one.id || st.mem.busy === "send",
    deleteSay: phrase("Delete"),
    sendSay: st.mem.busy === "send" ? phrase("checking and sending…") : phrase("Send to the team"),
    forceSay: phrase("Send anyway")
  };
}

function classifyModel() {
  const c = st.mem.classify;
  if (!c) return null;
  if (c.busy) return { busy: true, say: c.n > CLASSIFY_CHUNK ? phrase("Asking Claude for the scope of {n} memories… {done} done", { n: c.n, done: c.done || 0 }) : phrase("Asking Claude for the scope of {n} memories…", { n: c.n }), cancelSay: phrase("Cancel") };
  const byId = new Map(mineList().map((one) => [one.id, one]));
  const rows = c.verdicts.filter((one) => byId.has(one.id)).map((one) => ({
    key: one.id, id: one.id,
    name: byId.get(one.id).title || byId.get(one.id).name,
    description: byId.get(one.id).description,
    reason: one.reason,
    scope: one.scope, scopeSay: scopeSay(one.scope),
    keep: one.keep
  }));
  const kept = rows.filter((one) => one.keep).length;
  return {
    busy: false,
    head: phrase("Claude suggested a scope for {n} memories. Click a scope to switch it, untick what you do not want, then save.", { n: rows.length }),
    failed: c.failures?.length ? phrase("{n} batches did not come back; run it again for the rest.", { n: c.failures.length }) : "",
    rows,
    saveSay: kept === 1 ? phrase("Save 1 scope") : phrase("Save {n} scopes", { n: kept }),
    canSave: kept > 0 && !c.saving,
    cancelSay: phrase("Cancel"),
    error: c.error || ""
  };
}

function mineModel() {
  const answer = st.mem.mine;
  if (!answer) return null;
  if (answer.state !== "ok") return { blocked: { head: phrase("The Hive could not read your memories"), say: String(answer.why || ""), retry: phrase("try again") } };
  const memories = answer.memories || [];
  const shown = shownMine(memories, st.mem);
  if (!shown.some((one) => one.id === st.mem.pick)) st.mem.pick = shown[0]?.id || "";
  const counts = filterCounts(memories, st.mem.project);
  const unscoped = memories.filter((one) => (st.mem.project === ALL || one.project === st.mem.project) && !one.scope).length;
  const chosen = st.mem.chosen.filter((id) => memories.some((one) => one.id === id));
  st.mem.chosen = chosen;
  const ready = answer.team !== "no-server";
  const where = st.mem.project === ALL ? phrase("every folder") : projectLabel(st.mem.project);
  return {
    projects: [{ key: ALL, say: phrase("All folders"), n: memories.length, on: st.mem.project === ALL }, ...(answer.projects || []).map((one) => ({ key: one.id, say: one.label, title: one.id, n: one.count, on: st.mem.project === one.id }))],
    projectsSay: phrase("Folders"),
    search: { placeholder: phrase("Search in {where}…", { where }), value: st.mem.query },
    filters: FILTERS.map((key) => ({ key, say: phrase({ candidates: "Team candidates", personal: "Personal", none: "No scope", all: "All of them" }[key]), n: counts[key], on: st.mem.filter === key })),
    unscoped,
    classifySay: unscoped ? phrase("Classify {n} without scope", { n: unscoped }) : "",
    sendSay: chosen.length ? (chosen.length === 1 ? phrase("Send 1 to the team") : phrase("Send {n} to the team", { n: chosen.length })) : phrase("Send to the team"),
    canSend: ready && chosen.length > 0 && st.mem.busy !== "send",
    sending: st.mem.busy === "send",
    sendingSay: phrase("checking and sending…"),
    chooseSay: phrase("choose to send"),
    serverNote: ready ? "" : NO_SERVER_SAY(),
    rows: shown.map(rowOfMine),
    empty: shown.length ? null : emptyMine(memories.length),
    detail: detailOfMine(shown.find((one) => one.id === st.mem.pick)),
    classify: classifyModel(),
    undo: st.mem.undo ? { say: st.mem.undo.say, undoSay: phrase("Undo") } : null,
    notice: st.mem.notice,
    error: errorModel(st.mem.error)
  };
}

function emptyMine(total) {
  if (!total) return { head: phrase("No memory saved on this machine yet"), say: phrase("Claude Code keeps what it learns in ~/.claude/projects/<folder>/memory. Ask a chat to remember something and it shows up here."), button: "" };
  if (st.mem.filter === "candidates" && !st.mem.query.trim()) return { head: phrase("No team candidate here"), say: phrase("A memory marked Team that is still only on this machine shows up here. Classify the ones without scope, or click the scope of a memory."), button: phrase("See all") };
  return { head: phrase("Nothing matches"), say: phrase("No memory here with those words or that filter."), button: phrase("See all") };
}

const CHANGE_SAY = { added: "added", edited: "edited", deleted: "deleted" };

function auditLine(audit) {
  if (audit?.reason === AUDIT_IMPORTED) return phrase("It came from the hub folder, where a pull request reviewed it. The audit did not run.");
  if (audit?.verdict === "held") return phrase("The audit held it, and its author sent it anyway: {reason}", { reason: heldSay(audit.reason) });
  return audit?.reason ? phrase("The audit passed it: {reason}", { reason: audit.reason }) : phrase("The audit passed it.");
}

function historyModel() {
  const answer = st.mem.history;
  if (!answer) return null;
  if (answer.state !== "ok") return { blocked: { head: answer.state === "no-server" ? phrase("No Hive server yet") : phrase("The team memory history did not load"), say: teamSay({ body: answer }), retry: phrase("try again") } };
  const list = answer.history || [];
  if (!list.some((one) => one.id === st.mem.pickEntry)) st.mem.pickEntry = list[0]?.id || "";
  const picked = list.find((one) => one.id === st.mem.pickEntry);
  const who = (one) => one.authorName || phrase("someone");
  return {
    rows: list.map((one) => ({
      key: one.id, id: one.id,
      title: one.title || one.file,
      change: one.change, changeSay: phrase(CHANGE_SAY[one.change] || "edited"),
      held: one.audit?.verdict === "held" ? phrase("sent despite the audit") : "",
      meta: [who(one), whenSay(one.at), one.file].filter(Boolean).join(" · "),
      here: one.id === st.mem.pickEntry
    })),
    empty: list.length ? null : { head: phrase("No change yet"), say: phrase("Every memory sent, edited, deleted or undone shows up here, with who did it and when.") },
    detail: picked ? {
      key: picked.id, id: picked.id,
      title: picked.title || picked.file,
      change: picked.change, changeSay: phrase(CHANGE_SAY[picked.change] || "edited"),
      crumb: picked.file,
      who: phrase("by {who}, {when}", { who: who(picked), when: whenSay(picked.at) }),
      via: picked.via ? phrase("It reached this server through a paired server.") : "",
      undoes: picked.undoes ? phrase("This change undid an earlier one.") : "",
      audit: picked.op === "delete" ? "" : auditLine(picked.audit),
      held: picked.audit?.verdict === "held",
      canUndo: !!picked.current && !st.mem.historyBusy,
      undoSay: st.mem.historyBusy === picked.id ? phrase("undoing…") : phrase("Undo this change"),
      undoHint: picked.current ? phrase("Undo puts the memory back as it was before this change, for the whole team.") : phrase("A newer change to this memory came after. Undo that one first."),
      error: st.mem.historyError?.id === picked.id ? st.mem.historyError.say : ""
    } : null,
    notice: st.mem.notice
  };
}

function teamModel() {
  const answer = st.mem.team;
  if (!answer) return null;
  if (answer.state !== "ok") return { blocked: { head: answer.state === "no-server" ? phrase("No Hive server yet") : phrase("The team memory did not load"), say: teamSay({ body: answer }), retry: phrase("try again") } };
  const memories = answer.memories || [];
  const shown = memories.filter((one) => matches(one, st.mem.teamQuery));
  if (!shown.some((one) => one.file === st.mem.pickTeam)) st.mem.pickTeam = shown[0]?.file || "";
  const picked = shown.find((one) => one.file === st.mem.pickTeam);
  const edit = st.mem.teamEdit && picked && st.mem.teamEdit.file === picked.file ? st.mem.teamEdit : null;
  const importable = Number(answer.importable) || 0;
  const bring = st.mem.importing ? phrase("bringing…") : phrase("Bring {n} from the hub", { n: importable });
  return {
    search: { placeholder: phrase("Search in the team memory…"), value: st.mem.teamQuery },
    source: memories.length === 1 ? phrase("1 memory on your Hive server") : phrase("{n} memories on your Hive server", { n: memories.length }),
    rows: shown.map((one) => ({ key: one.file, file: one.file, name: one.title || one.name, description: one.hook || one.description, here: one.file === st.mem.pickTeam })),
    empty: shown.length ? null
      : st.mem.teamQuery.trim() ? { head: phrase("Nothing matches"), say: phrase("No team memory with those words.") }
      : importable ? {
        head: phrase("The team memory is empty"),
        say: phrase("The hub still has {n} team memories in .claude/team-memory. Bring them to your Hive server once; from then on they live there.", { n: importable }),
        button: bring,
        act: "teamImport"
      }
      : { head: phrase("The team memory is empty"), say: phrase("Send a memory from the Mine tab, or from the card that shows up when a chat saves one.") },
    importBar: memories.length && importable ? {
      say: importable === 1
        ? phrase("The hub still has 1 team memory in .claude/team-memory that is not on your server.")
        : phrase("The hub still has {n} team memories in .claude/team-memory that are not on your server.", { n: importable }),
      button: bring,
      busy: !!st.mem.importing
    } : null,
    detail: picked ? {
      key: picked.file, file: picked.file, name: picked.title || picked.name,
      crumb: [picked.section, typeSay(picked.type), picked.file].filter(Boolean).join(" · "),
      typeSay: picked.type ? typeSay(picked.type) : "",
      description: picked.description,
      html: renderMarkdown(withTitles(picked.body, memories)),
      by: picked.authorName ? phrase("last change by {who}, {when}", { who: picked.authorName, when: whenSay(picked.at) }) : "",
      held: picked.audit?.verdict === "held" ? auditLine(picked.audit) : "",
      editSay: phrase("Edit"), deleteSay: phrase("Delete"),
      note: phrase("Editing or deleting changes it for the whole team at once. The History tab can undo it."),
      confirm: st.mem.teamConfirm === picked.file,
      confirmSay: phrase("Delete this memory for the whole team?"),
      confirmYes: phrase("Delete for the team"), confirmNo: phrase("Cancel"),
      busy: st.mem.teamBusy === picked.file,
      busySay: phrase("deleting…")
    } : null,
    editor: edit ? {
      key: `edit:${edit.file}`, file: edit.file,
      descriptionSay: phrase("Description"), description: edit.description,
      bodySay: phrase("Content"), body: edit.body,
      saveSay: edit.busy ? phrase("checking and saving…") : phrase("Save for the team"), cancelSay: phrase("Cancel"),
      held: edit.held !== undefined ? phrase("The audit held it: {reason}", { reason: heldSay(edit.held) }) : "",
      forceSay: phrase("Save anyway"),
      busy: !!edit.busy, error: edit.error || ""
    } : null,
    notice: st.mem.notice,
    error: errorModel(st.mem.error)
  };
}

function memoriesViewModel() {
  const tab = st.mem.tab;
  const loading = tab === "mine" ? !st.mem.mine : tab === "history" ? !st.mem.history : !st.mem.team;
  return {
    head: headModel(),
    tab,
    loading,
    loadingSay: { mine: phrase("reading your memories…"), history: phrase("reading the team memory history…"), team: phrase("reading the team memory…") }[tab],
    mine: tab === "mine" ? mineModel() : null,
    history: tab === "history" ? historyModel() : null,
    team: tab === "team" ? teamModel() : null
  };
}

let memoriesSolid = null;

function paintMemories() {
  if (!memoriesSolid || !memoriesOnScreen()) return;
  const model = memoriesViewModel();
  memoriesSolid.show(cellOn() ? memoriesPageModel(model) : model);
}

async function pullMine(freshly = false) {
  const said = await getJson(`/api/memories/mine${freshly ? "?fresh=1" : ""}`);
  st.mem.mine = said.ok ? said.body : { state: "down", why: said.body?.why || "" };
  paintMemories();
  pickMine(st.mem.pick);
}

async function pullHistory() {
  const said = await getJson("/api/memories/history");
  st.mem.history = said.body?.state ? said.body : { state: "down" };
  paintMemories();
}

async function pullTeam() {
  const said = await getJson("/api/memories/team");
  st.mem.team = said.body?.state ? said.body : { state: "down" };
  paintMemories();
}

const pullTab = (tab, freshly = false) => (tab === "mine" ? pullMine(freshly) : tab === "history" ? pullHistory() : pullTeam());

async function pullOne(id) {
  if (!id || st.mem.detail[id]) return;
  const said = await getJson(`/api/memories/mine/one?id=${encodeURIComponent(id)}`);
  if (said.ok && said.body?.memory) st.mem.detail[id] = said.body.memory;
  st.mem.broken[id] = !st.mem.detail[id];
  paintMemories();
}

async function pullOrigin(id) {
  const origin = cellOn() ? mineList().find((one) => one.id === id)?.origin : "";
  if (!origin || origin in st.mem.chats) return;
  st.mem.chats[origin] = null;
  const said = await getJson(`/api/archive/one?id=${encodeURIComponent(origin)}`);
  if (!said.ok) { delete st.mem.chats[origin]; return; }
  st.mem.chats[origin] = said.body?.session || null;
  if (st.mem.chats[origin]) paintMemories();
}

function pickMine(id) {
  st.mem.pick = id || "";
  paintMemories();
  if (!st.mem.pick) return;
  pullOne(st.mem.pick);
  pullOrigin(st.mem.pick);
}

const showPicked = (attribute, id) => $("memories").querySelector(`[${attribute}="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" });

function goInside(where) {
  st.mem.side = "main";
  if (where.kind === "memory") {
    if (!mineList().some((one) => one.id === where.id)) return false;
    st.mem.tab = "mine";
    if (!shownMine(mineList(), st.mem).some((one) => one.id === where.id)) Object.assign(st.mem, { project: ALL, filter: ALL, query: "" });
    pickMine(where.id);
    showPicked("data-memory", where.id);
    return true;
  }
  if (where.kind === "team") {
    if (!(st.mem.team?.memories || []).some((one) => one.file === where.file)) return false;
    Object.assign(st.mem, { tab: "team", teamQuery: "", teamEdit: null, teamConfirm: "", pickTeam: where.file });
    paintMemories();
    showPicked("data-mem-team", where.file);
    return true;
  }
  if (where.kind !== "entry") return false;
  Object.assign(st.mem, { tab: "history", pickEntry: where.id, historyError: null });
  paintMemories();
  showPicked("data-mem-entry", where.id);
  return true;
}

function goFrom(where) {
  if (!goInside(where)) document.dispatchEvent(new CustomEvent("hive:go", { detail: where }));
}

function patchMine(id, change) {
  if (!st.mem.mine?.memories) return;
  st.mem.mine = { ...st.mem.mine, memories: st.mem.mine.memories.map((one) => (one.id === id ? { ...one, ...change } : one)) };
}

function failedSay(said) {
  if (said.status === 409) return phrase("The file changed outside the panel. The list was read again; try once more.");
  if (said.status === 404) return phrase("That memory is no longer on this machine.");
  return phrase("Nothing was saved: {why}", { why: String(said.body?.why || phrase("the Hive did not answer")) });
}

async function setScope(id, scope) {
  if (!SCOPES.includes(scope) || st.mem.busy) return;
  st.mem.busy = id;
  st.mem.error = null;
  paintMemories();
  const said = await send("/api/memories/mine/scope", { id, scope });
  st.mem.busy = "";
  if (said.ok) {
    patchMine(id, { scope });
    paintMemories();
    return;
  }
  st.mem.error = failedSay(said);
  if (said.status === 409) await pullMine(false);
  paintMemories();
}

async function deleteMine(id) {
  const one = mineList().find((memory) => memory.id === id);
  if (!one || st.mem.busy) return;
  st.mem.busy = id;
  st.mem.error = null;
  paintMemories();
  const said = await send("/api/memories/mine/delete", { id });
  st.mem.busy = "";
  if (said.ok) {
    st.mem.mine = { ...st.mem.mine, memories: st.mem.mine.memories.filter((memory) => memory.id !== id), projects: (st.mem.mine.projects || []).map((project) => (project.id === one.project ? { ...project, count: Math.max(0, project.count - 1) } : project)) };
    st.mem.chosen = st.mem.chosen.filter((chosen) => chosen !== id);
    st.mem.undo = { entry: said.body.entry, say: phrase("“{name}” was deleted, and its line left the MEMORY.md.", { name: one.title || one.name }) };
    paintMemories();
    pickMine(st.mem.pick);
    return;
  }
  st.mem.error = failedSay(said);
  paintMemories();
}

async function undoLast() {
  const undo = st.mem.undo;
  if (!undo) return;
  st.mem.undo = null;
  const failed = [];
  if (undo.takeBack) {
    const stuck = [];
    for (const one of undo.takeBack) {
      const said = await send("/api/memories/mine/take-back", one);
      if (said.ok) continue;
      stuck.push(one);
      failed.push(said.body?.state === "bad" ? failedSay(said) : teamSay(said));
    }
    if (stuck.length) st.mem.undo = { ...undo, takeBack: stuck };
    st.mem.team = null;
    st.mem.history = null;
  } else if (undo.entry) {
    const said = await send("/api/memories/mine/undo", { entry: undo.entry });
    if (!said.ok) failed.push(failedSay(said));
  }
  if (failed.length) st.mem.error = failed.length === 1 ? failed[0] : { head: phrase("Some memories did not come back"), lines: failed };
  else st.mem.notice = null;
  await pullMine(false);
}

async function classify() {
  const ids = mineList().filter((one) => (st.mem.project === ALL || one.project === st.mem.project) && !one.scope).map((one) => one.id);
  if (!ids.length || st.mem.classify) return;
  const ticket = Date.now() + Math.random();
  st.mem.classify = { busy: true, n: ids.length, done: 0, ticket };
  st.mem.error = null;
  paintMemories();
  const verdicts = [];
  const failures = [];
  for (let at = 0; at < ids.length; at += CLASSIFY_CHUNK) {
    const said = await send("/api/memories/mine/classify", { ids: ids.slice(at, at + CLASSIFY_CHUNK) });
    if (st.mem.classify?.ticket !== ticket) return;
    if (said.ok) {
      verdicts.push(...(said.body.verdicts || []));
      failures.push(...(said.body.failures || []));
    } else failures.push(String(said.body?.why || phrase("no answer")));
    st.mem.classify.done = Math.min(ids.length, at + CLASSIFY_CHUNK);
    paintMemories();
  }
  if (!verdicts.length) {
    st.mem.classify = null;
    st.mem.error = phrase("Claude did not classify: {why}", { why: failures[0] || phrase("no answer") });
    paintMemories();
    return;
  }
  st.mem.classify = { busy: false, verdicts: verdicts.map((one) => ({ ...one, keep: true })), failures };
  paintMemories();
}

function classifyFlip(id) {
  const one = st.mem.classify?.verdicts?.find((verdict) => verdict.id === id);
  if (!one) return;
  one.scope = nextScope(one.scope);
  paintMemories();
}

function classifyKeep(id) {
  const one = st.mem.classify?.verdicts?.find((verdict) => verdict.id === id);
  if (!one) return;
  one.keep = !one.keep;
  paintMemories();
}

function sortedSay(n) {
  if (cellOn()) return n === 1 ? phrase("1 memory sorted.") : phrase("{n} memories sorted.", { n });
  return n === 1 ? phrase("1 scope saved.") : phrase("{n} scopes saved.", { n });
}

async function classifySave() {
  const c = st.mem.classify;
  if (!c || c.busy || c.saving) return;
  const scopes = c.verdicts.filter((one) => one.keep).map((one) => ({ id: one.id, scope: one.scope }));
  if (!scopes.length) return;
  c.saving = true;
  c.error = "";
  paintMemories();
  const said = await send("/api/memories/mine/scope", { scopes });
  c.saving = false;
  if (!said.ok) {
    c.error = failedSay(said);
    paintMemories();
    return;
  }
  for (const one of scopes) patchMine(one.id, { scope: one.scope });
  st.mem.classify = null;
  if (said.body.entry) st.mem.undo = { entry: said.body.entry, say: sortedSay(scopes.length) };
  paintMemories();
}

function choose(id) {
  st.mem.chosen = st.mem.chosen.includes(id) ? st.mem.chosen.filter((one) => one !== id) : [...st.mem.chosen, id];
  paintMemories();
}

function dropFromMine(ids) {
  const gone = new Set(ids);
  const memories = mineList();
  const lost = new Map();
  for (const one of memories) if (gone.has(one.id)) lost.set(one.project, (lost.get(one.project) || 0) + 1);
  st.mem.mine = {
    ...st.mem.mine,
    memories: memories.filter((one) => !gone.has(one.id)),
    projects: (st.mem.mine.projects || []).map((project) => (lost.has(project.id) ? { ...project, count: Math.max(0, project.count - lost.get(project.id)) } : project))
  };
  st.mem.chosen = st.mem.chosen.filter((id) => !gone.has(id));
}

async function sendMine(ids = st.mem.chosen, force = false) {
  const picked = mineList().filter((one) => ids.includes(one.id));
  if (!picked.length || st.mem.busy) return;
  st.mem.busy = "send";
  st.mem.error = null;
  st.mem.notice = null;
  paintMemories();
  const sent = [];
  const held = [];
  const failed = [];
  for (const one of picked) {
    const said = await send("/api/memories/mine/send", { id: one.id, force });
    const state = said.body?.state;
    if (state === "ok") {
      delete st.mem.held[one.id];
      sent.push({ one, takeBack: { id: one.id, file: said.body.file, entry: said.body.entry || "" } });
      if (said.body.localKept) failed.push(phrase("“{name}” is on the team, but its personal copy is still on this machine. Delete it in the memories panel.", { name: one.title || one.name }));
      continue;
    }
    if (state === "held") {
      st.mem.held[one.id] = String(said.body.reason || "");
      held.push(one);
      continue;
    }
    failed.push(state === "blocked" ? `“${one.title || one.name}”: ${teamSay(said)}` : teamSay(said));
    if (state === "no-server") {
      st.mem.mine = { ...st.mem.mine, team: "no-server" };
      break;
    }
  }
  st.mem.busy = "";
  if (sent.length) {
    dropFromMine(sent.map((one) => one.one.id));
    st.mem.team = null;
    st.mem.history = null;
    st.mem.undo = {
      takeBack: sent.map((one) => one.takeBack),
      say: sent.length === 1
        ? phrase("“{name}” is on the team now, and its personal copy was deleted.", { name: sent[0].one.title || sent[0].one.name })
        : phrase("{n} memories are on the team now, and their personal copies were deleted.", { n: sent.length })
    };
  }
  if (held.length > 1 || (held.length && picked.length > 1)) {
    st.mem.notice = { say: held.length === 1 ? phrase("The audit held 1 memory. Open it to read why, and send it anyway if you agree.") : phrase("The audit held {n} memories. Open each one to read why, and send it anyway if you agree.", { n: held.length }) };
  }
  if (failed.length) st.mem.error = failed.length === 1 ? failed[0] : { head: phrase("Some memories did not go to the team"), lines: failed };
  paintMemories();
  pickMine(st.mem.pick);
}

function startTeamEdit() {
  const one = (st.mem.team?.memories || []).find((memory) => memory.file === st.mem.pickTeam);
  if (!one) return;
  st.mem.teamConfirm = "";
  st.mem.teamEdit = { file: one.file, description: one.description || "", body: one.body || "", busy: false, error: "" };
  paintMemories();
  requestAnimationFrame(() => $("memories").querySelector("[data-mem-edit='description']")?.focus());
}

function teamEditField(key, value) {
  if (!st.mem.teamEdit || (key !== "description" && key !== "body")) return;
  st.mem.teamEdit[key] = value;
  delete st.mem.teamEdit.held;
}

async function changeTeam(kind, force = false) {
  const one = (st.mem.team?.memories || []).find((memory) => memory.file === st.mem.pickTeam);
  if (!one || st.mem.teamBusy) return;
  const edit = kind === "edit" ? st.mem.teamEdit : null;
  if (kind === "edit" && (!edit || !edit.body.trim() || !edit.description.trim())) {
    if (edit) { edit.error = phrase("The description and the content cannot be empty."); paintMemories(); }
    return;
  }
  st.mem.teamBusy = one.file;
  if (edit) { edit.busy = true; edit.error = ""; }
  st.mem.error = null;
  st.mem.notice = null;
  paintMemories();
  const said = await send(`/api/memories/team/${kind}`, { file: one.file, ...(edit ? { description: edit.description, body: edit.body, force } : {}) });
  st.mem.teamBusy = "";
  st.mem.teamConfirm = "";
  const state = said.body?.state;
  if (state === "ok") {
    st.mem.teamEdit = null;
    st.mem.history = null;
    st.mem.notice = { say: kind === "edit" ? phrase("Saved for the whole team.") : phrase("Deleted for the whole team. The History tab can undo it.") };
    await pullTeam();
    return;
  }
  if (edit && st.mem.teamEdit === edit) {
    edit.busy = false;
    if (state === "held") edit.held = String(said.body.reason || "");
    else edit.error = teamSay(said);
  } else st.mem.error = teamSay(said);
  paintMemories();
}

async function importTeam() {
  if (st.mem.importing) return;
  st.mem.importing = true;
  st.mem.error = null;
  st.mem.notice = null;
  paintMemories();
  const said = await send("/api/memories/team/import");
  st.mem.importing = false;
  if (said.body?.state !== "ok") {
    st.mem.error = teamSay(said);
    paintMemories();
    return;
  }
  const imported = Number(said.body.imported) || 0;
  const skipped = (said.body.skipped || []).map((one) => one.file).filter(Boolean);
  st.mem.notice = { say: [
    imported === 1 ? phrase("1 memory came from the hub.") : phrase("{n} memories came from the hub.", { n: imported }),
    skipped.length ? phrase("Left out, because the rules refuse them: {files}", { files: skipped.join(", ") }) : ""
  ].filter(Boolean).join(" ") };
  st.mem.history = null;
  await pullTeam();
}

async function undoEntry(id) {
  if (!id || st.mem.historyBusy) return;
  st.mem.historyBusy = id;
  st.mem.historyError = null;
  st.mem.notice = null;
  paintMemories();
  const said = await send("/api/memories/team/undo", { id });
  st.mem.historyBusy = "";
  if (said.body?.state === "ok") {
    st.mem.notice = { say: phrase("Undone for the whole team.") };
    st.mem.team = null;
    await pullHistory();
    return;
  }
  st.mem.historyError = { id, say: teamSay(said) };
  paintMemories();
}

function memoryEscape() {
  if (st.mem.teamEdit) { st.mem.teamEdit = null; paintMemories(); return true; }
  if (st.mem.teamConfirm) { st.mem.teamConfirm = ""; paintMemories(); return true; }
  if (st.mem.classify) { st.mem.classify = null; paintMemories(); return true; }
  return false;
}

const inMemoryEditor = (target) => !!target?.closest?.("#memories .mem-editor");

function stepMemory(step) {
  if (st.mem.tab === "mine") {
    const rows = shownMine(mineList(), st.mem);
    if (!rows.length) return;
    const at = rows.findIndex((one) => one.id === st.mem.pick);
    pickMine(rows[(at + step + rows.length) % rows.length].id);
    $("memories").querySelector(`[data-memory="${CSS.escape(st.mem.pick)}"]`)?.scrollIntoView({ block: "nearest" });
    return;
  }
  if (st.mem.tab === "history") {
    const rows = st.mem.history?.history || [];
    if (!rows.length) return;
    const at = rows.findIndex((one) => one.id === st.mem.pickEntry);
    st.mem.pickEntry = rows[(at + step + rows.length) % rows.length].id;
    paintMemories();
    return;
  }
  const rows = (st.mem.team?.memories || []).filter((one) => matches(one, st.mem.teamQuery));
  if (!rows.length) return;
  const at = rows.findIndex((one) => one.file === st.mem.pickTeam);
  st.mem.pickTeam = rows[(at + step + rows.length) % rows.length].file;
  st.mem.teamEdit = null;
  st.mem.teamConfirm = "";
  paintMemories();
}

function setTab(tab) {
  st.mem.tab = TABS.includes(tab) ? tab : "mine";
  st.mem.notice = null;
  st.mem.error = null;
  paintMemories();
  const held = { mine: st.mem.mine, history: st.mem.history, team: st.mem.team }[st.mem.tab];
  if (!held) pullTab(st.mem.tab);
}

function openMemories() {
  screenOpens();
  releaseKeyboard();
  $("memories").hidden = false;
  paintMemories();
  pullTab(st.mem.tab, true);
  if (st.mem.tab !== "team") pullTeam();
  if (cellOn() && st.mem.tab !== "history") pullHistory();
}

function openMemoryAt(id) {
  st.mem.tab = "mine";
  if (id) {
    st.mem.project = ALL;
    st.mem.filter = ALL;
    st.mem.query = "";
    st.mem.pick = String(id);
    delete st.mem.detail[st.mem.pick];
  }
  if (!memoriesOnScreen()) openMemories();
  else { paintMemories(); pullMine(false); }
}

function openTeamMemoryAt(file) {
  st.mem.tab = "team";
  st.mem.teamQuery = "";
  st.mem.teamEdit = null;
  st.mem.teamConfirm = "";
  if (file) st.mem.pickTeam = String(file);
  st.mem.team = null;
  if (!memoriesOnScreen()) openMemories();
  else { paintMemories(); pullTeam(); }
}

function closeMemories() {
  st.mem.teamEdit = null;
  st.mem.teamConfirm = "";
  st.mem.classify = null;
  $("memories").hidden = true;
  memoriesSolid?.dispose();
}

document.addEventListener("hive:screen", () => { if (memoriesOnScreen()) closeMemories(); });

document.addEventListener("hive:look", paintMemories);

document.addEventListener("hive:beside", paintMemories);

async function askTeamDrop(says, button) {
  if (await ask(says.title, says.said, says.yes, { at: button.getBoundingClientRect() })) await changeTeam("delete");
}

solidMounts.push((hive) => {
  memoriesSolid = hive.mountMemories($("memories"), {
    actions: {
      close: () => closeMemories(),
      tab: (key) => setTab(key),
      retry: () => { if (st.mem.tab === "mine") st.mem.mine = null; if (st.mem.tab === "history") st.mem.history = null; if (st.mem.tab === "team") st.mem.team = null; paintMemories(); pullTab(st.mem.tab, true); },
      project: (key) => { st.mem.project = key; st.mem.pick = ""; paintMemories(); pickMine(st.mem.pick); },
      filter: (key) => { st.mem.filter = FILTERS.includes(key) ? key : ALL; paintMemories(); pickMine(st.mem.pick); },
      search: (text) => { st.mem.query = text; paintMemories(); pickMine(st.mem.pick); },
      all: () => { st.mem.query = ""; st.mem.filter = ALL; paintMemories(); pickMine(st.mem.pick); },
      everything: () => { st.mem.project = ALL; st.mem.query = ""; st.mem.filter = ALL; paintMemories(); pickMine(st.mem.pick); },
      reopen: (id) => { st.mem.broken[id] = false; paintMemories(); pullOne(id); },
      pick: (id) => pickMine(id),
      side: (key) => { st.mem.side = key; paintMemories(); },
      go: (where) => goFrom(where),
      choose: (id) => choose(id),
      scope: (id, scope) => setScope(id, scope),
      flipScope: (id) => setScope(id, nextScope(mineList().find((one) => one.id === id)?.scope)),
      remove: (id) => deleteMine(id),
      undo: () => undoLast(),
      dismiss: () => { st.mem.notice = null; st.mem.error = null; paintMemories(); },
      keepUndone: () => { st.mem.undo = null; paintMemories(); },
      classify: () => classify(),
      classifyFlip: (id) => classifyFlip(id),
      classifyKeep: (id) => classifyKeep(id),
      classifySave: () => classifySave(),
      classifyCancel: () => { st.mem.classify = null; paintMemories(); },
      send: (ids) => sendMine(ids),
      force: (id) => sendMine([id], true),
      pickEntry: (id) => { st.mem.pickEntry = id; st.mem.historyError = null; paintMemories(); },
      undoEntry: (id) => undoEntry(id),
      teamSearch: (text) => { st.mem.teamQuery = text; paintMemories(); },
      pickTeam: (file) => { st.mem.pickTeam = file; st.mem.teamEdit = null; st.mem.teamConfirm = ""; paintMemories(); },
      teamEdit: () => startTeamEdit(),
      teamField: (key, value) => teamEditField(key, value),
      teamSave: () => changeTeam("edit"),
      teamForce: () => changeTeam("edit", true),
      teamImport: () => importTeam(),
      teamCancel: () => { st.mem.teamEdit = null; paintMemories(); },
      teamAskDelete: () => { st.mem.teamConfirm = st.mem.pickTeam; st.mem.teamEdit = null; paintMemories(); },
      teamKeep: () => { st.mem.teamConfirm = ""; paintMemories(); },
      teamDelete: () => changeTeam("delete"),
      teamDropAsk: (says, button) => askTeamDrop(says, button)
    }
  });
});

$("btn-memories")?.addEventListener("click", () => (memoriesOnScreen() ? closeMemories() : openMemories()));

export {
  closeMemories, filterCounts, inMemoryEditor, openTeamMemoryAt, isCandidate, memoriesOnScreen, memoriesViewModel, memoryEscape, nextScope, openMemories, openMemoryAt, paintMemories,
  pickMine, problemSay, pullMine, setTab, shownMine, stepMemory, teamSay
};
