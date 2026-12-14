import { render } from "./arrange.js";
import { activeItems, blockWithRoom, openBlock, saveBlocks, soloSeat } from "./blocks.js";
import { AGENT_NAMES, artifactTabOf, draftCarriesEffort, openBrowser, openSeatPicker, paintPills, paintWebOfChat, refreshCatalog, seatAgent, shelfLinkOf, weaveHandles, webOfSeat } from "./chat-and-panes.js";
import { SV_FLOOR, drawInk, listInkMarks, loadingChips, shapeComposer, svRoom, svTypePath } from "./chat-stretches.js";
import { COMPOSER_MIN, IS_MAC, esc, isImageName, phrase, st, svgIcon, composerShaped } from "./core.js";
import { BEHIND_KEY, NO_PROJECT, baseItems, baseOf, branchPlaceOf, closePlaceMenu, isBehindKey, openPlaceMenu, paintPlace, placeMarkup, projectItems, projectNamed, projectOfSeat, projectsKnown, pullBranches, pullProjects, repaintPlaceMenu } from "./draft-place.js";
import { closeTile, focusSeat, goTo, pull, releaseKeyboard } from "./focus-navigation.js";
import { closeFolderMenuIn, folderSaid, openFolderMenu } from "./host-folders.js";
import { hud } from "./hud.js";
import { sendIntent } from "./composer-modes.js";
import { jobName, justCreated } from "./leader-key.js";
import { providerReady, pullAccounts, readyAgents } from "./providers.js";
import { imageTray, outboundImageMarks } from "./pinned-images.js";
import { structPool } from "./structured-seats.js";
import { wireTalkButton } from "./stt.js";
import { clipMarkup, wireClip } from "./composer-bar.js";
import { COMPOSER_ASK } from "./composer-actions.js";
import { editingKeys } from "./composer-editing.js";
import { followTooLong, refuseTooLong } from "./composer-length.js";
import { blockedSend, wireAttachments } from "./composer-attachments.js";
import { composerClipboardAdapter, pasteFragment, wireChipClipboard } from "./chip-clipboard.js";
import { suggestMarkup, suggestMenu } from "./suggest-menu.js";
import { projectOfSession } from "./composer-models.js";
import { focusedSeat } from "./mirror.js";
import { newChatSelection, projectPinOf, rememberedOptions } from "./model-memory.js";

const drafts = new Map();

let draftSeq = 0;

const DRAFT_KEPT = "hive.draft";

const DRAFT_KINDS = ["structured", "terminal"];

const DRAFT_WHERES = ["local", "cloud"];

const DRAFT_ANONYMOUS = "anonymous";

const draftIsAnonymous = (d) => d.where === DRAFT_ANONYMOUS;

const draftWhere = (d) => (d.where === "cloud" ? "cloud" : "local");

const draftKey = (id) => `draft:${id}`;

function keptChoices() {
  try { return JSON.parse(localStorage.getItem(DRAFT_KEPT) || "{}") || {}; } catch { return {}; }
}

function keepChoices(d) {
  try {
    const kept = keptChoices();
    const where = draftIsAnonymous(d) ? kept.where || "local" : d.where;
    const project = draftIsAnonymous(d) || d.where === "cloud" ? kept.project || "" : d.project || "";
    const host = d.where === "cloud" ? d.host || "" : kept.host || "";
    localStorage.setItem(DRAFT_KEPT, JSON.stringify({ ...kept, where, kind: d.kind, project, host }));
  } catch {}
}

const recentProject = () => (typeof keptChoices().project === "string" ? keptChoices().project : NO_PROJECT);

const draftPlaced = (d) => !draftIsAnonymous(d) && d.where !== "cloud";

function placeOfDraft(d) {
  if (!draftPlaced(d) || !d.project) return {};
  if (d.tree) return { project: d.project, tree: d.tree };
  if (!d.worktree) return { project: d.project };
  return { project: d.project, ...(d.base ? { base: d.base } : {}), worktree: true };
}

function draftChoices(kept) {
  return {
    agent: AGENT_NAMES[kept?.agent] && providerReady(kept.agent) ? kept.agent : (readyAgents()[0] || "claude"),
    model: typeof kept?.model === "string" ? kept.model : "",
    where: DRAFT_WHERES.includes(kept?.where) ? kept.where : "local",
    kind: DRAFT_KINDS.includes(kept?.kind) ? kept.kind : "structured"
  };
}

const cloudHostsKnown = () => (Array.isArray(st.data?.hosts) ? st.data.hosts : []);

const cloudHasServer = () => st.data?.hasServer === true;

const HOST_PHASES_DONE = ["up", "down", "idle"];

const hostStepSaid = (step) => ({
  "looking at the host": phrase("looking at the host"),
  "copying the server to the host": phrase("copying the server to the host"),
  "installing the server on the host": phrase("installing the server on the host"),
  "opening the tunnel": phrase("opening the tunnel")
}[step] || step);

function settleDraftHost(d) {
  if (!st.data) return;
  const hosts = cloudHostsKnown();
  if (d.host && hosts.some((one) => one.id === d.host)) return;
  d.host = cloudHasServer() || !hosts.length ? "" : hosts[0].id;
}

function folderOfDraft(d) {
  if (d.where !== "cloud" || !d.host) return "";
  const picked = d.folders?.[d.host];
  return typeof picked === "string" ? picked : cloudHostsKnown().find((one) => one.id === d.host)?.folder || "";
}

function paintHostFolder(d, picked) {
  const host = d.e.host;
  const row = host.querySelector(".sv-folder");
  row.hidden = !picked;
  host.querySelector(".sv-cloud-repo").hidden = !!picked || draftAddsHost(d);
  if (!picked || d.sending) closeFolderMenuIn(host);
  if (!picked) return;
  const pick = row.querySelector(".sv-folder-pick");
  const at = folderOfDraft(d);
  pick.querySelector(".v").textContent = at ? folderSaid(at, d.homes?.[picked.id] || picked.home || "") : picked.hub ? phrase("the hub on this host") : phrase("home folder");
  pick.classList.toggle("none", !at);
  pick.disabled = picked.phase !== "up" || !!d.sending;
  pick.title = picked.phase === "up" ? phrase("the folder on the host where the chat opens — click to change") : phrase("the folder can be picked once the host is connected");
}

