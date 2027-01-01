import { standBeside } from "./beside-mark.js";
import { widen } from "./cell-motion.js";
import { cellOn } from "./cell-on.js";
import { render } from "./arrange.js";
import { activeItems, itemOf } from "./blocks.js";
import { IS_MAC, esc, phrase, st } from "./core.js";
import { keyHint } from "./leader-key.js";
import { lucide } from "./lucide.js";

const withKey = (said, action) => (keyHint(action) ? `${said} (${keyHint(action)})` : said);
import { paneShownFor } from "./plane.js";
import { ART_WEBVIEW } from "./subagents-dock.js";
import { openPrSide, prSideAct, prSideDraft, prSideHtml, prSideKey, prSideKeys, prSideTyped } from "./pr-side.js";
import { openTile } from "./focus-navigation.js";
import { openMenuRows } from "./seat-menu.js";
import { prOf as prOfLink } from "./context-chips.js";
import { movedTabs, pickedRange, steppedTabs } from "./side-panel-picks.js";
import { markEdges, softenEdges, wholeIn } from "./soft-edges.js";

const STATE_KEY = "hive.sidePanel";
const MAX_KEY = "hive.sidePanel.max";
const WIDTH_KEY = "hive.sidePanel.width";
const WIDTH_MIN = 360;
const CHAT_MIN = 320;
const SHEET_BELOW = 980;
const NAMES_KEPT = 200;
const CLOSED_KEPT = 10;
const DIFF_ID = "diff";
const WEB_ID = "browser";
const DEVICE_ID = "device";
const PR_PREFIX = "pr:";
const PR_ICONS = { open: "prArrow", merged: "merge", closed: "prClosed", draft: "prDraft" };
const DRAG_FROM = 6;

const surfaces = new Map();

const tabKinds = new Map();

const tabKindOf = (id) => (typeof id === "string" ? [...tabKinds.values()].find((def) => id.startsWith(def.prefix) && id.length > def.prefix.length) || null : null);

const keyOfKindedTab = (id) => id.slice(tabKindOf(id).prefix.length);

const isPlain = (value) => !!value && typeof value === "object" && !Array.isArray(value);

const prKeyOfTab = (id) => (typeof id === "string" && id.startsWith(PR_PREFIX) ? id.slice(PR_PREFIX.length) : "");

const prTabOf = (key) => `${PR_PREFIX}${key}`;

const kindOf = (id) => (prKeyOfTab(id) ? "pr" : tabKindOf(id)?.kind || (surfaces.has(id) ? id : ""));

const knownTab = (id) => !!kindOf(id);

function readJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || "") ?? fallback; } catch { return fallback; }
}

function cleanEntry(raw) {
  if (!isPlain(raw)) return null;
  const tabs = Array.isArray(raw.tabs) ? [...new Set(raw.tabs.filter((id) => typeof id === "string" && (id.startsWith(PR_PREFIX) || /^[a-z][\w:.-]{0,80}$/.test(id))))] : [];
  const active = tabs.includes(raw.active) ? raw.active : null;
  const closed = Array.isArray(raw.closed) ? raw.closed.filter((id) => typeof id === "string").slice(-CLOSED_KEPT) : [];
  const extra = isPlain(raw.extra) ? raw.extra : {};
  return { open: raw.open === true, active, tabs, closed, extra };
}

function cleanState(raw) {
  const out = {};
  if (!isPlain(raw)) return out;
  for (const [name, value] of Object.entries(raw)) {
    const entry = cleanEntry(value);
    if (entry) out[name] = entry;
  }
  return out;
}

const panel = {
  byName: cleanState(readJson(STATE_KEY, {})),
  max: readJson(MAX_KEY, false) === true,
  maxOn: "",
  width: Number(readJson(WIDTH_KEY, 0)) || 0,
  lastWeb: "",
  closingWeb: "",
  lastDevice: "",
  closingDevice: "",
  menu: null,
  pick: null,
  nodes: new Map()
};

function stateOf(name, create = false) {
  if (!name) return null;
  if (!panel.byName[name] && create) panel.byName[name] = { open: false, active: null, tabs: [], closed: [], extra: {} };
  return panel.byName[name] || null;
}

function save() {
  const names = Object.keys(panel.byName).filter((name) => !isDraft(name));
  for (const old of names.slice(0, Math.max(0, names.length - NAMES_KEPT))) delete panel.byName[old];
  try { localStorage.setItem(STATE_KEY, JSON.stringify(Object.fromEntries(names.slice(-NAMES_KEPT).map((name) => [name, panel.byName[name]])))); } catch {}
}

const isDraft = (name) => String(name || "").startsWith("draft:");

const sessionOf = (name) => (st.data?.sessions || []).find((one) => one.name === name) || null;

const seatOf = (name) => (isDraft(name) ? itemOf(name) : sessionOf(name));

const prsOfSeat = (s) => (st.prs || []).filter((p) => p.session === s?.name && !p.error);

const prOfKey = (key) => (st.prs || []).find((p) => p.key === key) || null;

function registerTabKind(def) {
  tabKinds.set(def.kind, def);
}

function registerSurface(def) {
  surfaces.set(def.id, { order: 50, letter: "", ...surfaces.get(def.id), ...def });
}

function pickedOf(name) {
  const s = stateOf(name);
  const pick = panel.pick;
  if (!s?.open || !pick || pick.name !== name || pick.anchor !== s.active) return [];
  return pickedRange(s.tabs, pick.anchor, pick.end);
}

const pagesOf = (id, seat) => {
  const def = surfaces.get(id);
  if (!seat || typeof def?.pages !== "function") return [];
  return def.pages(seat) || [];
};

const isPinned = (id) => !!surfaces.get(id)?.pinned?.();

function keepPinned(state, s) {
  const pins = surfaceList().filter((def) => def.pinned);
  if (!pins.length) return;
  const kept = pins.filter((def) => def.pinned() && surfaceReady(def.id, s)).map((def) => def.id);
  const rest = state.tabs.filter((id) => !surfaces.get(id)?.pinned);
  state.tabs = [...kept, ...rest];
  if (surfaces.get(state.active)?.pinned && !kept.includes(state.active)) state.active = rest[0] || null;
  if (!state.active && kept.length && cellOn()) state.active = kept[0];
}

const activePageOf = (name, id) => pagesOf(id, seatOf(name)).find((one) => one.on)?.page || "";

const surfaceList = () => [...surfaces.values()].sort((a, b) => a.order - b.order);

const surfaceReady = (id, s) => {
  const def = surfaces.get(id);
  if (s?.kind === "draft" && id !== WEB_ID) return false;
  return !!def && !!s && (typeof def.ready !== "function" || def.ready(s));
};

const otherPaneOn = (name) => st.cockChat === name || st.threadChat === name || st.reviewChat === name || st.diffChat === name;

const TILE_ROOM = 680;

