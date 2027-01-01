import { agentTasksOf } from "./agent-tasks.js";
import { backgroundWorkLine } from "./background-work.js";
import { countsOf, shownItems } from "./board-model.js";
import { BOARD, boardOf } from "./board-store.js";
import { cellOn } from "./cell-on.js";
import { foldAway } from "./cell-lift.js";
import { firstWordsOf } from "./cell-opening.js";
import { connectStructured, getStructured } from "./chat-stretches.js";
import { branchOf, changesOf, openPreferred, preferredOpener } from "./chat-details.js";
import { convSolid, svConvActions, svConvLook, svConvSay, svConvWatch } from "./conversation-model.js";
import { render } from "./arrange.js";
import { esc, phrase, solidMounts, st } from "./core.js";
import { deviceSaid, droveSince, openDevice, PHONE_NAMES, seatActsWhereThePersonLooks, showDrivenPage, tabOfSeatDriving } from "./chat-and-panes.js";
import { backToWall, closeTile, goTo, openTile } from "./focus-navigation.js";
import { lucide } from "./lucide.js";
import { openSurface, registerSurface, sidePanelShown, toggleSidePanel, toggleSurface } from "./side-panel.js";
import { structPool } from "./structured-seats.js";
import { subagentRows } from "./subagent-lines.js";
import { onSubagentChange, runLabel, showRunsWith, subagentRun } from "./subagent-runs.js";
import { canStop, cardDetail, modelSays, stateSays as runSays, stopAskedNow, stopRun, subagentsOf } from "./subagent-tab.js";
import { paintWithTiles } from "./tile-extras.js";
import { clockOf, liveFor } from "./timeline-rows.js";
import { workSteps } from "./work-steps.js";

const PLAN = "plan";
const WORK = "work";
const REPAINT_MS = 160;
const STICK_SLACK = 56;
const TICK_MS = 1000;
const SUB = "sub:";

const seatNamed = (name) => (st.data?.sessions || []).find((one) => one.name === name) || null;

const titleOf = (s) => firstWordsOf(s) || s?.title || s?.name || "";

const childrenOf = (name) => (st.data?.sessions || []).filter((one) => one.by === name);

const signOf = (s) => `<i class="rc-dot ${esc(s?.state || "idle")}" aria-hidden="true"></i>`;

const STATE_SAYS = { needs: "needs you", answered: "done", done: "done", working: "working", stalled: "stopped", opening: "opening", idle: "idle" };

const stateSays = (s) => phrase(STATE_SAYS[s?.state] || "idle");

const isLive = (run) => run.state === "running";

const boarded = (name) => (boardOf(name)?.on ? shownItems(boardOf(name)) : []);

const asksThePerson = (name) => countsOf(boarded(name)).hot > 0;

const isHelped = (name) => subagentsOf(name).some(isLive);

function put(node, html) {
  if (node.dataset.h === html) return false;
  node.innerHTML = html;
  node.dataset.h = html;
  return true;
}

function stageOf(name) {
  const plan = agentTasksOf(structPool.get(name));
  if (!plan) return null;
  const at = plan.steps.findIndex((step) => step.state === "in_progress");
  const next = plan.steps.findIndex((step) => step.state === "pending");
  const here = at >= 0 ? at : next;
  return { ...plan, here, over: here < 0, name: here >= 0 ? plan.steps[here].text : "" };
}

function stageHtml(name) {
  const plan = stageOf(name);
  if (!plan) return "";
  const said = plan.over
    ? phrase("All {n} steps done", { n: plan.total })
    : phrase("Step {n} of {total}: {what}", { n: plan.here + 1, total: plan.total, what: plan.name });
  const bar = plan.steps.map((step) => `<i class="${step.state === "completed" ? "a" : step.state === "in_progress" ? "b" : ""}"></i>`).join("");
  return `<button type="button" class="cell-stage" data-cell="plan" title="${esc(phrase("Open the plan"))}"><span class="cell-bar" aria-hidden="true">${bar}</span><span class="cell-stage-t">${esc(said)}</span></button>`;
}

function paintStage(el, s) {
  const sv = el.querySelector(":scope > .well > .sv");
  if (!sv) return;
  let host = sv.querySelector(":scope > .cell-stage-host");
  const html = cellOn() ? stageHtml(s.name) : "";
  if (!host && !html) return;
  if (!host) {
    host = document.createElement("div");
    host.className = "cell-stage-host";
    sv.prepend(host);
  }
  host.hidden = !html;
  put(host, html);
}

