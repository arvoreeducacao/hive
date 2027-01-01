import { cellOn } from "./cell-on.js";
import { $, esc, phrase } from "./core.js";
import { lucide } from "./lucide.js";

const NAV = [
  { pane: "look", icon: "palette", say: "Appearance", holds: ["performance"] },
  { pane: "conversation", icon: "message", say: "Conversation" },
  { pane: "screen", icon: "listTree", say: "Chats and list", holds: ["threads"] },
  { pane: "notices", icon: "bell", say: "Notices" },
  { pane: "keyboard", icon: "keyboard", say: "Keyboard" },
  { pane: "dictation", icon: "mic", say: "Voice" },
  { place: "providers", icon: "key", say: "Accounts" },
  { pane: "slack", brand: "slack", say: "Slack" },
  { pane: "machines", icon: "laptop", say: "This computer", holds: ["devices"] },
  { place: "portaria", icon: "smartphone", say: "Devices and people" },
  { place: "extensions", icon: "plug", say: "Extensions" },
  { place: "worktrees", icon: "worktree", say: "Worktrees" },
  { pane: "labs", icon: "flask", say: "Experimental" }
];

const HOMES = Object.fromEntries(NAV.flatMap((one) => (one.holds || []).map((held) => [held, one.pane])));

const SETTINGS_PLACES = NAV.filter((one) => one.place).map((one) => one.place);

const paneHome = (pane) => (cellOn() && HOMES[pane]) || pane;

const panesAt = (home) => [home, ...(cellOn() ? NAV.find((one) => one.pane === home)?.holds || [] : [])];

const paneSays = (pane) => phrase(NAV.find((one) => one.pane === paneHome(pane))?.say || "");

const brandMark = (name) => `<svg class="lu" aria-hidden="true"><use href="#i-${name}"/></svg>`;

const cellNavHtml = () => NAV.map((one) => `<button type="button" ${one.place ? `data-cell-place="${one.place}"` : `data-pane="${one.pane}"`}>${one.brand ? brandMark(one.brand) : lucide(one.icon)}<span>${esc(phrase(one.say))}</span></button>`).join("");

let moved = [];

function rehouseGroups() {
  for (const [group, mark] of moved) mark.replaceWith(group);
  moved = [];
  if (!cellOn()) return;
  const body = $("pref-body");
  for (const group of body.querySelectorAll("[data-cell-home], [data-cell-after]")) {
    const mark = document.createComment("");
    group.replaceWith(mark);
    if (group.dataset.cellAfter) $(group.dataset.cellAfter).after(group);
    else body.querySelector(`.pref-pane[data-pane="${group.dataset.cellHome}"]`).append(group);
    moved.push([group, mark]);
  }
}

function sayOptions() {
  for (const option of $("pref-body").querySelectorAll("option")) {
    const said = option.textContent.trim();
    if (cellOn() && said && !option.value.startsWith(said)) option.label = said[0].toUpperCase() + said.slice(1);
    else option.removeAttribute("label");
  }
}

function openRouting(open) {
  const fold = $("router-fold");
  if (!fold) return;
  fold.setAttribute("aria-expanded", String(open));
  $("pref-body").classList.toggle("routing-open", open);
}

function reachSetting(el) {
  if (el?.closest?.(".rt-group")) openRouting(true);
}

const shownHere = (el) => !cellOn() || !el.closest("[data-classic]");

$("router-fold")?.addEventListener("click", (ev) => openRouting(ev.currentTarget.getAttribute("aria-expanded") !== "true"));

$("t-tour")?.addEventListener("click", () => $("t-setup").click());

export { SETTINGS_PLACES, cellNavHtml, openRouting, paneHome, panesAt, paneSays, reachSetting, rehouseGroups, sayOptions, shownHere };