function sheetWanted(el) {
  if ((window.innerWidth || 0) <= SHEET_BELOW) return true;
  const width = el?.getBoundingClientRect?.().width || 0;
  return width > 0 && width < TILE_ROOM;
}

const panelShown = (name) => {
  const s = stateOf(name);
  return !!s?.open && paneShownFor(name) && !otherPaneOn(name) && !!seatOf(name);
};

const sidePanelOpenFor = (name) => !!stateOf(name)?.open;


const webWanted = (name) => {
  const s = stateOf(name);
  return !!s?.open && s.active === WEB_ID && paneShownFor(name) && !otherPaneOn(name);
};

const deviceWanted = (name) => {
  const s = stateOf(name);
  return !!s?.open && s.active === DEVICE_ID && paneShownFor(name) && !otherPaneOn(name);
};

function addTab(s, id) {
  if (!s.tabs.includes(id)) s.tabs.push(id);
  s.active = id;
  s.closed = s.closed.filter((one) => one !== id);
}

function offerTab(name) {
  const s = stateOf(name);
  if (!s?.open || s.tabs.includes(WEB_ID)) return;
  s.tabs.push(WEB_ID);
  save();
}

function dropTab(s, id) {
  const at = s.tabs.indexOf(id);
  if (at < 0) return;
  s.tabs = s.tabs.filter((one) => one !== id);
  s.closed = [...s.closed.filter((one) => one !== id), id].slice(-CLOSED_KEPT);
  if (s.active === id) s.active = s.tabs[Math.min(at, s.tabs.length - 1)] || null;
}

function shutTab(name, s, id) {
  dropTab(s, id);
  surfaces.get(id)?.shut?.(name);
}

function dropClosedTab(name, id, ours) {
  const s = stateOf(name);
  if (ours || st.open !== name || !s?.tabs.includes(id)) return;
  dropTab(s, id);
  save();
}

function noticeClosedPanes() {
  const web = st.webChat || "";
  const wasWeb = panel.lastWeb;
  const device = st.deviceChat || "";
  const wasDevice = panel.lastDevice;
  panel.lastWeb = web;
  panel.lastDevice = device;
  if (wasWeb && wasWeb !== web) {
    const ours = panel.closingWeb === wasWeb || device === wasWeb;
    panel.closingWeb = "";
    dropClosedTab(wasWeb, WEB_ID, ours);
  }
  if (wasDevice && wasDevice !== device) {
    const ours = panel.closingDevice === wasDevice || web === wasDevice;
    panel.closingDevice = "";
    dropClosedTab(wasDevice, DEVICE_ID, ours);
  }
}

function adoptTab(name, id) {
  const s = stateOf(name, true);
  if (s.open && s.active === id) return;
  addTab(s, id);
  s.open = true;
  save();
}

function syncPanes(name) {
  noticeClosedPanes();
  if (st.webChat === name) return adoptTab(name, WEB_ID);
  if (st.deviceChat === name) return adoptTab(name, DEVICE_ID);
  if (webWanted(name) && ART_WEBVIEW) {
    st.webChat = name;
    panel.lastWeb = name;
    queueMicrotask(render);
  } else if (deviceWanted(name)) {
    st.deviceChat = name;
    panel.lastDevice = name;
    queueMicrotask(render);
  }
}

function movePanel(from, to = "") {
  const kept = panel.byName[from];
  panel.nodes.get(from)?.remove();
  panel.nodes.delete(from);
  scrims.get(from)?.remove();
  scrims.delete(from);
  delete panel.byName[from];
  if (panel.lastWeb === from) panel.lastWeb = to;
  if (!kept || !to) return;
  panel.byName[to] = kept;
  save();
}

function releaseWeb(name) {
  if (st.webChat !== name) return;
  panel.closingWeb = name;
  st.webChat = null;
}

function releaseDevice(name) {
  if (st.deviceChat !== name) return;
  panel.closingDevice = name;
  st.deviceChat = null;
  surfaces.get(DEVICE_ID)?.onRelease?.(name);
}

const sidePanelWebHost = (name) => {
  if (!webWanted(name)) return null;
  return panel.nodes.get(name)?.querySelector('.sp-pane[data-surface="browser"]') || null;
};

const sidePanelDeviceHost = (name) => {
  if (!deviceWanted(name)) return null;
  return panel.nodes.get(name)?.querySelector('.sp-pane[data-surface="device"]') || null;
};

const sidePanelDevicePane = (name) => panel.nodes.get(name)?.querySelector('.sp-pane[data-surface="device"] > .art.device') || null;

function tabHtml(id, active, reachable, picked) {
  const key = prKeyOfTab(id);
  const on = id === active;
  let label = "";
  let face = "";
  let title = "";
  let status = "";
  if (key) {
    const p = prOfKey(key);
    const state = p?.state && PR_ICONS[p.state] ? p.state : "open";
    label = p?.tag ? `#${String(p.tag).split("#").pop()}` : phrase("Pull request");
    title = p?.title || label;
    face = `<span class="sp-ti pr-${esc(state)}">${lucide(PR_ICONS[state])}</span>`;
  } else if (tabKindOf(id)) {
    const said = tabKindOf(id).tab(keyOfKindedTab(id), seatOf(panel.painting));
    label = said.label;
    title = said.title || label;
    face = said.face;
  } else {
    const def = surfaces.get(id);
    const pages = pagesOf(id, seatOf(panel.painting));
    if (pages.length) return pagesHtml(id, def, pages, on, reachable, picked);
    const said = typeof def.tabLabel === "function" ? def.tabLabel(seatOf(panel.painting)) : null;
    label = said?.label || phrase(def.label);
    title = said?.title || label;
    face = said?.face || `<span class="sp-ti">${lucide(def.icon)}</span>`;
    status = said?.status || "";
  }
  return oneTabHtml({ id, on, reachable, picked, label, title, face, status, pin: isPinned(id) });
}

function oneTabHtml({ id, page = "", on, reachable, picked, label, title, face, status, pin = false }) {
  const dot = status === "busy" || status === "live" ? '<i class="sp-dot" aria-hidden="true"></i>' : "";
  const statusCls = status === "busy" ? " sp-live sp-busy" : status === "live" ? " sp-live" : "";
  const pageAttr = page ? ` data-page="${esc(page)}"` : "";
  return `<div class="sp-tab${pin ? " sp-pin" : ""}${on ? " on" : ""}${picked ? " picked" : ""}${statusCls}" data-tab="${esc(id)}"${pageAttr}><button type="button" role="tab" class="sp-tb" data-act="sp-tab" data-tab="${esc(id)}"${pageAttr} aria-selected="${on}" tabindex="${reachable ? 0 : -1}" title="${esc(title)}">${face}<span class="sp-tl">${esc(label)}</span>${dot}</button><button type="button" class="sp-tx" data-act="sp-close" data-tab="${esc(id)}"${pageAttr} tabindex="-1" aria-label="${esc(phrase("Close tab"))}" title="${esc(phrase("Close tab"))}">${lucide("x")}</button></div>`;
}