function paintHead(el, s) {
  const head = el.querySelector(":scope > .side > .t-head");
  if (!head) return;
  let acts = head.querySelector(":scope > .cell-acts");
  if (!cellOn() || !s.structured) { acts?.remove(); return; }
  if (!acts) {
    acts = document.createElement("span");
    acts.className = "cell-acts";
    head.append(acts);
  }
  const alone = st.open === s.name;
  const beside = sidePanelShown(s.name);
  const paged = !beside && st.pagesToSee.has(s.name);
  const asks = !beside && !paged && asksThePerson(s.name);
  const fresh = paged || asks;
  const e = structPool.get(s.name);
  const running = !beside && !fresh && e ? backgroundWorkLine(e)?.label || "" : "";
  const helped = !beside && !fresh && isHelped(s.name);
  const open = beside ? phrase("Close what is beside") : paged ? phrase("Open the page it is using") : asks ? phrase("Open the board: something waits for you") : [phrase("Open beside"), running].filter(Boolean).join(" · ");
  put(acts, `<button type="button" class="cell-ib${beside ? " on" : fresh ? " fresh" : helped ? " helped" : ""}" data-cell="beside" aria-pressed="${beside}" aria-label="${esc(open)}" title="${esc(open)}">${lucide("panel")}</button>`
    + (alone ? `<button type="button" class="cell-ib" data-cell="wall" aria-label="${esc(phrase("Back to the wall"))}" title="${esc(phrase("Back to the wall"))}">${lucide("minimize")}</button>` : ""));
}

const placeOf = (url) => { try { return new URL(url).host.replace(/^www\./, ""); } catch { return ""; } };

const pageInView = (name) => sidePanelShown(name) && st.webChat === name && seatActsWhereThePersonLooks(name);

function paintLive(el, s) {
  const line = cellOn() ? el.querySelector(".sv-scroll > .tl-working") : null;
  if (!line) return;
  const since = Number(line.querySelector(".tl-tick")?.dataset.t0) || 0;
  const page = droveSince(s.name, since) && !pageInView(s.name) ? placeOf(tabOfSeatDriving(s.name)?.url) : "";
  const phone = !page && s.device?.usedAt >= since && !(sidePanelShown(s.name) && st.deviceChat === s.name) ? PHONE_NAMES[s.device.platform] || deviceSaid(s.device) : "";
  const place = page || phone;
  let live = line.querySelector(":scope > .cell-live");
  if (!place) { live?.remove(); return; }
  if (!live) {
    live = document.createElement("button");
    live.type = "button";
    live.className = "cell-live";
    line.append(live);
  }
  live.dataset.cell = page ? "page" : "phone";
  const say = page ? phrase("Open the page it is using") : phrase("Open the phone it is using");
  live.title = say;
  live.setAttribute("aria-label", `${say}: ${place}`);
  put(live, `<i aria-hidden="true"></i><span>${esc(place)}</span>`);
}

paintWithTiles((el, s) => {
  paintStage(el, s);
  paintLive(el, s);
  paintHead(el, s);
});

function toggleBeside(name) {
  if (sidePanelShown(name)) return toggleSidePanel(name);
  const page = st.pagesToSee.get(name);
  st.pagesToSee.delete(name);
  if (page) return page();
  if (boarded(name).length) return openSurface(name, BOARD);
  return openSurface(name, stageOf(name) && !isHelped(name) ? PLAN : WORK);
}

function cellAct(event) {
  const hit = event.target.closest?.("[data-cell]");
  const line = !hit && cellOn() ? event.target.closest?.("#canvas .sv-scroll > .tl-working") : null;
  if (!hit && !line) return;
  const name = (hit || line).closest(".tile")?.dataset.name;
  if (!name) return;
  event.preventDefault();
  event.stopPropagation();
  const act = hit?.dataset.cell || WORK;
  if (act === "wall") return backToWall();
  if (act === "beside") return toggleBeside(name);
  if (act === "phone") return openDevice(name);
  if (act === "page") { st.pagesToSee.delete(name); return showDrivenPage(name); }
  if (act === PLAN || act === WORK) toggleSurface(act, name);
}

document.addEventListener("click", cellAct, true);

