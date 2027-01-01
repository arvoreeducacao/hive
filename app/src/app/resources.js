import { cellOn } from "./cell-on.js";
import { $, apiGet, apiPost, phrase, solidMounts, st } from "./core.js";
import { hud } from "./hud.js";
import { ago, bytes } from "./pod.js";
import { sentence } from "./sentence.js";
import { openWorktrees } from "./worktrees.js";

const RESOURCES_BEAT = 30000;
const IN_USE_SHOWN = 6;
const KINDS = ["memory", "disk"];
const BUTTON = { memory: "btn-memory", disk: "btn-disk" };

st.resources = null;

let popKind = "";

let popBusy = false;

let popSolid = null;

let unread = false;

const skipped = new Set();

const chatKey = (name) => `chat-${name}`;

const serverKey = (pid) => `server-${pid}`;

const heatOf = (kind, report = st.resources) => report?.[kind]?.heat || "";

const usedPercentOfDisk = (disk) => (disk?.total ? Math.max(0, Math.min(100, Math.round(((disk.total - disk.free) / disk.total) * 100))) : 0);

const heldSaid = (held) => (held > 0 ? bytes(held) : "");

const quietSaid = (idleMs) => (idleMs > 0 ? phrase("quiet for {n}", { n: ago(new Date(Date.now() - idleMs).toISOString()) }) : phrase("quiet"));

function moodSaid(chat) {
  if (chat.mood === "asleep") return phrase("asleep");
  if (chat.mood === "working") return phrase("working");
  if (chat.mood === "needs") return phrase("waiting on you");
  if (chat.restsAfterReopen) return phrase("awake — reopen it to rest it from here");
  return phrase("awake — it cannot rest from here");
}

function memoryNotes(memory) {
  const notes = [];
  if (memory.pressure === "critical") notes.push(phrase("the system says memory is critically low"));
  else if (memory.pressure === "warn") notes.push(phrase("the system says memory is getting tight"));
  if (memory.swapTotal) notes.push(phrase("swap {used} of {total}", { used: bytes(memory.swapUsed), total: bytes(memory.swapTotal) }));
  return notes;
}

function portSaid(port) {
  const said = phrase("server on port {port}", { port });
  return cellOn() ? sentence(said) : said;
}

function freeRows(report) {
  const rows = [];
  for (const chat of report.chats) {
    if (chat.canRest) rows.push({ key: chatKey(chat.name), name: chat.title, sub: quietSaid(chat.idleMs), size: heldSaid(chat.bytes), bytes: chat.bytes, pick: { checked: !skipped.has(chatKey(chat.name)) } });
    for (const server of chat.servers) {
      if (!server.canStop) continue;
      rows.push({ key: serverKey(server.pid), name: portSaid(server.port), sub: chat.title, size: heldSaid(server.bytes), bytes: server.bytes, pick: { checked: !skipped.has(serverKey(server.pid)) } });
    }
  }
  return rows;
}

function inUseRows(report) {
  return report.chats
    .filter((chat) => !chat.canRest)
    .slice(0, IN_USE_SHOWN)
    .map((chat) => ({ key: `kept-${chat.name}`, name: chat.title, sub: moodSaid(chat), size: heldSaid(chat.bytes), pick: null }));
}

function memoryViewModel(report, busy) {
  const memory = report.memory;
  const free = freeRows(report);
  const kept = inUseRows(report);
  const picked = free.filter((row) => row.pick.checked);
  const total = picked.reduce((sum, row) => sum + row.bytes, 0);
  const groups = [];
  if (free.length) groups.push({ key: "free", label: phrase("can be freed without losing work"), rows: free.map(({ bytes: _held, ...row }) => row) });
  if (kept.length) groups.push({ key: "kept", label: phrase("in use"), rows: kept });
  const notes = memoryNotes(memory);
  if (!free.length) notes.push(phrase("nothing here can be freed without stopping work"));
  return {
    key: "respop", kind: "memory", busy,
    title: phrase("Memory"), said: phrase("{percent}% used", { percent: memory.usedPercent }), width: `${memory.usedPercent}%`, heat: memory.heat || "",
    notes, groups,
    act: free.length ? { label: busy ? phrase("freeing…") : phrase("Free about {size}", { size: bytes(total) }), disabled: busy || !picked.length } : null,
    link: null
  };
}