async function pickDraftFolder(d, id, path, home) {
  d.folders = { ...(d.folders || {}), [id]: path };
  if (home) d.homes = { ...(d.homes || {}), [id]: home };
  paintDraftHost(d);
  const said = await askTheHosts("/api/hosts/folder", { id, folder: path });
  if (said?.ok && st.data) st.data.hosts = said.hosts;
  paintDraftHost(d);
}

const draftAddsHost = (d) => !!d.addingHost || (!!st.data && !cloudHasServer() && !cloudHostsKnown().length);

const draftLacksHost = (d) => d.where === "cloud" && !d.host && !!st.data && !cloudHasServer();

const ADD_HOST = "+add";

const hostPhaseOf = (one) => (HOST_PHASES_DONE.includes(one.phase) ? one.phase : "busy");

const hostStateSaid = (one) => ({ up: phrase("connected"), down: phrase("not answering"), idle: "" }[one.phase] ?? phrase("connecting"));

const hostTitleOf = (one) => (one.rex ? phrase("{host}, a host you set up in Rex", { host: one.label }) : one.id);

function hostItems(d) {
  const adding = draftAddsHost(d);
  const server = cloudHasServer() ? [{ value: "", label: st.data?.pod?.name || phrase("server"), icon: "i-cloud", note: phrase("server"), on: !adding && !d.host }] : [];
  const hosts = cloudHostsKnown().map((one) => ({ value: one.id, label: one.label, dot: hostPhaseOf(one), tag: one.rex ? "Rex" : "", note: hostStateSaid(one), on: !adding && d.host === one.id }));
  const listed = [...server, ...hosts];
  return [...listed, ...(listed.length ? [{ sep: true }] : []), { value: ADD_HOST, label: phrase("add an ssh host"), icon: "i-plus", note: "", on: adding }];
}

function paintHostPick(d) {
  const pick = d.e.host.querySelector(".sv-host-pick");
  const adding = draftAddsHost(d);
  const one = adding ? null : cloudHostsKnown().find((host) => host.id === d.host);
  const lead = adding ? svgIcon("i-plus") : one ? `<i class="sv-host-dot" data-phase="${esc(hostPhaseOf(one))}"></i>` : svgIcon("i-cloud");
  const label = adding ? phrase("ssh host") : one ? one.label : st.data?.pod?.name || phrase("server");
  const markup = `${lead}|${label}|${one?.rex ? 1 : 0}`;
  if (pick.dataset.h !== markup) {
    pick.dataset.h = markup;
    pick.querySelector(".ic").innerHTML = lead;
    pick.querySelector(".v").textContent = label;
    pick.querySelector(".sv-host-via").hidden = !one?.rex;
  }
  pick.title = adding ? phrase("add a machine you reach over ssh") : one ? hostTitleOf(one) : phrase("the server");
  pick.disabled = !!d.sending;
}

function pickDraftHost(d, value) {
  d.hostError = "";
  if (value === ADD_HOST) {
    d.addingHost = true;
    paintDraftHost(d);
    d.e.host.querySelector(".sv-host-target")?.focus();
    return;
  }
  d.addingHost = false;
  d.host = value;
  const picked = cloudHostsKnown().find((one) => one.id === d.host);
  paintDraftHost(d);
  if (picked && picked.phase !== "up") connectDraftHost(d, picked.id);
  focusDraftComposer(d);
}

function hostSaidHtml(d) {
  if (draftAddsHost(d)) {
    if (d.hostError) return `<span class="bad">${esc(d.hostError)}</span>`;
    return esc(phrase("an address your ssh already opens without a password — user@host or user@host:port"));
  }
  const one = cloudHostsKnown().find((host) => host.id === d.host);
  if (!one) return "";
  const forget = !one.seed && !one.seats && one.kept !== false ? ` <button type="button" data-host-forget>${phrase("forget this host")}</button>` : "";
  if (d.hostError) return `<span class="bad">${esc(d.hostError)}</span>${forget}`;
  if (one.phase === "up") return `${esc(phrase("{host} is connected", { host: one.label }))}${forget}`;
  if (one.phase === "down") return `<span class="bad">${esc(one.error || phrase("{host} is not connected yet", { host: one.label }))}</span> <button type="button" data-host-retry>${phrase("try again")}</button>${forget}`;
  if (one.phase === "idle") return `${esc(phrase("{host} is not connected yet", { host: one.label }))} <button type="button" data-host-retry>${phrase("connect")}</button>${forget}`;
  return `${esc(one.label)} · ${esc(hostStepSaid(one.phase))}…`;
}

function paintCloudHosts(d) {
  const host = d.e.host;
  host.querySelector(".sv-host-pick").disabled = !!d.sending;
  if (d.where !== "cloud") return void closeFolderMenuIn(host);
  settleDraftHost(d);
  const adding = draftAddsHost(d);
  const paint = (el, markup) => {
    if (el.dataset.h === markup) return;
    el.dataset.h = markup;
    el.innerHTML = markup;
  };
  paintHostPick(d);
  const picked = adding ? null : cloudHostsKnown().find((one) => one.id === d.host);
  if (picked?.phase === "idle" && d.hostDialled !== picked.id) {
    d.hostDialled = picked.id;
    connectDraftHost(d, picked.id);
  }
  host.querySelector(".sv-host-new").hidden = !adding;
  host.querySelector(".sv-host-connect").disabled = !!d.hostBusy || !String(d.hostTarget || "").trim();
  host.querySelector(".sv-host-connect").textContent = d.hostBusy ? phrase("connecting") : phrase("connect");
  const said = hostSaidHtml(d);
  const line = host.querySelector(".sv-host-said");
  line.hidden = !said;
  paint(line, said);
  paintHostFolder(d, picked || null);
}