function pagesHtml(id, def, pages, on, reachable, picked) {
  const tabs = pages.map((one) => oneTabHtml({
    id,
    page: one.page,
    on: on && one.on,
    reachable: reachable && one.on,
    picked,
    label: one.label,
    title: one.title || one.label,
    face: one.face || `<span class="sp-ti">${lucide(def.icon)}</span>`,
    status: one.status || ""
  }));
  return `<div class="sp-tab-group" data-tab="${esc(id)}">${tabs.join("")}</div>`;
}

function launcherHtml(s) {
  const rows = surfaceList().filter((def) => (typeof def.launcher === "function" ? def.launcher() : def.launcher !== false)).map((def) => {
    const ready = surfaceReady(def.id, s);
    const letter = def.letter ? `<kbd>${esc(def.letter.toUpperCase())}</kbd>` : "";
    const why = ready ? "" : s.kind === "draft" && def.id !== WEB_ID ? phrase("Send the first message to open this") : def.whyNot?.(s) || "";
    const meta = ready && typeof def.launcherMeta === "function" ? def.launcherMeta(s) : null;
    const badge = meta?.text
      ? `<span class="sp-meta${meta.status ? ` ${esc(meta.status)}` : ""}">${meta.status ? '<i class="sp-dot" aria-hidden="true"></i>' : ""}<span class="sp-meta-t">${esc(meta.text)}</span></span>`
      : "";
    const using = meta?.status === "busy" || meta?.status === "live" ? " using" : "";
    return ready
      ? `<button type="button" class="sp-li${using}" data-act="sp-open" data-surface="${esc(def.id)}" data-letter="${esc(def.letter)}">${lucide(def.icon)}<span>${esc(phrase(def.label))}</span>${badge}${letter}</button>`
      : `<div class="sp-li off" data-letter="${esc(def.letter)}" aria-disabled="true" title="${esc(why)}">${lucide(def.icon)}<span>${esc(phrase(def.label))}</span>${letter}</div>`;
  });
  const pr = prsOfSeat(s)[0];
  rows.push(pr
    ? `<button type="button" class="sp-li" data-act="sp-open-pr" data-pr="${esc(pr.key)}" data-letter="p">${lucide("prArrow")}<span>${esc(phrase("Pull request"))}</span><kbd>P</kbd></button>`
    : `<div class="sp-li off" data-letter="p" aria-disabled="true" title="${esc(phrase("This chat has no pull request yet"))}">${lucide("prArrow")}<span>${esc(phrase("Pull request"))}</span><kbd>P</kbd></div>`);
  const extras = surfaceList().map((def) => (typeof def.launcherExtra === "function" ? def.launcherExtra(s, () => render()) : "")).join("");
  return `<div class="sp-launch-in"><h3>${esc(phrase(cellOn() ? "What to open beside" : "Open a surface"))}</h3><div class="sp-list">${rows.join("")}</div>${extras}</div>`;
}

function moveWhole(home, node) {
  delete node.querySelector(".sp-tabs").dataset.reach;
  if (node.isConnected && typeof home.moveBefore === "function" && !node.querySelector("webview")) {
    home.moveBefore(node, null);
    showControlsAgain(node);
  } else home.appendChild(node);
}

function showControlsAgain(node) {
  for (const media of node.querySelectorAll("video[controls], audio[controls]")) {
    media.controls = false;
    media.controls = true;
  }
}

function mount(el, name, sheet) {
  let node = panel.nodes.get(name);
  const home = sheet ? document.body : el;
  if (node && node.parentElement === home) return node;
  if (node) {
    moveWhole(home, node);
    return node;
  }
  node = document.createElement("section");
  node.className = "art sp";
  node.dataset.panelHost = "";
  node.dataset.name = name;
  node.setAttribute("aria-label", phrase("Workspace panel"));
  node.innerHTML = `<div class="sp-bar"><div class="sp-tabs" role="tablist" aria-label="${esc(phrase("Panel tabs"))}"></div><button type="button" class="sp-add sp-ib" data-act="sp-new" aria-label="${esc(phrase("New tab"))}" title="${esc(phrase("New tab"))}">${lucide("plus")}</button><span class="sp-fill"></span><button type="button" class="sp-ib sp-max" data-act="sp-max"></button><button type="button" class="sp-ib" data-act="sp-hide" aria-label="${esc(phrase("Close the panel"))}" title="${esc(withKey(phrase("Close the panel"), "sidePanel"))}">${lucide("x")}</button><span class="sp-sr sp-picked" role="status" aria-live="polite"></span></div>
    <div class="sp-body" role="tabpanel"><div class="sp-launch" tabindex="-1"></div></div>`;
  node.insertAdjacentHTML("afterbegin", `<div class="sp-grip" role="separator" aria-orientation="vertical" aria-label="${esc(phrase("Resize panel"))}"></div>`);
  node.querySelector(".sp-grip").addEventListener("pointerdown", (event) => dragWidth(event, node));
  node.querySelector(".sp-grip").addEventListener("dblclick", () => keepWidth(node, 0));
  node.addEventListener("click", (event) => clicked(event, name));
  node.querySelector(".sp-tabs").addEventListener("pointerdown", (event) => dragTabs(event, name));
  softenEdges(node.querySelector(".sp-tabs"));
  node.addEventListener("auxclick", (event) => {
    if (event.button !== 1) return;
    const tab = event.target.closest?.(".sp-tab");
    if (!tab) return;
    event.preventDefault();
    closeTab(name, tab.dataset.tab, tab.dataset.page);
  });
  node.addEventListener("mousedown", (event) => { if (event.button === 1 && event.target.closest?.(".sp-tab")) event.preventDefault(); });
  node.addEventListener("contextmenu", (event) => {
    const tab = event.target.closest?.(".sp-tab");
    if (!tab) return;
    event.preventDefault();
    event.stopPropagation();
    openTabMenu(name, tab.dataset.tab, event.clientX, event.clientY, tab.dataset.page);
  });
  node.addEventListener("change", (event) => {
    const def = surfaces.get(node.querySelector(".sp-body").dataset.kind);
    if (def?.changed?.(event, seatOf(name), stateOf(name, true).extra)) { save(); render(); }
  });
  node.addEventListener("input", (event) => {
    const def = surfaces.get(node.querySelector(".sp-body").dataset.kind);
    def?.typed?.(event, seatOf(name), stateOf(name, true).extra);
  });
  home.appendChild(node);
  panel.nodes.set(name, node);
  return node;
}

function applyWidth(node) {
  const tile = node.closest(".tile");
  if (!tile) return;
  if (panel.width) tile.style.setProperty("--sp-width", `${panel.width}px`);
  else tile.style.removeProperty("--sp-width");
}

function keepWidth(node, width) {
  panel.width = width;
  applyWidth(node);
  try { localStorage.setItem(WIDTH_KEY, JSON.stringify(width)); } catch {}
}

