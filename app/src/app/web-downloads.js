import { IS_MAC, esc, phrase } from "./core.js";
import { lucide } from "./lucide.js";
import { placeAgain, standAbove } from "./above-the-page.js";
import { windowOf, windowsOn } from "./web-windows.js";

const PEEK_MS = 4500;
const SHOWN = 20;

const held = new Map();
const owners = new Map();
const told = new Set();
const seen = new Map();
const listeners = new Set();
let desk = null;

const bridge = () => window.seatBrowser || null;

function sizeSay(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${Math.round(n / 1024)} kB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}

const downloadsOf = (name) => [...held.values()].filter((one) => one.name === name);
const running = (list) => list.filter((one) => one.state === "running");
const downloadRunning = (name) => running(downloadsOf(name)).length > 0;

function stateSay(one) {
  if (one.state === "running") return one.total ? phrase("{done} of {total}", { done: sizeSay(one.bytes), total: sizeSay(one.total) }) : sizeSay(one.bytes);
  if (one.state === "done") return sizeSay(one.bytes);
  if (one.state === "stopped") return phrase("Canceled");
  return phrase("Did not finish");
}

function newsOf(id) {
  const one = held.get(id);
  if (!one) return "";
  if (one.state === "running") return `a download started: ${one.file} — browser_downloads with wait_seconds waits for it and says where it was saved`;
  told.add(id);
  if (one.state === "done") return `downloaded ${one.file} (${sizeSay(one.bytes)}) to ${one.path}`;
  return `the download of ${one.file} ${one.state === "stopped" ? "was canceled" : "did not finish"}`;
}

function downloadSaid(said) {
  if (!said?.id) return;
  const was = held.get(said.id);
  if (!was) {
    const page = desk?.pageOf(said.wcId);
    if (page) owners.set(said.wcId, page.name);
    const name = page?.name || owners.get(said.wcId) || "";
    if (!name) return;
    const { name: file, ...rest } = said;
    held.set(said.id, { ...rest, file, name, tab: page?.tab.id || "" });
    if (page && (desk.tabDriven(name) === page.tab.id || desk.handsOn(name))) desk.tell(name, () => newsOf(said.id));
    if (page && !windowOf(said.wcId)) desk.settle(name, page.tab, said);
    peek(name);
  } else {
    const { name: file, ...rest } = said;
    Object.assign(was, rest, { file });
    if (said.state !== "running") announce(was);
  }
  for (const listen of listeners) listen();
  desk?.repaint();
}

function downloadsMoved(ms) {
  return new Promise((done) => {
    const finish = () => { clearTimeout(timer); listeners.delete(finish); done(); };
    const timer = setTimeout(finish, ms);
    listeners.add(finish);
  });
}

async function waitForDownloads(name, seconds) {
  const until = Date.now() + seconds * 1000;
  const settled = () => {
    const list = downloadsOf(name);
    return !running(list).length && list.some((one) => !told.has(one.id));
  };
  while (seconds && !settled() && Date.now() < until) await downloadsMoved(Math.max(50, until - Date.now()));
  const list = downloadsOf(name).slice(-SHOWN);
  for (const one of list) if (one.state !== "running") told.add(one.id);
  return list.map(({ id, file, path, state, bytes, total, from }) => ({ id, name: file, path, state, bytes, total, from }));
}

const panes = new Map();

function announce(one) {
  const pane = panes.get(one.name);
  const live = pane?.isConnected ? pane.querySelector(".web-dl-live") : null;
  if (live) live.textContent = one.state === "done" ? phrase("{name} downloaded", { name: one.file }) : phrase("{name} did not finish downloading", { name: one.file });
}

function rowHtml(one) {
  const acts = one.state === "running"
    ? `<button type="button" class="web-dl-act" data-dl="cancel" title="${esc(phrase("Cancel"))}" aria-label="${esc(phrase("Cancel the download of {name}", { name: one.file }))}">${lucide("x")}</button>`
    : one.state === "done"
      ? `<button type="button" class="web-dl-act" data-dl="reveal" title="${esc(phrase(IS_MAC ? "Show in Finder" : "Show in folder"))}" aria-label="${esc(phrase(IS_MAC ? "Show {name} in Finder" : "Show {name} in its folder", { name: one.file }))}">${lucide("folder")}</button>`
      : "";
  const name = one.state === "done"
    ? `<button type="button" class="web-dl-open" data-dl="open" title="${esc(phrase("Open {name}", { name: one.file }))}"><b>${esc(one.file)}</b><small>${esc(stateSay(one))}</small></button>`
    : `<span class="web-dl-open"><b title="${esc(one.file)}">${esc(one.file)}</b><small>${esc(stateSay(one))}</small></span>`;
  const bar = one.state === "running" ? `<progress class="web-dl-bar" aria-label="${esc(phrase("Downloading {name}", { name: one.file }))}"${one.total ? ` max="${one.total}" value="${one.bytes}"` : ""}></progress>` : "";
  return `<li class="web-dl-row" data-id="${esc(one.id)}" data-state="${esc(one.state)}"><span class="web-dl-face">${lucide(one.state === "failed" ? "warning" : "file")}</span>${name}${acts}${bar}</li>`;
}