async function askTheHosts(path, payload) {
  return fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) })
    .then((x) => x.json()).catch((wrong) => ({ error: wrong.message }));
}

async function connectDraftHost(d, target) {
  if (d.hostBusy) return;
  d.hostBusy = true;
  d.hostError = "";
  paintDraftHost(d);
  const said = await askTheHosts("/api/hosts", { target });
  d.hostBusy = false;
  if (!said?.ok) {
    d.hostError = said?.error || phrase("the host was not added");
    paintDraftHost(d);
    return;
  }
  if (st.data) st.data.hosts = said.hosts;
  d.host = said.id;
  d.addingHost = false;
  d.hostTarget = "";
  const typed = d.e.host.querySelector(".sv-host-target");
  if (typed) typed.value = "";
  paintDraftHost(d);
}

async function forgetDraftHost(d) {
  const said = await askTheHosts("/api/hosts/forget", { id: d.host });
  if (!said?.ok) {
    d.hostError = said?.error || "";
    paintDraftHost(d);
    return;
  }
  if (st.data) st.data.hosts = said.hosts;
  d.host = "";
  d.hostError = "";
  paintDraftHost(d);
}

function wireCloudHosts(host, d) {
  const typed = host.querySelector(".sv-host-target");
  const hostPick = host.querySelector(".sv-host-pick");
  hostPick.addEventListener("click", (ev) => {
    ev.stopPropagation();
    if (hostPick.classList.contains("open")) return closePlaceMenu({ refocus: true });
    if (hostPick.disabled) return;
    openPlaceMenu(hostPick, { kind: "host", items: () => hostItems(d), refocus: () => focusDraftComposer(d), onPick: (value) => pickDraftHost(d, value) });
  });
  host.querySelector(".sv-host-said").addEventListener("click", (ev) => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    ev.stopPropagation();
    if (btn.hasAttribute("data-host-forget")) forgetDraftHost(d);
    else if (d.host) connectDraftHost(d, d.host);
  });
  const folderPick = host.querySelector(".sv-folder-pick");
  folderPick.addEventListener("click", (ev) => {
    ev.stopPropagation();
    if (folderPick.classList.contains("open")) return closeFolderMenuIn(host, { refocus: true });
    const id = d.host;
    if (!id || folderPick.disabled) return;
    openFolderMenu(folderPick, {
      host: id,
      start: folderOfDraft(d),
      refocus: () => focusDraftComposer(d),
      onPick: (path, home) => { pickDraftFolder(d, id, path, home); focusDraftComposer(d); }
    });
  });
  typed.addEventListener("input", () => { d.hostTarget = typed.value; d.hostError = ""; paintDraftHost(d); });
  typed.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    if (typed.value.trim()) connectDraftHost(d, typed.value.trim());
  });
  host.querySelector(".sv-host-connect").addEventListener("click", (ev) => {
    ev.stopPropagation();
    if (typed.value.trim()) connectDraftHost(d, typed.value.trim());
  });
}

function draftLogin(e) {
  return e.accountPicked ? e.account || "default" : "";
}

function spawnPayloadOf(d, prompt, images = []) {
  const cloud = d.where === "cloud";
  const anon = draftIsAnonymous(d);
  return {
    name: "",
    prompt,
    images,
    where: anon ? "local" : d.where,
    ...(anon ? { anon: true } : {}),
    model: d.e.model || "",
    ...(draftCarriesEffort(d.e.agent, d.kind) && d.e.effort ? { effort: d.e.effort } : {}),
    ...(d.e.fast === true && (anon || (d.e.agent === "claude" && d.kind === "structured")) ? { fast: true } : {}),
    agent: anon ? "claude" : d.e.agent,
    structured: anon || d.kind === "structured",
    account: cloud ? "" : draftLogin(d.e),
    repo: cloud && !d.host ? String(d.repo || "").trim() : "",
    branch: cloud && !d.host ? String(d.branch || "").trim() : "",
    ...(cloud ? { host: d.host || "" } : {}),
    ...(folderOfDraft(d) ? { folder: folderOfDraft(d) } : {}),
    ...placeOfDraft(d)
  };
}

function hexPoints(cx, cy, r) {
  const corners = [];
  for (let k = 0; k < 6; k++) {
    const a = Math.PI / 2 + (k * Math.PI) / 3;
    corners.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return corners.join(" ");
}

function hiveMark() {
  const radius = 9.4;
  const gap = 1.8;
  const spacing = radius * Math.sqrt(3) + gap;
  const cells = [{ x: 32, y: 32, lit: true }];
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    cells.push({ x: 32 + spacing * Math.cos(a), y: 32 + spacing * Math.sin(a), lit: false });
  }
  return `<svg class="hive-mark" viewBox="0 0 64 64" aria-hidden="true">${
    cells.map((c) => `<polygon points="${hexPoints(c.x, c.y, radius)}" class="${c.lit ? "lit" : "cell"}"/>`).join("")
  }</svg>`;
}

const DRAFT_PICKER_COMMAND = /^\/(model|effort|account)$/;

const pickerCommandOf = (text) => DRAFT_PICKER_COMMAND.exec(String(text || "").trim())?.[1] || "";