function diskViewModel(report) {
  const disk = report.disk;
  const used = usedPercentOfDisk(disk);
  const notes = [];
  if (disk.heat === "full") notes.push(phrase("under a twentieth of the disk is free"));
  else if (disk.heat === "hot") notes.push(phrase("under a tenth of the disk is free"));
  return {
    key: "respop", kind: "disk", busy: false,
    title: phrase("Disk"), said: phrase("{free} free of {total}", { free: bytes(disk.free), total: bytes(disk.total) }), width: `${used}%`, heat: disk.heat || "",
    notes, groups: [], act: null,
    link: { label: phrase("see the worktrees on this machine"), goes: "worktrees" }
  };
}

function unmeasuredCell(kind) {
  const bare = { key: "respop", kind, busy: false, title: kind === "disk" ? phrase("Disk") : phrase("Memory"), said: "", width: "0%", heat: "", notes: [], groups: [], act: null, link: null };
  if (!unread) return { ...bare, wait: true };
  return { ...bare, notes: [phrase("Could not measure this computer.")], link: { label: phrase("Try again"), goes: "again" } };
}

function resPopViewModel(kind = popKind, report = st.resources, busy = popBusy) {
  if (!report && cellOn()) return unmeasuredCell(kind);
  if (!report) return { key: "respop", kind, busy: false, title: "", said: "", width: "0%", heat: "", notes: [phrase("measuring…")], groups: [], act: null, link: null };
  return kind === "disk" ? diskViewModel(report) : memoryViewModel(report, busy);
}

function alertTitle(kind, report = st.resources) {
  if (!report) return "";
  const lines = kind === "disk"
    ? [phrase("disk: {free} free of {total}", { free: bytes(report.disk.free), total: bytes(report.disk.total) })]
    : [phrase("memory: {percent}% used", { percent: report.memory.usedPercent }), ...memoryNotes(report.memory).slice(0, 1)];
  return [...lines, phrase("click for the whole picture")].join("\n");
}

function resourceAlertModel(kind, report = st.resources) {
  return { hidden: !report && popKind !== kind, heat: heatOf(kind, report), title: alertTitle(kind, report) };
}

function paintResourceAlerts() {
  for (const kind of KINDS) {
    const button = $(BUTTON[kind]);
    if (!button) continue;
    const alert = resourceAlertModel(kind);
    button.hidden = alert.hidden;
    button.classList.toggle("hot", alert.heat === "hot");
    button.classList.toggle("full", alert.heat === "full");
    button.title = alert.title;
  }
  if (resPopOpen()) paintResPop();
}

const resPopOpen = () => !!popKind && !$("respop").hidden;

function resPopAnchor() {
  const button = $(BUTTON[popKind]);
  return button && !button.hidden ? button : $("btn-pal");
}

function placeResPop() {
  const pop = $("respop");
  const host = pop.offsetParent;
  if (!host) return;
  const seat = resPopAnchor().getBoundingClientRect();
  const edge = Math.max(6, Math.min(seat.right - pop.offsetWidth, innerWidth - pop.offsetWidth - 6));
  pop.style.left = `${Math.round(edge - host.getBoundingClientRect().left)}px`;
}

function paintResPop() {
  popSolid?.show(resPopViewModel());
}

function openResPop(kind) {
  if (!KINDS.includes(kind)) return;
  popKind = kind;
  unread = false;
  $("respop").setAttribute("aria-label", kind === "disk" ? phrase("disk on this machine") : phrase("memory on this machine"));
  skipped.clear();
  paintResourceAlerts();
  paintResPop();
  $("respop").hidden = false;
  placeResPop();
  for (const one of KINDS) $(BUTTON[one])?.setAttribute("aria-expanded", one === kind ? "true" : "false");
  pullResources(true);
}

function closeResPop() {
  const pop = $("respop");
  if (!pop || pop.hidden) return;
  const held = pop.contains(document.activeElement);
  const kind = popKind;
  pop.hidden = true;
  pop.style.left = "";
  popKind = "";
  for (const one of KINDS) $(BUTTON[one])?.setAttribute("aria-expanded", "false");
  paintResourceAlerts();
  if (!held) return;
  const anchor = $(BUTTON[kind]);
  (anchor && !anchor.hidden ? anchor : $("btn-pal"))?.focus();
}

