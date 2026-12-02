import { registerChatControl } from "./chat-bar.js";
import { projectOfSession } from "./composer-models.js";
import { esc, LABEL, phrase, raycastOn, st } from "./core.js";
import { putAttr, putData, putHidden, putText, putTitle } from "./dom-writes.js";
import { goTo } from "./focus-navigation.js";
import { lucide } from "./lucide.js";
import { structPool } from "./structured-seats.js";
import { onSubagentChange, subagentRuns } from "./subagent-runs.js";
import { canStop, openSubagent, stopAskedNow, stopRun } from "./subagent-tab.js";
import { paintWithTiles } from "./tile-extras.js";

const POP_WIDTH = 440;
const POP_EDGE = 8;
const POP_GAP = 6;
const POP_MIN_HEIGHT = 160;
const RUN_SAYS = { running: "running", done: "finished", failed: "failed", stopped: "stopped" };
const FORK_ICON = '<svg class="lu" aria-hidden="true"><use href="#i-fork"/></svg>';
const TARGETS = ["data-kin-go", "data-kin-sub", "data-kin-stop"];
const HEAD_TRIGGER = ".t-head > .t-kin";
const BAR_TRIGGER = ".chat-ctl > .cb-kin";

let pop = null;
const due = new Set();

const sessionsNow = () => st.data?.sessions || [];

const indexes = new WeakMap();

function addTo(map, key, one) {
  const list = map.get(key);
  if (list) list.push(one);
  else map.set(key, [one]);
}

function sessionIndex() {
  const list = sessionsNow();
  let index = indexes.get(list);
  if (index) return index;
  index = { byName: new Map(), forksOf: new Map(), openedBy: new Map() };
  for (const one of list) {
    index.byName.set(one.name, one);
    if (one.forkOf) addTo(index.forksOf, one.forkOf, one);
    if (one.by) addTo(index.openedBy, one.by, one);
  }
  indexes.set(list, index);
  return index;
}

const seatNamed = (name) => sessionIndex().byName.get(name) || null;

const runningFirst = (a, b) => Number(b.running) - Number(a.running);

function chatRow(s, kind, here) {
  const project = projectOfSession(s);
  return { kind, name: s.name, title: s.title || s.name, state: s.state || "", project: project === here ? "" : project, running: s.state === "working" };
}

function subagentRow(e, run) {
  const type = run.type === "general-purpose" ? "" : run.type;
  const stop = canStop(e, run) ? (stopAskedNow(run) ? "stopping" : "can") : "";
  return { kind: "subagent", id: run.id, title: type && run.title ? `${type} · ${run.title}` : run.title || type || phrase("subagent"), state: run.state, running: run.state === "running", stop, t0: run.t0 || 0 };
}

function chatRelationships(name) {
  const s = seatNamed(name);
  const here = projectOfSession(s);
  const other = (key) => (key && key !== name ? seatNamed(key) : null);
  const opener = other(s?.by);
  const source = other(s?.forkOf);
  const parent = [opener && chatRow(opener, "opener", here), source && source !== opener && chatRow(source, "source", here)].filter(Boolean);
  const { forksOf, openedBy } = sessionIndex();
  const forks = (forksOf.get(name) || []).filter((one) => one.name !== name).map((one) => chatRow(one, "fork", here)).sort(runningFirst);
  const delegated = (openedBy.get(name) || []).filter((one) => one.name !== name).map((one) => chatRow(one, "delegated", here)).sort(runningFirst);
  const e = structPool.get(name) || null;
  const subagents = subagentRuns(e).map((run) => subagentRow(e, run)).sort((a, b) => runningFirst(a, b) || b.t0 - a.t0);
  const sections = [
    { key: "parent", head: phrase("parent"), rows: parent },
    { key: "forks", head: phrase("forks"), rows: forks },
    { key: "subagents", head: phrase("subagents"), rows: subagents },
    { key: "delegated", head: phrase("delegated tasks"), rows: delegated }
  ].filter((one) => one.rows.length);
  const rows = sections.flatMap((one) => one.rows);
  return { sections, total: rows.length, running: rows.filter((one) => one.running).length };
}

