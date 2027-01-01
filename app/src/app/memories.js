import { withTitles } from "/assets/memory-links.mjs";
import { $, phrase, renderMarkdown, screenOpens, solidMounts, st } from "./core.js";
import { releaseKeyboard } from "./focus-navigation.js";
import { keyHint } from "./leader-key.js";
import { ago } from "./pod.js";
import { cellOn } from "./cell-on.js";
import { memoriesPageModel } from "./memories-page.js";

const ALL = "all";

const TYPE_SAY = { user: "about the person", feedback: "correction", project: "project", reference: "reference" };

const typeSay = (type) => (TYPE_SAY[type] ? phrase(TYPE_SAY[type]) : type);

const fresh = () => ({
  mine: null, project: ALL, query: "", pick: "", detail: {}, broken: {},
  undo: null, error: "", busy: "",
  side: "main", chats: {}
});

st.mem = fresh();

const memoriesOnScreen = () => !$("memories").hidden;

const folded = (text) => String(text ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function matches(one, query) {
  const words = folded(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = folded(`${one.title} ${one.name} ${one.description} ${one.hook} ${one.file} ${one.text || ""}`);
  return words.every((word) => hay.includes(word));
}

function shownMine(memories, { project = ALL, query = "" } = {}) {
  return (memories || [])
    .filter((one) => project === ALL || one.project === project)
    .filter((one) => matches(one, query))
    .sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0) || a.name.localeCompare(b.name));
}

const whenSay = (at) => (Number(at) ? phrase("{when} ago", { when: ago(new Date(Number(at)).toISOString()) }) : "");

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
    return { ok: false, status: 0, body: {} };
  }
}

const mineList = () => st.mem.mine?.memories || [];

const projectLabel = (id) => (st.mem.mine?.projects || []).find((one) => one.id === id)?.label || id;

const headModel = () => ({ title: phrase("Memories"), key: keyHint("memories"), closeSay: phrase("close") });

function rowOfMine(one) {
  return {
    key: one.id, id: one.id,
    name: one.title || one.name,
    description: one.description || one.hook || "",
    project: st.mem.project === ALL ? projectLabel(one.project) : "",
    here: one.id === st.mem.pick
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
    typeSay: one.type ? typeSay(one.type) : "", when: Number(one.at) ? phrase("changed {when}", { when: whenSay(one.at) }) : "",
    description: one.description,
    html: body ? renderMarkdown(withTitles(body, mineList().filter((other) => other.project === one.project))) : "",
    loading: !full,
    broken: !full && !!st.mem.broken[one.id],
    busy: st.mem.busy === one.id,
    deleteSay: phrase("Delete")
  };
}

function emptyMine(total) {
  if (!total) return { head: phrase("No memory saved on this machine yet"), say: phrase("Claude Code keeps what it learns in ~/.claude/projects/<folder>/memory. Ask a chat to remember something and it shows up here."), button: "" };
  return { head: phrase("Nothing matches"), say: phrase("No memory here with those words."), button: phrase("See all") };
}

function mineModel() {
  const answer = st.mem.mine;
  if (!answer) return null;
  if (answer.state !== "ok") return { blocked: { head: phrase("The Hive could not read your memories"), say: String(answer.why || ""), retry: phrase("try again") } };
  const memories = answer.memories || [];
  const shown = shownMine(memories, st.mem);
  if (!shown.some((one) => one.id === st.mem.pick)) st.mem.pick = shown[0]?.id || "";
  const where = st.mem.project === ALL ? phrase("every folder") : projectLabel(st.mem.project);
  return {
    projects: [{ key: ALL, say: phrase("All folders"), n: memories.length, on: st.mem.project === ALL }, ...(answer.projects || []).map((one) => ({ key: one.id, say: one.label, title: one.id, n: one.count, on: st.mem.project === one.id }))],
    projectsSay: phrase("Folders"),
    search: { placeholder: phrase("Search in {where}…", { where }), value: st.mem.query },
    rows: shown.map(rowOfMine),
    empty: shown.length ? null : emptyMine(memories.length),
    detail: detailOfMine(shown.find((one) => one.id === st.mem.pick)),
    undo: st.mem.undo ? { say: st.mem.undo.say, undoSay: phrase("Undo") } : null,
    error: st.mem.error
  };
}

const memoriesViewModel = () => ({ head: headModel(), loading: !st.mem.mine, loadingSay: phrase("reading your memories…"), mine: mineModel() });

let memoriesSolid = null;

function paintMemories() {
  if (!memoriesSolid || !memoriesOnScreen()) return;
  const model = memoriesViewModel();
  memoriesSolid.show(cellOn() ? memoriesPageModel(model) : model);
}