function draftHost(d) {
  const host = document.createElement("div");
  host.className = "sv sv-draft";
  host.innerHTML = `
    <div class="sv-scroll">
      <div class="sv-empty">
        ${hiveMark()}
        ${placeMarkup()}
        <b class="sv-draft-title" hidden>${phrase("New chat")}</b>
        <b>${phrase("a chat with nothing in it yet")}</b>
        <p>${phrase("where it runs and how it opens are here; the provider and the model are in the pills below. The seat opens on the first send.")}</p>
        <div class="sv-choices" data-tag="${phrase("Setup")}">
          <div class="sv-seg" data-pick="where" data-caption="${phrase("Where it runs")}" role="radiogroup" aria-label="${phrase("where the chat runs")}">
            <button type="button" data-v="local" data-short="${phrase("Local")}" role="radio">${svgIcon("i-local")}<span>${phrase("local · your machine")}</span></button>
            <button type="button" data-v="cloud" data-short="${phrase("Remote")}" role="radio">${svgIcon("i-cloud")}<span>${phrase("remote · server")}</span></button>
            <button type="button" data-v="anonymous" data-short="${phrase("Anonymous")}" role="radio" class="anon" title="${phrase("a chat that leaves nothing behind")}">${svgIcon("i-anon")}<span>${phrase("anonymous")}</span></button>
          </div>
          <div class="sv-seg" data-pick="kind" data-caption="${phrase("How it opens")}" role="radiogroup" aria-label="${phrase("what kind of seat it opens")}">
            <button type="button" data-v="structured" data-short="${phrase("Chat")}" role="radio" title="${phrase("markdown, cards, instant commands, questions as buttons")}">${svgIcon("i-answered")}<span>${phrase("native chat")}</span></button>
            <button type="button" data-v="terminal" data-short="${phrase("Terminal")}" role="radio" title="${phrase("the terminal exactly as you know it")}">${svgIcon("i-term")}<span>${phrase("the TUI")}</span></button>
          </div>
        </div>
        <div class="sv-cloud" hidden>
          <div class="sv-cloud-row sv-host-line">
            <button type="button" class="sv-place-pick sv-host-pick" aria-haspopup="listbox" aria-expanded="false" aria-label="${phrase("which machine runs the chat")}"><span class="ic"></span><span class="v"></span><span class="sv-host-via" hidden>Rex</span>${svgIcon("i-chev")}</button>
          </div>
          <div class="sv-cloud-row sv-host-new" hidden>
            <input class="sv-host-target" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="user@host" aria-label="${phrase("ssh address of the host")}" />
            <button type="button" class="sv-host-connect">${phrase("connect")}</button>
          </div>
          <p class="sv-host-said" hidden></p>
          <div class="sv-cloud-row sv-folder" hidden>
            <button type="button" class="sv-folder-pick" disabled aria-haspopup="listbox" aria-expanded="false" aria-label="${phrase("folder on the host")}">${svgIcon("i-folder")}<span class="v"></span>${svgIcon("i-chev")}</button>
          </div>
          <div class="sv-cloud-row sv-cloud-repo">
          <input class="sv-repo" autocomplete="off" spellcheck="false" placeholder="${phrase("repo")}" aria-label="${phrase("repo")}" title="${phrase("the repo the remote seat clones")}" />
          <input class="sv-branch" autocomplete="off" spellcheck="false" placeholder="${phrase("branch")}" aria-label="${phrase("branch")}" title="${phrase("the branch it starts from")}" />
          </div>
        </div>
        <p class="sv-anon-said" hidden><b>${phrase("Runs on this computer and leaves nothing behind.")}</b> ${phrase("No hub rules, skills or memories. The other chats, the phone and the summaries never see it, and closing it erases it.")}</p>
        <p class="sv-empty-said" hidden></p>
      </div>
      <div class="sv-sent" hidden></div>
    </div>
    ${suggestMarkup()}
    <form class="sv-composer">
      <div class="sv-activity"><span class="pulse"></span><span class="verb"></span><span class="clock"></span></div>
      <div class="sv-attach"></div>
      <div class="sv-well"><div class="sv-ink" aria-hidden="true"></div><textarea rows="1" spellcheck="false" placeholder="${phrase(COMPOSER_ASK)}"></textarea></div>
      <div class="sv-foot">
        ${clipMarkup()}
        <span class="sv-pick">
          <button type="button" class="sv-pill sv-pill-model"></button>
          <button type="button" class="sv-pill sv-pill-effort"></button>
          <button type="button" class="sv-pill sv-pill-account"></button>
        </span>
        <span class="sv-btns">
          <button type="button" class="sv-talk" hidden aria-pressed="false" aria-label="${phrase("talk instead of typing")}"><svg viewBox="0 0 16 16" aria-hidden="true"><use href="#i-mic"/></svg></button>
          <button type="button" class="sv-behind" title="${phrase("start it in the background ({key})", { key: BEHIND_KEY })}" aria-label="${phrase("start it in the background")}">${svgIcon("i-send")}</button>
          <button type="submit" class="sv-send" title="${phrase("open the chat (enter)")}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 12.6V3.8M4.4 7.2 8 3.6l3.6 3.6" stroke="currentColor" stroke-width="1.9" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        </span>
      </div>
    </form>`;
  if (composerShaped()) shapeComposer(host, true);
  wireClip(host);
  const textarea = host.querySelector("textarea");
  const autosize = () => {
    textarea.style.height = "auto";
    const room = svRoom(host, textarea);
    textarea.style.minHeight = room < COMPOSER_MIN ? `${Math.max(SV_FLOOR, room)}px` : "";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 220, room)}px`;
  };
  new ResizeObserver(() => { if (textarea.value) autosize(); }).observe(host);
  const paintReady = () => {
    const ready = draftHasContent(d, textarea);
    host.querySelector(".sv-composer").classList.toggle("ready", ready);
    host.querySelector(".sv-send").disabled = !!d.sending || !ready;
  };
  const ink = host.querySelector(".sv-ink");
  const paintInk = () => drawInk(host.querySelector(".sv-composer"), ink, textarea, listInkMarks(textarea.value));
  d.e.tray = imageTray(host.querySelector(".sv-attach"), textarea, () => ({ where: "local", name: "" }));
  wireAttachments(d.e, {
    host,
    textarea,
    target: (kind) => ({ name: "", where: kind === "image" ? "local" : draftWhere(d) }),
    busy: () => (d.sending ? phrase("The composer is busy; try again once it is ready.") : "")
  });
  const clipboard = composerClipboardAdapter(d.e, { where: () => draftWhere(d), seat: () => "" });
  wireChipClipboard(textarea, clipboard);
  textarea.addEventListener("paste", (pev) => {
    if (d.e.plainPaste) return void (d.e.plainPaste = false);
    if ([...(pev.clipboardData?.items || [])].some((one) => one.kind === "file")) return;
    pasteFragment(textarea, pev, clipboard);
  });
  const menu = suggestMenu({
    textarea,
    suggest: host.querySelector(".sv-suggest"),
    mine: () => d.key,
    commands: () => draftCommands(d),
    files: {
      searching: () => phrase("searching the hub…"),
      none: () => phrase("nothing with that name in the hub"),
      find: (q) => hubFiles(d.where, q)
    },
    grow: autosize
  });
  host.querySelector(".sv-composer").addEventListener("submit", (ev) => { ev.preventDefault(); sendDraft(d, textarea.value); });
  host.querySelector(".sv-behind").addEventListener("click", () => sendDraft(d, textarea.value, true));
  textarea.addEventListener("keydown", (kev) => {
    kev.stopPropagation();
    if (kev.key === "v" && (IS_MAC ? kev.metaKey : kev.ctrlKey) && kev.shiftKey && !kev.altKey) d.e.plainPaste = true;
    if (menu.key(kev)) return;
    if (isBehindKey(kev)) { kev.preventDefault(); menu.close(); return void sendDraft(d, textarea.value, true); }
    if (editingKeys(kev, textarea)) return;
    const intent = sendIntent(kev, { text: textarea.value, running: true });
    if (intent) { kev.preventDefault(); menu.close(); return void sendDraft(d, textarea.value); }
    if (kev.key === "Escape") {
      kev.preventDefault();
      if (!textarea.value.trim()) return void discardDraft(d);
      textarea.blur();
    }
  });
  textarea.addEventListener("input", () => { autosize(); d.e.tray.sync(); d.e.files.sync(); menu.compute(); paintReady(); paintInk(); followTooLong(host, () => textarea.value); });
  textarea.addEventListener("scroll", () => { ink.scrollTop = textarea.scrollTop; });
  textarea.addEventListener("blur", () => setTimeout(menu.close, 150));
  wireCloudHosts(host, d);
  for (const seg of host.querySelectorAll(".sv-seg[data-pick]")) {
    seg.addEventListener("click", (ev) => {
      const btn = ev.target.closest("button[data-v]");
      if (!btn) return;
      ev.stopPropagation();
      if (btn.disabled) return;
      d[seg.dataset.pick] = btn.dataset.v;
      if (draftIsAnonymous(d)) d.kind = "structured";
      d.e.where = draftIsAnonymous(d) ? "local" : d.where;
      paintDraftHost(d);
      textarea.focus();
    });
  }
  host.querySelector(".sv-repo").addEventListener("input", (ev) => { d.repo = ev.target.value; paintDraftHost(d); });
  host.querySelector(".sv-branch").addEventListener("input", (ev) => { d.branch = ev.target.value; paintDraftHost(d); });
  for (const input of host.querySelectorAll(".sv-cloud input")) input.addEventListener("keydown", (kev) => kev.stopPropagation());
  for (const pick of host.querySelectorAll(".sv-place-pick[data-place]")) {
    pick.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (pick.classList.contains("open")) return closePlaceMenu({ refocus: true });
      openPlaceMenuOf(d, pick.dataset.place);
    });
  }
  host.querySelector(".sv-pill-model").addEventListener("click", () => openSeatPicker(d.e, "model"));
  host.querySelector(".sv-pill-effort").addEventListener("click", () => openSeatPicker(d.e, "effort"));
  host.querySelector(".sv-pill-account").addEventListener("click", () => openSeatPicker(d.e, "account"));
  host.addEventListener("click", (ev) => {
    ev.stopPropagation();
    if (focusSeat(d.key)) render();
  });
  return host;
}

function draftCommands(d) {
  const twin = [...structPool.values()].find((one) => !one.mirror && !one.draft && seatAgent(one) === d.e.agent && one.slash?.length);
  return {
    list: twin?.slash || [],
    info: twin?.slashInfo || {},
    none: phrase("the commands come from a chat of the same kind that is already open — none is open right now")
  };
}

function carriedProject() {
  try {
    return projectOfSession(focusedSeat());
  } catch {
    return "";
  }
}

function startingPick(project, kept = keptChoices()) {
  const ready = (agent) => !!AGENT_NAMES[agent] && providerReady(agent);
  const pick = newChatSelection({ kept, pin: projectPinOf(project), ready, fallback: readyAgents()[0] || "claude" });
  const traits = pick.from === "project" ? pick : rememberedOptions(pick.agent, pick.model) || {};
  return { agent: pick.agent, model: pick.model, effort: typeof traits.effort === "string" ? traits.effort : "", fast: traits.fast === true };
}

function draftWears(d, pick) {
  const moved = d.e.agent !== pick.agent;
  d.e.agent = pick.agent;
  d.e.model = pick.model || "";
  d.e.effort = pick.effort || "";
  d.e.effortFrom = d.e.effort ? "session" : "";
  d.e.fast = pick.fast === true;
  if (moved) {
    d.e.catalog = null;
    d.e.catalogError = "";
    d.e.catalogPull = null;
    d.e.catalogTries = 0;
  }
  paintDraftHost(d);
  return refreshCatalog(d.e);
}

function draftTakesLink(d, { agent = "", model = "", project = "" } = {}) {
  if (project) {
    d.e.project = project;
    if (!d.repo) d.repo = project;
  }
  if (agent) return draftWears(d, { agent, model, effort: "", fast: false });
  if (project) return draftWears(d, startingPick(project));
  return refreshCatalog(d.e);
}

async function hubFiles(where, q) {
  if (where === DRAFT_ANONYMOUS) return { files: [], error: "" };
  const r = await fetch(`/api/index?where=${where}&q=${encodeURIComponent(q)}&limit=20`).then((x) => x.json()).catch(() => null);
  return { files: (r?.files || []).map((row) => `${row.repo}/${row.path}`), error: r?.error || "" };
}

const BEHIND_WORDS = 26;

const focusedDraftOrSeatKey = () => st.open || activeItems()[st.focus]?.key || "";

function projectInFocus() {
  const key = focusedDraftOrSeatKey();
  if (key.startsWith("draft:")) return drafts.get(key.slice(6))?.project || NO_PROJECT;
  return projectOfSeat((st.data?.sessions || []).find((one) => one.name === key));
}

function placeDraft(d, { repo = NO_PROJECT, branch = "", tree = "", main = false, worktree = false } = {}) {
  d.project = String(repo || "");
  d.tree = d.project && tree ? String(tree) : "";
  d.treeBranch = d.tree ? String(branch || "") : "";
  d.treeMain = !!d.tree && !!main;
  d.base = d.project && !d.tree ? String(branch || "") : "";
  d.worktree = !!d.project && !d.tree && !!worktree;
  if (d.project && !d.tree) pullBranches(d.project).then(() => repaintDraft(d));
  repaintDraft(d);
}

function repaintDraft(d) {
  if (!drafts.has(d.id)) return;
  const held = d.e.host.contains(document.activeElement) ? document.activeElement : null;
  paintDraftHost(d);
  render({ animate: false });
  if (held?.isConnected && !held.disabled && document.activeElement !== held) held.focus({ preventScroll: true });
}

function focusDraftComposer(d) {
  const textarea = d.e.host.querySelector("textarea");
  if (!textarea || textarea.disabled) return;
  textarea.focus();
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
}

function openPlaceMenuOf(d, kind) {
  if (d.sending) return;
  const anchor = d.e.host.querySelector(`.sv-place-pick[data-place="${kind}"]`);
  if (!anchor || anchor.hidden || anchor.disabled) return;
  const refocus = () => focusDraftComposer(d);
  if (kind === "mode") {
    closePlaceMenu();
    placeDraft(d, { repo: d.project, branch: d.base, worktree: !d.worktree });
    return void refocus();
  }
  if (kind === "project") {
    const recent = recentProject();
    openPlaceMenu(anchor, {
      kind,
      items: () => projectItems(d, recent),
      loading: !projectsKnown(),
      refocus,
      onPick: (project) => { placeDraft(d, { repo: project }); refocus(); }
    });
    if (!projectsKnown()) pullProjects().then(() => repaintPlaceMenu("project", { loading: false }));
    return;
  }
  openPlaceMenu(anchor, {
    kind,
    items: () => baseItems(d),
    loading: true,
    refocus,
    onPick: (base) => { d.base = base; repaintDraft(d); refocus(); }
  });
  pullBranches(d.project).then(() => repaintPlaceMenu("base", { loading: false }));
}

function openDraftIn({ repo = NO_PROJECT, branch = "", tree = "", main = false, worktree = false, seed = "" } = {}) {
  const d = openDraft(seed);
  placeDraft(d, { repo, branch, tree, main, worktree });
  pullProjects().then(() => {
    if (d.project && !d.tree && projectsKnown() && !projectNamed(d.project)) placeDraft(d, { repo: NO_PROJECT });
    else repaintDraft(d);
  });
  return d;
}

function askNewChat({ here = false } = {}) {
  if (here) return openDraftIn({ repo: projectInFocus() });
  return openDraftIn();
}

function openDraftOnBranchOf(seat) {
  const place = branchPlaceOf(seat);
  return place ? openDraftIn(place) : null;
}

let arrived = false;

const ARRIVAL_TRIES = 20;

const ARRIVAL_WAIT = 1500;

function nothingInFocus() {
  const welcome = document.getElementById("welcome");
  return !soloSeat && !st.open && !st.mirrorDev && !activeItems().length && !(welcome && !welcome.hidden);
}

function arriveOnADraft(tries = 0) {
  if (arrived) return;
  if (!st.seatsKnown) {
    if (tries < ARRIVAL_TRIES) setTimeout(() => arriveOnADraft(tries + 1), ARRIVAL_WAIT);
    return;
  }
  arrived = true;
  render({ animate: false });
  if (nothingInFocus()) openDraftIn();
}

function newDraft() {
  const id = `d${++draftSeq}`;
  const kept = keptChoices();
  const chosen = draftChoices(kept);
  const project = carriedProject();
  const pick = startingPick(project);
  const d = {
    id,
    key: draftKey(id),
    kind: chosen.kind,
    where: chosen.where,
    host: typeof kept.host === "string" ? kept.host : "",
    addingHost: false,
    hostTarget: "",
    hostError: "",
    hostBusy: false,
    hostDialled: "",
    repo: "",
    branch: "",
    project: NO_PROJECT,
    base: "",
    worktree: false,
    tree: "",
    treeBranch: "",
    treeMain: false,
    at: Date.now(),
    sending: false,
    error: "",
    e: null
  };
  d.e = {
    name: d.key,
    draft: true,
    where: chosen.where,
    agent: pick.agent,
    model: pick.model,
    effort: pick.effort,
    effortFrom: pick.effort ? "session" : "",
    fast: pick.fast,
    project,
    account: "",
    accountPicked: false,
    host: null,
    catalog: null,
    catalogError: "",
    catalogPull: null,
    catalogTries: 0,
    catalogWait: null,
    menu: null,
    turnOpen: false,
    mirror: null,
    tray: null,
    talkOff: null
  };
  d.e.host = draftHost(d);
  d.e.talkOff = wireTalkButton(d.e.host.querySelector(".sv-talk"), () => d.e.host.querySelector(".sv-composer textarea"));
  drafts.set(id, d);
  refreshCatalog(d.e);
  return d;
}

function openDraft(seed = "") {
  releaseKeyboard();
  const idle = activeItems().find((it) => it.kind === "draft" && !it.sending);
  const d = idle ? drafts.get(idle.id) : newDraft();
  if (st.open && st.open !== d.key) closeTile();
  if (!idle) {
    const b = blockWithRoom() || openBlock();
    b.keys.push(d.key);
    st.block = st.blocks.indexOf(b);
    saveBlocks();
  }
  render();
  focusSeat(d.key);
  render();
  if (!st.accountsAsked) pullAccounts();
  const textarea = d.e.host.querySelector("textarea");
  if (seed) {
    textarea.value = seed;
    textarea.dispatchEvent(new Event("input"));
  }
  textarea.focus();
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  return d;
}

function discardDraft(d) {
  closePlaceMenu();
  const b = st.blocks.find((x) => x.keys.includes(d.key));
  if (b) b.keys.splice(b.keys.indexOf(d.key), 1);
  try { d.e.talkOff?.(); } catch {}
  drafts.delete(d.id);
  if (st.open === d.key) st.open = null;
  saveBlocks();
  render();
}

const draftHasContent = (d, textarea) => !!textarea.value.trim() || !!d.e.tray?.count() || !!d.e.files?.count();

async function sendDraft(d, text, behind = false) {
  const picker = pickerCommandOf(text);
  if (picker) {
    const textarea = d.e.host.querySelector("textarea");
    textarea.value = "";
    textarea.dispatchEvent(new Event("input"));
    return void openSeatPicker(d.e, picker);
  }
  const anon = draftIsAnonymous(d);
  const art = anon ? null : artifactTabOf(d.key);
  const seeded = art && !String(text || "").includes(`hive://shelf/${art.slug}`)
    ? `${shelfLinkOf(art.slug, art.tab)}\n${text}`
    : text;
  if (blockedSend(d.e)) return;
  const marked = outboundImageMarks(d.e.files ? d.e.files.outbound(String(seeded || "")) : String(seeded || ""), d.e.tray?.marks || new Map());
  const woven = anon ? { text: marked.text } : weaveHandles(marked.text.trim(), st.data?.sessions || [], "", false, d.where);
  if (woven.error) {
    d.error = woven.error;
    paintDraftHost(d);
    render();
    return;
  }
  const prompt = woven.text.trim();
  if ((!prompt && !marked.images.length) || d.sending) return;
  if (draftLacksHost(d)) {
    d.error = phrase("add a host first — this hive has no server for the chat to run on");
    paintDraftHost(d);
    render();
    return;
  }
  closePlaceMenu();
  if (refuseTooLong(d.e.host, text)) return;
  d.sending = true;
  d.error = "";
  d.said = marked.text.trim();
  paintDraftHost(d);
  render();
  const r = await fetch("/api/spawn", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(spawnPayloadOf(d, prompt, marked.images))
  }).then((x) => x.json()).catch((wrong) => ({ error: wrong.message }));
  if (!r?.ok) {
    d.sending = false;
    d.error = r?.error || phrase("the chat did not open");
    paintDraftHost(d);
    render();
    return;
  }
  keepChoices(d);
  const place = { repo: d.project, branch: d.tree ? d.treeBranch : d.base, tree: d.tree, main: d.treeMain, worktree: d.worktree };
  const jobKey = `job:${r.id}`;
  if (r.name) jobName.set(r.id, r.name);
  const b = st.blocks.find((x) => x.keys.includes(d.key));
  if (b) b.keys[b.keys.indexOf(d.key)] = jobKey;
  justCreated.set(r.id, Date.now());
  try { d.e.talkOff?.(); } catch {}
  drafts.delete(d.id);
  const page = webOfSeat.get(d.key);
  if (st.open === d.key) st.open = jobKey;
  saveBlocks();
  render();
  await pull();
  const born = jobName.get(r.id) || "";
  if (page && born) {
    webOfSeat.set(born, page);
    webOfSeat.delete(d.key);
    if (st.webChat === d.key) st.webChat = born;
    if (st.blocks.some((b) => b.keys.includes(born))) st.open = born;
  }
  if (behind) {
    if (draftPlaced(d)) openDraftIn(place);
    else openDraft();
    noteStartedBehind(born || r.name || "", place.repo, d.said);
    return;
  }
  focusSeat(jobKey);
  render();
}

