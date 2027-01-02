import { askBeside, settleBeside } from "./beside-mark.js";
import { writeFromTheFloor } from "./field-floor.js";
import { cellOn } from "./cell-on.js";
import { troubleAct, troubleHtml } from "./cell-trouble.js";
import { render } from "./arrange.js";
import { activeItems, blockWithRoom, openBlock, saveBlocks, soloSeat } from "./blocks.js";
import { AGENT_NAMES, draftCarriesEffort, leavesForTheBrowser, openBrowser, openOutside, openSeatPicker, openWebPage, paintPills, paintWebOfChat, refreshCatalog, seatAgent, weaveHandles, webOfSeat } from "./chat-and-panes.js";
import { SV_FLOOR, drawInk, joinBoxes, listInkMarks, loadingChips, shapeComposer, svRoom, svTypePath } from "./chat-stretches.js";
import { COMPOSER_MIN, IS_MAC, esc, isImageName, phrase, st, svgIcon, composerShaped } from "./core.js";
import { BEHIND_KEY, NO_PROJECT, baseItems, baseOf, branchPlaceOf, closePlaceMenu, isBehindKey, openPlaceMenu, paintPlace, placeMarkup, projectItems, projectNamed, projectOfSeat, projectsKnown, pullBranches, pullProjects, repaintPlaceMenu } from "./draft-place.js";
import { closeTile, focusSeat, goTo, pull, releaseKeyboard } from "./focus-navigation.js";
import { closeFolderMenuIn, folderSaid, openFolderMenu } from "./host-folders.js";
import { hud } from "./hud.js";
import { sendIntent } from "./composer-modes.js";
import { keepOpening, openingSays } from "./cell-opening.js";
import { jobName, justCreated } from "./leader-key.js";
import { providerReady, pullAccounts, readyAgents } from "./providers.js";
import { foldLinks, linksOut, pasteLinks, wireLinkPills } from "./link-pills.js";
import { openingBubble } from "./media-card.js";
import { imageTray, outboundImageMarks } from "./pinned-images.js";
import { structPool } from "./structured-seats.js";
import { wireTalkButton } from "./stt.js";
import { clipMarkup, wireClip } from "./composer-bar.js";
import { composerAsk } from "./composer-actions.js";
import { keyboardIsFree } from "./composer-focus.js";
import { growStage } from "./cell-motion.js";
import { editingKeys } from "./composer-editing.js";
import { followTooLong, refuseTooLong } from "./composer-length.js";
import { blockedSend, wireAttachments } from "./composer-attachments.js";
import { composerClipboardAdapter, pasteFragment, wireChipClipboard } from "./chip-clipboard.js";
import { suggestMarkup, suggestMenu } from "./suggest-menu.js";
import { projectOfSession } from "./composer-models.js";
import { focusedSeat } from "./mirror.js";
import { newChatSelection, projectPinOf, rememberedOptions } from "./model-memory.js";
import { movePanel, paintSidePanelOfChat } from "./side-panel.js";
import { coolDraft, sendingDraft, warmDraft } from "./draft-spare.js";
import { keepDraftNow } from "./kept-drafts.js";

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

function warmTheDraft(d, touched = false) {
  if (d.sending || draftInFocus() !== d) return;
  warmDraft(d.id, spawnPayloadOf(d, ""), { touched });
}

function hiveMark() {
  return `<svg class="hive-mark" viewBox="8 6 88 88" aria-hidden="true"><path class="line" d="M83.8 49.3L83.8 39.9Q83.8 30.5 75.1 25.5L58.7 16Q50 11 41.3 16L24.9 25.5Q16.2 30.5 16.2 40.5L16.2 59.5Q16.2 69.5 24.9 74.5L41.3 84Q50 89 58.2 84.3L66.3 79.6" fill="none" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><circle class="lit" cx="81.6" cy="68.2" r="11"/></svg>`;
}

const DRAFT_PICKER_COMMAND = /^\/(model|effort|account)$/;

const pickerCommandOf = (text) => DRAFT_PICKER_COMMAND.exec(String(text || "").trim())?.[1] || "";