function paintList(box, list) {
  const shape = list.map((one) => `${one.id}:${one.state}`).join("|");
  if (box.dataset.shape !== shape) {
    const stood = box.contains(document.activeElement) ? document.activeElement : null;
    const back = stood && { id: stood.closest("[data-id]")?.dataset.id, act: stood.dataset.dl };
    box.dataset.shape = shape;
    box.innerHTML = `<h3 class="web-dl-title">${esc(phrase("Downloads"))}</h3><ul class="web-dl-rows">${[...list].reverse().map(rowHtml).join("")}</ul>`;
    if (back?.id) (box.querySelector(`[data-id="${back.id}"] [data-dl="${back.act}"]`) || box.querySelector("button"))?.focus();
    return;
  }
  for (const one of running(list)) {
    const row = box.querySelector(`[data-id="${one.id}"]`);
    row.querySelector("small").textContent = stateSay(one);
    const bar = row.querySelector("progress");
    if (one.total) { bar.max = one.total; bar.value = one.bytes; }
  }
}

function setOpen(pane, open) {
  const more = pane.querySelector(".web-dl");
  if (!more) return;
  const button = more.querySelector(".web-dl-button");
  standAbove(more.querySelector(".web-dl-list"), button, open);
  button.setAttribute("aria-expanded", String(open));
  if (open) seen.set(pane.dataset.downloads, downloadsOf(pane.dataset.downloads).at(-1)?.id || "");
}

function peek(name) {
  setTimeout(() => {
    const pane = panes.get(name);
    if (!pane?.isConnected || windowsOn(name).length || pane.querySelector(".web-dl-list")?.hidden === false) return;
    setOpen(pane, true);
    const away = () => {
      const more = pane.querySelector(".web-dl");
      if (!more?.isConnected || more.dataset.held) return;
      if (more.matches(":hover") || more.contains(document.activeElement)) return setTimeout(away, 1000);
      setOpen(pane, false);
    };
    setTimeout(away, PEEK_MS);
  }, 0);
}

function openDownloads(pane) {
  const more = pane.querySelector(".web-dl");
  if (!more) return;
  more.hidden = false;
  more.dataset.held = "1";
  setOpen(pane, true);
  more.querySelector(".web-dl-list button")?.focus();
}

function dressDownloads(pane, name) {
  const form = pane.querySelector(".web-url");
  if (!form || pane.querySelector(".web-dl")) return;
  pane.dataset.downloads = name;
  panes.set(name, pane);
  const more = document.createElement("span");
  more.className = "web-dl";
  more.hidden = true;
  more.innerHTML = `<button type="button" class="web-step web-dl-button" aria-expanded="false" title="${esc(phrase("Downloads"))}" aria-label="${esc(phrase("Downloads"))}"><svg class="web-dl-ring" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="12"/><circle class="on" cx="14" cy="14" r="12" pathLength="100"/></svg>${lucide("download")}</button><div class="web-dl-list" hidden></div><span class="web-dl-live" role="status"></span>`;
  form.insertBefore(more, form.querySelector(".web-more"));
  more.querySelector(".web-dl-button").addEventListener("click", (event) => {
    event.stopPropagation();
    const open = more.querySelector(".web-dl-list").hidden;
    if (open) more.dataset.held = "1";
    else delete more.dataset.held;
    setOpen(pane, open);
  });
  more.addEventListener("click", async (event) => {
    event.stopPropagation();
    const hit = event.target.closest("[data-dl]");
    const id = hit?.closest("[data-id]")?.dataset.id;
    if (!id) return;
    const done = await bridge()?.downloadAct(id, hit.dataset.dl);
    const line = done?.error && more.querySelector(`[data-id="${id}"] small`);
    if (line) line.textContent = phrase("This file is not there anymore");
  });
  document.addEventListener("pointerdown", (event) => {
    if (more.contains(event.target)) return;
    delete more.dataset.held;
    setOpen(pane, false);
  }, true);
}

function paintDownloads(pane, name) {
  dressDownloads(pane, name);
  const more = pane.querySelector(".web-dl");
  if (!more) return;
  const list = downloadsOf(name).slice(-SHOWN);
  more.hidden = !list.length;
  if (!list.length) return;
  const now = running(list);
  const total = now.reduce((sum, one) => sum + one.total, 0);
  const known = now.length > 0 && now.every((one) => one.total);
  const fresh = !now.length && seen.get(name) !== list.at(-1).id;
  more.dataset.state = now.length ? (known ? "running" : "unknown") : fresh ? "fresh" : "still";
  if (known) more.style.setProperty("--dl", String(Math.round((now.reduce((sum, one) => sum + one.bytes, 0) / total) * 100)));
  paintList(more.querySelector(".web-dl-list"), list);
  placeAgain();
}

function startWebDownloads(deps) {
  desk = deps;
  bridge()?.onDownload?.(downloadSaid);
}

window.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  const more = document.activeElement?.closest?.(".web-dl");
  if (!more || more.querySelector(".web-dl-list").hidden) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  delete more.dataset.held;
  setOpen(more.closest(".art.web"), false);
  more.querySelector(".web-dl-button").focus();
}, true);

export { downloadRunning, downloadSaid, downloadsOf, openDownloads, paintDownloads, sizeSay, startWebDownloads, waitForDownloads };
