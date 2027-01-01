import { mountArchivedPage } from "../panels/archived-page.jsx";
import { archivedPage as page, archivedPageModel, archivedWords, chatOf, forgetPage, nameOf, placeOf, whyNotBack } from "./archived-page.js";
import { cellOn } from "./cell-on.js";
import { $, paintHooks, phrase, solidMounts, st } from "./core.js";
import { releaseKeyboard } from "./focus-navigation.js";
import { readMessages } from "./history-place.js";
import { askPreview, shortDir } from "./history.js";
import { archKey, reviveArchived, reviving } from "./mirror.js";
import { ago } from "./pod.js";
import { askToErase } from "./seat-marks-menu.js";
import { markUp, rankSessions } from "/assets/archive-search.mjs";

let archivedSolid = null;

let pageSolid = null;

const PICK_REST = 140;

let pickTimer = 0;

let asked = "";

const picked = new Set();

const projectOf = (entry) => {
  const cwd = String(entry.cwd || "").replace(/\/+$/, "");
  if (!cwd || cwd === st.data?.hub) return phrase("no project");
  return cwd.split("/").pop();
};

solidMounts.push((hive) => {
  archivedSolid = hive.mountArchived($("arch-list"));
  pageSolid = mountArchivedPage($("arch-page"), { actions: PAGE_ACTIONS });
});

function archivedOnScreen() {
  return $("archived").classList.contains("on");
}

function archivedFound(all, asked) {
  const searchable = all.map((entry) => ({ entry, title: entry.title || entry.name, seat: entry.name, cwd: entry.cwd, prompt: [entry.model, entry.why].filter(Boolean).join(" ") }));
  return rankSessions(searchable, asked).map((one) => one.session.entry);
}

function archivedViewModel() {
  const all = st.data.archived || [];
  const asked = $("arch-search").value.trim();
  const found = archivedFound(all, asked);
  const count = asked
    ? phrase("{n} of {total}", { n: found.length, total: all.length })
    : phrase("{n} archived", { n: all.length });
  for (const key of [...picked]) if (!all.some((entry) => archKey(entry) === key)) picked.delete(key);
  if (!found.length) {
    return { count, hint: all.length ? phrase("nothing matches") : phrase("no archived chats — archiving a chat frees its slot and parks it here"), bar: null, groups: [] };
  }
  const rows = found.map((entry) => {
      const busy = reviving.has(archKey(entry));
      const agent = entry.agent && entry.agent !== "claude" ? String(entry.agent) : "";
      const when = ago(new Date(entry.archivedAt).toISOString());
      return {
        key: archKey(entry), name: entry.name, where: entry.where === "cloud" ? "cloud" : "local",
        whereSay: entry.where === "cloud" ? "cloud" : "local",
        agentSay: agent,
        title: markUp(entry.title || entry.name, asked),
        sub: markUp([entry.title && entry.title !== entry.name ? entry.name : "", entry.model, shortDir(entry.cwd), entry.why].filter(Boolean).join(" · "), asked),
        hint: `${entry.title || entry.name} — ${phrase("archived {when}", { when })}`,
        when, busy, picked: picked.has(archKey(entry)), project: projectOf(entry),
        pickSay: phrase("pick {title}", { title: entry.title || entry.name }),
        reviveSay: busy ? phrase("coming back…") : phrase("revive"),
        eraseSay: phrase("delete"), eraseHint: phrase("delete for good")
      };
    });
  const groups = [];
  for (const row of rows) {
    const group = groups.find((one) => one.key === row.project) || groups[groups.push({ key: row.project, label: row.project, rows: [] }) - 1];
    group.rows.push(row);
  }
  const bar = picked.size ? { say: phrase("{n} picked", { n: picked.size }), eraseSay: phrase("delete {n} for good", { n: picked.size }), clearSay: phrase("clear") } : null;
  return { count, hint: "", bar, groups };
}

const everyArchived = () => st.data.archived || [];

const foundNow = () => archivedFound(everyArchived(), asked.trim());

function dropGone() {
  const held = new Set(everyArchived().map(archKey));
  for (const key of [...picked]) if (!held.has(key)) picked.delete(key);
}

function paintPage() {
  dropGone();
  const found = foundNow();
  if (!found.some((entry) => archKey(entry) === page.pick)) pickRow(found.length ? archKey(found[0]) : "", { paint: false });
  pageSolid?.show({ ...archivedPageModel({ all: everyArchived(), found, asked, picked, known: st.seatsKnown }), words: archivedWords() });
}

function pickRow(key, { paint = true, rest = 0 } = {}) {
  if (page.pick === key && page.read.key === key) return;
  page.pick = key;
  clearTimeout(pickTimer);
  if (key) pickTimer = setTimeout(() => readRow(key), rest);
  if (paint) paintPage();
}