const triggerSays = (kin) => (kin.running ? `${phrase("relationships")} · ${phrase("{n} running", { n: kin.running })}` : phrase("relationships"));

function subagentHtml(row) {
  const stop = row.stop
    ? `<button type="button" class="kin-stop" data-kin-stop="${esc(row.id)}" aria-label="${esc(phrase("Stop the subagent {name}", { name: row.title }))}"${row.stop === "stopping" ? " disabled" : ""}>${esc(row.stop === "stopping" ? phrase("Stopping…") : phrase("Stop"))}</button>`
    : "";
  return `<div class="kin-line" data-state="${esc(row.state)}"><button type="button" class="kin-row" data-kin-sub="${esc(row.id)}" title="${esc(row.title)}">${lucide("bot")}<span class="kin-name">${esc(row.title)}</span><span class="kin-meta"><span class="kin-state">${esc(phrase(RUN_SAYS[row.state] || row.state))}</span></span></button>${stop}</div>`;
}

function chatHint(row) {
  if (row.kind === "opener") return phrase("{who} opened this chat — click to go back to it", { who: row.title });
  if (row.kind === "source") return phrase("Forked from {chat}", { chat: row.title });
  return row.title;
}

function chatHtml(row) {
  const icon = row.kind === "fork" || row.kind === "source" ? FORK_ICON : lucide("message");
  const where = row.project ? `<span class="kin-where">${esc(row.project)}</span>` : "";
  const meta = `<span class="kin-meta">${where}<span class="kin-state">${esc(phrase(LABEL[row.state] || row.state))}</span></span>`;
  return `<div class="kin-line" data-state="${esc(row.state)}"><button type="button" class="kin-row" data-kin-go="${esc(row.name)}" title="${esc(chatHint(row))}">${icon}<span class="kin-name">${esc(row.title)}</span>${meta}</button></div>`;
}

const sectionHtml = (section) => `<section class="kin-sec" aria-labelledby="kin-h-${section.key}"><h3 class="kin-h" id="kin-h-${section.key}">${esc(section.head)}</h3>${section.rows.map((row) => (row.kind === "subagent" ? subagentHtml(row) : chatHtml(row))).join("")}</section>`;

const popHtml = (kin) => `<h2 class="kin-title" id="kin-title">${esc(phrase("Relationships of this chat"))}</h2>${kin.sections.map(sectionHtml).join("")}`;

function targetOf(el) {
  const attr = TARGETS.find((one) => el?.hasAttribute?.(one));
  return attr ? { attr, value: el.getAttribute(attr) } : null;
}

const findTarget = (box, target) => box.querySelector(`[${target.attr}="${CSS.escape(target.value)}"]`);

function place() {
  const at = pop.trigger.getBoundingClientRect();
  const room = window.innerWidth;
  const width = Math.min(POP_WIDTH, room - 2 * POP_EDGE);
  const floor = Math.max(POP_EDGE, pop.trigger.closest(".tile")?.getBoundingClientRect().left ?? POP_EDGE);
  const left = Math.max(POP_EDGE, Math.min(Math.max(floor, at.right - width), room - width - POP_EDGE));
  pop.box.style.width = `${Math.round(width)}px`;
  pop.box.style.left = `${Math.round(left)}px`;
  pop.box.style.top = `${Math.round(at.bottom + POP_GAP)}px`;
  pop.box.style.maxHeight = `${Math.round(Math.max(POP_MIN_HEIGHT, window.innerHeight - at.bottom - POP_GAP - POP_EDGE))}px`;
}

function anchorNow() {
  if (!pop) return null;
  if (pop.trigger.isConnected) return pop.trigger;
  const again = document.querySelector(`.tile[data-name="${CSS.escape(pop.name)}"] ${pop.kind}`);
  if (!again) return null;
  pop.trigger = again;
  again.setAttribute("aria-expanded", "true");
  return again;
}