function planHtml(s) {
  const e = structPool.get(s.name);
  const plan = stageOf(s.name);
  const decided = [...(e?.decided || [])].reverse();
  const fronts = childrenOf(s.name);
  const steps = plan
    ? `<div class="cell-steps">${plan.steps.map((step) => {
      const done = step.state === "completed";
      const live = step.state === "in_progress";
      const sign = done ? lucide("check") : `<i class="rc-dot ${live ? "working" : "idle"}" aria-hidden="true"></i>`;
      return `<div class="cell-step${done ? " ok" : live ? " live" : ""}">${sign}<b>${esc(step.text)}</b><span>${esc(done ? phrase("Ready") : live ? phrase("Now") : "")}</span></div>`;
    }).join("")}</div>`
    : "";
  const helpers = fronts.length
    ? `<h5>${esc(phrase("Chats on it"))}</h5>${fronts.map((one) => `<button type="button" class="cell-front" data-go-chat="${esc(one.name)}">${signOf(one)}<b>${esc(titleOf(one))}</b><span>${esc(stateSays(one))}</span></button>`).join("")}`
    : "";
  const settled = decided.length
    ? `<h5>${esc(phrase("Decided"))}</h5>${decided.map((one) => `<div class="cell-fact"><span>${esc(one.question)}</span><b>${esc(one.answer)}</b><time>${esc(clockOf(one.at, phrase))}</time></div>`).join("")}`
    : "";
  const none = steps ? "" : `<p class="sub">${esc(phrase("No plan yet. When the work has steps, they show up here."))}</p>`;
  return `<div class="cell-page"><h1>${esc(titleOf(s))}</h1>${none}${steps}${helpers}${settled}</div>`;
}

function paintPlan(pane, s) {
  if (!pane.dataset.wired) {
    pane.dataset.wired = "1";
    pane.addEventListener("click", (event) => {
      const go = event.target.closest("[data-go-chat]");
      if (go) showWorkOf(pane.closest(".art.sp").dataset.name, go.dataset.goChat);
    });
  }
  put(pane, planHtml(s));
}

const works = new WeakMap();

const picked = new Map();

const ALWAYS = { has: () => true, size: 0 };

function showWorkOf(name, child) {
  picked.set(name, child === name ? "" : child);
  return openSurface(name, WORK);
}

function runPicked(name) {
  const key = picked.get(name) || "";
  return key.startsWith(SUB) ? subagentRun(structPool.get(name), key.slice(SUB.length)) : null;
}

showRunsWith((name, id) => cellOn() && !!subagentRun(structPool.get(name), id) && showWorkOf(name, SUB + id));

function entryOf(s) {
  const held = structPool.get(s.name);
  if (held) return held;
  if (!s.structured) return null;
  const e = getStructured(s);
  if (!e.ws) connectStructured(e);
  return e;
}

function workRows(e, { expanded, users }, whole) {
  const look = svConvLook(e);
  if (!look || !e.conv) return [];
  const blocks = e.conv.blocks.filter((one) => (one.kind !== "node" || one.app) && !one.takenBack && !one.echoed).map(svConvSay);
  return workSteps(blocks, { ...look, unfolded: ALWAYS, expanded, users }, whole);
}

const shut = () => ({ expanded: new Set(), users: new Set(), steps: false });

function workFrame(pane) {
  const held = works.get(pane);
  if (held) return held;
  pane.innerHTML = `<div class="cell-two"><nav class="cell-who"></nav><div class="cell-log"><div class="cell-lines sv"></div><footer class="cell-foot"></footer></div></div>`;
  const made = { pane, who: pane.querySelector(".cell-who"), lines: pane.querySelector(".cell-lines"), foot: pane.querySelector(".cell-foot"), view: null, e: null, on: "", run: null, live: false, open: shut(), stuck: true, seat: "" };
  made.lines.addEventListener("scroll", () => { made.stuck = made.lines.scrollHeight - made.lines.scrollTop - made.lines.clientHeight < STICK_SLACK; }, { passive: true });
  pane.addEventListener("click", (event) => {
    const who = event.target.closest("[data-who]");
    const foot = event.target.closest("[data-foot]");
    const name = pane.closest(".art.sp").dataset.name;
    if (who) { picked.set(name, who.dataset.who === name ? "" : who.dataset.who); render(); }
    else if (foot?.dataset.foot === "stop") { void stopRun(seatNamed(name), made.run?.id).then(() => soon(name)); soon(name); }
    else if (foot?.dataset.foot === "editor") openPreferred(seatNamed(made.seat));
    else if (foot?.dataset.foot === "chat") { closeTile(); goTo(made.seat); if (st.open !== made.seat && seatNamed(made.seat)?.by) openTile(made.seat); }
  });
  works.set(pane, made);
  return made;
}