function dragWidth(event, node) {
  if (event.button !== 0) return;
  event.preventDefault();
  const tile = node.closest(".tile");
  const box = tile.getBoundingClientRect();
  node.classList.add("dragging");
  const move = (ev) => {
    const width = Math.round(Math.max(WIDTH_MIN, Math.min(box.right - ev.clientX, box.width - CHAT_MIN)));
    panel.width = width;
    applyWidth(node);
  };
  const stop = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
    node.classList.remove("dragging");
    keepWidth(node, panel.width);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", stop);
}

function paneOf(node, kind) {
  let pane = node.querySelector(`:scope > .sp-body > .sp-pane[data-surface="${CSS.escape(kind)}"]`);
  if (pane) return pane;
  pane = document.createElement("div");
  pane.className = "sp-pane";
  pane.dataset.surface = kind;
  node.querySelector(".sp-body").appendChild(pane);
  return pane;
}

const maxed = (name) => panel.max && (!cellOn() || !name || panel.maxOn === name);

function paintMaxButton(node, name) {
  const on = maxed(name);
  const button = node.querySelector('[data-act="sp-max"]');
  const said = on ? phrase("Restore the panel") : phrase("Maximize the panel");
  const html = lucide(on ? "minimize" : "maximize");
  if (button.dataset.h !== html) { button.innerHTML = html; button.dataset.h = html; }
  button.setAttribute("aria-pressed", String(on));
  button.setAttribute("aria-label", said);
  button.title = withKey(said, "sidePanelMax");
}

function paintSidePanelOfChat(el, s) {
  const name = s.name;
  syncPanes(name);
  const shown = panelShown(name);
  const sheet = shown && sheetWanted(el);
  const node = shown ? mount(el, name, sheet) : panel.nodes.get(name);
  el.classList.toggle("sp-on", shown);
  el.classList.toggle("sp-max", shown && maxed(name) && !sheet);
  if (!node) return;
  node.hidden = !shown;
  node.classList.toggle("sp-sheet", sheet);
  if (sheet) {
    node.setAttribute("role", "dialog");
    node.setAttribute("aria-modal", "true");
  } else {
    node.removeAttribute("role");
    node.removeAttribute("aria-modal");
  }
  paintScrim(el, sheet, name);
  if (!shown) return;
  if (!sheet) standBeside(el);
  applyWidth(node);
  const state = stateOf(name);
  for (const id of [...state.tabs]) if (!knownTab(id)) dropTab(state, id);
  keepPinned(state, s);
  const kind = kindOf(state.active);
  const body = node.querySelector(".sp-body");
  body.dataset.kind = kind;
  panel.painting = name;
  const tabs = node.querySelector(".sp-tabs");
  const reach = state.tabs.includes(state.active) ? state.active : state.tabs[0];
  const picked = pickedOf(name);
  if (!picked.length && panel.pick?.name === name) panel.pick = null;
  const tabsHtml = state.tabs.map((id) => tabHtml(id, state.active, id === reach, picked.includes(id))).join("");
  const reached = () => tabs.querySelector(`.sp-tb[data-tab="${CSS.escape(reach || "")}"]`)?.closest(".sp-tab");
  let bring = !!reach && tabs.dataset.reach !== reach;
  if (tabs.dataset.h !== tabsHtml) {
    const from = tabs.scrollLeft;
    bring ||= wholeIn(tabs, reached());
    tabs.innerHTML = tabsHtml;
    tabs.dataset.h = tabsHtml;
    tabs.scrollLeft = from;
  }
  if (reach) tabs.dataset.reach = reach;
  if (bring) reached()?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  markEdges(tabs);
  const pickedSaid = picked.length ? phrase("{n} tabs selected", { n: picked.length }) : "";
  const live = node.querySelector(".sp-picked");
  if (live.textContent !== pickedSaid) live.textContent = pickedSaid;
  paintMaxButton(node, name);
  const launch = node.querySelector(".sp-launch");
  launch.hidden = !!state.active;
  if (!state.active && !chooser?.page(launch, name)) {
    const html = launcherHtml(s);
    if (launch.dataset.h !== html) { launch.innerHTML = html; launch.dataset.h = html; }
  }
  for (const pane of node.querySelectorAll(":scope > .sp-body > .sp-pane")) pane.hidden = pane.dataset.surface !== kind;
  if (kind === "pr") paintPrPane(paneOf(node, "pr"), prKeyOfTab(state.active), name);
  else if (tabKindOf(state.active)) tabKindOf(state.active).paint(paneOf(node, kind), s, keyOfKindedTab(state.active), () => render());
  else if (kind && kind !== WEB_ID && kind !== DEVICE_ID) surfaces.get(kind).paint?.(paneOf(node, kind), s, state.extra, () => render());
  else if (kind === WEB_ID) paneOf(node, WEB_ID);
  else if (kind === DEVICE_ID) paneOf(node, DEVICE_ID);
  panel.painting = "";
}

const scrims = new Map();

function paintScrim(el, on, name) {
  let scrim = scrims.get(name);
  if (!on) { if (scrim) scrim.hidden = true; return; }
  if (!scrim || !scrim.isConnected) {
    scrim = document.createElement("div");
    scrim.className = "sp-scrim";
    scrim.setAttribute("aria-hidden", "true");
    scrim.addEventListener("click", () => toggleSidePanel(name));
    document.body.appendChild(scrim);
    scrims.set(name, scrim);
  }
  scrim.hidden = false;
}

function keptScrolls(host) {
  return new Map([...host.querySelectorAll("[data-keep-scroll]")].map((el) => [el.dataset.keepScroll, el.scrollTop]));
}

function giveBackScrolls(host, kept) {
  for (const el of host.querySelectorAll("[data-keep-scroll]")) if (kept.has(el.dataset.keepScroll)) el.scrollTop = kept.get(el.dataset.keepScroll);
}

const foldsOf = (host) => [...host.querySelectorAll(".tp-md details")].map((one) => [one.querySelector("summary")?.textContent || "", one]);

const keptFolds = (host) => new Map(foldsOf(host).map(([name, one]) => [name, one.open]));

function giveBackFolds(host, kept) {
  for (const [name, one] of foldsOf(host)) if (kept.has(name)) one.open = kept.get(name);
}

const FOCUS_HOMES = { "pr-pick": ".tp-qi.here", "pr-switch": ".tp-prc.on" };

function focusSpotOf(host) {
  const el = document.activeElement;
  if (!el || !host.contains(el)) return null;
  if (el.matches?.(".tt-text")) return `.tt-text[data-thread="${CSS.escape(el.dataset.thread || "")}"]`;
  if (el.matches?.(".dr-text")) return ".dr-text";
  const act = el.dataset?.act || "";
  if (FOCUS_HOMES[act]) return FOCUS_HOMES[act];
  if (!act) return "";
  const by = ["path", "tab", "fold"].find((field) => el.dataset[field]);
  return by ? `[data-act="${CSS.escape(act)}"][data-${by}="${CSS.escape(el.dataset[by])}"]` : `[data-act="${CSS.escape(act)}"]`;
}