function paintPop() {
  if (!pop) return;
  const anchor = anchorNow();
  if (!anchor || anchor.hidden) return closeRelationships(false);
  const kin = chatRelationships(pop.name);
  if (!kin.total) return closeRelationships(false);
  const html = popHtml(kin);
  if (pop.box.dataset.h !== html) {
    const box = pop.box;
    const held = box.contains(document.activeElement) ? targetOf(document.activeElement) : null;
    box.innerHTML = html;
    box.dataset.h = html;
    if (held) {
      const same = findTarget(box, held);
      const back = same && !same.disabled ? same : held.attr === "data-kin-stop" ? findTarget(box, { attr: "data-kin-sub", value: held.value }) : null;
      (back || box.querySelector(".kin-row"))?.focus({ preventScroll: true });
    }
  }
  place();
}

function openRelationships(name, trigger) {
  const box = document.createElement("div");
  box.className = "kin-pop";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-labelledby", "kin-title");
  box.addEventListener("click", onPopClick);
  box.addEventListener("focusout", (ev) => {
    const next = ev.relatedTarget;
    if (pop?.box === box && next && !box.contains(next) && !pop.trigger.contains(next)) closeRelationships(false);
  });
  document.body.append(box);
  pop = { name, box, trigger, kind: trigger.matches(BAR_TRIGGER) ? BAR_TRIGGER : HEAD_TRIGGER };
  trigger.setAttribute("aria-expanded", "true");
  paintPop();
  box.querySelector(".kin-row")?.focus({ preventScroll: true });
}

function closeRelationships(refocus = true) {
  if (!pop) return;
  const trigger = anchorNow() || pop.trigger;
  pop.box.remove();
  pop = null;
  trigger.setAttribute("aria-expanded", "false");
  if (refocus && trigger.isConnected && !trigger.hidden) trigger.focus({ preventScroll: true });
}

function toggleRelationships(name, trigger) {
  if (pop?.name === name) return closeRelationships(true);
  if (pop) closeRelationships(false);
  openRelationships(name, trigger);
}

async function stopFromPop(name, id) {
  const asked = stopRun({ name }, id);
  paintPop();
  await asked;
  paintPop();
}

function onPopClick(ev) {
  const hit = ev.target.closest?.(TARGETS.map((one) => `[${one}]`).join(", "));
  if (!hit || hit.disabled || !pop) return;
  ev.preventDefault();
  ev.stopPropagation();
  const name = pop.name;
  if (hit.dataset.kinStop) return void stopFromPop(name, hit.dataset.kinStop);
  closeRelationships(false);
  if (hit.dataset.kinSub) return void openSubagent(name, hit.dataset.kinSub, { wide: ev.metaKey || ev.ctrlKey });
  goTo(hit.dataset.kinGo);
}

function stepFocus(ev) {
  const tabbing = ev.key === "Tab";
  const stops = [...pop.box.querySelectorAll(tabbing ? "button:not(:disabled)" : ".kin-row")];
  if (!stops.length) return false;
  const here = tabbing ? document.activeElement : document.activeElement?.closest?.(".kin-line")?.querySelector(".kin-row");
  const at = stops.indexOf(here);
  const go = (n) => stops[(n + stops.length) % stops.length].focus({ preventScroll: true });
  if (ev.key === "Home") go(0);
  else if (ev.key === "End") go(stops.length - 1);
  else if (ev.key === "ArrowUp" || (tabbing && ev.shiftKey)) go(at < 0 ? stops.length - 1 : at - 1);
  else if (ev.key === "ArrowDown" || tabbing) go(at + 1);
  else return false;
  return true;
}

const plainKey = (ev) => !ev.metaKey && !ev.ctrlKey && !ev.altKey && !ev.shiftKey;