function toggleResPop(kind) {
  if (resPopOpen() && popKind === kind) return closeResPop();
  openResPop(kind);
}

function pickRow(key, checked) {
  if (checked) skipped.delete(key);
  else skipped.add(key);
  paintResPop();
}

function pickedToFree(report = st.resources) {
  const chats = (report?.freeable?.chats || []).filter((name) => !skipped.has(chatKey(name)));
  const servers = (report?.freeable?.servers || []).filter((one) => !skipped.has(serverKey(one.pid)));
  return { chats, servers };
}

function freedSaid(said) {
  const parts = [];
  if (said.rested?.length) parts.push(said.rested.length === 1 ? phrase("1 chat asleep — it wakes on its next message") : phrase("{n} chats asleep — each wakes on its next message", { n: said.rested.length }));
  if (said.stopped?.length) parts.push(said.stopped.length === 1 ? phrase("1 server stopped") : phrase("{n} servers stopped", { n: said.stopped.length }));
  if (said.refused?.length) parts.push(said.refused.length === 1 ? phrase("1 stayed as it was") : phrase("{n} stayed as they were", { n: said.refused.length }));
  return parts.join(" · ");
}

async function freeMemory() {
  const asked = pickedToFree();
  if (popBusy || (!asked.chats.length && !asked.servers.length)) return;
  popBusy = true;
  paintResPop();
  try {
    const said = await apiPost("/api/resources/free", asked);
    if (said.resources) adoptResources(said.resources);
    const freed = said.rested.length + said.stopped.length;
    hud(freed
      ? { text: phrase("Freed about {size}", { size: bytes(said.freedBytes) }), mono: freedSaid(said) }
      : { icon: "i-warn", tone: "warn", text: phrase("Nothing was freed"), mono: phrase(said.refused?.[0]?.error || "") });
  } catch {
    hud({ icon: "i-warn", tone: "warn", text: phrase("Could not free memory") });
  } finally {
    popBusy = false;
    skipped.clear();
    paintResourceAlerts();
  }
}

function openFromPop(goes) {
  if (goes === "again") {
    unread = false;
    paintResPop();
    pullResources(true);
    return;
  }
  closeResPop();
  if (goes === "worktrees") openWorktrees();
}

let asks = 0;

let shownAsk = 0;

function adoptResources(report, ask = ++asks) {
  shownAsk = ask;
  st.resources = report;
  paintResourceAlerts();
}

async function pullResources(force) {
  const ask = ++asks;
  let said = null;
  try {
    said = await apiGet(`/api/resources${force ? "?force=1" : ""}`);
  } catch {
    unread = true;
    if (!st.resources && resPopOpen()) paintResPop();
    return;
  }
  unread = false;
  if (ask < shownAsk) return;
  adoptResources(said, ask);
}

solidMounts.push((hive) => {
  const pop = $("respop");
  if (pop && hive.mountResPop) popSolid = hive.mountResPop(pop, { actions: { pick: pickRow, free: freeMemory, open: openFromPop } });
});

for (const kind of KINDS) $(BUTTON[kind])?.addEventListener("click", (ev) => { ev.stopPropagation(); toggleResPop(kind); });

document.addEventListener("hive:screen", () => closeResPop());

document.addEventListener("pointerdown", (ev) => {
  if (!resPopOpen()) return;
  if (ev.target.closest?.("#respop, #btn-memory, #btn-disk")) return;
  closeResPop();
}, true);

document.addEventListener("keydown", (ev) => {
  if (ev.key !== "Escape" || !resPopOpen()) return;
  ev.stopPropagation();
  closeResPop();
}, true);

addEventListener("resize", () => { if (resPopOpen()) placeResPop(); });

export { RESOURCES_BEAT, adoptResources, alertTitle, closeResPop, freeMemory, openResPop, paintResourceAlerts, pickRow, pickedToFree, pullResources, resPopOpen, resPopViewModel, resourceAlertModel, toggleResPop };