function giveBackFocus(host, spot, caret = null) {
  if (spot === null) return;
  if (host.contains(document.activeElement) && document.activeElement !== host) return;
  const target = spot ? host.querySelector(spot) : null;
  (target || host).focus({ preventScroll: true });
  if (target && caret && target.setSelectionRange) target.setSelectionRange(...caret);
}

function showOpenFile(host) {
  const here = host.querySelector(".tp-qi.here");
  if (!here || here.dataset.path === host.dataset.here) return;
  host.dataset.here = here.dataset.path;
  here.scrollIntoView?.({ block: "nearest" });
}

function paintPrPane(pane, key, name) {
  if (prSideKey() !== key) openPrSide(key);
  const { main, compose, bar } = prSideHtml(lucide, () => render(), name);
  let mainHost = pane.querySelector(":scope > .tp > .tp-main");
  let composeHost = pane.querySelector(":scope > .tp > .tp-composehost");
  let barHost = pane.querySelector(":scope > .tp > .tp-barhost");
  if (!mainHost) {
    pane.innerHTML = '<div class="tp"><div class="tp-main" tabindex="-1"></div><div class="tp-barhost"></div><div class="tp-composehost"></div></div>';
    mainHost = pane.querySelector(".tp-main");
    barHost = pane.querySelector(".tp-barhost");
    composeHost = pane.querySelector(".tp-composehost");
    pane.addEventListener("input", (event) => prSideTyped(event.target));
  }
  if (barHost.dataset.h !== bar) {
    barHost.innerHTML = bar;
    barHost.dataset.h = bar;
  }
  const kept = mainHost.querySelector(".tp-body")?.scrollTop || 0;
  if (mainHost.dataset.h !== main) {
    const scrolls = keptScrolls(mainHost);
    const folds = keptFolds(mainHost);
    const spot = focusSpotOf(mainHost);
    const typing = document.activeElement?.matches?.(".tt-text, .dr-text") ? document.activeElement : null;
    const caret = typing ? [typing.selectionStart, typing.selectionEnd] : null;
    mainHost.innerHTML = main;
    mainHost.dataset.h = main;
    giveBackFolds(mainHost, folds);
    const now = mainHost.querySelector(".tp-body");
    if (now) now.scrollTop = kept;
    giveBackScrolls(mainHost, scrolls);
    giveBackFocus(mainHost, spot, caret);
    showOpenFile(mainHost);
  }
  if (composeHost.dataset.h !== compose) {
    composeHost.innerHTML = compose;
    composeHost.dataset.h = compose;
    const box = composeHost.querySelector(".tp-text");
    if (box) box.value = prSideDraft();
  }
  pane.dataset.name = name;
}

function focusLauncher(name) {
  const node = panel.nodes.get(name);
  (node?.querySelector(".sp-launch .bn-field input") || node?.querySelector(".sp-li:not(.off)") || node?.querySelector(".sp-launch"))?.focus();
}

function focusActiveTab(name) {
  panel.nodes.get(name)?.querySelector(".sp-tab.on .sp-tb")?.focus();
}