function noteStartedBehind(name, project, said = "") {
  const seat = (st.data?.sessions || []).find((one) => one.name === name);
  const words = String(said || "").split("\n")[0].trim();
  const title = seat?.title && seat.title !== name ? seat.title : words.length > BEHIND_WORDS ? `${words.slice(0, BEHIND_WORDS - 1)}…` : words;
  hud({
    icon: "i-check",
    text: phrase("Started in the background"),
    mono: [title, project].filter(Boolean).join(" · "),
    act: name ? { label: phrase("Open"), run: () => goTo(name) } : null
  });
}

const draftLoadingChips = (d, files) => loadingChips(d.e.host.querySelector(".sv-attach"), files);

function draftFrom(node) {
  const key = node?.closest?.(".tile")?.dataset.key || "";
  return key.startsWith("draft:") ? drafts.get(key.slice(6)) || null : null;
}

function draftInFocus() {
  const key = st.open || activeItems()[st.focus]?.key || "";
  return key.startsWith("draft:") ? drafts.get(key.slice(6)) || null : null;
}

async function attachFilesToDraft(d, files, marked) {
  if (d.sending) return;
  const done = marked ? () => {} : draftLoadingChips(d, files);
  d.error = "";
  const r = await fetch("/api/attach", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ files })
  }).then((x) => x.json()).catch((wrong) => ({ error: wrong.message }));
  done();
  if (!r?.ok) d.error = r?.error || phrase("the file did not land");
  else for (const path of r.paths) {
    if (isImageName(path)) d.e.tray.add(path);
    else if (d.e.files) d.e.files.addReady({ path });
    else svTypePath(d.e, path);
  }
  paintDraftHost(d);
  render();
  if (!d.error) d.e.host.querySelector("textarea").focus();
}

