import { cellOn } from "./cell-on.js";
import { openWebPage, webAddress } from "./chat-and-panes.js";
import { esc, phrase } from "./core.js";
import { localServers, shortUrl } from "./browser-suggestions.js";
import { lucide } from "./lucide.js";
import { besideRows, onOfferBeside } from "./side-panel.js";
import { structPool } from "./structured-seats.js";
import { ART_WEBVIEW } from "./subagents-dock.js";
import { recentPages, safeIcon } from "./web-pane-extras.js";

const FROM_CHAT = 5;

const ON_MACHINE = 3;

const RECENT = 4;

const FOUND = 7;

const EDGE = 12;

const SEARCH = "https://www.google.com/search?q=";

const hostOf = (url) => { try { return new URL(url).host.replace(/^www\./, "").replace(/^127\.0\.0\.1(?=:|$)/, "localhost"); } catch { return ""; } };

const samePage = (url) => shortUrl(url).replace(/^127\.0\.0\.1(?=[:/]|$)/, "localhost");

const looksLikeAddress = (text) => /^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(text) || /^(localhost|\[::1\]|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/\S*)?$/i.test(text) || /^[^\s/]+\.[a-z]{2,}(:\d+)?(\/\S*)?$/i.test(text);

const wholeLink = (text) => /^https?:\/\/\S+$/i.test(text);

function linksOfChat(name) {
  const said = structPool.get(name)?.scroll?.querySelectorAll?.("a[href]") || [];
  const seen = new Set();
  const links = [];
  for (const a of [...said].reverse()) {
    const url = a.getAttribute("href") || "";
    if (!/^https?:\/\//i.test(url) || seen.has(samePage(url))) continue;
    seen.add(samePage(url));
    const text = a.textContent.trim();
    links.push({ url, title: !text || text === url || text.startsWith("http") ? "" : text });
  }
  return links;
}

function placesFor(name, repaint) {
  const recent = recentPages();
  const known = new Map(recent.map((one) => [hostOf(one.url), one.icon]));
  const seen = new Set();
  const once = (rows) => rows.filter((one) => !seen.has(samePage(one.url)) && seen.add(samePage(one.url))).map((one) => ({ ...one, icon: one.icon || known.get(hostOf(one.url)) || "" }));
  return [
    { key: "chat", say: phrase("From this chat"), rows: once(linksOfChat(name)) },
    { key: "local", say: phrase("On this machine"), rows: once(localServers(repaint).map((one) => ({ url: one.url, title: one.title || "" }))) },
    { key: "recent", say: phrase("Recent"), rows: once(recent) }
  ];
}

function rowsFor(name, asked, repaint) {
  const text = asked.trim();
  const places = placesFor(name, repaint);
  const caps = { chat: FROM_CHAT, local: ON_MACHINE, recent: RECENT };
  const worthShowing = (group) => (group.key === "local" ? group.rows.filter((one) => one.title) : group.rows);
  if (!text) return places.map((group) => ({ ...group, rows: worthShowing(group).slice(0, caps[group.key]) })).filter((group) => group.rows.length);
  const words = text.toLowerCase().split(/\s+/);
  const hit = (one) => words.every((word) => `${one.title || ""} ${one.url}`.toLowerCase().includes(word));
  const found = places.flatMap((group) => group.rows).filter(hit).slice(0, FOUND);
  const typed = looksLikeAddress(text)
    ? { url: webAddress(text), title: phrase("Open {page}", { page: shortUrl(webAddress(text)) }), go: true }
    : { url: `${SEARCH}${encodeURIComponent(text)}`, title: phrase("Search the web for “{words}”", { words: text }), look: true };
  const rows = typed.look && found.length ? [...found, typed] : [typed, ...found.filter((one) => samePage(one.url) !== samePage(typed.url))];
  return [{ key: "typed", say: "", rows }];
}

function faceHtml(one) {
  if (one.look) return `<span class="bn-face">${lucide("search")}</span>`;
  const icon = safeIcon(one.icon);
  if (icon) return `<span class="bn-face"><img src="${esc(icon)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`;
  if (one.go) return `<span class="bn-face">${lucide("globe")}</span>`;
  return `<span class="bn-face"><b>${esc((hostOf(one.url)[0] || "·").toUpperCase())}</b></span>`;
}

function listHtml(groups, on) {
  let at = -1;
  return groups.map((group) => {
    const rows = group.rows.map((one) => {
      at += 1;
      const title = one.title || shortUrl(one.url);
      const host = one.go || one.look ? "" : hostOf(one.url);
      return `<button type="button" class="bn-row${at === on ? " on" : ""}" data-url="${esc(one.url)}" title="${esc(one.url)}" tabindex="-1">${faceHtml(one)}<span class="bn-t">${esc(title)}</span>${host && host !== title ? `<span class="bn-h">${esc(host)}</span>` : ""}</button>`;
    }).join("");
    return `<div class="bn-group" role="group"${group.say ? ` aria-label="${esc(group.say)}"` : ""}>${group.say ? `<h4>${esc(group.say)}</h4>` : ""}${rows}</div>`;
  }).join("");
}

const toolsHtml = (tools) => tools.map((tool, at) => `<button type="button" class="bn-tool" data-tool="${at}">${lucide(tool.lucide)}<span>${esc(tool.label)}</span></button>`).join("");

function besideNew(name, { leave = () => {}, onlyList = false } = {}) {
  const root = document.createElement("div");
  root.className = "bn";
  const tools = besideRows(name).filter((tool) => tool.id !== "browser");
  root.innerHTML = `${onlyList || !ART_WEBVIEW ? "" : `<label class="bn-field">${lucide("globe")}<input type="text" spellcheck="false" autocomplete="off" placeholder="${esc(phrase("Paste a link or type an address"))}" aria-label="${esc(phrase("Paste a link or type an address"))}"></label>`}
    ${onlyList || !tools.length ? "" : `<div class="bn-tools">${toolsHtml(tools)}</div>`}
    <div class="bn-list"></div>`;
  const field = root.querySelector("input");
  const list = root.querySelector(".bn-list");
  let on = -1;
  const rows = () => [...list.querySelectorAll(".bn-row")];
  const paint = () => {
    const asked = field?.value || "";
    root.classList.toggle("bn-asking", !!asked.trim());
    const html = ART_WEBVIEW ? listHtml(rowsFor(name, asked, () => { if (root.isConnected) paint(); }), on) : "";
    if (list.dataset.h === html) return;
    list.dataset.h = html;
    list.innerHTML = html;
    list.hidden = !html;
  };
  const open = (url) => { leave(); openWebPage(name, url); };
  field?.addEventListener("input", () => { on = field.value.trim() ? 0 : -1; paint(); });
  field?.addEventListener("paste", (event) => {
    const text = String(event.clipboardData?.getData("text/plain") || "").trim();
    if (field.value.trim() || !wholeLink(text)) return;
    event.preventDefault();
    open(text);
  });
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); leave(true); return; }
    if (!field || event.target !== field) return;
    const all = rows();
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!all.length) return;
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      on = on < 0 ? (step > 0 ? 0 : all.length - 1) : (on + step + all.length) % all.length;
      paint();
      rows()[on]?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    const hit = all[on];
    if (hit) open(hit.dataset.url);
  });
  root.addEventListener("click", (event) => {
    event.stopPropagation();
    const row = event.target.closest(".bn-row");
    if (row) return open(row.dataset.url);
    const tool = event.target.closest(".bn-tool");
    if (!tool) return;
    leave();
    tools[Number(tool.dataset.tool)]?.go();
  });
  paint();
  return { root, paint, focus: () => (field || root.querySelector("button"))?.focus() };
}