function focusTab(name, id) {
  panel.nodes.get(name)?.querySelector(`.sp-tabs .sp-tb[data-tab="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
}

function pickTab(name, id) {
  const s = stateOf(name);
  if (!s?.tabs.includes(id)) return false;
  if (!s.active) return activate(name, id);
  panel.pick = id === s.active ? null : { name, anchor: s.active, end: id };
  render();
  focusTab(name, id);
  return true;
}

function swallowNextClick() {
  const swallow = (event) => {
    event.stopPropagation();
    event.preventDefault();
  };
  window.addEventListener("click", swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
}

const tabAt = (strip, x, moving) => [...strip.children].find((one) => {
  if (moving.includes(one.dataset.tab)) return false;
  const box = one.getBoundingClientRect();
  return x >= box.left && x < box.right;
})?.dataset.tab || "";

function lineUp(strip, order) {
  const byId = new Map([...strip.children].map((one) => [one.dataset.tab, one]));
  for (const id of order) if (byId.has(id)) strip.appendChild(byId.get(id));
}

function dragTabs(event, name) {
  const grabbed = event.target.closest?.(".sp-tab");
  const strip = event.currentTarget;
  if (event.button !== 0 || !grabbed || event.target.closest(".sp-tx")) return;
  const id = grabbed.dataset.tab;
  const startX = event.clientX;
  let moving = null;
  let order = null;
  let held = false;
  const finish = (keep) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", drop);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", escape, true);
    const s = stateOf(name);
    if (!moving || !s) return;
    strip.classList.remove("sp-dragging");
    if (keep && order) {
      if (!pickedOf(name).includes(id)) panel.pick = null;
      s.tabs = order;
      save();
    }
    strip.dataset.h = "";
    render();
    if (held) focusTab(name, id);
  };
  const move = (ev) => {
    const s = stateOf(name);
    if (!s) return;
    if (!moving) {
      if (Math.abs(ev.clientX - startX) < DRAG_FROM) return;
      const picked = pickedOf(name);
      moving = picked.includes(id) ? picked : [id];
      order = [...s.tabs];
      held = strip.contains(document.activeElement);
      strip.classList.add("sp-dragging");
      for (const one of strip.children) one.classList.toggle("sp-moving", moving.includes(one.dataset.tab));
    }
    const over = tabAt(strip, ev.clientX, moving);
    const next = over ? movedTabs(order, moving, over) : order;
    if (next === order) return;
    order = next;
    lineUp(strip, order);
  };
  const drop = () => {
    if (moving) swallowNextClick();
    finish(true);
  };
  const cancel = () => finish(false);
  const escape = (ev) => {
    if (ev.key !== "Escape" || !moving) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    finish(false);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", drop);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", escape, true);
}

function bringUp(name) {
  if (st.open !== name && !paneShownFor(name)) openTile(name, false);
}

function closeOtherPanes(name) {
  if (st.cockChat === name || st.threadChat === name || st.reviewChat === name || st.diffChat === name) {
    st.cockChat = st.cockChat === name ? null : st.cockChat;
    st.threadChat = st.threadChat === name ? null : st.threadChat;
    st.reviewChat = st.reviewChat === name ? null : st.reviewChat;
    st.diffChat = st.diffChat === name ? null : st.diffChat;
  }
}

const targetName = () => st.open || activeItems()[st.focus]?.key || "";

function toggleSidePanel(name = targetName()) {
  if (!name || !seatOf(name)) return false;
  const s = stateOf(name, true);
  const node = panel.nodes.get(name);
  const leaving = s.open && !!node?.contains(document.activeElement);
  s.open = !(s.open && panelShown(name));
  if (!s.open) { releaseWeb(name); releaseDevice(name); panel.maxOn = ""; }
  if (s.open) {
    closeOtherPanes(name);
    bringUp(name);
  }
  save();
  render();
  if (leaving) document.querySelector(`.tile[data-name="${CSS.escape(name)}"] .chat-bar [data-act="side-panel"]`)?.focus();
  else if (s.open && !s.active) requestAnimationFrame(() => focusLauncher(name));
  return true;
}

function activate(name, id, { focus = true } = {}) {
  const s = stateOf(name, true);
  if (!s) return false;
  const node = panel.nodes.get(name);
  const held = !!node && [...node.querySelectorAll(".sp-bar, .sp-launch")].some((part) => part.contains(document.activeElement));
  if (id !== WEB_ID) releaseWeb(name);
  if (id !== DEVICE_ID) releaseDevice(name);
  addTab(s, id);
  s.open = true;
  closeOtherPanes(name);
  bringUp(name);
  save();
  render();
  if (held && focus) requestAnimationFrame(() => focusActiveTab(name));
  return true;
}

function openSurface(name, id, extra = null) {
  const s = seatOf(name);
  if (!s || !surfaceReady(id, s)) return false;
  if (extra) Object.assign(stateOf(name, true).extra, extra);
  return activate(name, id);
}

function toggleSurface(id, name = targetName()) {
  const s = seatOf(name);
  if (!s || !surfaceReady(id, s)) return false;
  const state = stateOf(name, true);
  if (panelShown(name) && state.active === id) return toggleSidePanel(name);
  return activate(name, id);
}

function openPrTab(name, key) {
  if (!name || !key || !sessionOf(name)) return false;
  return activate(name, prTabOf(key));
}

function switchPrTab(name, key) {
  const s = stateOf(name);
  if (!s || !key || !seatOf(name)) return false;
  const to = prTabOf(key);
  if (!s.tabs.includes(to) && kindOf(s.active) === "pr") s.tabs[s.tabs.indexOf(s.active)] = to;
  openPrSide(key, true);
  return activate(name, to, { focus: false });
}

function openKindedTab(name, kind, key) {
  const def = tabKinds.get(kind);
  if (!name || !key || !def || !sessionOf(name)) return false;
  return activate(name, `${def.prefix}${key}`);
}

const kindedTabOn = (name, kind, key) => panelShown(name) && stateOf(name)?.active === `${tabKinds.get(kind)?.prefix}${key}`;

const sidePanelMaxed = maxed;

function closeTab(name, id, page = "") {
  const s = stateOf(name);
  if (!s) return;
  if (isPinned(id)) return void toggleSidePanel(name);
  if (page && pagesOf(id, seatOf(name)).length > 1) {
    surfaces.get(id).closePage(seatOf(name), page);
    requestAnimationFrame(() => focusActiveTab(name));
    return;
  }
  shutTab(name, s, id);
  if (s.active !== WEB_ID) releaseWeb(name);
  if (s.active !== DEVICE_ID) releaseDevice(name);
  save();
  render();
  requestAnimationFrame(() => (s.active ? focusActiveTab(name) : focusLauncher(name)));
}

function closeTabs(name, which, id) {
  const s = stateOf(name);
  if (!s) return;
  const at = s.tabs.indexOf(id);
  const doomed = which === "others" ? s.tabs.filter((one) => one !== id)
    : which === "right" ? s.tabs.slice(at + 1)
      : which === "all" ? [...s.tabs]
        : which === "picked" ? pickedOf(name) : [id];
  if (which === "picked") panel.pick = null;
  for (const one of doomed) shutTab(name, s, one);
  if (which !== "all" && s.tabs.includes(id)) s.active = id;
  if (s.active !== WEB_ID) releaseWeb(name);
  if (s.active !== DEVICE_ID) releaseDevice(name);
  save();
  render();
  requestAnimationFrame(() => (s.active ? focusActiveTab(name) : focusLauncher(name)));
}

function reopenTab(name) {
  const s = stateOf(name);
  const back = [...(s?.closed || [])].reverse().find((id) => knownTab(id) && (kindOf(id) === "pr" || !!tabKindOf(id) || surfaceReady(id, seatOf(name))));
  if (!back) return false;
  return activate(name, back);
}

const MENU_ICONS = { globe: "i-globe", smartphone: "i-phone", terminal: "i-term", files: "i-folder", diff: "i-doc" };

function besideRows(name) {
  const s = seatOf(name);
  if (!s) return [];
  const rows = surfaceList()
    .filter((def) => (typeof def.launcher === "function" ? def.launcher() : def.launcher !== false) && surfaceReady(def.id, s))
    .map((def) => ({ id: def.id, icon: MENU_ICONS[def.icon] || "i-file", lucide: def.icon, label: phrase(def.label), go: () => openSurface(name, def.id) }));
  const pr = prsOfSeat(s)[0];
  if (pr) rows.push({ id: "pr", icon: "i-pr", lucide: "prArrow", label: phrase("Pull request"), go: () => openPrTab(name, pr.key) });
  return rows;
}

let chooser = null;

function onOfferBeside(made) {
  chooser = made;
}

function offerBeside(name) {
  const button = panel.nodes.get(name)?.querySelector(".sp-add");
  if (chooser?.offer(name, button)) return true;
  const at = button?.getBoundingClientRect();
  const rows = besideRows(name);
  if (!at || !rows.length) return false;
  openMenuRows("", rows, at.left, at.bottom + 6);
  return true;
}

function newTab(name) {
  if (cellOn() && panelShown(name) && offerBeside(name)) return;
  const s = stateOf(name, true);
  if (!s) return;
  s.active = null;
  s.open = true;
  releaseWeb(name);
  releaseDevice(name);
  closeOtherPanes(name);
  bringUp(name);
  save();
  render();
  requestAnimationFrame(() => focusLauncher(name));
}

function keepMax(max, name) {
  panel.max = max;
  panel.maxOn = max ? name : "";
  try { localStorage.setItem(MAX_KEY, JSON.stringify(max)); } catch {}
}

function focusAfterMax(name) {
  const node = panel.nodes.get(name);
  const box = cellOn() && !maxed(name) ? node?.closest(".tile")?.querySelector(".sv-composer textarea") : null;
  (box || node?.querySelector('[data-act="sp-max"]'))?.focus({ preventScroll: true });
}

function toggleMax(name = targetName()) {
  if (!name || !seatOf(name)) return false;
  if (!panelShown(name)) {
    keepMax(true, name);
    toggleSidePanel(name);
    if (stateOf(name)?.active) requestAnimationFrame(() => panel.nodes.get(name)?.querySelector('[data-act="sp-max"]')?.focus({ preventScroll: true }));
    return true;
  }
  keepMax(!maxed(name), name);
  widen(panel.nodes.get(name), render);
  requestAnimationFrame(() => focusAfterMax(name));
  return true;
}

function closeTabMenu() {
  panel.menu?.remove();
  panel.menu = null;
}

function openTabMenu(name, id, x, y, page = "") {
  closeTabMenu();
  const s = stateOf(name);
  if (!s) return;
  const at = s.tabs.indexOf(id);
  const items = [
    pickedOf(name).includes(id) ? ["picked", phrase("Close selected tabs"), IS_MAC ? "⌘W" : "Ctrl+W", true] : ["one", phrase("Close"), IS_MAC ? "⌘W" : "Ctrl+W", true],
    ["others", phrase("Close others"), "", s.tabs.length > 1],
    ["right", phrase("Close to the right"), "", at >= 0 && at < s.tabs.length - 1],
    ["all", phrase("Close all"), "", s.tabs.length > 0]
  ];
  const menu = document.createElement("div");
  menu.className = "sp-menu";
  menu.setAttribute("role", "menu");
  menu.innerHTML = items.map(([which, label, keys, on]) => `<button type="button" role="menuitem" class="sp-mi" data-which="${which}"${on ? "" : " disabled"}><span>${esc(label)}</span>${keys ? `<kbd>${esc(keys)}</kbd>` : ""}</button>`).join("");
  document.body.appendChild(menu);
  const box = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(4, Math.min(x, window.innerWidth - box.width - 4))}px`;
  menu.style.top = `${Math.max(4, Math.min(y, window.innerHeight - box.height - 4))}px`;
  menu.addEventListener("click", (event) => {
    event.stopPropagation();
    const hit = event.target.closest(".sp-mi");
    if (!hit || hit.disabled) return;
    closeTabMenu();
    if (hit.dataset.which === "one") return closeTab(name, id, page);
    closeTabs(name, hit.dataset.which, id);
  });
  menu.dataset.name = name;
  menu.addEventListener("keydown", (event) => {
    const all = [...menu.querySelectorAll(".sp-mi:not([disabled])")];
    const at = all.indexOf(document.activeElement);
    if (event.key === "ArrowDown") { event.preventDefault(); all[(at + 1) % all.length]?.focus(); }
    else if (event.key === "ArrowUp") { event.preventDefault(); all[(at - 1 + all.length) % all.length]?.focus(); }
  });
  panel.menu = menu;
  menu.querySelector(".sp-mi:not([disabled])")?.focus();
}

document.addEventListener("pointerdown", (event) => { if (panel.menu && !panel.menu.contains(event.target)) closeTabMenu(); }, true);

function prLink(event, name) {
  const link = event.target.closest?.('.sp-pane[data-surface="pr"] a[href]:not([data-act])');
  if (!link) return false;
  event.preventDefault();
  const pr = prOfLink(link.href);
  if (pr && prOfKey(pr.key) && !event.metaKey && !event.ctrlKey) openPrTab(name, pr.key);
  else window.open(link.href, "_blank", "noopener,noreferrer");
  return true;
}

function clicked(event, name) {
  event.stopPropagation();
  if (prLink(event, name)) return;
  const hit = event.target.closest?.("[data-act]");
  if (!hit) return;
  const act = hit.dataset.act;
  if (act === "sp-tab" && event.shiftKey) return pickTab(name, hit.dataset.tab);
  if (act === "sp-tab") {
    panel.pick = null;
    if (hit.dataset.page) surfaces.get(hit.dataset.tab)?.showPage?.(seatOf(name), hit.dataset.page);
    return activate(name, hit.dataset.tab);
  }
  if (act === "sp-close") return closeTab(name, hit.dataset.tab, hit.dataset.page);
  if (act === "sp-new") return newTab(name);
  if (act === "sp-max") return toggleMax(name);
  if (act === "sp-hide") return toggleSidePanel(name);
  if (act === "sp-open") {
    const id = hit.dataset.surface;
    if (surfaces.get(id)?.onOpen?.(seatOf(name)) === true) return;
    if (stateOf(name)?.tabs.includes(id)) surfaces.get(id)?.newPage?.(seatOf(name));
    return activate(name, id);
  }
  if (act === "sp-open-pr") return openPrTab(name, hit.dataset.pr);
  if (act.startsWith("pr-")) {
    if (act === "pr-close") return closeTab(name, stateOf(name)?.active);
    if (act === "pr-open") return;
    if (act === "pr-switch") return switchPrTab(name, hit.dataset.pr);
    event.preventDefault();
    return prSideAct(hit, () => render());
  }
  const state = stateOf(name, true);
  const kinded = tabKindOf(state.active);
  if (kinded?.acts && kinded.acts(act, hit, seatOf(name), keyOfKindedTab(state.active), event) === true) return;
  for (const def of surfaces.values()) {
    if (def.acts && def.acts(act, hit, seatOf(name), state.extra, () => { save(); render(); }, event) === true) return;
  }
}

const modOf = (event) => (IS_MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey);

const editing = (el) => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);