function draftRefused(d, said) {
  d.error = [d.error, said].filter(Boolean).join(" · ");
  paintDraftHost(d);
  render();
}

function paintDraftHost(d) {
  const host = d.e.host;
  for (const seg of host.querySelectorAll(".sv-seg[data-pick]")) {
    for (const btn of seg.querySelectorAll("button[data-v]")) {
      const on = btn.dataset.v === d[seg.dataset.pick];
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-checked", String(on));
    }
  }
  host.querySelector(".sv-cloud").hidden = d.where !== "cloud";
  paintCloudHosts(d);
  host.querySelector(".sv-place").hidden = !draftPlaced(d);
  paintPlace(host, d);
  host.querySelector(".sv-anon-said").hidden = !draftIsAnonymous(d);
  host.classList.toggle("anon", draftIsAnonymous(d));
  const tui = host.querySelector('.sv-seg[data-pick="kind"] button[data-v="terminal"]');
  if (tui) tui.disabled = draftIsAnonymous(d);
  const said = host.querySelector(".sv-empty-said");
  said.hidden = !d.error;
  said.textContent = d.error || "";
  const sent = host.querySelector(".sv-sent");
  sent.hidden = !d.sending;
  if (d.sending) sent.innerHTML = `<div class="sv-user">${esc(d.said || "")}</div>`;
  const activity = host.querySelector(".sv-activity");
  activity.classList.toggle("on", !!d.sending);
  activity.querySelector(".verb").textContent = d.sending ? phrase("opening the chat…") : "";
  const textarea = host.querySelector("textarea");
  textarea.disabled = !!d.sending;
  host.querySelector(".sv-send").disabled = !!d.sending || !draftHasContent(d, textarea);
  host.querySelector(".sv-behind").disabled = !!d.sending;
  host.classList.toggle("sending", !!d.sending);
  d.e.draftKind = d.kind;
  paintPills(d.e);
}