function signOfRun(run) {
  if (run.state === "done") return lucide("check");
  if (run.state === "failed") return lucide("x", "lost");
  return `<i class="rc-dot ${isLive(run) ? "working" : "idle"}" aria-hidden="true"></i>`;
}

function underRun(run) {
  if (isLive(run)) return cardDetail(run) || phrase("starting");
  if (run.state !== "done") return runSays(run);
  const took = run.t1 && run.t0 ? liveFor(run.t1 - run.t0) : "";
  return [run.type === "general-purpose" ? "" : run.type, took].filter(Boolean).join(" · ") || runSays(run);
}

function whoRows(s, kids, runs, at) {
  const chats = [s, ...kids].map((one) => {
    const says = one.name === s.name ? phrase("This chat") : titleOf(one);
    return { key: one.name, tip: titleOf(one), on: !at.run && one.name === at.seat.name, html: `${signOf(one)}<b>${esc(says)}</b>` };
  });
  const helpers = [...runs.filter(isLive), ...runs.filter((run) => !isLive(run)).reverse()].map((run) => (
    { key: SUB + run.id, tip: `${runLabel(run)} · ${runSays(run)}`, on: run === at.run, html: `${signOfRun(run)}<b>${esc(runLabel(run))}</b><small>${esc(underRun(run))}</small>` }
  ));
  return helpers.length ? [...chats, { key: "subagents", heading: phrase("Subagents") }, ...helpers] : chats;
}

function whoNode(row) {
  const node = document.createElement(row.heading ? "h6" : "button");
  node.dataset.key = row.key;
  if (row.heading) return node;
  node.type = "button";
  node.className = "cell-who-b";
  node.dataset.who = row.key;
  return node;
}

function paintWho(work, s, at) {
  const kids = childrenOf(s.name);
  const runs = subagentsOf(s.name);
  const lone = !kids.length && !runs.length;
  work.who.hidden = lone;
  work.pane.firstElementChild.classList.toggle("lone", lone);
  if (lone) return;
  const had = new Map([...work.who.children].map((node) => [node.dataset.key, node]));
  let chosen = null;
  whoRows(s, kids, runs, at).forEach((row, place) => {
    const node = had.get(row.key) || whoNode(row);
    had.delete(row.key);
    if (work.who.children[place] !== node) work.who.insertBefore(node, work.who.children[place] || null);
    put(node, row.heading ? esc(row.heading) : row.html);
    if (row.heading) return;
    node.title = row.tip;
    if (row.on && !node.classList.contains("on")) chosen = node;
    node.classList.toggle("on", row.on);
    node.setAttribute("aria-pressed", String(row.on));
  });
  for (const node of had.values()) node.remove();
  chosen?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
}

let tick = 0;

function paintRunFoot(work, s, run) {
  const e = structPool.get(s.name);
  const stopping = stopAskedNow(run);
  const stop = canStop(e, run) ? `<button type="button" class="cell-bt" data-foot="stop"${stopping ? " disabled" : ""}>${esc(stopping ? phrase("Stopping…") : phrase("Stop"))}</button>` : "";
  put(work.foot, `<span class="cell-run"></span>${stop}`);
  work.foot.firstElementChild.textContent = [runSays(run), modelSays(run.model)].filter(Boolean).join(" · ");
  if (isLive(run)) tick ||= setTimeout(() => { tick = 0; soon(s.name); }, TICK_MS);
}

function paintFoot(work, s, { seat: at, run }) {
  if (run) return paintRunFoot(work, s, run);
  changesOf(at);
  const branch = branchOf(at) === "HEAD" ? "" : branchOf(at);
  const app = preferredOpener();
  const other = at.name !== s.name ? `<button type="button" class="cell-bt" data-foot="chat">${esc(phrase("Open chat"))}</button>` : "";
  const editor = app ? `<button type="button" class="cell-bt" data-foot="editor">${esc(phrase("Open in {app}", { app: app.name }))}</button>` : "";
  put(work.foot, `${branch ? `${lucide("branch")}<span title="${esc(branch)}">${esc(branch)}</span>` : "<span></span>"}${other}${editor}`);
}

function runEnds(work) {
  const ended = work.live && !isLive(work.run);
  work.live = isLive(work.run);
  if (!ended) return false;
  if (!work.stuck) work.open.steps = true;
  return work.stuck;
}