const TAB_STEPS = { ArrowLeft: -1, ArrowRight: 1 };

function tabKeys(event, node) {
  const from = event.target?.closest?.(".sp-tb");
  if (!from || !node.contains(from) || event.metaKey || event.ctrlKey || event.altKey) return false;
  const name = node.dataset.name;
  if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
    const box = from.getBoundingClientRect();
    event.preventDefault();
    openTabMenu(name, from.dataset.tab, box.left, box.bottom + 4, from.dataset.page);
    return true;
  }
  const all = [...node.querySelectorAll(".sp-tabs .sp-tb")];
  const at = all.indexOf(from);
  const step = TAB_STEPS[event.key] || 0;
  const to = step ? (event.shiftKey ? Math.max(0, Math.min(all.length - 1, at + step)) : (at + step + all.length) % all.length)
    : event.key === "Home" ? 0 : event.key === "End" ? all.length - 1 : -1;
  if (event.shiftKey) {
    if (to < 0) return false;
    event.preventDefault();
    pickTab(name, all[to].dataset.tab);
    return true;
  }
  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    if (pickedOf(name).includes(from.dataset.tab)) closeTabs(name, "picked", from.dataset.tab);
    else closeTab(name, from.dataset.tab, from.dataset.page);
    return true;
  }
  if (to < 0) return false;
  event.preventDefault();
  for (const one of all) one.setAttribute("tabindex", one === all[to] ? "0" : "-1");
  all[to].focus();
  return true;
}

function launcherKey(event, node) {
  const launch = node.querySelector(".sp-launch");
  if (!launch || launch.hidden || !launch.contains(document.activeElement) || editing(document.activeElement)) return false;
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || String(event.key || "").length !== 1) return false;
  const hit = launch.querySelector(`.sp-li[data-letter="${CSS.escape(String(event.key).toLowerCase())}"]`);
  if (!hit) return false;
  event.preventDefault();
  if (!hit.classList.contains("off")) hit.click();
  return true;
}

function prKeys(event, name) {
  if (kindOf(stateOf(name)?.active) !== "pr") return false;
  return prSideKeys(event, name, (key) => switchPrTab(name, key), () => render());
}