function createDraftTile(it) {
  const d = drafts.get(it.id);
  const el = document.createElement("article");
  el.className = "tile draft";
  el.dataset.key = it.key;
  el.dataset.name = it.key;
  el.innerHTML = `
    <div class="side">
      <div class="t-head">
        <div class="t-ident"><div class="t-name"></div><div class="t-sub"></div></div>
        <span class="t-tags"><button class="t-web" title="${phrase("open the browser beside — the new chat keeps it")}" aria-label="${phrase("open the browser beside")}" aria-pressed="false"><svg aria-hidden="true"><use href="#i-browser"/></svg></button><button class="t-close" title="${phrase("discard this chat")}" aria-label="${phrase("discard this chat")}"><svg aria-hidden="true"><use href="#i-close"/></svg></button></span>
      </div>
    </div>
    <div class="well structured"></div>`;
  el.addEventListener("pointerdown", () => { if (focusSeat(it.key)) render(); });
  el.querySelector(".t-close").addEventListener("click", (ev) => { ev.stopPropagation(); discardDraft(d); });
  el.querySelector(".t-web").addEventListener("click", (ev) => { ev.stopPropagation(); openBrowser(it.key); });
  el.querySelector(".well").appendChild(d.e.host);
  return el;
}

function updateDraft(el, it, pos) {
  const d = drafts.get(it.id);
  if (!d) return;
  el.classList.toggle("focused", pos === st.focus);
  el.classList.toggle("open", st.open === it.key);
  el.classList.toggle("sending", !!d.sending);
  el.classList.toggle("bad", !!d.error);
  el.classList.toggle("anon", draftIsAnonymous(d));
  el.querySelector(".t-name").textContent = draftIsAnonymous(d) ? phrase("new anonymous chat") : phrase("new chat");
  el.querySelector(".t-sub").textContent = d.sending ? phrase("opening the chat") : d.error ? phrase("did not open") : phrase("nothing sent yet");
  paintWebOfChat(el, { name: it.key });
  el.querySelector(".t-web")?.setAttribute("aria-pressed", String(st.webChat === it.key));
  paintDraftHost(d);
}

