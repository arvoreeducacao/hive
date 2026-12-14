import { svCmd } from "./chat-stretches.js";
import { svConvShow } from "./conversation-model.js";
import { esc, phrase, renderMarkdown } from "./core.js";
import { lucide } from "./lucide.js";
import { openShotFrom } from "./picture-preview.js";
import { kindedTabOn, openKindedTab, registerTabKind, sidePanelMaxed, toggleMax } from "./side-panel.js";
import { structPool } from "./structured-seats.js";
import { onSubagentChange, runLabel, subagentRun, subagentRuns } from "./subagent-runs.js";
import { liveFor } from "./timeline-rows.js";
import { oneLine } from "./tool-face.js";

const KIND = "subagent";
const PREFIX = "sub:";
const STICK_SLACK = 48;
const TICK_MS = 1000;
const STOP_PATIENCE = 15000;

const painted = new Map();
const nodesOf = new WeakMap();
let ticker = 0;

const chatOf = (s) => (s ? structPool.get(s.name) || null : null);

const runOf = (s, key) => subagentRun(chatOf(s), key);

const kindSays = (run) => (run.type === "general-purpose" ? phrase("subagent") : run.type);

function stateSays(run, now = Date.now()) {
  if (run.state === "running") return phrase("working for {d}", { d: liveFor(now - run.t0) });
  const took = run.t1 && run.t0 ? liveFor(run.t1 - run.t0) : "";
  const said = run.state === "failed" ? phrase("failed") : run.state === "stopped" ? phrase("stopped") : phrase("finished");
  return took ? `${said} · ${took}` : said;
}

const metaSays = (run) => [phrase("runs on its own"), stateSays(run), modelSays(run.model)].filter(Boolean).join(" · ");

const modelSays = (model) => String(model || "").replace(/^claude-/, "").replace(/-(\d+)-(\d+)(?:-\d{8})?$/, " $1.$2");

function tabFace(key, s) {
  const run = runOf(s, key);
  const live = run?.state === "running";
  return {
    label: run ? runLabel(run) : phrase("Subagent"),
    title: run ? `${kindSays(run)} · ${runLabel(run)}` : phrase("Subagent"),
    face: `<span class="sp-ti sa-ti${live ? " live" : ""}">${lucide(live ? "working" : "bot")}</span>`
  };
}

function frame(pane) {
  if (pane.querySelector(":scope > .sa")) return pane.querySelector(":scope > .sa");
  pane.innerHTML = `<div class="sa"><div class="sa-head"><span class="sa-ico">${lucide("bot")}</span><div class="sa-who"><span class="sa-type"></span><span class="sa-meta"></span></div><span class="sa-acts"></span></div>`
    + `<div class="sa-scroll"><figure class="sa-view" hidden><button type="button" class="sa-view-pic" data-act="sa-view"><img alt="" decoding="async"></button><figcaption></figcaption></figure><div class="sa-ask md"></div><div class="sa-log"></div><div class="sa-now" hidden></div><div class="sa-end md" hidden></div><p class="sa-empty" hidden></p></div>`
    + `<div class="sa-foot">${lucide("lock")}<span></span></div></div>`;
  const root = pane.querySelector(".sa");
  root.querySelector(".sa-scroll").addEventListener("scroll", (event) => {
    const box = event.currentTarget;
    root.dataset.stuck = box.scrollHeight - box.scrollTop - box.clientHeight < STICK_SLACK ? "1" : "";
  }, { passive: true });
  root.dataset.stuck = "1";
  return root;
}

function entryNode(entry) {
  if (entry.kind === "text") {
    const node = document.createElement("div");
    node.className = "sa-say md";
    node.innerHTML = renderMarkdown(entry.text);
    return node;
  }
  const node = document.createElement("div");
  node.className = "sa-tool";
  node.dataset.kind = entry.face;
  node.title = entry.title;
  node.innerHTML = `<svg class="sa-glyph" aria-hidden="true"><use href="#${esc(entry.glyph)}"/></svg><span class="sa-tname"></span><span class="sa-targ"></span><span class="sa-tstat"></span>`;
  node.querySelector(".sa-tname").textContent = entry.label;
  node.querySelector(".sa-targ").textContent = entry.arg;
  return node;
}