async function pullMine() {
  const said = await getJson("/api/memories/mine");
  st.mem.mine = said.ok ? said.body : { state: "down", why: said.body?.why || "" };
  paintMemories();
  pickMine(st.mem.pick);
}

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

const showPicked = (id) => $("memories").querySelector(`[data-memory="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" });

const seeAll = () => Object.assign(st.mem, { project: ALL, query: "" });

function goInside(where) {
  st.mem.side = "main";
  if (where.kind !== "memory" || !mineList().some((one) => one.id === where.id)) return false;
  if (!shownMine(mineList(), st.mem).some((one) => one.id === where.id)) seeAll();
  pickMine(where.id);
  showPicked(where.id);
  return true;
}

function goFrom(where) {
  if (!goInside(where)) document.dispatchEvent(new CustomEvent("hive:go", { detail: where }));
}

function failedSay(said) {
  if (said.status === 409) return phrase("The file changed outside the panel. The list was read again; try once more.");
  if (said.status === 404) return phrase("That memory is no longer on this machine.");
  return phrase("Nothing was saved: {why}", { why: String(said.body?.why || phrase("the Hive did not answer")) });
}

async function deleteMine(id) {
  const one = mineList().find((memory) => memory.id === id);
  if (!one || st.mem.busy) return;
  st.mem.busy = id;
  st.mem.error = "";
  paintMemories();
  const said = await send("/api/memories/mine/delete", { id });
  st.mem.busy = "";
  if (!said.ok) {
    st.mem.error = failedSay(said);
    if (said.status === 409 || said.status === 404) await pullMine();
    else paintMemories();
    return;
  }
  st.mem.mine = { ...st.mem.mine, memories: st.mem.mine.memories.filter((memory) => memory.id !== id), projects: (st.mem.mine.projects || []).map((project) => (project.id === one.project ? { ...project, count: Math.max(0, project.count - 1) } : project)) };
  st.mem.undo = { entry: said.body.entry, say: phrase("“{name}” was deleted, and its line left the MEMORY.md.", { name: one.title || one.name }) };
  paintMemories();
  pickMine(st.mem.pick);
}

async function undoLast() {
  const undo = st.mem.undo;
  if (!undo) return;
  st.mem.undo = null;
  const said = await send("/api/memories/mine/undo", { entry: undo.entry });
  if (!said.ok) st.mem.error = failedSay(said);
  await pullMine();
}

function stepMemory(step) {
  const rows = shownMine(mineList(), st.mem);
  if (!rows.length) return;
  const at = rows.findIndex((one) => one.id === st.mem.pick);
  pickMine(rows[(at + step + rows.length) % rows.length].id);
  showPicked(st.mem.pick);
}

function openMemories() {
  screenOpens();
  releaseKeyboard();
  $("memories").hidden = false;
  paintMemories();
  pullMine();
}

function openMemoryAt(id) {
  if (id) {
    seeAll();
    st.mem.pick = String(id);
    delete st.mem.detail[st.mem.pick];
  }
  if (!memoriesOnScreen()) openMemories();
  else { paintMemories(); pullMine(); }
}

function closeMemories() {
  $("memories").hidden = true;
  memoriesSolid?.dispose();
}

document.addEventListener("hive:screen", () => { if (memoriesOnScreen()) closeMemories(); });

document.addEventListener("hive:look", paintMemories);

document.addEventListener("hive:beside", paintMemories);

function narrow(change) {
  Object.assign(st.mem, change);
  paintMemories();
  pickMine(st.mem.pick);
}

solidMounts.push((hive) => {
  memoriesSolid = hive.mountMemories($("memories"), {
    actions: {
      close: () => closeMemories(),
      retry: () => { st.mem.mine = null; paintMemories(); pullMine(); },
      project: (key) => narrow({ project: key, pick: "" }),
      search: (text) => narrow({ query: text }),
      all: () => narrow({ project: ALL, query: "" }),
      reopen: (id) => { st.mem.broken[id] = false; paintMemories(); pullOne(id); },
      pick: (id) => pickMine(id),
      side: (key) => { st.mem.side = key; paintMemories(); },
      go: (where) => goFrom(where),
      remove: (id) => deleteMine(id),
      undo: () => undoLast(),
      dismiss: () => { st.mem.error = ""; paintMemories(); },
      keepUndone: () => { st.mem.undo = null; paintMemories(); }
    }
  });
});

$("btn-memories")?.addEventListener("click", () => (memoriesOnScreen() ? closeMemories() : openMemories()));

export { closeMemories, fresh as freshMemories, memoriesOnScreen, memoriesViewModel, openMemories, openMemoryAt, paintMemories, pickMine, pullMine, shownMine, stepMemory };