function showLines(work) {
  const e = work.e;
  if (!e || !work.view) return;
  const toTheTop = !!work.run && runEnds(work);
  const rows = work.run ? subagentRows(e, work.run, work.open) : workRows(e, work.open, work.child);
  work.view.show({ key: `work:${e.name}:${work.on}`, rows });
  work.lines.classList.toggle("empty", !rows.length);
  work.lines.dataset.none = phrase("Nothing yet");
  if (rows.length) requestAnimationFrame(() => work.lines.classList.add("steady"));
  if (toTheTop) Object.assign(work, { stuck: false }).lines.scrollTop = 0;
  if (work.stuck) work.lines.scrollTop = work.lines.scrollHeight;
}

const groupOf = (work, key) => [...work.lines.children].find((one) => one.dataset.group === key) || null;

function toggleLines(work, set, key) {
  const { open } = work;
  work.stuck = false;
  if (set === "unfolded") open.steps = !open.steps;
  else if (!open[set]) return;
  else if (!open[set].has(key)) open[set].add(key);
  else if (set === "expanded") return foldAway(groupOf(work, key), () => { if (open.expanded.delete(key) && work.open === open) showLines(work); });
  else open[set].delete(key);
  showLines(work);
}

function mountLines(work, e) {
  const on = work.run ? work.run.id : "";
  if (work.e === e && work.on === on) return;
  work.view?.dispose();
  work.lines.replaceChildren();
  work.lines.classList.remove("steady");
  work.lines.classList.toggle("talk", !!work.run);
  work.lines.classList.toggle("steps", !work.run);
  work.lines.scrollTop = 0;
  Object.assign(work, { e, on, open: shut(), view: null, live: !!work.run && isLive(work.run), stuck: !work.run || isLive(work.run) });
  if (!e || !convSolid) return;
  work.view = convSolid.mountConversation(work.lines, { ...svConvActions(e), toggle: (set, key) => toggleLines(work, set, key) });
}

function placeIn(s) {
  const run = runPicked(s.name);
  return { run, seat: (!run && childrenOf(s.name).find((one) => one.name === picked.get(s.name))) || s };
}

function paintWork(pane, s) {
  const work = workFrame(pane);
  const at = placeIn(s);
  Object.assign(work, { seat: at.seat.name, child: at.seat.name !== s.name, run: at.run });
  paintWho(work, s, at);
  paintFoot(work, s, at);
  mountLines(work, entryOf(at.seat));
  showLines(work);
}

function repaintWork(pane, s, names) {
  const work = works.get(pane);
  if (!work) return;
  if (names.includes(s.name)) {
    const at = placeIn(s);
    if (at.run !== work.run) return paintWork(pane, s);
    paintWho(work, s, at);
    if (work.run) paintFoot(work, s, at);
  }
  if (names.includes(work.seat)) showLines(work);
}

const due = new Set();

let timer = 0;

function repaintDue() {
  timer = 0;
  const names = [...due];
  due.clear();
  for (const tile of document.querySelectorAll("#canvas > .tile[data-name]")) {
    const s = seatNamed(tile.dataset.name);
    if (!s || !names.includes(s.name)) continue;
    paintStage(tile, s);
    paintHead(tile, s);
  }
  for (const pane of document.querySelectorAll('.art.sp:not([hidden]) .sp-pane:not([hidden])')) {
    const kind = pane.dataset.surface;
    const s = seatNamed(pane.closest(".art.sp").dataset.name);
    if (!s) continue;
    if (kind === PLAN && names.includes(s.name)) paintPlan(pane, s);
    if (kind === WORK) repaintWork(pane, s, names);
  }
}

function soon(name) {
  if (!cellOn()) return;
  due.add(name);
  timer ||= setTimeout(repaintDue, REPAINT_MS);
}

solidMounts.push(() => svConvWatch((e) => soon(e.name)));

onSubagentChange((e) => soon(e.name));

document.addEventListener("hive:agent-tasks", (event) => soon(event.detail));

const isChat = (s) => !!s?.structured && !s.anon;

registerSurface({ id: PLAN, label: "Plan", icon: "listChecks", order: 1, launcher: false, pinned: cellOn, ready: isChat, paint: paintPlan });

registerSurface({ id: WORK, label: "Work", icon: "listTree", order: 2, launcher: false, pinned: cellOn, ready: isChat, paint: paintWork });

export { showWorkOf, stageOf, toggleBeside };