function paintToolState(node, entry) {
  if (node.dataset.state === entry.state) return;
  node.dataset.state = entry.state;
  const stat = node.querySelector(".sa-tstat");
  stat.innerHTML = entry.state === "running" ? '<i class="tspin"></i>' : entry.state === "bad" ? lucide("x") : entry.state === "cut" ? "" : lucide("check");
  stat.setAttribute("aria-label", entry.state === "running" ? phrase("running") : entry.state === "bad" ? phrase("failed") : entry.state === "cut" ? phrase("stopped") : phrase("done"));
}

function paintLog(log, run) {
  const known = nodesOf.get(log);
  const fresh = !known || known.run !== run || known.first !== run.entries[0];
  const nodes = fresh ? [] : known.nodes;
  if (fresh) log.replaceChildren();
  for (let at = 0; at < run.entries.length; at++) {
    const entry = run.entries[at];
    if (!nodes[at]) {
      nodes[at] = entryNode(entry);
      log.append(nodes[at]);
    }
    if (entry.kind === "tool") paintToolState(nodes[at], entry);
  }
  nodesOf.set(log, { run, first: run.entries[0], nodes });
}

function canStop(e, run) {
  return run.state === "running" && run.background && !!run.task && !e.turnOpen && !e.mirror;
}

const stopAskedNow = (run) => !!run.stopAsked && Date.now() - run.stopAsked < STOP_PATIENCE;

function placeButton() {
  return sidePanelMaxed()
    ? `<button type="button" class="sa-btn" data-act="sa-place">${lucide("arrowUpLeft")}<span>${esc(phrase("Open parent"))}</span></button>`
    : `<button type="button" class="sa-btn" data-act="sa-place">${lucide("maximize")}<span>${esc(phrase("Open in the center"))}</span></button>`;
}

function paintActs(acts, e, run) {
  const stopping = stopAskedNow(run);
  const stop = canStop(e, run)
    ? `<button type="button" class="sa-btn sa-stop" data-act="sa-stop" data-run="${esc(run.id)}"${stopping ? " disabled" : ""}>${lucide(stopping ? "working" : "stop")}<span>${esc(stopping ? phrase("Stopping…") : phrase("Stop"))}</span></button>`
    : "";
  const html = stop + placeButton();
  if (acts.dataset.h !== html) {
    acts.innerHTML = html;
    acts.dataset.h = html;
  }
}

function paintView(figure, e, run) {
  const view = viewOf(e, run);
  figure.hidden = !view;
  if (!view) return;
  const img = figure.querySelector("img");
  if (img.dataset.src !== view.src) {
    img.dataset.src = view.src;
    img.src = view.src;
    figure.classList.remove("fresh");
    void figure.offsetWidth;
    figure.classList.add("fresh");
  }
  img.alt = view.alt;
  figure.querySelector(".sa-view-pic").setAttribute("aria-label", phrase("See {what} big", { what: view.alt }));
  figure.querySelector("figcaption").textContent = view.caption;
}

function paintMissing(root) {
  root.dataset.state = "missing";
  root.querySelector(".sa-type").textContent = phrase("Subagent");
  root.querySelector(".sa-meta").textContent = "";
  root.querySelector(".sa-ask").hidden = true;
  root.querySelector(".sa-view").hidden = true;
  root.querySelector(".sa-log").replaceChildren();
  nodesOf.delete(root.querySelector(".sa-log"));
  root.querySelector(".sa-now").hidden = true;
  root.querySelector(".sa-end").hidden = true;
  const acts = root.querySelector(".sa-acts");
  acts.innerHTML = placeButton();
  acts.dataset.h = acts.innerHTML;
  root.querySelector(".sa-foot").hidden = true;
  const empty = root.querySelector(".sa-empty");
  empty.hidden = false;
  empty.textContent = phrase("This subagent is not in the part of the conversation loaded here. Scroll up in the chat to load earlier turns.");
}