function keysInside(event, name) {
  const node = panel.nodes.get(name);
  if (!node) return;
  if (tabKeys(event, node)) return;
  if (launcherKey(event, node)) return;
  const active = stateOf(name)?.active;
  if (prKeys(event, name) || (tabKinds.get(kindOf(active)) || surfaces.get(active))?.keys?.(event, name)) event.preventDefault();
}

function inPanelOf(el) {
  const node = el?.closest?.(".art.sp");
  return node?.dataset.name || "";
}

function tabChords(event, name) {
  if (!name || !modOf(event) || event.altKey) return false;
  if (event.key === "Enter" && !event.shiftKey && document.activeElement?.classList?.contains("tp-text")) {
    prSideAct({ dataset: { act: "pr-send" } }, () => render());
    return true;
  }
  if (event.key === "Enter" && !event.shiftKey && document.activeElement?.classList?.contains("dr-text")) {
    prSideAct({ dataset: { act: "pr-draft-save", id: document.querySelector(".dr-text")?.closest(".tt-draft-edit")?.querySelector('[data-act="pr-draft-save"]')?.dataset.id || "" } }, () => render());
    return true;
  }
  if (event.key === "Enter" && !event.shiftKey && document.activeElement?.classList?.contains("tt-text")) {
    prSideAct({ dataset: { act: "pr-thread-reply", thread: document.activeElement.dataset.thread } }, () => render());
    return true;
  }
  if (!event.shiftKey && event.code === "KeyW") {
    const active = stateOf(name)?.active;
    if (pickedOf(name).length) closeTabs(name, "picked", active);
    else if (active) closeTab(name, active, activePageOf(name, active));
    else toggleSidePanel(name);
    return true;
  }
  if (!event.shiftKey && event.code === "KeyT") { newTab(name); return true; }
  if (event.shiftKey && event.code === "KeyT") return reopenTab(name);
  return false;
}

function escapeKeys(event) {
  if (event.key !== "Escape" || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false;
  if (panel.menu) {
    const name = panel.menu.dataset.name;
    closeTabMenu();
    focusActiveTab(name);
    return true;
  }
  const name = inPanelOf(document.activeElement);
  const onTab = document.activeElement?.closest?.(".sp-tab")?.dataset.tab || "";
  if (name && onTab && pickedOf(name).length) {
    panel.pick = null;
    render();
    focusTab(name, onTab);
    return true;
  }
  if (!name || !panel.nodes.get(name)?.classList.contains("sp-sheet") || editing(document.activeElement)) return false;
  toggleSidePanel(name);
  return true;
}

function moveKeys(event, name) {
  if (!event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || !(event.key in TAB_STEPS)) return false;
  const id = document.activeElement?.closest?.(".sp-tab")?.dataset.tab || "";
  const s = stateOf(name);
  if (!id || !s) return false;
  const picked = pickedOf(name);
  if (!picked.includes(id)) panel.pick = null;
  const order = steppedTabs(s.tabs, picked.includes(id) ? picked : [id], TAB_STEPS[event.key]);
  if (order !== s.tabs) {
    s.tabs = order;
    save();
  }
  render();
  focusTab(name, id);
  return true;
}

function sidePanelKeys(event) {
  if (event.type !== "keydown" || event.repeat) return false;
  if (escapeKeys(event)) return true;
  const name = inPanelOf(document.activeElement);
  return !!name && (moveKeys(event, name) || tabChords(event, name));
}

const plainKey = (event) => !event.metaKey && !event.ctrlKey && !event.altKey && event.key !== "Tab";

const OWN_CONTROLS = ".chat-bar, .chat-ctl";

const playerTakes = (el, event) => el.matches("video, audio") && (event.key === " " || event.key.startsWith("Arrow"));

window.addEventListener("keydown", (event) => {
  if (sidePanelKeys(event)) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  const el = document.activeElement;
  if (event.type !== "keydown" || !plainKey(event) || editing(el)) return;
  const name = inPanelOf(el);
  if (name) {
    keysInside(event, name);
    if (!playerTakes(el, event)) event.stopPropagation();
  } else if (el?.closest?.(OWN_CONTROLS) && (event.key === "Enter" || event.key === " ")) event.stopPropagation();
}, true);

const EDITING_CHORDS = new Set(["KeyA", "KeyC", "KeyV", "KeyX", "KeyZ", "KeyY"]);

function keyFromPage(said, name) {
  if (!said || !name) return false;
  const event = { code: String(said.code || ""), key: String(said.key || ""), altKey: !!said.alt, ctrlKey: !!said.ctrl, metaKey: !!said.meta, shiftKey: !!said.shift };
  if (event.key === "Escape") {
    if (!panel.nodes.get(name)?.classList.contains("sp-sheet")) return false;
    return toggleSidePanel(name);
  }
  if (!modOf(event) || EDITING_CHORDS.has(event.code)) return false;
  if (webWanted(name) && tabChords(event, name)) return true;
  document.dispatchEvent(new KeyboardEvent("keydown", { key: event.key, code: event.code, altKey: event.altKey, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey, bubbles: true, cancelable: true }));
  return true;
}

const sidePanelHoldsWeb = (name) => !!name && webWanted(name);

const sidePanelHoldsDevice = (name) => !!name && deviceWanted(name);

function sidePanelToggleHtml(name) {
  const on = panelShown(name);
  const said = withKey(phrase("Toggle right panel"), "sidePanel");
  return `<button type="button" class="cb-btn${on ? " on" : ""}" data-act="side-panel" aria-pressed="${on}" aria-label="${esc(phrase("Toggle right panel"))}" title="${esc(said)}">${lucide("panel")}</button>`;
}

registerSurface({
  id: WEB_ID,
  icon: "globe",
  label: "Browser",
  letter: "b",
  order: 20,
  ready: (s) => ART_WEBVIEW && !!s,
  whyNot: () => phrase("The browser only opens in the Hive app")
});

registerSurface({
  id: DEVICE_ID,
  icon: "smartphone",
  label: "Device",
  letter: "e",
  order: 25,
  ready: (s) => !!s && !s.anon,
  whyNot: () => phrase("Anonymous chats have no device")
});

export { DEVICE_ID, DIFF_ID, WEB_ID, besideRows, newTab as newTabBeside, offerTab as offerTabBeside, onOfferBeside, panelShown as sidePanelShown, closeTab, closeTabs, kindedTabOn, openKindedTab, registerTabKind, sidePanelMaxed, keyFromPage, movePanel, sidePanelDeviceHost, sidePanelDevicePane, sidePanelHoldsDevice, sidePanelHoldsWeb, openPrTab, openSurface, paintSidePanelOfChat, registerSurface, reopenTab, sidePanelKeys, sidePanelOpenFor, sidePanelToggleHtml, sidePanelWebHost, toggleMax, toggleSidePanel, toggleSurface };