function plannedTrees(d) {
  if (!draftPlaced(d) || !d.project) return [];
  if (d.tree) return [{ repo: d.project, branch: d.treeBranch, path: d.tree, main: d.treeMain }];
  return [{ repo: d.project, branch: d.base || baseOf(d.project), path: "", main: !d.worktree }];
}

function draftItem(key) {
  const d = drafts.get(key.slice(6));
  if (!d) return null;
  const anon = draftIsAnonymous(d);
  return { id: d.id, key, kind: "draft", where: anon ? "local" : d.where, anon, sending: d.sending, state: "idle", name: key, title: anon ? phrase("new anonymous chat") : phrase("new chat"), project: draftPlaced(d) ? d.project : NO_PROJECT, trees: plannedTrees(d) };
}

document.addEventListener("hive:experience", (event) => {
  const { experience, was } = event.detail || {};
  if (experience !== "raycast" && was !== "raycast") return;
  for (const d of drafts.values()) if (d.e?.host) shapeComposer(d.e.host, composerShaped());
});

export { DRAFT_ANONYMOUS, DRAFT_KEPT, DRAFT_KINDS, DRAFT_WHERES, arriveOnADraft, askNewChat, attachFilesToDraft, createDraftTile, discardDraft, draftChoices, draftFrom, draftInFocus, draftItem, draftKey, draftLoadingChips, draftRefused, drafts, hexPoints, hiveMark, newDraft, nothingInFocus, openDraft, openDraftIn, openDraftOnBranchOf, paintDraftHost, placeDraft, projectInFocus, sendDraft, spawnPayloadOf, updateDraft, draftTakesLink, startingPick };