function paint(pane, s, key) {
  const root = frame(pane);
  const e = chatOf(s);
  const run = subagentRun(e, key);
  painted.set(s.name, { pane, s, key });
  if (!run) return paintMissing(root);
  const box = root.querySelector(".sa-scroll");
  const stuck = root.dataset.stuck === "1";
  root.dataset.state = run.state;
  root.querySelector(".sa-empty").hidden = true;
  root.querySelector(".sa-type").textContent = kindSays(run);
  root.querySelector(".sa-meta").textContent = metaSays(run);
  const ask = root.querySelector(".sa-ask");
  ask.hidden = !run.prompt;
  if (ask.dataset.for !== run.id) {
    ask.innerHTML = renderMarkdown(run.prompt);
    ask.dataset.for = run.id;
  }
  paintView(root.querySelector(".sa-view"), e, run);
  paintLog(root.querySelector(".sa-log"), run);
  const now = root.querySelector(".sa-now");
  now.hidden = run.state !== "running";
  if (!now.hidden) now.innerHTML = `<i class="tspin"></i><span>${esc(phrase("Working…"))}</span>`;
  const end = root.querySelector(".sa-end");
  const lastSaid = run.entries.findLast((one) => one.kind === "text")?.text || "";
  const ending = run.state !== "running" && run.result && run.result.trim() !== lastSaid.trim() ? run.result : "";
  end.hidden = !ending;
  if (end.dataset.h !== ending) {
    end.innerHTML = ending ? renderMarkdown(ending) : "";
    end.dataset.h = ending;
  }
  paintActs(root.querySelector(".sa-acts"), e, run);
  const foot = root.querySelector(".sa-foot");
  foot.hidden = false;
  foot.querySelector("span").textContent = phrase("Read only. The agent opened this subagent, so talk to it through this chat.");
  if (stuck) box.scrollTop = box.scrollHeight;
  armTicker();
}

function armTicker() {
  if (ticker) return;
  ticker = setInterval(() => {
    let live = false;
    for (const [name, one] of painted) {
      if (!one.pane.isConnected) { painted.delete(name); continue; }
      if (one.pane.hidden || !kindedTabOn(name, KIND, one.key)) continue;
      const run = runOf(one.s, one.key);
      if (run?.state !== "running") continue;
      live = true;
      const meta = one.pane.querySelector(".sa-meta");
      if (meta) meta.textContent = metaSays(run);
    }
    if (!live) {
      clearInterval(ticker);
      ticker = 0;
    }
  }, TICK_MS);
}