function onKey(ev) {
  if (ev.isComposing) return;
  const trigger = ev.target?.closest?.(`${HEAD_TRIGGER}, ${BAR_TRIGGER}`);
  if (trigger && (ev.key === "Enter" || ev.key === " ") && plainKey(ev)) {
    ev.preventDefault();
    ev.stopPropagation();
    const name = trigger.closest(".chat-ctl")?.dataset.name || trigger.closest(".tile")?.dataset.name;
    if (name) toggleRelationships(name, trigger);
    return;
  }
  if (!pop) return;
  if (ev.key === "Escape") {
    ev.preventDefault();
    ev.stopImmediatePropagation();
    closeRelationships(true);
    return;
  }
  if (!pop.box.contains(document.activeElement)) return;
  ev.stopPropagation();
  if (!ev.metaKey && !ev.ctrlKey && !ev.altKey && stepFocus(ev)) ev.preventDefault();
}

function barTriggerHtml(name) {
  const s = seatNamed(name);
  const kin = raycastOn() && s && !s.anon ? chatRelationships(name) : null;
  if (!kin?.total) return "";
  const says = triggerSays(kin);
  return `<button type="button" class="cb-kin" data-act="chat-relationships" aria-haspopup="dialog" aria-expanded="${pop?.name === name ? "true" : "false"}" aria-label="${esc(says)}" title="${esc(phrase("Relationships of this chat"))}" data-running="${kin.running ? "1" : ""}">${FORK_ICON}<span class="tx">${esc(says)}</span><svg class="cb-kin-chev" aria-hidden="true"><use href="#i-chev"/></svg></button>`;
}

registerChatControl({
  id: "relationships",
  order: 5,
  html: barTriggerHtml,
  act: (act, name, hit) => {
    if (act !== "chat-relationships") return false;
    toggleRelationships(name, hit);
    return true;
  }
});

function paintBarTrigger(el, kin) {
  const button = el.querySelector(BAR_TRIGGER);
  if (!button || !kin?.total) return;
  const says = triggerSays(kin);
  putText(button.querySelector(".tx"), says);
  putAttr(button, "aria-label", says);
  putData(button, "running", kin.running ? "1" : "");
}

function paintRelationshipsOfChat(el, s) {
  const button = el.querySelector(HEAD_TRIGGER);
  if (!button) return;
  const kin = raycastOn() && !s.anon ? chatRelationships(s.name) : null;
  paintBarTrigger(el, kin);
  putHidden(button, !kin?.total);
  if (!kin?.total) {
    if (pop?.name === s.name) closeRelationships(false);
    return;
  }
  if (!button.dataset.wired) {
    button.dataset.wired = "1";
    button.addEventListener("click", (ev) => {
      ev.stopPropagation();
      toggleRelationships(el.dataset.name, button);
    });
  }
  const says = triggerSays(kin);
  putText(button.querySelector(".tx"), says);
  putText(button.querySelector("b"), kin.running ? String(kin.running) : "");
  putAttr(button, "aria-label", says);
  putTitle(button, phrase("Relationships of this chat"));
  putData(button, "running", kin.running ? "1" : "");
  putAttr(button, "aria-expanded", pop?.name === s.name && pop.trigger === button ? "true" : "false");
  if (pop?.name === s.name) paintPop();
}

function repaintSoon(name) {
  if (due.has(name)) return;
  due.add(name);
  requestAnimationFrame(() => {
    due.delete(name);
    const s = seatNamed(name);
    const el = s && document.querySelector(`.tile[data-name="${CSS.escape(name)}"]`);
    if (el) paintRelationshipsOfChat(el, s);
    else if (pop?.name === name) paintPop();
  });
}

paintWithTiles(paintRelationshipsOfChat);

onSubagentChange((e) => {
  if (e?.name) repaintSoon(e.name);
});

if (typeof window !== "undefined") {
  window.addEventListener("keydown", onKey, true);
  document.addEventListener("pointerdown", (ev) => {
    if (!pop || pop.box.contains(ev.target) || pop.trigger.contains(ev.target)) return;
    closeRelationships(false);
  }, true);
  window.addEventListener("resize", () => { if (pop) place(); });
}

export { chatRelationships, closeRelationships, paintRelationshipsOfChat, toggleRelationships };