let pop = null;

function closePop(back = false) {
  if (!pop) return;
  const { root, from } = pop;
  pop = null;
  root.remove();
  removeEventListener("pointerdown", outside, true);
  removeEventListener("blur", closePop);
  if (back === true) from?.focus?.();
}

function outside(event) {
  if (pop && !pop.root.contains(event.target) && !pop.from?.contains(event.target)) closePop();
}

function offer(name, button) {
  if (!cellOn() || !button) return false;
  if (pop) { closePop(true); return true; }
  const made = besideNew(name, { leave: closePop });
  made.root.classList.add("bn-pop");
  made.root.setAttribute("role", "dialog");
  made.root.setAttribute("aria-label", phrase("Open beside"));
  document.body.appendChild(made.root);
  const at = button.getBoundingClientRect();
  const wide = made.root.offsetWidth;
  made.root.style.left = `${Math.round(Math.max(EDGE, Math.min(at.left, innerWidth - wide - EDGE)))}px`;
  made.root.style.top = `${Math.round(at.bottom + 8)}px`;
  made.root.style.maxHeight = `${Math.round(innerHeight - at.bottom - 8 - EDGE)}px`;
  pop = { root: made.root, from: button };
  addEventListener("pointerdown", outside, true);
  addEventListener("blur", closePop);
  made.focus();
  return true;
}

function page(host, name) {
  if (!cellOn()) return false;
  if (host.dataset.bn === name && host.firstElementChild?.classList.contains("bn")) return true;
  const made = besideNew(name);
  made.root.classList.add("bn-page");
  host.dataset.bn = name;
  host.replaceChildren(made.root);
  return true;
}

function listOnly(host, name) {
  if (!cellOn()) return false;
  if (host.dataset.bn === name && host.firstElementChild) return true;
  const made = besideNew(name, { onlyList: true });
  made.root.classList.add("bn-page");
  host.dataset.bn = name;
  host.replaceChildren(made.root);
  return true;
}

onOfferBeside({ offer, page });

export { listOnly as pagesToOpen, linksOfChat, looksLikeAddress, rowsFor };