const plainWords = (text) => oneLine(String(text || "").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\*\*|__|~~|[`*]/g, "").replace(/^#+\s*|[>|]+/gm, " ")).slice(0, 240);

const SCREEN_VERBS = { editing: "Editing {screen}", reading: "Reading {screen}", checking: "Checking {screen}" };

const productSays = (product) => (product ? product.charAt(0).toUpperCase() + product.slice(1) : "");

function screenSays(screen, view) {
  const same = view?.screen?.id === screen.id;
  const label = same && screen.label === screen.id ? view.screen.label : screen.label;
  const where = [productSays(screen.product), label].filter(Boolean).join(" › ");
  const version = same && view.version ? ` · v${view.version}` : "";
  return phrase(SCREEN_VERBS[screen.verb] || SCREEN_VERBS.editing, { screen: where }) + version;
}

function cardDetail(run) {
  if (run.state !== "running") return plainWords(run.result || run.entries.findLast((one) => one.kind === "text")?.text || "");
  const last = run.entries.at(-1);
  if (!last) return "";
  if (last.kind === "tool" && last.screen) return screenSays(last.screen, run.view);
  return last.kind === "text" ? plainWords(last.text) : oneLine(`${last.label} ${last.arg}`).slice(0, 240);
}

const imageSrc = (e, path) => `/api/image?path=${encodeURIComponent(path)}&where=${e.where === "cloud" ? "cloud" : "local"}&name=${encodeURIComponent(e.name || "")}`;

function viewOf(e, run) {
  if (!run.view?.path) return null;
  const view = run.view;
  return {
    src: imageSrc(e, view.path),
    path: view.path,
    alt: view.screen ? screenSays({ ...view.screen, verb: "checking" }, null) : phrase("The last picture this subagent saw"),
    caption: view.screen ? [productSays(view.screen.product), view.screen.label].filter(Boolean).join(" › ") + (view.version ? ` · v${view.version}` : "") : view.tool
  };
}

function syncCard(e, run) {
  const card = e?.tools?.get(run.id);
  if (!card?.subagent) return;
  const view = viewOf(e, run);
  const next = { id: run.id, title: runLabel(run), state: run.state, detail: cardDetail(run), t0: run.t0, t1: run.t1, shot: view?.src || "" };
  const was = card.subagent;
  if (was.title === next.title && was.state === next.state && was.detail === next.detail && was.t0 === next.t0 && was.t1 === next.t1 && was.shot === next.shot) return;
  card.subagent = next;
  if (e.convView) svConvShow(e);
}

const due = new Set();

onSubagentChange((e, run) => {
  syncCard(e, run);
  for (const [name, one] of painted) {
    if (one.key !== run.id || chatOf(one.s) !== e || !one.pane.isConnected || !kindedTabOn(name, KIND, one.key)) continue;
    if (due.has(name)) continue;
    due.add(name);
    requestAnimationFrame(() => {
      due.delete(name);
      const now = painted.get(name);
      if (now?.pane.isConnected && kindedTabOn(name, KIND, now.key)) {
        paint(now.pane, now.s, now.key);
        const tab = document.querySelector(`.art.sp[data-name="${CSS.escape(name)}"] .sp-tab[data-tab="${CSS.escape(PREFIX + now.key)}"] .sp-ti`);
        if (tab) tab.outerHTML = tabFace(now.key, now.s).face;
      }
    });
  }
});

async function stopRun(s, key) {
  const e = chatOf(s);
  const run = subagentRun(e, key);
  if (!run || !canStop(e, run)) return;
  if (stopAskedNow(run)) return;
  run.stopAsked = Date.now();
  const one = painted.get(s.name);
  if (one) paint(one.pane, one.s, one.key);
  const reply = await svCmd(e, { type: "stop_task", task_ids: [run.task] });
  if (reply?.ok) return;
  run.stopAsked = 0;
  const now = painted.get(s.name);
  if (now) paint(now.pane, now.s, now.key);
}

function acts(act, hit, s, key) {
  if (act === "sa-place") return toggleMax(s.name);
  if (act === "sa-view") {
    const e = chatOf(s);
    const path = subagentRun(e, key)?.view?.path;
    if (path) openShotFrom(hit, path, e.where, e.name);
    return true;
  }
  if (act !== "sa-stop") return false;
  void stopRun(s, key);
  return true;
}

registerTabKind({ kind: KIND, prefix: PREFIX, tab: tabFace, paint, acts });

function openSubagent(name, id, { wide = false } = {}) {
  if (!openKindedTab(name, KIND, String(id || ""))) return false;
  if (wide !== sidePanelMaxed()) requestAnimationFrame(() => toggleMax(name));
  return true;
}

document.addEventListener("hive:open-subagent", (event) => {
  const { name, id, wide } = event.detail || {};
  if (name && id) openSubagent(name, id, { wide: !!wide });
});

const subagentsOf = (name) => subagentRuns(structPool.get(name));

export { canStop, openSubagent, stopAskedNow, stopRun, subagentsOf };