function draftHost(d) {
  const host = document.createElement("div");
  host.className = "sv sv-draft";
  host.innerHTML = `
    <i class="cell-sky" aria-hidden="true"><i></i><i></i></i>
    <div class="sv-scroll">
      <div class="sv-empty">
        ${hiveMark()}
        ${placeMarkup()}
        <b class="cell-ask">${phrase("What are we going to do?")}</b>
        <b class="sv-draft-title" hidden>${phrase("New chat")}</b>
        <b>${phrase("a chat with nothing in it yet")}</b>
        <p>${phrase("where it runs and how it opens are here; the provider and the model are in the pills below. The seat opens on the first send.")}</p>
        <div class="sv-choices" data-tag="${phrase("Setup")}">
          <div class="sv-seg" data-pick="where" data-caption="${phrase("Where it runs")}" role="radiogroup" aria-label="${phrase("where the chat runs")}">
            <button type="button" data-v="local" data-face="${phrase("Here")}" data-short="${phrase("Local")}" role="radio">${svgIcon("i-local")}<span>${phrase("local · your machine")}</span></button>
            <button type="button" data-v="cloud" data-face="${phrase("Server")}" data-short="${phrase("Remote")}" role="radio">${svgIcon("i-cloud")}<span>${phrase("remote · server")}</span></button>
            <button type="button" data-v="anonymous" data-face="${phrase("Anonymous")}" data-short="${phrase("Anonymous")}" role="radio" class="anon" title="${phrase("a chat that leaves nothing behind")}">${svgIcon("i-anon")}<span>${phrase("anonymous")}</span></button>
          </div>
          <div class="sv-seg" data-pick="kind" data-caption="${phrase("How it opens")}" role="radiogroup" aria-label="${phrase("what kind of seat it opens")}">
            <button type="button" data-v="structured" data-face="${phrase("Conversation")}" data-short="${phrase("Chat")}" role="radio" title="${phrase("markdown, cards, instant commands, questions as buttons")}">${svgIcon("i-answered")}<span>${phrase("native chat")}</span></button>
            <button type="button" data-v="terminal" data-face="${phrase("Terminal")}" data-short="${phrase("Terminal")}" role="radio" title="${phrase("the terminal exactly as you know it")}">${svgIcon("i-term")}<span>${phrase("the TUI")}</span></button>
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
      <div class="sv-well"><div class="sv-ink" aria-hidden="true"></div><textarea rows="1" spellcheck="false" placeholder="${composerAsk()}"></textarea></div>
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
    host.querySelector(".sv-send").disabled = fieldIsShut(d) || !ready;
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
  wireLinkPills(textarea, ink, (url, ev) => (leavesForTheBrowser(ev) ? openOutside(url) : openWebPage(d.key, url)));
  textarea.addEventListener("paste", (pev) => {
    if (d.e.plainPaste) return void (d.e.plainPaste = false);
    if ([...(pev.clipboardData?.items || [])].some((one) => one.kind === "file")) return;
    if (pasteFragment(textarea, pev, clipboard)) return;
    if (pasteLinks(textarea, pev.clipboardData?.getData("text/plain"))) pev.preventDefault();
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
  writeFromTheFloor(host.querySelector(".sv-composer"), textarea);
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
      if (d.sending) return;
      if (!textarea.value.trim()) return void discardDraft(d);
      textarea.blur();
    }
  });
  host.querySelector(".sv-sent").addEventListener("click", (ev) => {
    const act = troubleAct(ev);
    if (act === "again") sendUnborn(d);
    if (act === "edit") editUnborn(d);
  });
  textarea.addEventListener("focus", () => warmTheDraft(d, true));
  textarea.addEventListener("input", () => { if (isUnborn(d)) leaveUnborn(d); warmTheDraft(d, true); autosize(); d.e.tray.sync(); d.e.files.sync(); menu.compute(); paintReady(); paintInk(); followTooLong(host, () => linksOut(textarea.value)); });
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
  host.addEventListener("click", (ev) => { if (ev.target.closest("button")) d.landed = false; }, true);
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

const isUnborn = (d) => !!d.unborn && cellOn();

function focusUnborn(d) {
  d.e.host.querySelector('.sv-sent [data-trouble="again"]')?.focus({ preventScroll: true });
}

function markUnborn(d, why) {
  d.error = why || phrase("the chat did not open");
  const { text, images } = outboundImageMarks(d.e.files ? d.e.files.outbound(boxOf(d).text) : boxOf(d).text, d.e.tray?.marks || new Map());
  d.unborn = { raw: why || "", said: text.trim(), images, painted: false };
  requestAnimationFrame(() => { if (isUnborn(d) && draftInFocus() === d && (keyboardIsFree() || d.e.host.contains(document.activeElement))) focusUnborn(d); });
}

function leaveUnborn(d) {
  if (!d.unborn) return;
  d.unborn = null;
  d.again = false;
  d.error = "";
  paintDraftHost(d);
  render();
}

function sendUnborn(d) {
  leaveUnborn(d);
  d.again = true;
  return sendDraft(d, d.e.host.querySelector("textarea").value);
}

function editUnborn(d) {
  leaveUnborn(d);
  focusDraftComposer(d);
}

function focusDraftComposer(d) {
  if (isUnborn(d)) return focusUnborn(d);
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

function openDraftIn({ repo = NO_PROJECT, branch = "", tree = "", main = false, worktree = false, seed = "", grow = false } = {}) {
  const d = openDraft(seed, (made) => placeDraft(made, { repo, branch, tree, main, worktree }), grow);
  pullProjects().then(() => {
    if (d.project && !d.tree && projectsKnown() && !projectNamed(d.project)) placeDraft(d, { repo: NO_PROJECT });
    else repaintDraft(d);
  });
  return d;
}

function askNewChat({ here = false } = {}) {
  if (here) return openDraftIn({ repo: projectInFocus(), grow: true });
  return openDraftIn({ grow: true });
}

function openDraftOnBranchOf(seat) {
  const place = branchPlaceOf(seat);
  return place ? openDraftIn(place) : null;
}

let arrived = false;

const ARRIVAL_TRIES = 20;

const ARRIVAL_WAIT = 1500;

function wallIsEmpty() {
  const welcome = document.getElementById("welcome");
  return !soloSeat && !st.mirrorDev && !activeItems().length && !(welcome && !welcome.hidden);
}

const nothingInFocus = () => !st.open && wallIsEmpty();

function landOnADraft() {
  if (!cellOn() || !st.seatsKnown || st.planeOn || st.blocks[st.block]?.keys.length || !wallIsEmpty()) return null;
  const d = newDraft();
  d.landed = true;
  const b = blockWithRoom() || openBlock();
  b.keys.push(d.key);
  st.block = st.blocks.indexOf(b);
  st.focus = 0;
  st.open = d.key;
  saveBlocks();
  if (!st.accountsAsked) pullAccounts();
  pullProjects().then(() => repaintDraft(d));
  requestAnimationFrame(() => takeFreeKeyboard(d));
  return d;
}

function takeFreeKeyboard(d) {
  if (document.activeElement?.closest?.("[data-gone]")) document.activeElement.blur();
  if (draftInFocus() === d && keyboardIsFree()) focusDraftComposer(d);
}

const untouched = (d) => !!d.landed && !d.sending && !d.error && !webOfSeat.has(d.key) && !draftHasContent(d, d.e.host.querySelector("textarea"));

function dropLeftLandings() {
  if (!cellOn()) return;
  for (const d of [...drafts.values()]) if (untouched(d) && draftInFocus() !== d) dropDraft(d);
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
    kind: cellOn() ? "structured" : chosen.kind,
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
    landed: false,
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
  hostDraft(d);
  drafts.set(id, d);
  refreshCatalog(d.e);
  return d;
}

function hostDraft(d) {
  const before = d.e.host;
  d.e.talkOff?.();
  d.e.host = draftHost(d);
  d.e.talkOff = wireTalkButton(d.e.host.querySelector(".sv-talk"), () => d.e.host.querySelector(".sv-composer textarea"));
  before?.replaceWith(d.e.host);
}

document.addEventListener("hive:language", () => {
  for (const d of drafts.values()) if (!d.sending && !d.e.host.querySelector("textarea").value) hostDraft(d);
  render();
});

function openDraft(seed = "", placed = null, grow = false) {
  releaseKeyboard();
  const idle = activeItems().find((it) => it.kind === "draft" && !it.sending);
  const d = idle ? drafts.get(idle.id) : newDraft();
  d.landed = false;
  const grown = grow && !idle && growStage(() => bringDraft(d, idle, seed, placed, false));
  if (!grown) bringDraft(d, idle, seed, placed, true);
  return d;
}

function bringDraft(d, idle, seed, placed, animate) {
  if (st.open && st.open !== d.key) closeTile();
  if (!idle) {
    const b = blockWithRoom() || openBlock();
    b.keys.push(d.key);
    st.block = st.blocks.indexOf(b);
    saveBlocks();
  }
  if (cellOn()) st.open = d.key;
  render({ animate });
  focusSeat(d.key);
  render({ animate });
  placed?.(d);
  if (!st.accountsAsked) pullAccounts();
  const textarea = d.e.host.querySelector("textarea");
  if (seed) {
    textarea.value = foldLinks(seed);
    textarea.dispatchEvent(new Event("input"));
  }
  textarea.focus();
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
}

function dropDraft(d) {
  const b = st.blocks.find((x) => x.keys.includes(d.key));
  const at = b ? b.keys.indexOf(d.key) : -1;
  if (b) b.keys.splice(at, 1);
  if (b && b === st.blocks[st.block] && at < st.focus) st.focus -= 1;
  try { d.e.talkOff?.(); } catch {}
  drafts.delete(d.id);
  coolDraft(d.id);
  if (st.webChat === d.key) st.webChat = null;
  movePanel(d.key);
  if (st.open === d.key) st.open = null;
  saveBlocks();
}

function discardDraft(d) {
  if (cellOn() && untouched(d) && activeItems().length === 1) return;
  closePlaceMenu();
  dropDraft(d);
  render();
}

const fieldIsShut = (d) => d.sending && !cellOn();

const draftHasContent = (d, textarea) => !!textarea.value.trim() || !!d.e.tray?.count() || !!d.e.files?.count();

const NOTHING_WRITTEN = { text: "", images: [], files: [] };

const holdsWords = (box) => !!box && (!!box.text.trim() || !!box.images.length || !!box.files.length);

const boxOf = (d) => ({ text: linksOut(d.e.host.querySelector("textarea").value), images: [...(d.e.tray?.marks || [])], files: d.e.files?.marks() || [] });

const joined = (boxes) => boxes.filter(holdsWords).reduce(joinBoxes, NOTHING_WRITTEN);

function takeTheField(d) {
  const box = boxOf(d);
  const textarea = d.e.host.querySelector("textarea");
  textarea.value = "";
  d.e.tray?.clear();
  d.e.files?.clear();
  textarea.dispatchEvent(new Event("input"));
  return box;
}

function fillTheField(d, boxes) {
  const { text, images, files } = joined(boxes);
  const textarea = d.e.host.querySelector("textarea");
  textarea.value = foldLinks(text);
  d.e.tray?.clear();
  d.e.files?.restore(files);
  for (const [n, path] of images) d.e.tray?.restore(path, n);
  textarea.dispatchEvent(new Event("input"));
}

function refillTheField(d) {
  if (!d.box) return;
  fillTheField(d, [d.box, ...d.next.map((one) => one.box), boxOf(d)]);
  d.box = null;
  d.next = [];
}

function sayNext(d, prompt, { text, images }) {
  if (!prompt && !images.length) return;
  d.next.push({ prompt, images, said: text.trim(), box: takeTheField(d) });
  paintSent(d);
}

function handOver(d, name) {
  const field = d.e.host.querySelector("textarea");
  const rest = boxOf(d);
  const e = structPool.get(name);
  if (!e?.box) {
    const { text, images, files } = joined([...d.next.map((one) => one.box), rest]);
    if (name && (text || images.length || files.length)) keepDraftNow(name, text, { images, files });
    return;
  }
  const typing = document.activeElement === field;
  const caret = [field.selectionStart, field.selectionEnd];
  const { textarea } = e.box;
  for (const one of d.next) e.type(one.prompt, one.images);
  const alone = !textarea.value.trim();
  if (alone && !rest.images.length && !rest.files.length) {
    if (rest.text.trim()) {
      e.fill(rest.text);
      textarea.dispatchEvent(new Event("input"));
    }
  } else if (holdsWords(rest)) e.box.merge(rest);
  if (!typing) return;
  textarea.focus({ preventScroll: true });
  if (alone) textarea.setSelectionRange(...caret);
}

function bringDraftBack(d, { id, jobKey, name, why }) {
  const wasOpen = !!st.open && [jobKey, name].includes(st.open);
  const b = st.blocks.find((x) => x.keys.includes(jobKey) || x.keys.includes(name));
  if (b) b.keys[b.keys.findIndex((key) => key === jobKey || key === name)] = d.key;
  else (blockWithRoom() || openBlock()).keys.push(d.key);
  if (wasOpen) st.open = d.key;
  st.data = { ...st.data, spawning: (st.data.spawning || []).filter((job) => job.id !== id) };
  justCreated.delete(id);
  drafts.set(d.id, d);
  d.sending = false;
  d.e.talkOff = wireTalkButton(d.e.host.querySelector(".sv-talk"), () => d.e.host.querySelector(".sv-composer textarea"));
  refillTheField(d);
  markUnborn(d, why);
  movePanel(name, d.key);
  saveBlocks();
  fetch("/api/spawning/forget", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
  if (!wasOpen) hud({ icon: "i-warn", tone: "warn", text: phrase("A chat did not open. Its text is safe"), act: { label: phrase("Open"), run: () => goTo(d.key) } });
}

async function sendDraft(d, written, behind = false, alone = false) {
  const text = linksOut(written);
  const picker = pickerCommandOf(text);
  if (picker && !d.sending) {
    const textarea = d.e.host.querySelector("textarea");
    textarea.value = "";
    textarea.dispatchEvent(new Event("input"));
    return void openSeatPicker(d.e, picker);
  }
  const anon = draftIsAnonymous(d);
  if (blockedSend(d.e)) return;
  if (!d.sending) d.unborn = null;
  const marked = outboundImageMarks(d.e.files ? d.e.files.outbound(String(text || "")) : String(text || ""), d.e.tray?.marks || new Map());
  const woven = anon ? { text: marked.text } : weaveHandles(marked.text.trim(), st.data?.sessions || [], "", false, d.where);
  if (woven.error) {
    d.error = woven.error;
    paintDraftHost(d);
    render();
    return;
  }
  const prompt = woven.text.trim();
  if (d.sending && cellOn()) return refuseTooLong(d.e.host, text) ? undefined : sayNext(d, prompt, marked);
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
  d.sentAt = Date.now();
  d.next = [];
  sendingDraft();
  d.error = "";
  d.said = marked.text.trim();
  d.shown = marked.images;
  if (cellOn()) d.box = takeTheField(d);
  paintDraftHost(d);
  render();
  const r = await fetch("/api/spawn", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(spawnPayloadOf(d, prompt, marked.images))
  }).then((x) => x.json()).catch((wrong) => ({ error: wrong.message }));
  if (!r?.ok) {
    d.sending = false;
    refillTheField(d);
    markUnborn(d, r?.error);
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
  else if (alone) (blockWithRoom() || openBlock()).keys.push(jobKey);
  justCreated.set(r.id, Date.now());
  const typed = behind && !alone && cellOn() ? takeTheField(d) : null;
  keepOpening([jobKey, r.name], d.e.host, d.said, {
    at: d.sentAt,
    quiet: behind,
    waiting: () => justCreated.has(r.id),
    landed: (name) => handOver(d, name),
    failed: (why) => bringDraftBack(d, { id: r.id, jobKey, name: r.name, why })
  });
  try { d.e.talkOff?.(); } catch {}
  drafts.delete(d.id);
  const page = webOfSeat.get(d.key);
  if (st.open === d.key) st.open = jobKey;
  saveBlocks();
  render();
  await pull();
  if (drafts.get(d.id) === d) return;
  const born = jobName.get(r.id) || "";
  movePanel(d.key, born);
  if (page && born) {
    webOfSeat.set(born, page);
    webOfSeat.delete(d.key);
    if (st.webChat === d.key) st.webChat = born;
    if (st.blocks.some((b) => b.keys.includes(born))) st.open = born;
  }
  if (behind) {
    const fresh = alone ? null : draftPlaced(d) ? openDraftIn(place) : openDraft();
    if (fresh && holdsWords(typed)) fillTheField(fresh, [boxOf(fresh), typed]);
    noteStartedBehind(born || r.name || "", place.repo, d.said);
    return;
  }
  focusSeat(jobKey);
  render();
}

function newChatPick() {
  const kept = draftChoices(keptChoices());
  return { ...startingPick(carriedProject()), kind: cellOn() ? "structured" : kept.kind, where: kept.where };
}

function blankDraftOnScreen() {
  const blank = (it) => it.kind === "draft" && !it.sending && !draftHasContent(drafts.get(it.id), drafts.get(it.id).e.host.querySelector("textarea"));
  const found = activeItems().find(blank);
  return found ? drafts.get(found.id) : null;
}

function openLocalDraft(project = NO_PROJECT) {
  const idle = blankDraftOnScreen();
  const d = idle || newDraft();
  d.landed = false;
  d.where = "local";
  d.e.where = "local";
  bringDraft(d, idle, "", (made) => placeDraft(made, { repo: project }), true);
  return d;
}

async function startChatWith({ text = "", files = [], behind = false, pick = null } = {}) {
  const idle = behind ? null : blankDraftOnScreen();
  const d = idle || newDraft();
  if (!behind) bringDraft(d, idle, "", null, true);
  if (pick) draftWears(d, pick);
  const textarea = d.e.host.querySelector("textarea");
  textarea.value = foldLinks(text);
  textarea.setSelectionRange(textarea.value.length, textarea.value.length);
  textarea.dispatchEvent(new Event("input"));
  for (const file of files) {
    if (file.kind === "image") d.e.tray.add(file.path);
    else d.e.files.addReady(file);
  }
  await sendDraft(d, textarea.value, behind, true);
  if (!drafts.has(d.id)) return { ok: true };
  if (behind) discardDraft(d);
  return { ok: false, kept: !behind, error: d.error || phrase("the chat did not open") };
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
  d.unborn = null;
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
  d.error = [d.unborn ? "" : d.error, said].filter(Boolean).join(" · ");
  d.unborn = null;
  paintDraftHost(d);
  render();
}

function paintUnborn(d, sent) {
  if (d.unborn.painted) return;
  d.unborn.painted = true;
  const acts = [["again", phrase("Try again"), true], ["edit", phrase("Edit")]];
  sent.innerHTML = `<div class="sv-user"></div>${troubleHtml({ title: phrase("The chat did not open"), text: phrase("The Hive could not start it. Your message is kept."), raw: d.unborn.raw, acts })}`;
  openingBubble(sent.firstChild, { name: d.e.name, where: d.where }, d.unborn.said, d.unborn.images);
}

function paintSent(d) {
  const sent = d.e.host.querySelector(".sv-sent");
  const unborn = isUnborn(d);
  d.e.host.classList.toggle("unborn", unborn);
  d.e.host.classList.toggle("again", !!d.again);
  sent.hidden = !d.sending && !unborn;
  if (unborn) return paintUnborn(d, sent);
  if (!d.sending) return;
  if (!cellOn()) return void (sent.innerHTML = `<div class="sv-user">${esc(d.said || "")}</div>`);
  const says = [{ text: d.said, images: d.shown }, ...d.next.map((one) => ({ text: one.said, images: one.images }))];
  sent.innerHTML = `${says.map(() => `<div class="sv-user"></div>`).join("")}<p class="cell-opening-say">${openingSays(d.sentAt)}</p>`;
  says.forEach((one, at) => openingBubble(sent.children[at], { name: d.e.name, where: d.where }, one.text, one.images));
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
  host.querySelector(".sv-place").hidden = !draftPlaced(d) || (cellOn() && !d.project);
  host.classList.toggle("one-server", cloudHasServer() && !cloudHostsKnown().length && !d.addingHost);
  paintPlace(host, d);
  host.querySelector(".sv-anon-said").hidden = !draftIsAnonymous(d);
  host.classList.toggle("anon", draftIsAnonymous(d));
  const tui = host.querySelector('.sv-seg[data-pick="kind"] button[data-v="terminal"]');
  if (tui) tui.disabled = draftIsAnonymous(d);
  const said = host.querySelector(".sv-empty-said");
  said.hidden = !d.error || isUnborn(d);
  said.textContent = d.error || "";
  paintSent(d);
  const activity = host.querySelector(".sv-activity");
  activity.classList.toggle("on", !!d.sending);
  activity.querySelector(".verb").textContent = d.sending ? phrase("opening the chat…") : "";
  const textarea = host.querySelector("textarea");
  textarea.disabled = fieldIsShut(d);
  host.querySelector(".sv-send").disabled = fieldIsShut(d) || !draftHasContent(d, textarea);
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
  askBeside(el);
  paintSidePanelOfChat(el, it);
  paintWebOfChat(el, it);
  settleBeside(el);
  el.querySelector(".t-web")?.setAttribute("aria-pressed", String(st.webChat === it.key));
  paintDraftHost(d);
  warmTheDraft(d);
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

export { DRAFT_ANONYMOUS, DRAFT_KEPT, DRAFT_KINDS, DRAFT_WHERES, arriveOnADraft, askNewChat, attachFilesToDraft, createDraftTile, discardDraft, draftChoices, draftFrom, draftInFocus, draftItem, draftKey, draftLoadingChips, draftRefused, drafts, hiveMark, newDraft, nothingInFocus, openDraft, openDraftIn, openDraftOnBranchOf, openLocalDraft, paintDraftHost, placeDraft, projectInFocus, sendDraft, spawnPayloadOf, startChatWith, updateDraft, draftTakesLink, dropLeftLandings, landOnADraft, newChatPick, startingPick };