async function readRow(key) {
  const entry = entryOf(key);
  if (!entry || page.read.key === key) return;
  const mine = { key, waiting: true, trouble: "", messages: [] };
  page.read = mine;
  paintPage();
  let read;
  try {
    const said = await askPreview(chatOf(entry));
    if (!said.ok) throw new Error(said.error || "?");
    read = { key, waiting: false, trouble: "", messages: readMessages(said.messages || []) };
  } catch (wrong) {
    read = { key, waiting: false, trouble: String(wrong?.message || "?"), messages: [] };
  }
  if (page.read !== mine) return;
  page.read = read;
  paintPage();
}

function stepRow(by) {
  const found = foundNow();
  const at = found.findIndex((entry) => archKey(entry) === page.pick);
  const next = found[Math.min(found.length - 1, Math.max(0, at + by))];
  if (next) pickRow(archKey(next), { rest: PICK_REST });
}

async function resumeRow() {
  const key = page.pick;
  const entry = entryOf(key);
  if (!entry || reviving.has(key)) return;
  page.trouble = { key: "", said: "" };
  const back = reviveArchived(entry.name, entry.where);
  paintPage();
  const trouble = await back;
  if (!trouble) return closeArchived();
  page.trouble = { key, said: whyNotBack(trouble) };
  paintPage();
}

const PAGE_ACTIONS = {
  search(text) { asked = text; paintPage(); },
  pick: pickRow,
  step: stepRow,
  enter: () => void resumeRow(),
  resume: () => void resumeRow(),
  check(key, on) { if (on) picked.add(key); else picked.delete(key); paintPage(); },
  clear() { picked.clear(); paintPage(); },
  erase: (keys, at) => void eraseArchived(keys, at)
};

function renderArchived() {
  if (cellOn()) return paintPage();
  if (!archivedSolid) return;
  const model = archivedViewModel();
  $("arch-count").textContent = model.count;
  archivedSolid.show(model);
}

function openArchived() {
  releaseKeyboard();
  $("archived").classList.add("on");
  $("arch-search").value = "";
  asked = "";
  renderArchived();
  $(cellOn() ? "ar-search" : "arch-search").focus();
}

function closeArchived() {
  $("archived").classList.remove("on");
  picked.clear();
  clearTimeout(pickTimer);
  forgetPage();
}

const entryOf = (key) => (st.data.archived || []).find((entry) => archKey(entry) === key);

async function eraseArchived(keys, at = null) {
  const list = keys.map(entryOf).filter(Boolean).map((entry) => ({ name: entry.name, where: placeOf(entry), title: cellOn() ? nameOf(entry) : entry.title || entry.name }));
  const done = await askToErase(list, at);
  if (done) for (const key of keys) picked.delete(key);
  renderArchived();
}

async function reviveFromArchived(name, where) {
  const revived = reviveArchived(name, where);
  renderArchived();
  await revived;
  const still = (st.data.archived || []).some((entry) => entry.name === name && entry.where === where);
  if (still) return renderArchived();
  closeArchived();
}

$("arch-list").addEventListener("click", (e) => {
  const pick = e.target.closest(".hist-pick[data-pick]");
  if (pick) {
    if (pick.checked) picked.add(pick.dataset.pick);
    else picked.delete(pick.dataset.pick);
    return renderArchived();
  }
  if (e.target.closest("[data-pick-none]")) {
    picked.clear();
    return renderArchived();
  }
  if (e.target.closest("[data-erase-picked]")) return void eraseArchived([...picked]);
  const erase = e.target.closest(".hist-erase[data-erase]");
  if (erase && !erase.disabled) return void eraseArchived([`${erase.dataset.where === "cloud" ? "cloud" : "local"}:${erase.dataset.erase}`]);
  const btn = e.target.closest(".hist-revive[data-arch]");
  if (!btn || btn.disabled) return;
  reviveFromArchived(btn.dataset.arch, btn.dataset.where);
});

$("arch-search").addEventListener("input", renderArchived);

$("arch-search").addEventListener("keydown", (e) => {
  if (e.key !== "Enter") return;
  const first = $("arch-list").querySelector(".hist-revive[data-arch]:not(:disabled)");
  if (!first) return;
  e.preventDefault();
  first.click();
});

$("rail-sessions").addEventListener("click", (e) => {
  if (e.target.closest("[data-arch-all]")) openArchived();
});

$("arch-ok").addEventListener("click", closeArchived);

$("archived").addEventListener("click", (e) => { if (e.target === $("archived")) closeArchived(); });

paintHooks.push(() => { if (cellOn() && archivedOnScreen()) paintPage(); });

document.addEventListener("hive:look", () => { if (archivedOnScreen()) renderArchived(); });

export { archivedOnScreen, archivedViewModel, closeArchived, openArchived, renderArchived };
